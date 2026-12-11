import { useCallback, useEffect, useRef, useState } from 'react';
import { ROLES, SOCKET_EVENTS } from '@shared/events';

export function useVoiceCall({ socket, role, iceServers, hasPeerOnline }) {
  const [inCall, setInCall] = useState(false);
  const [muted, setMuted] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('idle'); // idle | connecting | connected | error
  const [voiceError, setVoiceError] = useState('');
  const [peerInVoice, setPeerInVoice] = useState(false);

  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const pendingIceRef = useRef([]);
  const makingOfferRef = useRef(false);
  const ignoreOfferRef = useRef(false);
  const inCallRef = useRef(false);
  inCallRef.current = inCall;

  const isPolite = role === ROLES.GUEST;

  const cleanupVoice = useCallback(
    (notifyServer = true) => {
      pendingIceRef.current = [];
      if (pcRef.current) {
        try {
          pcRef.current.onicecandidate = null;
          pcRef.current.ontrack = null;
          pcRef.current.onconnectionstatechange = null;
          pcRef.current.onnegotiationneeded = null;
          pcRef.current.close();
        } catch {
          // Ignore
        }
        pcRef.current = null;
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

      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = null;
      }

      setInCall(false);
      setMuted(false);
      setVoiceStatus('idle');

      if (notifyServer && socket) {
        socket.emit(SOCKET_EVENTS.VOICE_CALL_STATE, { active: false, muted: false });
      }
    },
    [socket]
  );

  const createVoicePeerConnection = useCallback(() => {
    if (pcRef.current && pcRef.current.signalingState !== 'closed') {
      return pcRef.current;
    }

    const pc = new RTCPeerConnection({
      iceServers:
        iceServers && iceServers.length > 0
          ? iceServers
          : [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pcRef.current = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit(SOCKET_EVENTS.VOICE_ICE_CANDIDATE, {
          candidate: event.candidate.toJSON
            ? event.candidate.toJSON()
            : event.candidate,
        });
      }
    };

    pc.ontrack = (event) => {
      const stream = event.streams?.[0] || new MediaStream([event.track]);
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = stream;
        remoteAudioRef.current.play().catch(() => {});
      }
      setVoiceStatus('connected');
    };

    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === 'connected') {
        setVoiceStatus('connected');
        setVoiceError('');
      } else if (state === 'disconnected') {
        setVoiceStatus('connecting');
      } else if (state === 'failed') {
        setVoiceStatus('error');
        setVoiceError('Voice connection dropped. Try rejoining the call.');
      }
    };

    pc.onnegotiationneeded = async () => {
      if (!inCallRef.current || !socket) return;
      try {
        makingOfferRef.current = true;
        await pc.setLocalDescription();
        socket.emit(SOCKET_EVENTS.VOICE_OFFER, {
          description: {
            type: pc.localDescription.type,
            sdp: pc.localDescription.sdp,
          },
        });
      } catch {
        // Ignore negotiation race
      } finally {
        makingOfferRef.current = false;
      }
    };

    return pc;
  }, [iceServers, socket]);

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
      setMuted(false);

      // Unlock remote audio element inside user gesture (critical for iOS Safari)
      if (remoteAudioRef.current) {
        remoteAudioRef.current.play().catch(() => {});
      }

      const pc = createVoicePeerConnection();
      stream.getAudioTracks().forEach((track) => {
        pc.addTrack(track, stream);
      });

      if (socket) {
        socket.emit(SOCKET_EVENTS.VOICE_CALL_STATE, { active: true, muted: false });
      }

      if (hasPeerOnline && socket) {
        makingOfferRef.current = true;
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          socket.emit(SOCKET_EVENTS.VOICE_OFFER, {
            description: {
              type: pc.localDescription.type,
              sdp: pc.localDescription.sdp,
            },
          });
        } finally {
          makingOfferRef.current = false;
        }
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
  }, [cleanupVoice, createVoicePeerConnection, hasPeerOnline, socket]);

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

  useEffect(() => {
    if (!socket) return undefined;

    const flushIce = async (pc) => {
      while (pendingIceRef.current.length > 0) {
        const candidate = pendingIceRef.current.shift();
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore
        }
      }
    };

    const handleVoiceOffer = async ({ description }) => {
      try {
        const pc = createVoicePeerConnection();
        const offerCollision =
          makingOfferRef.current || pc.signalingState !== 'stable';
        ignoreOfferRef.current = !isPolite && offerCollision;
        if (ignoreOfferRef.current) return;

        await pc.setRemoteDescription(new RTCSessionDescription(description));
        await flushIce(pc);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        socket.emit(SOCKET_EVENTS.VOICE_ANSWER, {
          description: {
            type: pc.localDescription.type,
            sdp: pc.localDescription.sdp,
          },
        });
      } catch (err) {
        setVoiceError(err?.message || 'Failed to connect voice call.');
      }
    };

    const handleVoiceAnswer = async ({ description }) => {
      if (!pcRef.current) return;
      try {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(description));
        await flushIce(pcRef.current);
      } catch {
        // Ignore
      }
    };

    const handleVoiceIce = async ({ candidate }) => {
      if (!candidate) return;
      const pc = pcRef.current;
      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore unless ignoring offer
        }
      } else {
        pendingIceRef.current.push(candidate);
      }
    };

    const handlePeerCallState = ({ active }) => {
      setPeerInVoice(Boolean(active));
      // If peer joined voice after us, re-send an offer so they get our audio track
      if (active && inCallRef.current && pcRef.current && localStreamRef.current) {
        pcRef.current
          .createOffer()
          .then((offer) => pcRef.current.setLocalDescription(offer))
          .then(() => {
            socket.emit(SOCKET_EVENTS.VOICE_OFFER, {
              description: {
                type: pcRef.current.localDescription.type,
                sdp: pcRef.current.localDescription.sdp,
              },
            });
          })
          .catch(() => {});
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
  }, [createVoicePeerConnection, isPolite, socket]);

  useEffect(() => {
    return () => {
      cleanupVoice(false);
    };
  }, [cleanupVoice]);

  return {
    inCall,
    muted,
    voiceStatus,
    voiceError,
    peerInVoice,
    remoteAudioRef,
    startVoiceCall,
    toggleMute,
    endVoiceCall,
  };
}
