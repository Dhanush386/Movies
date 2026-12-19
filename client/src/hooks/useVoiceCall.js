import { useCallback, useEffect, useRef, useState } from 'react';
import { SOCKET_EVENTS } from '@shared/events';
import {
  attachEncodedStreamsTransform,
  createVoiceE2eeWorker,
  deriveVoiceFrameKey,
  getVoiceE2eeCapabilities,
} from '../utils/voiceE2ee';

export function useVoiceCall({
  socket,
  participantId,
  iceServers,
  onlinePeers = [],
  roomKeyBase64 = null,
  roomCode = '',
}) {
  const [inCall, setInCall] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('idle'); // idle | connecting | connected | error
  const [voiceError, setVoiceError] = useState('');
  const [remoteVoiceStreams, setRemoteVoiceStreams] = useState([]); // [{ peerId, stream }]
  const [voiceE2eeMode, setVoiceE2eeMode] = useState('dtls-srtp'); // 'aes-256-gcm' | 'dtls-srtp'

  const peersRef = useRef(new Map()); // peerId -> { pc, pendingIce, makingOffer, ignoreOffer }
  const localStreamRef = useRef(null);
  const inCallRef = useRef(false);
  inCallRef.current = inCall;
  const voiceKeyRef = useRef(null);
  const roomKeyBase64Ref = useRef(roomKeyBase64);
  roomKeyBase64Ref.current = roomKeyBase64;
  const roomCodeRef = useRef(roomCode);
  roomCodeRef.current = roomCode;
  const workerRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    const caps = getVoiceE2eeCapabilities();
    if (!roomKeyBase64 || !caps.supported) {
      voiceKeyRef.current = null;
      setVoiceE2eeMode('dtls-srtp');
      return undefined;
    }

    deriveVoiceFrameKey(roomKeyBase64, roomCode)
      .then((derived) => {
        if (cancelled) return;
        voiceKeyRef.current = derived;
        setVoiceE2eeMode(derived ? 'aes-256-gcm' : 'dtls-srtp');
      })
      .catch(() => {
        if (cancelled) return;
        voiceKeyRef.current = null;
        setVoiceE2eeMode('dtls-srtp');
      });

    return () => {
      cancelled = true;
    };
  }, [roomKeyBase64, roomCode]);

  const attachVoiceTransform = useCallback((member, operation) => {
    if (!member || !roomKeyBase64Ref.current) return;
    const caps = getVoiceE2eeCapabilities();
    if (!caps.supported) return;

    if (caps.mode === 'script-transform') {
      if (!workerRef.current) {
        workerRef.current = createVoiceE2eeWorker();
      }
      if (workerRef.current && !member._cinesyncScriptTransformSet) {
        try {
          member.transform = new window.RTCRtpScriptTransform(workerRef.current, {
            operation,
            roomKeyBase64: roomKeyBase64Ref.current,
            roomCode: roomCodeRef.current,
          });
          member._cinesyncScriptTransformSet = true;
          setVoiceE2eeMode('aes-256-gcm');
        } catch {
          // Keep standard DTLS-SRTP
        }
      }
    } else if (caps.mode === 'encoded-streams') {
      const ok = attachEncodedStreamsTransform(member, operation, voiceKeyRef);
      if (ok && voiceKeyRef.current) {
        setVoiceE2eeMode('aes-256-gcm');
      }
    }
  }, []);

  const peerInVoice = onlinePeers.some((p) => p.voiceActive);

  const removeRemoteStream = useCallback((peerId) => {
    setRemoteVoiceStreams((prev) => prev.filter((item) => item.peerId !== peerId));
  }, []);

  const closeVoicePeer = useCallback(
    (peerId) => {
      const entry = peersRef.current.get(peerId);
      if (entry) {
        try {
          entry.pc.onicecandidate = null;
          entry.pc.ontrack = null;
          entry.pc.onconnectionstatechange = null;
          entry.pc.onnegotiationneeded = null;
          entry.pc.close();
        } catch {
          // Ignore
        }
        peersRef.current.delete(peerId);
      }
      removeRemoteStream(peerId);
    },
    [removeRemoteStream]
  );

  const syncAggregateVoiceStatus = useCallback(() => {
    if (!inCallRef.current) {
      setVoiceStatus('idle');
      return;
    }
    const states = Array.from(peersRef.current.values()).map(
      (e) => e.pc.connectionState
    );
    if (states.includes('connected')) {
      setVoiceStatus('connected');
    } else if (states.some((s) => s === 'connecting' || s === 'new')) {
      setVoiceStatus('connecting');
    } else if (states.length > 0 && states.every((s) => s === 'failed')) {
      setVoiceStatus('error');
    } else {
      setVoiceStatus('connected');
    }
  }, []);

  const cleanupVoice = useCallback(
    (notifyServer = true) => {
      for (const peerId of Array.from(peersRef.current.keys())) {
        closeVoicePeer(peerId);
      }

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // Ignore
          }
        });
        localStreamRef.current = null;
      }

      setRemoteVoiceStreams([]);
      setInCall(false);
      setMuted(false);
      setVoiceStatus('idle');

      if (notifyServer && socket) {
        socket.emit(SOCKET_EVENTS.VOICE_CALL_STATE, { active: false, muted: false });
      }
    },
    [closeVoicePeer, socket]
  );

  const createVoicePeer = useCallback(
    (peerId) => {
      const existing = peersRef.current.get(peerId);
      if (existing && existing.pc.signalingState !== 'closed') {
        return existing;
      }

      const caps = getVoiceE2eeCapabilities();
      const rtcConfig = {
        iceServers:
          iceServers && iceServers.length > 0
            ? iceServers
            : [{ urls: 'stun:stun.l.google.com:19302' }],
      };
      if (caps.supported && caps.mode === 'encoded-streams' && roomKeyBase64Ref.current) {
        rtcConfig.encodedInsertableStreams = true;
      }
      const pc = new RTCPeerConnection(rtcConfig);

      const entry = {
        pc,
        pendingIce: [],
        makingOffer: false,
        ignoreOffer: false,
      };
      peersRef.current.set(peerId, entry);

      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((track) => {
          const sender = pc.addTrack(track, localStreamRef.current);
          attachVoiceTransform(sender, 'encrypt');
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit(SOCKET_EVENTS.VOICE_ICE_CANDIDATE, {
            targetParticipantId: peerId,
            candidate: event.candidate.toJSON
              ? event.candidate.toJSON()
              : event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        if (event.receiver) {
          attachVoiceTransform(event.receiver, 'decrypt');
        }
        const stream = event.streams?.[0] || new MediaStream([event.track]);
        setRemoteVoiceStreams((prev) => {
          const filtered = prev.filter((item) => item.peerId !== peerId);
          return [...filtered, { peerId, stream }];
        });
        setVoiceStatus('connected');
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          setVoiceError('');
        } else if (pc.connectionState === 'failed') {
          setVoiceError('Voice connection dropped with a participant.');
        }
        syncAggregateVoiceStatus();
      };

      pc.onnegotiationneeded = async () => {
        if (!inCallRef.current || !socket) return;
        try {
          entry.makingOffer = true;
          await pc.setLocalDescription();
          socket.emit(SOCKET_EVENTS.VOICE_OFFER, {
            targetParticipantId: peerId,
            description: {
              type: pc.localDescription.type,
              sdp: pc.localDescription.sdp,
            },
          });
        } catch {
          // Ignore negotiation race
        } finally {
          entry.makingOffer = false;
        }
      };

      return entry;
    },
    [attachVoiceTransform, iceServers, socket, syncAggregateVoiceStatus]
  );

  const sendOfferToPeer = useCallback(
    async (peerId) => {
      if (!inCallRef.current || !socket || !localStreamRef.current) return;
      const entry = createVoicePeer(peerId);
      try {
        entry.makingOffer = true;
        const offer = await entry.pc.createOffer();
        await entry.pc.setLocalDescription(offer);
        socket.emit(SOCKET_EVENTS.VOICE_OFFER, {
          targetParticipantId: peerId,
          description: {
            type: entry.pc.localDescription.type,
            sdp: entry.pc.localDescription.sdp,
          },
        });
      } catch {
        // Ignore
      } finally {
        entry.makingOffer = false;
      }
    },
    [createVoicePeer, socket]
  );

  const startVoiceCall = useCallback(async () => {
    setVoiceError('');

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVoiceError(
        'Microphone access requires HTTPS (or localhost) and a modern browser.'
      );
      setVoiceStatus('error');
      return;
    }

    try {
      setVoiceStatus('connecting');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      localStreamRef.current = stream;
      setInCall(true);
      inCallRef.current = true;
      setMuted(false);

      if (socket) {
        socket.emit(SOCKET_EVENTS.VOICE_CALL_STATE, { active: true, muted: false });
      }

      // Connect to peers already active in voice (or all online peers ready to listen)
      const voicePeers = onlinePeers.filter((p) => p.voiceActive);
      for (const peer of voicePeers) {
        await sendOfferToPeer(peer.id);
      }

      if (voicePeers.length === 0) {
        setVoiceStatus('connected');
      }
    } catch (err) {
      cleanupVoice(false);
      setVoiceStatus('error');
      if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
        setVoiceError(
          'Microphone permission was denied. Enable mic access in your browser site settings and try again.'
        );
      } else if (err?.name === 'NotFoundError') {
        setVoiceError('No microphone device was found on your device.');
      } else {
        setVoiceError(err?.message || 'Could not start voice call.');
      }
    }
  }, [cleanupVoice, onlinePeers, sendOfferToPeer, socket]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const nextMuted = !muted;
    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !nextMuted;
    });
    setMuted(nextMuted);
    if (socket) {
      socket.emit(SOCKET_EVENTS.VOICE_MUTE_STATE, { muted: nextMuted });
    }
  }, [muted, socket]);

  const endVoiceCall = useCallback(() => {
    cleanupVoice(true);
  }, [cleanupVoice]);

  // Clean up voice peer connections when participants leave the room
  useEffect(() => {
    const onlineIds = new Set(onlinePeers.map((p) => p.id));
    for (const peerId of Array.from(peersRef.current.keys())) {
      if (!onlineIds.has(peerId)) {
        closeVoicePeer(peerId);
      }
    }
  }, [closeVoicePeer, onlinePeers]);

  useEffect(() => {
    if (!socket) return undefined;

    const flushIce = async (entry) => {
      while (entry.pendingIce.length > 0) {
        const candidate = entry.pendingIce.shift();
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore
        }
      }
    };

    const handleVoiceOffer = async ({ description, fromParticipantId }) => {
      const peerId = fromParticipantId || 'peer';
      try {
        const entry = createVoicePeer(peerId);
        const isPolite = Boolean(participantId && participantId < peerId);
        const offerCollision =
          entry.makingOffer || entry.pc.signalingState !== 'stable';
        entry.ignoreOffer = !isPolite && offerCollision;
        if (entry.ignoreOffer) return;

        await entry.pc.setRemoteDescription(new RTCSessionDescription(description));
        await flushIce(entry);

        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);
        socket.emit(SOCKET_EVENTS.VOICE_ANSWER, {
          targetParticipantId: peerId,
          description: {
            type: entry.pc.localDescription.type,
            sdp: entry.pc.localDescription.sdp,
          },
        });
      } catch (err) {
        setVoiceError(err?.message || 'Failed to connect voice call.');
      }
    };

    const handleVoiceAnswer = async ({ description, fromParticipantId }) => {
      const peerId = fromParticipantId || 'peer';
      const entry =
        peersRef.current.get(peerId) || Array.from(peersRef.current.values())[0];
      if (!entry) return;
      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(description));
        await flushIce(entry);
      } catch {
        // Ignore
      }
    };

    const handleVoiceIce = async ({ candidate, fromParticipantId }) => {
      if (!candidate) return;
      const peerId = fromParticipantId || 'peer';
      const entry =
        peersRef.current.get(peerId) || Array.from(peersRef.current.values())[0];
      if (!entry) return;

      if (entry.pc.remoteDescription) {
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore
        }
      } else {
        entry.pendingIce.push(candidate);
      }
    };

    const handlePeerCallState = ({ participantId: peerId, active }) => {
      if (!peerId || peerId === participantId) return;
      if (!active) {
        closeVoicePeer(peerId);
      } else if (inCallRef.current) {
        sendOfferToPeer(peerId);
      }
    };

    socket.on(SOCKET_EVENTS.VOICE_OFFER, handleVoiceOffer);
    socket.on(SOCKET_EVENTS.VOICE_ANSWER, handleVoiceAnswer);
    socket.on(SOCKET_EVENTS.VOICE_ICE_CANDIDATE, handleVoiceIce);
    socket.on(SOCKET_EVENTS.VOICE_CALL_STATE, handlePeerCallState);

    return () => {
      socket.off(SOCKET_EVENTS.VOICE_OFFER, handleVoiceOffer);
      socket.off(SOCKET_EVENTS.VOICE_ANSWER, handleVoiceAnswer);
      socket.off(SOCKET_EVENTS.VOICE_ICE_CANDIDATE, handleVoiceIce);
      socket.off(SOCKET_EVENTS.VOICE_CALL_STATE, handlePeerCallState);
    };
  }, [
    closeVoicePeer,
    createVoicePeer,
    participantId,
    sendOfferToPeer,
    socket,
  ]);

  useEffect(() => {
    return () => {
      cleanupVoice(false);
      if (workerRef.current) {
        try {
          workerRef.current.terminate();
        } catch {
          // Ignore
        }
        workerRef.current = null;
      }
    };
  }, [cleanupVoice]);

  return {
    inCall,
    muted,
    voiceStatus,
    voiceError,
    peerInVoice,
    remoteVoiceStreams,
    voiceE2eeMode,
    startVoiceCall,
    toggleMute,
    endVoiceCall,
  };
}
