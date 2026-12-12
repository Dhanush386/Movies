import { useCallback, useEffect, useRef, useState } from 'react';
import { ROLES, SOCKET_EVENTS, STREAM_STATUS } from '@shared/events';

const QUALITY_BITRATE_MAP = {
  auto: null,
  saver: 1_200_000,    // ~1.2 Mbps (~540 MB/hr, mobile data saver)
  balanced: 2_500_000, // ~2.5 Mbps (~1.1 GB/hr)
  hd: 5_500_000,       // ~5.5 Mbps (crisp 720p/1080p HD)
  fullhd: 9_000_000,   // ~9.0 Mbps (1080p Full HD)
};

function boostVideoSdpBitrate(sdp, qualityKey) {
  if (!sdp || qualityKey === 'saver') return sdp;
  const maxBitrate = QUALITY_BITRATE_MAP[qualityKey];
  const maxKbps = maxBitrate ? Math.round(maxBitrate / 1000) : 8000;
  const startKbps = Math.min(Math.round(maxKbps * 0.4), 1800);
  // Keep min bitrate low (250 kbps) so slow relays never drop packets or stall
  const minKbps = 250;

  const lines = sdp.split('\r\n');
  const out = [];
  let inVideo = false;
  let addedBandwidth = false;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (line.startsWith('m=video ')) {
      inVideo = true;
      addedBandwidth = false;
      out.push(line);
      continue;
    }
    if (line.startsWith('m=') && !line.startsWith('m=video ')) {
      inVideo = false;
    }

    if (inVideo && !addedBandwidth && line.startsWith('c=')) {
      out.push(line);
      out.push(`b=AS:${maxKbps}`);
      addedBandwidth = true;
      continue;
    }

    if (inVideo && line.startsWith('a=fmtp:') && !line.includes('x-google-start-bitrate')) {
      out.push(
        `${line};x-google-min-bitrate=${minKbps};x-google-start-bitrate=${startKbps};x-google-max-bitrate=${maxKbps}`
      );
      continue;
    }

    out.push(line);
  }

  return out.join('\r\n');
}

