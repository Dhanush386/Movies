import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { SOCKET_EVENTS } from '@shared/events';
import { connectSocket, emitWithAck, getSocket } from '../services/socket';
import {
  clearRoomKey,
  decryptChatText,
  deriveSharedWrappingKey,
  encryptChatText,
  exportPublicKeyJwk,
  extractKeyFromHash,
  generateEcdhKeyPair,
  generateRoomKeyBase64,
  getKeyFingerprint,
  importPeerPublicKeyJwk,
  importRoomKey,
  isWebCryptoAvailable,
  loadRoomKey,
  saveRoomKey,
  unwrapRoomKeyWithSharedKey,
  wrapRoomKeyWithSharedKey,
} from '../utils/chatCrypto';

const WatchPartyContext = createContext(null);

const SESSION_STORAGE_KEY = 'cinesync_active_session';

function saveSession(data) {
  try {
    sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export function loadSavedSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function clearSavedSession() {
  try {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function WatchPartyProvider({ children }) {
  const [socketConnected, setSocketConnected] = useState(false);
  const [room, setRoom] = useState(null);
  const [participant, setParticipant] = useState(null);
  const [iceServers, setIceServers] = useState([]);
  const [chatMessages, setChatMessages] = useState([]);
  const [chatSeenByPeer, setChatSeenByPeer] = useState({});
  const [roomKeyBase64, setRoomKeyBase64] = useState(null);
  const [roomKeyFingerprint, setRoomKeyFingerprint] = useState('');
  const [e2eeReady, setE2eeReady] = useState(false);
  const [playbackState, setPlaybackState] = useState(null);
  const [roomError, setRoomError] = useState(null);
  const [roomClosedReason, setRoomClosedReason] = useState(null);
  const [kickedReason, setKickedReason] = useState(null);

  const roomRef = useRef(room);
  roomRef.current = room;
  const participantRef = useRef(participant);
  participantRef.current = participant;
  const roomKeyBase64Ref = useRef(null);
  const cryptoKeyRef = useRef(null);
  const ecdhKeyPairRef = useRef(null);

  const decryptMessageObject = useCallback(async (msg, keyOverride, codeOverride) => {
    const rawText = msg.rawText ?? msg.text;
    const key = keyOverride ?? cryptoKeyRef.current;
    const code = codeOverride ?? roomRef.current?.code;
    const decrypted = await decryptChatText(rawText, key, code);
    return {
      ...msg,
      rawText,
      text: decrypted.text,
      encrypted: decrypted.encrypted,
      decrypted: decrypted.decrypted,
    };
  }, []);

  const activateRoomKey = useCallback(
    async (code, keyB64) => {
      if (!code || !keyB64 || !isWebCryptoAvailable()) return false;
      try {
        const imported = await importRoomKey(keyB64);
        const fingerprint = await getKeyFingerprint(keyB64);
        saveRoomKey(code, keyB64);
        roomKeyBase64Ref.current = keyB64;
        cryptoKeyRef.current = imported;
        setRoomKeyBase64(keyB64);
        setRoomKeyFingerprint(fingerprint);
        setE2eeReady(true);

        // Re-decrypt any pending messages that arrived before the key
        setChatMessages((prev) => {
          if (!prev.length) return prev;
          void Promise.all(prev.map((m) => decryptMessageObject(m, imported, code)))
            .then(setChatMessages)
            .catch(() => {});
          return prev;
        });
        return true;
      } catch {
        return false;
      }
    },
    [decryptMessageObject]
  );

  const resetE2eeState = useCallback((code) => {
    if (code) clearRoomKey(code);
    roomKeyBase64Ref.current = null;
    cryptoKeyRef.current = null;
    ecdhKeyPairRef.current = null;
    setRoomKeyBase64(null);
    setRoomKeyFingerprint('');
    setE2eeReady(false);
  }, []);

  const requestRoomKeyViaEcdh = useCallback(async () => {
    if (!isWebCryptoAvailable()) return;
    try {
      const pair = await generateEcdhKeyPair();
      if (!pair) return;
      ecdhKeyPairRef.current = pair;
      const publicKeyJwk = await exportPublicKeyJwk(pair.publicKey);
      getSocket().emit(SOCKET_EVENTS.CHAT_E2EE_KEY_REQUEST, { publicKeyJwk });
    } catch {
      // Ignore key request errors
    }
  }, []);

  const syncChatAfterRejoin = useCallback(
    async (rejoinedRoom) => {
      const existingKey = loadRoomKey(rejoinedRoom.code);
      if (existingKey) {
        await activateRoomKey(rejoinedRoom.code, existingKey);
        const decrypted = await Promise.all(
          (rejoinedRoom.chatHistory || []).map((m) =>
            decryptMessageObject(m, cryptoKeyRef.current, rejoinedRoom.code)
          )
        );
        setChatMessages(decrypted);
        return;
      }

      const fallback = await Promise.all(
        (rejoinedRoom.chatHistory || []).map((m) =>
          decryptMessageObject(m, null, rejoinedRoom.code)
        )
      );
      setChatMessages(fallback);
      await requestRoomKeyViaEcdh();
    },
    [activateRoomKey, decryptMessageObject, requestRoomKeyViaEcdh]
  );

  useEffect(() => {
    const socket = connectSocket();

    const handleConnect = () => {
      setSocketConnected(true);
      setRoomError(null);

      // Automatically attempt session recovery if user refreshed or mobile switched networks
      const saved = loadSavedSession();
      if (saved?.roomCode && saved?.participantToken) {
        socket.emit(
          SOCKET_EVENTS.ROOM_REJOIN,
          {
            roomCode: saved.roomCode,
            participantToken: saved.participantToken,
          },
          (res) => {
            if (res?.ok) {
              setRoom(res.room);
              setParticipant(res.participant);
              setIceServers(res.iceServers || []);
              setPlaybackState(res.room.playback || null);
              void syncChatAfterRejoin(res.room).catch(() => {});
            } else if (res?.code === 'ROOM_NOT_FOUND' || res?.code === 'UNAUTHORIZED') {
              clearSavedSession();
            }
          }
        );
      }
    };

    const handleDisconnect = () => {
      setSocketConnected(false);
    };

    const handleParticipantJoined = ({ participant: joined, participants }) => {
      setRoom((prev) => {
        if (!prev) return prev;
        const nextParticipants = participants || [
          ...prev.participants.filter((p) => p.id !== joined.id),
          joined,
        ];
        return { ...prev, participants: nextParticipants };
      });
    };

    const handleParticipantUpdated = ({ participant: updated, participants, settings }) => {
      setRoom((prev) => {
        if (!prev) return prev;
        let nextParticipants = prev.participants;
        if (participants) {
          nextParticipants = participants;
        } else if (updated) {
          const exists = prev.participants.some((p) => p.id === updated.id);
          nextParticipants = exists
            ? prev.participants.map((p) => (p.id === updated.id ? updated : p))
            : [...prev.participants, updated];
        }
        return {
          ...prev,
          participants: nextParticipants,
          settings: settings || prev.settings,
        };
      });

      setParticipant((prev) => (updated && prev?.id === updated.id ? updated : prev));
    };

    const handleParticipantLeft = ({ participant: left }) => {
      setRoom((prev) => {
        if (!prev || !left) return prev;
        return {
          ...prev,
          participants: prev.participants.filter((p) => p.id !== left.id),
        };
      });
    };

    const handleSettingsUpdated = ({ settings }) => {
      setRoom((prev) => (prev ? { ...prev, settings } : prev));
    };

    const appendUniqueMessage = (prev, decMsg) =>
      prev.some((m) => m.id === decMsg.id) ? prev : [...prev, decMsg];

    const handleChatReceive = (message) => {
      void decryptMessageObject(message)
        .then((decMsg) => {
          setChatMessages((prev) => appendUniqueMessage(prev, decMsg));
        })
        .catch(() => {});
    };

    const handleE2eeKeyRequest = async (payload = {}) => {
      // Host (or any peer already holding the key) wraps & shares the room key using guest's ECDH public key
      const currentKeyB64 = roomKeyBase64Ref.current;
      const currentRoom = roomRef.current;
      const currentParticipant = participantRef.current;
      if (
        !currentKeyB64 ||
        !currentRoom?.code ||
        !payload?.fromParticipantId ||
        payload.fromParticipantId === currentParticipant?.id ||
        !payload?.publicKeyJwk
      ) {
        return;
      }
      // Prefer host to respond so only one share message flies on the wire
      if (currentParticipant?.role !== 'host') return;
      try {
        const guestPub = await importPeerPublicKeyJwk(payload.publicKeyJwk);
        const hostPair = await generateEcdhKeyPair();
        const sharedKey = await deriveSharedWrappingKey(hostPair.privateKey, guestPub);
        const wrappedRoomKey = await wrapRoomKeyWithSharedKey(
          currentKeyB64,
          sharedKey,
          currentRoom.code
        );
        const hostPublicKeyJwk = await exportPublicKeyJwk(hostPair.publicKey);
        getSocket().emit(SOCKET_EVENTS.CHAT_E2EE_KEY_SHARE, {
          targetParticipantId: payload.fromParticipantId,
          hostPublicKeyJwk,
          wrappedRoomKey,
        });
      } catch {
        // Ignore malformed key request
      }
    };

    const handleE2eeKeyShare = async (payload = {}) => {
      const currentRoom = roomRef.current;
      const currentParticipant = participantRef.current;
      const guestPair = ecdhKeyPairRef.current;
      if (
        !currentRoom?.code ||
        !guestPair ||
        !payload?.hostPublicKeyJwk ||
        !payload?.wrappedRoomKey ||
        (payload.targetParticipantId && payload.targetParticipantId !== currentParticipant?.id)
      ) {
        return;
      }
      try {
        const hostPub = await importPeerPublicKeyJwk(payload.hostPublicKeyJwk);
        const sharedKey = await deriveSharedWrappingKey(guestPair.privateKey, hostPub);
        const unwrappedKey = await unwrapRoomKeyWithSharedKey(
          payload.wrappedRoomKey,
          sharedKey,
          currentRoom.code
        );
        await activateRoomKey(currentRoom.code, unwrappedKey);
      } catch {
        // Ignore invalid wrapped share
      }
    };

    const handleChatSeen = ({ seenById, seenByName, lastSeenTimestamp }) => {
      if (!seenById || !lastSeenTimestamp) return;
      setChatSeenByPeer((prev) => {
        const current = prev[seenById];
        if (current && current.lastSeenTimestamp >= lastSeenTimestamp) {
          return prev;
        }
        return {
          ...prev,
          [seenById]: {
            seenByName: seenByName || 'Friend',
            lastSeenTimestamp,
          },
        };
      });
    };

    const handlePlaybackState = (state) => {
      setPlaybackState(state);
    };

    const handleRoomClosed = ({ reason }) => {
      resetE2eeState(roomRef.current?.code);
      clearSavedSession();
      setRoomClosedReason(reason || 'This watch room has been closed.');
      setRoom(null);
      setParticipant(null);
    };

    const handleRoomKicked = ({ reason }) => {
      resetE2eeState(roomRef.current?.code);
      clearSavedSession();
      setKickedReason(reason || 'You were removed from the room.');
      setRoom(null);
      setParticipant(null);
    };

    const handleRoomError = (err) => {
      if (err?.message) {
        setRoomError(err.message);
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on(SOCKET_EVENTS.ROOM_PARTICIPANT_JOINED, handleParticipantJoined);
    socket.on(SOCKET_EVENTS.ROOM_PARTICIPANT_UPDATED, handleParticipantUpdated);
    socket.on(SOCKET_EVENTS.ROOM_PARTICIPANT_LEFT, handleParticipantLeft);
    socket.on(SOCKET_EVENTS.ROOM_SETTINGS_UPDATED, handleSettingsUpdated);
    socket.on(SOCKET_EVENTS.CHAT_RECEIVE, handleChatReceive);
    socket.on(SOCKET_EVENTS.CHAT_SEEN, handleChatSeen);
    socket.on(SOCKET_EVENTS.CHAT_E2EE_KEY_REQUEST, handleE2eeKeyRequest);
    socket.on(SOCKET_EVENTS.CHAT_E2EE_KEY_SHARE, handleE2eeKeyShare);
    socket.on(SOCKET_EVENTS.PLAYBACK_STATE, handlePlaybackState);
    socket.on(SOCKET_EVENTS.PLAYBACK_SYNC, handlePlaybackState);
    socket.on(SOCKET_EVENTS.ROOM_CLOSED, handleRoomClosed);
    socket.on(SOCKET_EVENTS.ROOM_KICKED, handleRoomKicked);
    socket.on(SOCKET_EVENTS.ROOM_ERROR, handleRoomError);

    if (socket.connected) {
      setSocketConnected(true);
    }

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off(SOCKET_EVENTS.ROOM_PARTICIPANT_JOINED, handleParticipantJoined);
      socket.off(SOCKET_EVENTS.ROOM_PARTICIPANT_UPDATED, handleParticipantUpdated);
      socket.off(SOCKET_EVENTS.ROOM_PARTICIPANT_LEFT, handleParticipantLeft);
      socket.off(SOCKET_EVENTS.ROOM_SETTINGS_UPDATED, handleSettingsUpdated);
      socket.off(SOCKET_EVENTS.CHAT_RECEIVE, handleChatReceive);
      socket.off(SOCKET_EVENTS.CHAT_SEEN, handleChatSeen);
      socket.off(SOCKET_EVENTS.CHAT_E2EE_KEY_REQUEST, handleE2eeKeyRequest);
      socket.off(SOCKET_EVENTS.CHAT_E2EE_KEY_SHARE, handleE2eeKeyShare);
      socket.off(SOCKET_EVENTS.PLAYBACK_STATE, handlePlaybackState);
      socket.off(SOCKET_EVENTS.PLAYBACK_SYNC, handlePlaybackState);
      socket.off(SOCKET_EVENTS.ROOM_CLOSED, handleRoomClosed);
      socket.off(SOCKET_EVENTS.ROOM_KICKED, handleRoomKicked);
      socket.off(SOCKET_EVENTS.ROOM_ERROR, handleRoomError);
    };
  }, [activateRoomKey, decryptMessageObject, requestRoomKeyViaEcdh, resetE2eeState]);

  const createRoom = useCallback(
    async (displayName, maxParticipants) => {
      setRoomError(null);
      setRoomClosedReason(null);
      setKickedReason(null);
      const res = await emitWithAck(SOCKET_EVENTS.ROOM_CREATE, {
        displayName,
        maxParticipants,
      });
      saveSession({
        roomCode: res.room.code,
        participantToken: res.participantToken,
        role: res.participant.role,
      });
      const freshKey = generateRoomKeyBase64();
      if (freshKey) {
        await activateRoomKey(res.room.code, freshKey);
      }
      setRoom(res.room);
      setParticipant(res.participant);
      setIceServers(res.iceServers || []);
      setChatMessages([]);
      setChatSeenByPeer({});
      setPlaybackState(res.room.playback || null);
      return res;
    },
    [activateRoomKey]
  );

  const joinRoom = useCallback(
    async (roomCode, displayName, inviteKeyOverride = null) => {
      setRoomError(null);
      setRoomClosedReason(null);
      setKickedReason(null);
      const saved = loadSavedSession();
      const token = saved?.roomCode === roomCode ? saved.participantToken : undefined;
      const res = await emitWithAck(SOCKET_EVENTS.ROOM_JOIN, {
        roomCode,
        displayName,
        participantToken: token,
      });
      saveSession({
        roomCode: res.room.code,
        participantToken: res.participantToken,
        role: res.participant.role,
      });
      setRoom(res.room);
      setParticipant(res.participant);
      setIceServers(res.iceServers || []);
      setChatSeenByPeer({});
      setPlaybackState(res.room.playback || null);

      const urlHashKey =
        inviteKeyOverride ||
        (typeof window !== 'undefined' ? extractKeyFromHash(window.location.hash) : null) ||
        loadRoomKey(res.room.code);

      if (urlHashKey) {
        await activateRoomKey(res.room.code, urlHashKey);
        const decryptedHistory = await Promise.all(
          (res.room.chatHistory || []).map((m) =>
            decryptMessageObject(m, cryptoKeyRef.current, res.room.code)
          )
        );
        setChatMessages(decryptedHistory);
      } else {
        const pendingHistory = await Promise.all(
          (res.room.chatHistory || []).map((m) => decryptMessageObject(m, null, res.room.code))
        );
        setChatMessages(pendingHistory);
        // Request the room key securely via ephemeral ECDH P-256 handshake
        await requestRoomKeyViaEcdh();
      }
      return res;
    },
    [activateRoomKey, decryptMessageObject, requestRoomKeyViaEcdh]
  );

  const rejoinIfSaved = useCallback(
    async (roomCode) => {
      const saved = loadSavedSession();
      if (!saved || saved.roomCode !== roomCode || !saved.participantToken) {
        return null;
      }
      try {
        const res = await emitWithAck(SOCKET_EVENTS.ROOM_REJOIN, {
          roomCode,
          participantToken: saved.participantToken,
        });
        setRoom(res.room);
        setParticipant(res.participant);
        setIceServers(res.iceServers || []);
        setPlaybackState(res.room.playback || null);

        const existingKey =
          (typeof window !== 'undefined' ? extractKeyFromHash(window.location.hash) : null) ||
          loadRoomKey(res.room.code);

        if (existingKey) {
          await activateRoomKey(res.room.code, existingKey);
          const decryptedHistory = await Promise.all(
            (res.room.chatHistory || []).map((m) =>
              decryptMessageObject(m, cryptoKeyRef.current, res.room.code)
            )
          );
          setChatMessages(decryptedHistory);
        } else {
          const pendingHistory = await Promise.all(
            (res.room.chatHistory || []).map((m) => decryptMessageObject(m, null, res.room.code))
          );
          setChatMessages(pendingHistory);
          await requestRoomKeyViaEcdh();
        }
        return res;
      } catch {
        clearSavedSession();
        return null;
      }
    },
    [activateRoomKey, decryptMessageObject, requestRoomKeyViaEcdh]
  );

  const leaveRoom = useCallback(async () => {
    resetE2eeState(roomRef.current?.code);
    clearSavedSession();
    try {
      await emitWithAck(SOCKET_EVENTS.ROOM_LEAVE, {});
    } catch {
      // Ignore if already disconnected
    }
    setRoom(null);
    setParticipant(null);
    setIceServers([]);
    setChatMessages([]);
    setPlaybackState(null);
  }, [resetE2eeState]);

  const closeRoom = useCallback(async () => {
    resetE2eeState(roomRef.current?.code);
    clearSavedSession();
    await emitWithAck(SOCKET_EVENTS.ROOM_CLOSE, {});
    setRoom(null);
    setParticipant(null);
    setIceServers([]);
    setChatMessages([]);
    setPlaybackState(null);
  }, [resetE2eeState]);

  const kickGuest = useCallback(async (targetParticipantId = null) => {
    await emitWithAck(SOCKET_EVENTS.ROOM_KICK, { targetParticipantId });
  }, []);

  const updateSettings = useCallback(async (settings) => {
    await emitWithAck(SOCKET_EVENTS.ROOM_SETTINGS_UPDATE, settings);
  }, []);

  const sendChatMessage = useCallback(async (text) => {
    const roomCode = roomRef.current?.code;
    const key = cryptoKeyRef.current;
    if (!isWebCryptoAvailable()) {
      throw new Error('End-to-end encrypted chat requires a secure HTTPS connection.');
    }
    if (!key || !roomCode) {
      throw new Error('Waiting for room encryption key before sending messages.');
    }
    const encryptedEnvelope = await encryptChatText(text, key, roomCode);
    return emitWithAck(SOCKET_EVENTS.CHAT_SEND, { text: encryptedEnvelope });
  }, []);

  const markChatSeen = useCallback(
    (lastSeenTimestamp) => {
      if (!participant || !lastSeenTimestamp) return;
      getSocket().emit(SOCKET_EVENTS.CHAT_SEEN, {
        seenById: participant.id,
        seenByName: participant.displayName,
        lastSeenTimestamp,
      });
    },
    [participant]
  );

  const clearError = useCallback(() => setRoomError(null), []);
  const clearEndNotices = useCallback(() => {
    setRoomClosedReason(null);
    setKickedReason(null);
  }, []);

  const contextValue = useMemo(
    () => ({
      socket: getSocket(),
      socketConnected,
      room,
      participant,
      iceServers,
      chatMessages,
      chatSeenByPeer,
      roomKeyBase64,
      roomKeyFingerprint,
      e2eeReady,
      playbackState,
      roomError,
      roomClosedReason,
      kickedReason,
      createRoom,
      joinRoom,
      rejoinIfSaved,
      leaveRoom,
      closeRoom,
      kickGuest,
      updateSettings,
      sendChatMessage,
      markChatSeen,
      clearError,
      clearEndNotices,
    }),
    [
      socketConnected,
      room,
      participant,
      iceServers,
      chatMessages,
      chatSeenByPeer,
      roomKeyBase64,
      roomKeyFingerprint,
      e2eeReady,
      playbackState,
      roomError,
      roomClosedReason,
      kickedReason,
      createRoom,
      joinRoom,
      rejoinIfSaved,
      leaveRoom,
      closeRoom,
      kickGuest,
      updateSettings,
      sendChatMessage,
      markChatSeen,
      clearError,
      clearEndNotices,
    ]
  );

  return (
    <WatchPartyContext.Provider value={contextValue}>
      {children}
    </WatchPartyContext.Provider>
  );
}

export function useWatchParty() {
  const ctx = useContext(WatchPartyContext);
  if (!ctx) {
    throw new Error('useWatchParty must be used within a WatchPartyProvider');
  }
  return ctx;
}
