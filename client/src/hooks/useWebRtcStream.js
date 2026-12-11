import { useCallback, useEffect, useRef, useState } from 'react';
import { ROLES, SOCKET_EVENTS, STREAM_STATUS } from '@shared/events';

const QUALITY_BITRATE_MAP = {
  auto: null,
  saver: 1_200_000,    // ~1.2 Mbps (~540 MB/hr, ideal for mobile data & free TURN)
  balanced: 2_500_000, // ~2.5 Mbps (~1.1 GB/hr, crisp 720p/1080p)
  high: 4_500_000,     // ~4.5 Mbps (~2.0 GB/hr)
};

async function applyVideoBitrateCap(pc, qualityKey) {
  if (!pc) return;
  const maxBitrate = QUALITY_BITRATE_MAP[qualityKey] ?? null;
  const videoSenders = pc
    .getSenders()
    .filter((sender) => sender.track && sender.track.kind === 'video');

  for (const sender of videoSenders) {
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      if (maxBitrate) {
        params.encodings[0].maxBitrate = maxBitrate;
      } else {
        delete params.encodings[0].maxBitrate;
      }
      await sender.setParameters(params);
    } catch {
      // Ignore browsers that restrict dynamic setParameters
    }
  }
}

export function useWebRtcStream({
  socket,
  roomCode,
  role,
  iceServers,
  hasPeerOnline,
  localMovieReady,
  movieTitle,
  movieDuration,
  streamQuality = 'balanced',
  getCaptureStream,
  guestVideoRef,
}) {
  const [streamStatus, setStreamStatus] = useState(
    role === ROLES.HOST ? STREAM_STATUS.IDLE : STREAM_STATUS.WAITING_FOR_HOST
  );
  const [streamError, setStreamError] = useState('');
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [remoteHasAudio, setRemoteHasAudio] = useState(false);

  const pcRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const pendingIceRef = useRef([]);
  const reconnectTimerRef = useRef(null);
  const makingOfferRef = useRef(false);

  const reportStreamState = useCallback(
    (status, extra = {}) => {
      setStreamStatus(status);
      if (socket && roomCode) {
        socket.emit(SOCKET_EVENTS.WEBRTC_STREAM_STATE, {
          status,
          ...extra,
        });
      }
    },
    [roomCode, socket]
  );

  const closePeerConnection = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    pendingIceRef.current = [];
    if (pcRef.current) {
      try {
        pcRef.current.onicecandidate = null;
        pcRef.current.ontrack = null;
        pcRef.current.oniceconnectionstatechange = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
      } catch {
        // Ignore cleanup errors
      }
      pcRef.current = null;
    }
  }, []);

  const createPeerConnection = useCallback(() => {
    closePeerConnection();

    const config = {
      iceServers:
        iceServers && iceServers.length > 0
          ? iceServers
          : [{ urls: 'stun:stun.l.google.com:19302' }],
      iceCandidatePoolSize: 4,
    };

    const pc = new RTCPeerConnection(config);
    pcRef.current = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate && socket) {
        socket.emit(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE, {
          candidate: event.candidate.toJSON
            ? event.candidate.toJSON()
            : event.candidate,
        });
      }
    };

    pc.ontrack = (event) => {
      let stream = event.streams && event.streams[0];
      if (!stream) {
        if (!remoteStreamRef.current) {
          remoteStreamRef.current = new MediaStream();
        }
        stream = remoteStreamRef.current;
        if (!stream.getTracks().some((t) => t.id === event.track.id)) {
          stream.addTrack(event.track);
        }
      } else {
        remoteStreamRef.current = stream;
      }

      if (event.track.kind === 'audio') {
        setRemoteHasAudio(true);
      }

      if (guestVideoRef.current) {
        guestVideoRef.current.srcObject = stream;
      }
      setHasRemoteStream(true);
      setStreamError('');
      reportStreamState(STREAM_STATUS.STREAMING);
    };

    const handleStateChange = () => {
      const state = pc.connectionState || pc.iceConnectionState;
      if (state === 'connected' || state === 'completed') {
        if (reconnectTimerRef.current) {
          clearTimeout(reconnectTimerRef.current);
          reconnectTimerRef.current = null;
        }
        setStreamError('');
        reportStreamState(STREAM_STATUS.STREAMING);
      } else if (state === 'disconnected') {
        reportStreamState(STREAM_STATUS.RECONNECTING);
        if (role === ROLES.HOST && !reconnectTimerRef.current) {
          reconnectTimerRef.current = setTimeout(() => {
            if (pcRef.current === pc && pc.iceConnectionState === 'disconnected') {
              startHostOffer({ iceRestart: true });
            }
          }, 3500);
        }
      } else if (state === 'failed') {
        setStreamError(
          'Peer-to-peer connection failed. A TURN relay server may be required for strict mobile networks.'
        );
        reportStreamState(STREAM_STATUS.FAILED);
      }
    };

    pc.oniceconnectionstatechange = handleStateChange;
    pc.onconnectionstatechange = handleStateChange;

    return pc;
  }, [closePeerConnection, guestVideoRef, iceServers, reportStreamState, role, socket]);

  const startHostOffer = useCallback(
    async ({ iceRestart = false } = {}) => {
      if (role !== ROLES.HOST || !localMovieReady || !hasPeerOnline) return;
      if (makingOfferRef.current) return;

      makingOfferRef.current = true;
      setStreamError('');
      reportStreamState(STREAM_STATUS.CONNECTING, {
        movieTitle,
        movieDuration,
        movieReady: true,
      });

      try {
        const stream = getCaptureStream();
        if (!stream) {
          throw new Error('Movie stream tracks are not ready yet.');
        }

        let pc = pcRef.current;
        if (!pc || pc.signalingState === 'closed' || !iceRestart) {
          pc = createPeerConnection();
          stream.getTracks().forEach((track) => {
            pc.addTrack(track, stream);
          });
        }

        await applyVideoBitrateCap(pc, streamQuality);

        const offer = await pc.createOffer({
          iceRestart,
          offerToReceiveAudio: false,
          offerToReceiveVideo: false,
        });
        await pc.setLocalDescription(offer);

        socket.emit(SOCKET_EVENTS.WEBRTC_OFFER, {
          description: {
            type: pc.localDescription.type,
            sdp: pc.localDescription.sdp,
          },
        });
      } catch (err) {
        setStreamError(err.message || 'Failed to start WebRTC movie stream.');
        reportStreamState(STREAM_STATUS.FAILED);
      } finally {
        makingOfferRef.current = false;
      }
    },
    [
      createPeerConnection,
      getCaptureStream,
      hasPeerOnline,
      localMovieReady,
      movieDuration,
      movieTitle,
      reportStreamState,
      role,
      socket,
      streamQuality,
    ]
  );

  // Dynamically update video bitrate cap when host changes Stream Quality
  useEffect(() => {
    if (role === ROLES.HOST && pcRef.current) {
      applyVideoBitrateCap(pcRef.current, streamQuality);
    }
  }, [role, streamQuality]);

  const requestStreamFromHost = useCallback(() => {
    if (role !== ROLES.GUEST || !socket) return;
    setStreamError('');
    setStreamStatus(STREAM_STATUS.CONNECTING);
    socket.emit(SOCKET_EVENTS.WEBRTC_REQUEST_OFFER, {});
  }, [role, socket]);

  // Notify room when host loads a movie
  useEffect(() => {
    if (role !== ROLES.HOST || !socket || !roomCode) return;
    if (localMovieReady) {
      socket.emit(SOCKET_EVENTS.WEBRTC_STREAM_STATE, {
        status: hasPeerOnline
          ? STREAM_STATUS.CONNECTING
          : STREAM_STATUS.WAITING_FOR_GUEST,
        movieTitle,
        movieDuration,
        movieReady: true,
      });
    }
  }, [hasPeerOnline, localMovieReady, movieDuration, movieTitle, role, roomCode, socket]);

  // Automatically start WebRTC offer from host when both movie and guest are ready
  useEffect(() => {
    if (role === ROLES.HOST && localMovieReady && hasPeerOnline) {
      startHostOffer();
    } else if (role === ROLES.HOST && !hasPeerOnline) {
      closePeerConnection();
      setStreamStatus(
        localMovieReady ? STREAM_STATUS.WAITING_FOR_GUEST : STREAM_STATUS.IDLE
      );
    }
  }, [closePeerConnection, hasPeerOnline, localMovieReady, role, startHostOffer]);

  // Signaling listeners
  useEffect(() => {
    if (!socket) return undefined;

    const flushIce = async (pc) => {
      while (pendingIceRef.current.length > 0) {
        const candidate = pendingIceRef.current.shift();
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidates
        }
      }
    };

    const handleOffer = async ({ description }) => {
      if (role !== ROLES.GUEST) return;
      setStreamError('');
      reportStreamState(STREAM_STATUS.CONNECTING);

      try {
        const pc = createPeerConnection();
        await pc.setRemoteDescription(new RTCSessionDescription(description));
        await flushIce(pc);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);

        socket.emit(SOCKET_EVENTS.WEBRTC_ANSWER, {
          description: {
            type: pc.localDescription.type,
            sdp: pc.localDescription.sdp,
          },
        });
      } catch (err) {
        setStreamError(err.message || 'Failed to accept movie stream.');
        reportStreamState(STREAM_STATUS.FAILED);
      }
    };

    const handleAnswer = async ({ description }) => {
      if (role !== ROLES.HOST || !pcRef.current) return;
      try {
        await pcRef.current.setRemoteDescription(new RTCSessionDescription(description));
        await flushIce(pcRef.current);
      } catch (err) {
        setStreamError(err.message || 'Failed to finalize stream handshake.');
      }
    };

    const handleIceCandidate = async ({ candidate }) => {
      if (!candidate) return;
      const pc = pcRef.current;
      if (pc && pc.remoteDescription) {
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore invalid candidate
        }
      } else {
        pendingIceRef.current.push(candidate);
      }
    };

    const handleRequestOffer = () => {
      if (role === ROLES.HOST && localMovieReady && hasPeerOnline) {
        startHostOffer({ iceRestart: Boolean(pcRef.current) });
      }
    };

    socket.on(SOCKET_EVENTS.WEBRTC_OFFER, handleOffer);
    socket.on(SOCKET_EVENTS.WEBRTC_ANSWER, handleAnswer);
    socket.on(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE, handleIceCandidate);
    socket.on(SOCKET_EVENTS.WEBRTC_REQUEST_OFFER, handleRequestOffer);

    return () => {
      socket.off(SOCKET_EVENTS.WEBRTC_OFFER, handleOffer);
      socket.off(SOCKET_EVENTS.WEBRTC_ANSWER, handleAnswer);
      socket.off(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE, handleIceCandidate);
      socket.off(SOCKET_EVENTS.WEBRTC_REQUEST_OFFER, handleRequestOffer);
    };
  }, [
    createPeerConnection,
    hasPeerOnline,
    localMovieReady,
    reportStreamState,
    role,
    socket,
    startHostOffer,
  ]);

  useEffect(() => {
    return () => {
      closePeerConnection();
    };
  }, [closePeerConnection]);

  return {
    streamStatus,
    streamError,
    hasRemoteStream,
    remoteHasAudio,
    retryStream: role === ROLES.HOST ? () => startHostOffer({ iceRestart: true }) : requestStreamFromHost,
  };
}
