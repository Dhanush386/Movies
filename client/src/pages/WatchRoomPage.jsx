import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Check,
  Copy,
  LogOut,
  MessageSquare,
  PhoneCall,
  Share2,
  Users,
  XCircle,
} from 'lucide-react';
import { ROOM_CONSTRAINTS, ROLES, SOCKET_EVENTS } from '@shared/events';
import { Logo } from '../components/Logo';
import { VideoPlayer } from '../components/VideoPlayer';
import { MovieSelector } from '../components/MovieSelector';
import { ChatPanel } from '../components/ChatPanel';
import { VoiceCallPanel } from '../components/VoiceCallPanel';
import { ParticipantsPanel } from '../components/ParticipantsPanel';
import { useWatchParty } from '../context/WatchPartyContext';
import { useLocalMovie } from '../hooks/useLocalMovie';
import { useWebRtcStream } from '../hooks/useWebRtcStream';
import { usePlaybackSync } from '../hooks/usePlaybackSync';
import { useVoiceCall } from '../hooks/useVoiceCall';
import { useAuth } from '../context/AuthContext';
import { isSupabaseClientConfigured } from '../services/supabaseAdapter';
import { buildInviteUrlWithKey } from '../utils/chatCrypto';

function findLatestPeerMessageTs(chatMessages, participantId) {
  for (let i = chatMessages.length - 1; i >= 0; i -= 1) {
    if (chatMessages[i].senderId !== participantId) {
      return chatMessages[i].timestamp || 0;
    }
  }
  return 0;
}

function useIsDesktop(minWidthPx = 1024) {
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= minWidthPx : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia(`(min-width: ${minWidthPx}px)`);
    const update = () => setIsDesktop(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [minWidthPx]);

  return isDesktop;
}

function RemoteVoiceAudio({ stream }) {
  const audioRef = useRef(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el || !stream) return;
    el.srcObject = stream;
    el.play().catch(() => {});
  }, [stream]);

  return (
    <audio ref={audioRef} autoPlay className="hidden">
      <track kind="captions" />
    </audio>
  );
}