function preferHighQualityVideoCodecs(pc) {
  try {
    if (
      typeof RTCRtpSender === 'undefined' ||
      typeof RTCRtpSender.getCapabilities !== 'function'
    ) {
      return;
    }
    const capabilities = RTCRtpSender.getCapabilities('video');
    if (!capabilities?.codecs?.length) return;

    // Prefer VP9 (sharpest at constrained bitrates) then H.264 (broad hardware support)
    const vp9 = [];
    const h264 = [];
    const fallback = [];
    for (const codec of capabilities.codecs) {
      const mime = codec.mimeType.toLowerCase();
      if (mime === 'video/vp9') {
        vp9.push(codec);
      } else if (mime === 'video/h264') {
        h264.push(codec);
      } else {
        fallback.push(codec);
      }
    }
    const preferred = [...vp9, ...h264];
    if (preferred.length === 0) return;

    for (const transceiver of pc.getTransceivers()) {
      if (
        transceiver.sender?.track?.kind === 'video' &&
        typeof transceiver.setCodecPreferences === 'function'
      ) {
        transceiver.setCodecPreferences([...preferred, ...fallback]);
      }
    }
  } catch {
    // Ignore browsers that do not allow overriding codec preferences
  }
}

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
      params.encodings[0].scaleResolutionDownBy = 1.0;
      if (maxBitrate) {
        params.encodings[0].maxBitrate = maxBitrate;
      } else {
        delete params.encodings[0].maxBitrate;
      }
      // Only lock full resolution in Full HD mode; Balanced lets WebRTC avoid macroblock blur on slow relays
      if (qualityKey === 'fullhd') {
        params.degradationPreference = 'maintain-resolution';
      } else {
        params.degradationPreference = 'balanced';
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
  hostId,
  iceServers,
  onlinePeers = [],
  localMovieReady,
  remoteMovieReady = false,
  movieTitle,
  movieDuration,
  streamQuality = 'hd',
  getCaptureStream,
  guestVideoRef,
}) {
  const [streamStatus, setStreamStatus] = useState(
    role === ROLES.HOST
      ? STREAM_STATUS.IDLE
      : remoteMovieReady
      ? STREAM_STATUS.CONNECTING
      : STREAM_STATUS.WAITING_FOR_HOST
  );
  const [streamError, setStreamError] = useState('');
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [remoteHasAudio, setRemoteHasAudio] = useState(false);
  const [streamStats, setStreamStats] = useState(null); // { width, height, kbps, route }

  // peerId -> { pc, pendingIce: [], makingOffer: false, reconnectTimer: null, status }
  const peersRef = useRef(new Map());
  const remoteStreamRef = useRef(null);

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

  const syncAggregateHostStatus = useCallback(() => {
    if (role !== ROLES.HOST) return;
    const entries = Array.from(peersRef.current.values());
    if (!localMovieReady) {
      setStreamStatus(STREAM_STATUS.IDLE);
      return;
    }
    if (entries.length === 0) {
      setStreamStatus(STREAM_STATUS.WAITING_FOR_GUEST);
      return;
    }
    if (entries.some((e) => e.status === STREAM_STATUS.STREAMING)) {
      setStreamStatus(STREAM_STATUS.STREAMING);
      return;
    }
    if (entries.some((e) => e.status === STREAM_STATUS.CONNECTING)) {
      setStreamStatus(STREAM_STATUS.CONNECTING);
      return;
    }
    if (entries.some((e) => e.status === STREAM_STATUS.RECONNECTING)) {
      setStreamStatus(STREAM_STATUS.RECONNECTING);
      return;
    }
    if (entries.every((e) => e.status === STREAM_STATUS.FAILED)) {
      setStreamStatus(STREAM_STATUS.FAILED);
    }
  }, [localMovieReady, role]);

  const closePeer = useCallback((peerId) => {
    const entry = peersRef.current.get(peerId);
    if (!entry) return;
    if (entry.reconnectTimer) {
      clearTimeout(entry.reconnectTimer);
    }
    try {
      entry.pc.onicecandidate = null;
      entry.pc.ontrack = null;
      entry.pc.oniceconnectionstatechange = null;
      entry.pc.onconnectionstatechange = null;
      entry.pc.close();
    } catch {
      // Ignore cleanup errors
    }
    peersRef.current.delete(peerId);
  }, []);

  const closeAllPeers = useCallback(() => {
    for (const peerId of Array.from(peersRef.current.keys())) {
      closePeer(peerId);
    }
  }, [closePeer]);

  const createPeerEntry = useCallback(
    (peerId) => {
      closePeer(peerId);

      const config = {
        iceServers:
          iceServers && iceServers.length > 0
            ? iceServers
            : [{ urls: 'stun:stun.l.google.com:19302' }],
        iceCandidatePoolSize: 4,
      };

      const pc = new RTCPeerConnection(config);
      const entry = {
        pc,
        pendingIce: [],
        makingOffer: false,
        reconnectTimer: null,
        status: STREAM_STATUS.CONNECTING,
      };
      peersRef.current.set(peerId, entry);

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit(SOCKET_EVENTS.WEBRTC_ICE_CANDIDATE, {
            targetParticipantId: peerId,
            candidate: event.candidate.toJSON
              ? event.candidate.toJSON()
              : event.candidate,
          });
        }
      };

      pc.ontrack = (event) => {
        // Give movie playback a 600ms receiver jitter buffer to prevent micro-stutters/buffering
        try {
          if (event.receiver && 'playoutDelayHint' in event.receiver) {
            event.receiver.playoutDelayHint = 0.6;
          }
          if (event.receiver && 'jitterBufferTarget' in event.receiver) {
            event.receiver.jitterBufferTarget = 600;
          }
        } catch {
          // Ignore browsers that disallow receiver buffer hints
        }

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
          guestVideoRef.current.play().catch(() => {});
        }
        setHasRemoteStream(true);
        setStreamError('');
        entry.status = STREAM_STATUS.STREAMING;
        reportStreamState(STREAM_STATUS.STREAMING);
      };

      const handleStateChange = () => {
        const state = pc.connectionState || pc.iceConnectionState;
        if (state === 'connected' || state === 'completed') {
          if (entry.reconnectTimer) {
            clearTimeout(entry.reconnectTimer);
            entry.reconnectTimer = null;
          }
          entry.status = STREAM_STATUS.STREAMING;
          setStreamError('');
          if (role === ROLES.HOST) {
            syncAggregateHostStatus();
          } else {
            reportStreamState(STREAM_STATUS.STREAMING);
          }
        } else if (state === 'disconnected') {
          entry.status = STREAM_STATUS.RECONNECTING;
          if (role === ROLES.HOST) {
            syncAggregateHostStatus();
            if (!entry.reconnectTimer) {
              entry.reconnectTimer = setTimeout(() => {
                if (
                  peersRef.current.get(peerId)?.pc === pc &&
                  pc.iceConnectionState === 'disconnected'
                ) {
                  startOfferToGuest(peerId, { iceRestart: true });
                }
              }, 3500);
            }
          } else {
            reportStreamState(STREAM_STATUS.RECONNECTING);
          }
        } else if (state === 'failed') {
          entry.status = STREAM_STATUS.FAILED;
          setStreamError(
            'Peer-to-peer connection failed. A TURN relay server may be required for strict mobile networks.'
          );
          if (role === ROLES.HOST) {
            syncAggregateHostStatus();
          } else {
            reportStreamState(STREAM_STATUS.FAILED);
          }
        }
      };

      pc.oniceconnectionstatechange = handleStateChange;
      pc.onconnectionstatechange = handleStateChange;

      return entry;
    },
    [
      closePeer,
      guestVideoRef,
      iceServers,
      reportStreamState,
      role,
      socket,
      syncAggregateHostStatus,
    ]
  );

  const startOfferToGuest = useCallback(
    async (guestId, { iceRestart = false } = {}) => {
      if (role !== ROLES.HOST || !localMovieReady || !guestId || !socket) return;

      const existing = peersRef.current.get(guestId);
      if (existing?.makingOffer) return;

      try {
        const stream = getCaptureStream();
        if (!stream) {
          throw new Error('Movie stream tracks are not ready yet.');
        }

        let entry = existing;
        if (!entry || entry.pc.signalingState === 'closed' || !iceRestart) {
          entry = createPeerEntry(guestId);
          stream.getTracks().forEach((track) => {
            entry.pc.addTrack(track, stream);
          });
        }

        entry.makingOffer = true;
        entry.status = STREAM_STATUS.CONNECTING;
        syncAggregateHostStatus();

        preferHighQualityVideoCodecs(entry.pc);
        await applyVideoBitrateCap(entry.pc, streamQuality);

        const offer = await entry.pc.createOffer({
          iceRestart,
          offerToReceiveAudio: false,
          offerToReceiveVideo: false,
        });
        const boostedSdp = boostVideoSdpBitrate(offer.sdp, streamQuality);
        try {
          await entry.pc.setLocalDescription({ type: offer.type, sdp: boostedSdp });
        } catch {
          await entry.pc.setLocalDescription(offer);
        }

        socket.emit(SOCKET_EVENTS.WEBRTC_OFFER, {
          targetParticipantId: guestId,
          description: {
            type: entry.pc.localDescription.type,
            sdp: entry.pc.localDescription.sdp,
          },
        });
      } catch (err) {
        setStreamError(err.message || 'Failed to start WebRTC movie stream.');
        const entry = peersRef.current.get(guestId);
        if (entry) entry.status = STREAM_STATUS.FAILED;
        syncAggregateHostStatus();
      } finally {
        const entry = peersRef.current.get(guestId);
        if (entry) entry.makingOffer = false;
      }
    },
    [
      createPeerEntry,
      getCaptureStream,
      localMovieReady,
      role,
      socket,
      streamQuality,
      syncAggregateHostStatus,
    ]
  );

  const requestStreamFromHost = useCallback(() => {
    if (role !== ROLES.GUEST || !socket || !hostId) return;
    setStreamError('');
    setStreamStatus(STREAM_STATUS.CONNECTING);
    socket.emit(SOCKET_EVENTS.WEBRTC_REQUEST_OFFER, {
      targetParticipantId: hostId,
    });
  }, [hostId, role, socket]);

  // Notify room when host loads or switches movie
  useEffect(() => {
    if (role !== ROLES.HOST || !socket || !roomCode) return;
    if (localMovieReady) {
      // Reset existing peer connections whenever a new movie file is loaded
      closeAllPeers();
      socket.emit(SOCKET_EVENTS.WEBRTC_STREAM_STATE, {
        status:
          onlinePeers.length > 0
            ? STREAM_STATUS.CONNECTING
            : STREAM_STATUS.WAITING_FOR_GUEST,
        movieTitle,
        movieDuration,
        movieReady: true,
      });
    }
  }, [closeAllPeers, localMovieReady, movieDuration, movieTitle, role, roomCode, socket]);

  // Host: keep peer connections synchronized with online guests
  useEffect(() => {
    if (role !== ROLES.HOST) return;

    const onlineGuestIds = new Set(
      onlinePeers.filter((p) => p.role === ROLES.GUEST).map((p) => p.id)
    );

    // Close connections for guests who left or went offline
    for (const peerId of Array.from(peersRef.current.keys())) {
      if (!onlineGuestIds.has(peerId)) {
        closePeer(peerId);
      }
    }

    if (!localMovieReady) {
      closeAllPeers();
      setStreamStatus(STREAM_STATUS.IDLE);
      return;
    }

    if (onlineGuestIds.size === 0) {
      setStreamStatus(STREAM_STATUS.WAITING_FOR_GUEST);
      return;
    }

    // Open connection for any newly joined online guest
    for (const guestId of onlineGuestIds) {
      if (!peersRef.current.has(guestId)) {
        startOfferToGuest(guestId);
      }
    }
  }, [closeAllPeers, closePeer, localMovieReady, onlinePeers, role, startOfferToGuest]);

  // Dynamically update video bitrate cap across all active guest streams
  useEffect(() => {
    if (role !== ROLES.HOST) return;
    for (const entry of peersRef.current.values()) {
      applyVideoBitrateCap(entry.pc, streamQuality);
    }
  }, [role, streamQuality]);

  // Signaling listeners
  useEffect(() => {
    if (!socket) return undefined;

    const flushIce = async (entry) => {
      while (entry.pendingIce.length > 0) {
        const candidate = entry.pendingIce.shift();
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore stale candidates
        }
      }
    };

    const handleOffer = async ({ description, fromParticipantId }) => {
      if (role !== ROLES.GUEST) return;
      const peerId = fromParticipantId || hostId || 'host';
      setStreamError('');
      reportStreamState(STREAM_STATUS.CONNECTING);

      try {
        const entry = createPeerEntry(peerId);
        await entry.pc.setRemoteDescription(new RTCSessionDescription(description));
        await flushIce(entry);

        const answer = await entry.pc.createAnswer();
        await entry.pc.setLocalDescription(answer);

        socket.emit(SOCKET_EVENTS.WEBRTC_ANSWER, {
          targetParticipantId: peerId,
          description: {
            type: entry.pc.localDescription.type,
            sdp: entry.pc.localDescription.sdp,
          },
        });
      } catch (err) {
        setStreamError(err.message || 'Failed to accept movie stream.');
        reportStreamState(STREAM_STATUS.FAILED);
      }
    };

    const handleAnswer = async ({ description, fromParticipantId }) => {
      if (role !== ROLES.HOST) return;
      const entry =
        peersRef.current.get(fromParticipantId) ||
        Array.from(peersRef.current.values())[0];
      if (!entry) return;

      try {
        await entry.pc.setRemoteDescription(new RTCSessionDescription(description));
        await flushIce(entry);
      } catch (err) {
        setStreamError(err.message || 'Failed to finalize stream handshake.');
      }
    };

    const handleIceCandidate = async ({ candidate, fromParticipantId }) => {
      if (!candidate) return;
      const peerId = fromParticipantId || hostId || 'host';
      const entry =
        peersRef.current.get(peerId) ||
        (role === ROLES.GUEST ? Array.from(peersRef.current.values())[0] : null);
      if (!entry) return;

      if (entry.pc.remoteDescription) {
        try {
          await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch {
          // Ignore invalid candidate
        }
      } else {
        entry.pendingIce.push(candidate);
      }
    };

    const handleRequestOffer = ({ fromParticipantId }) => {
      if (role === ROLES.HOST && localMovieReady && fromParticipantId) {
        const existing = peersRef.current.get(fromParticipantId);
        const isAlreadyConnected =
          existing?.pc?.connectionState === 'connected' ||
          existing?.pc?.iceConnectionState === 'connected';
        startOfferToGuest(fromParticipantId, {
          iceRestart: isAlreadyConnected,
        });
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
    createPeerEntry,
    hostId,
    localMovieReady,
    reportStreamState,
    role,
    socket,
    startOfferToGuest,
  ]);

  // Guest: reflect Connecting when host already has a movie ready
  useEffect(() => {
    if (role !== ROLES.GUEST || hasRemoteStream) return;
    if (remoteMovieReady && streamStatus === STREAM_STATUS.WAITING_FOR_HOST) {
      setStreamStatus(STREAM_STATUS.CONNECTING);
    }
  }, [hasRemoteStream, remoteMovieReady, role, streamStatus]);

  // Guest: automatically request the stream once WatchRoomPage listeners are mounted
  // and retry every 3s until remote video/audio tracks arrive (prevents late-joiner race)
  useEffect(() => {
    if (role !== ROLES.GUEST || !socket || !hostId || hasRemoteStream) {
      return undefined;
    }

    const sendRequest = () => {
      socket.emit(SOCKET_EVENTS.WEBRTC_REQUEST_OFFER, {
        targetParticipantId: hostId,
      });
    };

    const initialTimer = setTimeout(sendRequest, 250);
    const retryInterval = setInterval(sendRequest, 3000);

    return () => {
      clearTimeout(initialTimer);
      clearInterval(retryInterval);
    };
  }, [hasRemoteStream, hostId, role, socket]);

  useEffect(() => {
    return () => {
      closeAllPeers();
    };
  }, [closeAllPeers]);

  // Periodically sample WebRTC stats (resolution, kbps, Direct P2P vs TURN Relay)
  useEffect(() => {
    let lastBytes = 0;
    let lastTs = 0;

    const timer = setInterval(async () => {
      const firstEntry = Array.from(peersRef.current.values())[0];
      if (!firstEntry?.pc || firstEntry.pc.connectionState !== 'connected') {
        return;
      }
      try {
        const report = await firstEntry.pc.getStats();
        let bytes = 0;
        let ts = 0;
        let width = 0;
        let height = 0;
        let route = '';
        let activePairId = null;

        report.forEach((stat) => {
          if (stat.type === 'transport' && stat.selectedCandidatePairId) {
            activePairId = stat.selectedCandidatePairId;
          }
          if (
            (role === ROLES.HOST && stat.type === 'outbound-rtp' && stat.kind === 'video') ||
            (role === ROLES.GUEST && stat.type === 'inbound-rtp' && stat.kind === 'video')
          ) {
            bytes = role === ROLES.HOST ? stat.bytesSent || 0 : stat.bytesReceived || 0;
            ts = stat.timestamp || Date.now();
            if (stat.frameWidth) width = stat.frameWidth;
            if (stat.frameHeight) height = stat.frameHeight;
          }
        });

        if (activePairId) {
          const pair = report.get(activePairId);
          if (pair) {
            const localCand = report.get(pair.localCandidateId);
            const remoteCand = report.get(pair.remoteCandidateId);
            const isRelay =
              localCand?.candidateType === 'relay' ||
              remoteCand?.candidateType === 'relay';
            route = isRelay ? 'TURN Relay' : 'Direct P2P';
          }
        }

        let kbps = null;
        if (lastTs > 0 && ts > lastTs && bytes >= lastBytes) {
          kbps = Math.round(((bytes - lastBytes) * 8) / (ts - lastTs));
        }
        lastBytes = bytes;
        lastTs = ts;

        // Auto-adapt Host encoder on slow TURN relays (< 900 kbps) to prevent packet stalls & buffering
        if (role === ROLES.HOST && route === 'TURN Relay' && kbps !== null && kbps > 0 && kbps < 900) {
          for (const sender of firstEntry.pc.getSenders()) {
            if (sender.track?.kind === 'video') {
              try {
                const params = sender.getParameters();
                if (params.encodings?.[0]) {
                  const targetCap = Math.max(450_000, Math.round(kbps * 1000 * 0.95));
                  if (
                    !params.encodings[0].maxBitrate ||
                    params.encodings[0].maxBitrate > targetCap * 1.35
                  ) {
                    params.encodings[0].maxBitrate = targetCap;
                    params.encodings[0].scaleResolutionDownBy = kbps < 550 ? 1.5 : 1.0;
                    params.degradationPreference = 'balanced';
                    sender.setParameters(params).catch(() => {});
                  }
                }
              } catch {
                // Ignore
              }
            }
          }
        }

        setStreamStats({ width, height, kbps, route });
      } catch {
        // Ignore getStats errors during teardown
      }
    }, 2500);

    return () => clearInterval(timer);
  }, [role]);

  const retryStream = useCallback(() => {
    if (role === ROLES.HOST) {
      for (const peer of onlinePeers) {
        if (peer.role === ROLES.GUEST) {
          startOfferToGuest(peer.id, { iceRestart: true });
        }
      }
    } else {
      requestStreamFromHost();
    }
  }, [onlinePeers, requestStreamFromHost, role, startOfferToGuest]);

  return {
    streamStatus,
    streamError,
    hasRemoteStream,
    remoteHasAudio,
    streamStats,
    retryStream,
  };
}
