import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { SOCKET_EVENTS } from '@shared/events';
import { connectSocket, emitWithAck, getSocket } from '../services/socket';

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
  const [playbackState, setPlaybackState] = useState(null);
  const [roomError, setRoomError] = useState(null);
  const [roomClosedReason, setRoomClosedReason] = useState(null);
  const [kickedReason, setKickedReason] = useState(null);

  const roomRef = useRef(room);
  roomRef.current = room;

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
              setChatMessages(res.room.chatHistory || []);
              setPlaybackState(res.room.playback || null);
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

    const handleChatReceive = (message) => {
      setChatMessages((prev) => {
        if (prev.some((m) => m.id === message.id)) return prev;
        return [...prev, message];
      });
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
      clearSavedSession();
      setRoomClosedReason(reason || 'This watch room has been closed.');
      setRoom(null);
      setParticipant(null);
    };

    const handleRoomKicked = ({ reason }) => {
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
      socket.off(SOCKET_EVENTS.PLAYBACK_STATE, handlePlaybackState);
      socket.off(SOCKET_EVENTS.PLAYBACK_SYNC, handlePlaybackState);
      socket.off(SOCKET_EVENTS.ROOM_CLOSED, handleRoomClosed);
      socket.off(SOCKET_EVENTS.ROOM_KICKED, handleRoomKicked);
      socket.off(SOCKET_EVENTS.ROOM_ERROR, handleRoomError);
    };
  }, []);

  const createRoom = useCallback(async (displayName, maxParticipants) => {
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
    setRoom(res.room);
    setParticipant(res.participant);
    setIceServers(res.iceServers || []);
    setChatMessages(res.room.chatHistory || []);
    setChatSeenByPeer({});
    setPlaybackState(res.room.playback || null);
    return res;
  }, []);

  const joinRoom = useCallback(async (roomCode, displayName) => {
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
    setChatMessages(res.room.chatHistory || []);
    setChatSeenByPeer({});
    setPlaybackState(res.room.playback || null);
    return res;
  }, []);

  const rejoinIfSaved = useCallback(async (roomCode) => {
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
      setChatMessages(res.room.chatHistory || []);
      setPlaybackState(res.room.playback || null);
      return res;
    } catch {
      clearSavedSession();
      return null;
    }
  }, []);

  const leaveRoom = useCallback(async () => {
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
  }, []);

  const closeRoom = useCallback(async () => {
    clearSavedSession();
    await emitWithAck(SOCKET_EVENTS.ROOM_CLOSE, {});
    setRoom(null);
    setParticipant(null);
    setIceServers([]);
    setChatMessages([]);
    setPlaybackState(null);
  }, []);

  const kickGuest = useCallback(async (targetParticipantId = null) => {
    await emitWithAck(SOCKET_EVENTS.ROOM_KICK, { targetParticipantId });
  }, []);

  const updateSettings = useCallback(async (settings) => {
    await emitWithAck(SOCKET_EVENTS.ROOM_SETTINGS_UPDATE, settings);
  }, []);

  const sendChatMessage = useCallback(async (text) => {
    return emitWithAck(SOCKET_EVENTS.CHAT_SEND, { text });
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

  return (
    <WatchPartyContext.Provider
      value={{
        socket: getSocket(),
        socketConnected,
        room,
        participant,
        iceServers,
        chatMessages,
        chatSeenByPeer,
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
      }}
    >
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