export function WatchRoomPage() {
  const { code } = useParams();
  const navigate = useNavigate();
  const { authEnabled, fetchUsage } = useAuth();
  const {
    socket,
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
    rejoinIfSaved,
    leaveRoom,
    closeRoom,
    kickGuest,
    updateSettings,
    sendChatMessage,
    markChatSeen,
    clearError,
    clearEndNotices,
  } = useWatchParty();

  const [checkingSession, setCheckingSession] = useState(true);
  const isDesktop = useIsDesktop(1024);
  const [desktopTab, setDesktopTab] = useState('chat'); // chat | participants
  const [mobileTab, setMobileTab] = useState('chat'); // chat | voice | participants
  const [copiedCode, setCopiedCode] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [streamQuality, setStreamQuality] = useState('hd');
  const lastSeenMessageCountRef = useRef(0);
  const lastAcknowledgedPeerTsRef = useRef(0);

  const hostVideoRef = useRef(null);
  const guestVideoRef = useRef(null);

  // Attempt session recovery on direct load/refresh
  useEffect(() => {
    let active = true;
    if (room?.code === code) {
      setCheckingSession(false);
      return undefined;
    }

    rejoinIfSaved(code?.toUpperCase())
      .then((res) => {
        if (!active) return;
        if (!res && !roomClosedReason && !kickedReason) {
          navigate(`/join/${code || ''}`, { replace: true });
        }
      })
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    return () => {
      active = false;
    };
  }, [code, kickedReason, navigate, rejoinIfSaved, room?.code, roomClosedReason]);

  const isHost = participant?.role === ROLES.HOST;
  const onlinePeers = useMemo(
    () =>
      (room?.participants || []).filter(
        (p) => p.id !== participant?.id && p.online
      ),
    [participant?.id, room?.participants]
  );
  const maxParticipants =
    room?.settings?.maxParticipants || ROOM_CONSTRAINTS.DEFAULT_MAX_PARTICIPANTS;

  const localMovie = useLocalMovie(hostVideoRef);
  const [upNextNotice, setUpNextNotice] = useState('');

  useEffect(() => {
    if (authEnabled && isHost && localMovie.ready) {
      const t = setTimeout(() => fetchUsage(), 800);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [authEnabled, fetchUsage, isHost, localMovie.ready, localMovie.movieTitle]);

  const activeMovieTitle = isHost
    ? localMovie.movieTitle || room?.settings?.movieTitle
    : room?.settings?.movieTitle;
  const activeMovieDuration = isHost
    ? localMovie.duration || room?.settings?.movieDuration || 0
    : room?.settings?.movieDuration || 0;

  const canControlPlayback =
    isHost || Boolean(room?.settings?.guestCanControlPlayback);

  const stream = useWebRtcStream({
    socket,
    roomCode: room?.code,
    role: participant?.role,
    hostId: room?.hostId,
    iceServers,
    onlinePeers,
    localMovieReady: localMovie.ready,
    remoteMovieReady: Boolean(room?.settings?.movieReady),
    movieTitle: localMovie.movieTitle,
    movieDuration: localMovie.duration,
    streamQuality,
    getCaptureStream: localMovie.getCaptureStream,
    guestVideoRef,
  });

  const playback = usePlaybackSync({
    socket,
    role: participant?.role,
    canControl: canControlPlayback,
    playbackState,
    hostVideoRef,
    duration: activeMovieDuration,
  });

  const voice = useVoiceCall({
    socket,
    participantId: participant?.id,
    iceServers,
    onlinePeers,
    roomKeyBase64,
    roomCode: room?.code || '',
  });

  // Automatically play queued next movie from 00:00 once loaded
  useEffect(() => {
    if (!isHost || !localMovie.ready) return undefined;
    if (!localMovie.consumePendingAutoPlay()) return undefined;
    const timer = setTimeout(() => {
      playback.seekTo(0);
      playback.play();
    }, 300);
    return () => clearTimeout(timer);
  }, [isHost, localMovie.ready, localMovie.movieTitle, localMovie.consumePendingAutoPlay, playback]);

  const handleAdvanceQueue = () => {
    const next = localMovie.playNextInQueue();
    if (next) {
      setUpNextNotice(`Up next: ${next.title}`);
      setTimeout(() => setUpNextNotice(''), 4000);
    }
  };

  const handleHostMovieEnded = () => {
    if (!isHost) return;
    if (localMovie.autoPlayNext && localMovie.queue.length > 0) {
      handleAdvanceQueue();
    }
  };

  // Track unread messages and send Seen receipts when Chat is visible
  useEffect(() => {
    const chatVisible = isDesktop ? desktopTab === 'chat' : mobileTab === 'chat';

    if (!chatVisible) {
      if (chatMessages.length > lastSeenMessageCountRef.current) {
        setUnreadCount(chatMessages.length - lastSeenMessageCountRef.current);
      }
      return;
    }

    lastSeenMessageCountRef.current = chatMessages.length;
    setUnreadCount(0);

    if (
      !participant?.id ||
      typeof document === 'undefined' ||
      document.visibilityState !== 'visible'
    ) {
      return;
    }

    const latestPeerTs = findLatestPeerMessageTs(chatMessages, participant.id);
    if (latestPeerTs > lastAcknowledgedPeerTsRef.current) {
      lastAcknowledgedPeerTsRef.current = latestPeerTs;
      markChatSeen(latestPeerTs);
    }
  }, [
    chatMessages,
    desktopTab,
    isDesktop,
    markChatSeen,
    mobileTab,
    participant?.id,
  ]);

  // Mark messages seen when returning to tab while Chat is open
  useEffect(() => {
    const onVisibilityForSeen = () => {
      const chatVisible = isDesktop ? desktopTab === 'chat' : mobileTab === 'chat';
      if (
        document.visibilityState !== 'visible' ||
        !chatVisible ||
        !participant?.id
      ) {
        return;
      }
      const ts = findLatestPeerMessageTs(chatMessages, participant.id);
      if (ts > lastAcknowledgedPeerTsRef.current) {
        lastAcknowledgedPeerTsRef.current = ts;
        markChatSeen(ts);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityForSeen);
    return () => document.removeEventListener('visibilitychange', onVisibilityForSeen);
  }, [chatMessages, desktopTab, isDesktop, markChatSeen, mobileTab, participant?.id]);

  // Re-sync playback when returning from mobile background tab / screen lock
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && socket?.connected && room?.code) {
        socket.emit(SOCKET_EVENTS.PLAYBACK_SYNC, {});
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, [room?.code, socket]);

  // Periodic drift-correction sync check for guests in stateless Vercel + Supabase mode
  useEffect(() => {
    if (!isSupabaseClientConfigured() || isHost || !playback.isPlaying || !room?.code) {
      return undefined;
    }
    const timer = setInterval(() => {
      playback.requestSync();
    }, 5000);
    return () => clearInterval(timer);
  }, [isHost, playback.isPlaying, playback.requestSync, room?.code]);

  const handleCopyCode = async () => {
    if (!room?.code) return;
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleShareInvite = async () => {
    if (!room?.code) return;
    const url = buildInviteUrlWithKey(window.location.origin, room.code, roomKeyBase64);
    if (navigator.share) {
      try {
        await navigator.share({
          title: 'CineSync Watch Party',
          text: `Join my CineSync watch party! Code: ${room.code}`,
          url,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore
    }
  };

  const handleLeave = async () => {
    localMovie.cleanupCurrentMovie();
    voice.endVoiceCall();
    if (isHost) {
      await closeRoom().catch(() => {});
    } else {
      await leaveRoom();
    }
    navigate('/');
  };

  if (roomClosedReason || kickedReason) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cinema-bg p-4">
        <div className="theater-card max-w-md w-full p-6 text-center sm:p-8">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-red-500/15 text-red-400">
            <XCircle className="h-6 w-6" />
          </div>
          <h1 className="text-xl font-bold text-white">
            {kickedReason ? 'Removed from Room' : 'Watch Room Closed'}
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            {kickedReason || roomClosedReason}
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <button
              type="button"
              onClick={() => {
                clearEndNotices();
                navigate('/');
              }}
              className="btn-primary flex-1"
            >
              Back to Home
            </button>
            <button
              type="button"
              onClick={() => {
                clearEndNotices();
                navigate('/join');
              }}
              className="btn-theater-secondary flex-1"
            >
              Join Another Room
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (checkingSession || !room || !participant) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cinema-bg text-zinc-300">
        Loading watch room...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-cinema-bg text-zinc-100">
      {/* Persistent hidden audio elements so voice audio from all peers continues across mobile tab switches */}
      {voice.remoteVoiceStreams.map((item) => (
        <RemoteVoiceAudio key={item.peerId} stream={item.stream} />
      ))}
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-cinema-border/70 bg-cinema-surface/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 sm:h-16 max-w-[1600px] items-center justify-between gap-2 px-3 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <Logo compact tone="dark" />
            <div className="hidden h-5 w-px bg-cinema-border sm:block" />
            <button
              type="button"
              onClick={handleCopyCode}
              title="Copy room code"
              className="inline-flex items-center gap-1.5 rounded-xl border border-cinema-border bg-cinema-bg/80 px-2.5 py-1.5 font-mono text-xs sm:text-sm font-bold tracking-wider text-blue-300 transition hover:border-blue-500/60"
            >
              <span>{room.code}</span>
              {copiedCode ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-zinc-400" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Connection Status Pill */}
            <div className="inline-flex items-center gap-1.5 rounded-full border border-cinema-border bg-cinema-bg/70 px-2.5 py-1 text-[11px] font-medium">
              <span
                className={`h-2 w-2 rounded-full ${
                  socketConnected ? 'bg-emerald-400' : 'bg-amber-400 animate-pulse'
                }`}
              />
              <span className="hidden sm:inline text-zinc-300">
                {socketConnected ? 'Connected' : 'Reconnecting'}
              </span>
            </div>

            {isHost && (
              <button
                type="button"
                onClick={handleShareInvite}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-cinema-border bg-cinema-elevated px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-blue-500/50"
              >
                <Share2 className="h-3.5 w-3.5" />
                Invite
              </button>
            )}

            <button
              type="button"
              onClick={handleLeave}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-xs font-semibold text-red-300 transition hover:bg-red-500/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isHost ? 'End Room' : 'Leave'}</span>
            </button>
          </div>
        </div>
      </header>

      {roomError && (
        <div className="mx-auto mt-3 w-full max-w-[1600px] px-3 sm:px-6">
          <div
            role="alert"
            className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs sm:text-sm text-amber-200"
          >
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{roomError}</span>
            </div>
            <button
              type="button"
              onClick={clearError}
              className="text-xs font-semibold underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col lg:flex-row gap-4 p-3 sm:p-5 pb-20 lg:pb-5">
        {/* Video & Host File Picker Column */}
        <div className="flex flex-1 min-w-0 flex-col gap-4">
          <VideoPlayer
            role={participant.role}
            movieTitle={activeMovieTitle}
            objectUrl={localMovie.objectUrl}
            hostVideoRef={hostVideoRef}
            guestVideoRef={guestVideoRef}
            mediaHandlers={localMovie.mediaHandlers}
            hasRemoteStream={stream.hasRemoteStream}
            streamStatus={stream.streamStatus}
            streamError={stream.streamError}
            streamStats={stream.streamStats}
            onRetryStream={stream.retryStream}
            playback={playback}
            duration={activeMovieDuration}
            canControl={canControlPlayback}
            onEnded={handleHostMovieEnded}
            onPlayNext={handleAdvanceQueue}
            hasNextMovie={localMovie.queue.length > 0}
          />

          {upNextNotice && (
            <output
              className="block rounded-xl border border-blue-500/30 bg-[#1f2de6]/15 px-3.5 py-2 text-xs font-medium text-blue-200"
            >
              {upNextNotice}
            </output>
          )}

          {isHost && (
            <MovieSelector
              movieTitle={localMovie.movieTitle}
              fileSize={localMovie.fileSize}
              duration={localMovie.duration}
              resolution={localMovie.resolution}
              loadProgress={localMovie.loadProgress}
              ready={localMovie.ready}
              loading={localMovie.loading}
              error={localMovie.error}
              support={localMovie.support}
              streamQuality={streamQuality}
              onChangeStreamQuality={setStreamQuality}
              onSelectFile={localMovie.selectMovieFile}
              queue={localMovie.queue}
              autoPlayNext={localMovie.autoPlayNext}
              onToggleAutoPlayNext={localMovie.setAutoPlayNext}
              onAddMoviesToQueue={localMovie.addMoviesToQueue}
              onPlayQueuedMovie={(id) => {
                const picked = localMovie.playQueuedMovie(id);
                if (picked) {
                  setUpNextNotice(`Playing next: ${picked.title}`);
                  setTimeout(() => setUpNextNotice(''), 4000);
                }
              }}
              onRemoveFromQueue={localMovie.removeFromQueue}
              onMoveQueueItem={localMovie.moveQueueItem}
              onClearQueue={localMovie.clearQueue}
            />
          )}
        </div>

        {/* Desktop Side Panel (>= 1024px) */}
        {isDesktop ? (
          <aside className="flex w-80 xl:w-96 shrink-0 flex-col gap-3">
            <VoiceCallPanel
              inCall={voice.inCall}
              muted={voice.muted}
              voiceStatus={voice.voiceStatus}
              voiceError={voice.voiceError}
              peerInVoice={voice.peerInVoice}
              e2eeMode={voice.voiceE2eeMode}
              keyFingerprint={roomKeyFingerprint}
              onStartCall={voice.startVoiceCall}
              onToggleMute={voice.toggleMute}
              onEndCall={voice.endVoiceCall}
            />

            <div className="theater-card flex flex-1 flex-col overflow-hidden min-h-[420px]">
              <div className="grid grid-cols-2 border-b border-cinema-border/70 bg-cinema-surface/80 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setDesktopTab('chat');
                    setUnreadCount(0);
                  }}
                  className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition ${
                    desktopTab === 'chat'
                      ? 'bg-[#1f2de6]/25 text-blue-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  Chat
                  {unreadCount > 0 && desktopTab !== 'chat' && (
                    <span className="rounded-full bg-[#1f2de6] px-1.5 py-0.5 text-[10px] text-white">
                      {unreadCount}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setDesktopTab('participants')}
                  className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold transition ${
                    desktopTab === 'participants'
                      ? 'bg-[#1f2de6]/25 text-blue-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Users className="h-3.5 w-3.5" />
                  People ({room.participants.length}/{maxParticipants})
                </button>
              </div>

              <div className="flex-1 overflow-hidden">
                {desktopTab === 'chat' ? (
                  <ChatPanel
                    messages={chatMessages}
                    currentParticipantId={participant.id}
                    chatSeenByPeer={chatSeenByPeer}
                    onSendMessage={sendChatMessage}
                    e2eeReady={e2eeReady}
                    keyFingerprint={roomKeyFingerprint}
                  />
                ) : (
                  <ParticipantsPanel
                    participants={room.participants}
                    currentParticipantId={participant.id}
                    isHost={isHost}
                    settings={room.settings}
                    onToggleGuestControl={(val) =>
                      updateSettings({ guestCanControlPlayback: val })
                    }
                    onKickGuest={(targetId) => kickGuest(targetId)}
                  />
                )}
              </div>
            </div>
          </aside>
        ) : (
          <div className="theater-card flex flex-col overflow-hidden min-h-[340px]">
            {mobileTab === 'chat' && (
              <ChatPanel
                messages={chatMessages}
                currentParticipantId={participant.id}
                chatSeenByPeer={chatSeenByPeer}
                onSendMessage={sendChatMessage}
                e2eeReady={e2eeReady}
                keyFingerprint={roomKeyFingerprint}
              />
            )}
            {mobileTab === 'voice' && (
              <div className="p-4">
                <VoiceCallPanel
                  inCall={voice.inCall}
                  muted={voice.muted}
                  voiceStatus={voice.voiceStatus}
                  voiceError={voice.voiceError}
                  peerInVoice={voice.peerInVoice}
                  e2eeMode={voice.voiceE2eeMode}
                  keyFingerprint={roomKeyFingerprint}
                  onStartCall={voice.startVoiceCall}
                  onToggleMute={voice.toggleMute}
                  onEndCall={voice.endVoiceCall}
                />
              </div>
            )}
            {mobileTab === 'participants' && (
              <ParticipantsPanel
                participants={room.participants}
                currentParticipantId={participant.id}
                isHost={isHost}
                settings={room.settings}
                onToggleGuestControl={(val) =>
                  updateSettings({ guestCanControlPlayback: val })
                }
                onKickGuest={(targetId) => kickGuest(targetId)}
              />
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom Navigation (< 1024px) */}
      <nav
        aria-label="Mobile watch room navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-cinema-border/80 bg-cinema-surface/95 backdrop-blur-xl pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-3">
          <button
            type="button"
            onClick={() => {
              setMobileTab('chat');
              setUnreadCount(0);
            }}
            className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium ${
              mobileTab === 'chat' ? 'text-blue-400' : 'text-zinc-400'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span>Chat</span>
            {unreadCount > 0 && mobileTab !== 'chat' && (
              <span className="absolute right-6 top-1.5 rounded-full bg-[#1f2de6] px-1.5 text-[10px] font-bold text-white">
                {unreadCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('voice')}
            className={`relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium ${
              mobileTab === 'voice' ? 'text-blue-400' : 'text-zinc-400'
            }`}
          >
            <PhoneCall className="h-4 w-4" />
            <span>Voice</span>
            {(voice.inCall || voice.peerInVoice) && (
              <span className="absolute right-6 top-1.5 h-2 w-2 rounded-full bg-emerald-400" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setMobileTab('participants')}
            className={`flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-medium ${
              mobileTab === 'participants' ? 'text-blue-400' : 'text-zinc-400'
            }`}
          >
            <Users className="h-4 w-4" />
            <span>Participants ({room.participants.length})</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
