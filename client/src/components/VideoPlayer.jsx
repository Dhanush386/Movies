import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Box,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Scan,
  SkipForward,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { ROLES, STREAM_STATUS } from '@shared/events';
import { formatDuration } from '../utils/formatters';
import { TheaterStage3D } from './TheaterStage3D';

const STATUS_BADGE_MAP = {
  [STREAM_STATUS.IDLE]: { label: 'No movie loaded', color: 'bg-zinc-700/70 text-zinc-200' },
  [STREAM_STATUS.LOADING]: { label: 'Loading movie...', color: 'bg-[#1f2de6]/25 text-blue-300' },
  [STREAM_STATUS.WAITING_FOR_GUEST]: { label: 'Waiting for friend', color: 'bg-amber-500/20 text-amber-300' },
  [STREAM_STATUS.WAITING_FOR_HOST]: { label: 'Waiting for host', color: 'bg-amber-500/20 text-amber-300' },
  [STREAM_STATUS.CONNECTING]: { label: 'Connecting stream...', color: 'bg-[#1f2de6]/25 text-blue-300' },
  [STREAM_STATUS.STREAMING]: { label: 'Live WebRTC Stream', color: 'bg-emerald-500/20 text-emerald-300' },
  [STREAM_STATUS.BUFFERING]: { label: 'Buffering...', color: 'bg-amber-500/20 text-amber-300' },
  [STREAM_STATUS.RECONNECTING]: { label: 'Reconnecting...', color: 'bg-amber-500/20 text-amber-300' },
  [STREAM_STATUS.FAILED]: { label: 'Connection failed', color: 'bg-red-500/20 text-red-300' },
};

function getOuterWrapperClass(isFullscreen, showFsControls, theater3D) {
  if (isFullscreen) {
    const cursorClass = showFsControls ? '' : 'cursor-none';
    return `relative flex h-screen w-screen flex-col overflow-hidden bg-black ${cursorClass}`;
  }
  if (theater3D) {
    return 'theater-stage-3d relative flex flex-col rounded-2xl';
  }
  return 'flex flex-col overflow-hidden rounded-2xl border border-cinema-border bg-black shadow-cinema';
}

function getInnerFrameClass(isFullscreen, theater3D) {
  if (isFullscreen) {
    return 'flex h-full w-full flex-col overflow-hidden bg-black';
  }
  if (theater3D) {
    return 'theater-screen-3d flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-black';
  }
  return 'flex flex-col overflow-hidden rounded-2xl border border-cinema-border bg-black shadow-cinema';
}

function getControlsBarClass(isFullscreen, showFsControls) {
  if (!isFullscreen) {
    return 'border-t border-cinema-border/70 bg-cinema-surface/95 px-3 py-3 sm:px-4';
  }
  const visibilityClass = showFsControls
    ? 'opacity-100 pointer-events-auto'
    : 'opacity-0 pointer-events-none';
  return `absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black/95 via-black/75 to-transparent px-4 pt-8 pb-4 transition-opacity duration-300 ${visibilityClass}`;
}

function formatResolutionSuffix(streamStats, isHost, videoRes) {
  if (streamStats?.height) return ` • ${streamStats.height}p`;
  if (!isHost && videoRes) return ` • ${videoRes}`;
  return '';
}

async function toggleFullscreenMode(container, video) {
  try {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      if (document.exitFullscreen) await document.exitFullscreen();
      else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
      return;
    }

    if (container?.requestFullscreen) {
      await container.requestFullscreen();
      if (screen.orientation?.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      }
    } else if (container?.webkitRequestFullscreen) {
      container.webkitRequestFullscreen();
    } else if (video?.webkitEnterFullscreen) {
      video.webkitEnterFullscreen();
    }
  } catch {
    if (video?.webkitEnterFullscreen) {
      try {
        video.webkitEnterFullscreen();
      } catch {
        // Ignore
      }
    }
  }
}

function usePlayerKeyboardShortcuts({
  canControl,
  duration,
  hasRemoteStream,
  objectUrl,
  playback,
}) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }

      if (e.key === 'ArrowRight' && canControl && duration > 0) {
        e.preventDefault();
        playback.seekBy(10);
      } else if (e.key === 'ArrowLeft' && canControl && duration > 0) {
        e.preventDefault();
        playback.seekBy(-10);
      } else if (
        (e.key === ' ' || e.code === 'Space') &&
        canControl &&
        (objectUrl || hasRemoteStream)
      ) {
        e.preventDefault();
        playback.togglePlay();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canControl, duration, hasRemoteStream, objectUrl, playback]);
}

export function VideoPlayer({
  role,
  movieTitle,
  objectUrl,
  hostVideoRef,
  guestVideoRef,
  mediaHandlers,
  hasRemoteStream,
  streamStatus,
  streamError,
  streamStats = null,
  onRetryStream,
  playback,
  duration,
  canControl,
  onEnded,
  onPlayNext,
  hasNextMovie = false,
}) {
  const containerRef = useRef(null);
  const hideControlsTimerRef = useRef(null);
  const bufferingTimerRef = useRef(null);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showFsControls, setShowFsControls] = useState(true);
  const [fillScreen, setFillScreen] = useState(false);
  const [guestStarted, setGuestStarted] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [buffering, setBuffering] = useState(false);
  const [videoRes, setVideoRes] = useState('');
  const [theater3D, setTheater3D] = useState(true);

  const isHost = role === ROLES.HOST;
  const activeVideoRef = isHost ? hostVideoRef : guestVideoRef;

  const startBufferingDelayed = () => {
    if (!playback.isPlaying) return;
    if (bufferingTimerRef.current) clearTimeout(bufferingTimerRef.current);
    bufferingTimerRef.current = setTimeout(() => {
      setBuffering(true);
    }, 600);
  };

  const stopBuffering = () => {
    if (bufferingTimerRef.current) {
      clearTimeout(bufferingTimerRef.current);
      bufferingTimerRef.current = null;
    }
    if (buffering) setBuffering(false);
  };

  useEffect(() => {
    if (!playback.isPlaying) {
      stopBuffering();
    }
  }, [playback.isPlaying]);

  usePlayerKeyboardShortcuts({
    canControl,
    duration,
    hasRemoteStream,
    objectUrl,
    playback,
  });

  const scheduleHideControls = (delayMs = 1500) => {
    if (hideControlsTimerRef.current) {
      clearTimeout(hideControlsTimerRef.current);
    }
    setShowFsControls(true);
    hideControlsTimerRef.current = setTimeout(() => {
      setShowFsControls(false);
    }, delayMs);
  };

  useEffect(() => {
    const handleFsChange = () => {
      const fsEl =
        document.fullscreenElement || document.webkitFullscreenElement || null;
      const active = Boolean(fsEl);
      setIsFullscreen(active);
      if (active) {
        scheduleHideControls();
        return;
      }
      if (hideControlsTimerRef.current) {
        clearTimeout(hideControlsTimerRef.current);
      }
      setShowFsControls(true);
      setFillScreen(false);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('webkitfullscreenchange', handleFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('webkitfullscreenchange', handleFsChange);
      if (hideControlsTimerRef.current) {
        clearTimeout(hideControlsTimerRef.current);
      }
      if (bufferingTimerRef.current) {
        clearTimeout(bufferingTimerRef.current);
      }
    };
  }, []);

  // Reset guest start button if stream goes away
  useEffect(() => {
    if (!hasRemoteStream) {
      setGuestStarted(false);
      setAutoplayBlocked(false);
    }
  }, [hasRemoteStream]);

  const applyVolume = (nextVol, nextMuted) => {
    const video = activeVideoRef.current;
    if (!video) return;

    if (isHost) {
      // Keep video.muted = false on host so captureStream() continues capturing movie audio!
      video.muted = false;
      video.volume = nextMuted ? 0 : nextVol;
    } else {
      video.muted = nextMuted;
      video.volume = nextVol;
    }
  };

  const handleVolumeChange = (e) => {
    const next = Number.parseFloat(e.target.value);
    setVolume(next);
    const nextMuted = next === 0;
    setMuted(nextMuted);
    applyVolume(next, nextMuted);
  };

  const toggleMute = () => {
    const nextMuted = !muted;
    setMuted(nextMuted);
    applyVolume(volume || 1, nextMuted);
  };

  const handleGuestStartWatching = async () => {
    const video = guestVideoRef.current;
    if (!video) {
      setGuestStarted(true);
      return;
    }

    try {
      video.muted = false;
      video.volume = volume || 1;
      setMuted(false);
      await video.play();
      setGuestStarted(true);
      setAutoplayBlocked(false);
      playback.requestSync();
    } catch {
      try {
        video.muted = true;
        await video.play();
        setGuestStarted(true);
        setMuted(true);
        setAutoplayBlocked(true);
      } catch {
        setAutoplayBlocked(true);
      }
    }
  };

  const handleFullscreenToggle = () => {
    void toggleFullscreenMode(containerRef.current, activeVideoRef.current);
  };

  const handleViewportToggle = () => {
    if (!isFullscreen) return;
    if (showFsControls) {
      if (hideControlsTimerRef.current) {
        clearTimeout(hideControlsTimerRef.current);
      }
      setShowFsControls(false);
    } else {
      scheduleHideControls();
    }
  };

  const badge = STATUS_BADGE_MAP[streamStatus] || STATUS_BADGE_MAP[STREAM_STATUS.IDLE];
  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (playback.displayTime / duration) * 100)) : 0;
  const videoFitClass = isFullscreen && fillScreen ? 'object-cover' : 'object-contain';

  return (
    <div
      ref={containerRef}
      onMouseMove={() => isFullscreen && scheduleHideControls()}
      onTouchStart={() => isFullscreen && scheduleHideControls()}
      className={getOuterWrapperClass(isFullscreen, showFsControls, theater3D)}
    >
      {!isFullscreen && theater3D && (
        <TheaterStage3D videoRef={activeVideoRef} isPlaying={playback.isPlaying} />
      )}
      <div className={getInnerFrameClass(isFullscreen, theater3D)}>
      {/* Video Viewport */}
      <div
        className={`relative w-full bg-black flex items-center justify-center overflow-hidden ${
          isFullscreen ? 'h-full flex-1' : 'aspect-video'
        }`}
      >
        {isFullscreen && (
          <button
            type="button"
            aria-label="Toggle player controls"
            onClick={handleViewportToggle}
            className="absolute inset-0 z-10 cursor-inherit border-0 bg-transparent p-0"
          />
        )}
        {isHost ? (
          <video
            ref={hostVideoRef}
            src={objectUrl || undefined}
            playsInline
            preload="auto"
            onLoadedMetadata={mediaHandlers.onLoadedMetadata}
            onLoadedData={mediaHandlers.onLoadedData}
            onCanPlay={() => {
              stopBuffering();
              mediaHandlers.onCanPlay?.();
            }}
            onCanPlayThrough={stopBuffering}
            onSeeked={stopBuffering}
            onTimeUpdate={stopBuffering}
            onError={() => {
              stopBuffering();
              mediaHandlers.onError?.();
            }}
            onWaiting={startBufferingDelayed}
            onPlaying={stopBuffering}
            onPlay={playback.onHostNativePlay}
            onPause={() => {
              stopBuffering();
              playback.onHostNativePause?.();
            }}
            onEnded={onEnded}
            className={`h-full w-full ${videoFitClass}`}
          >
            <track kind="captions" />
          </video>
        ) : (
          <video
            ref={guestVideoRef}
            autoPlay
            playsInline
            muted={!guestStarted || muted}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight) {
                setVideoRes(`${v.videoHeight}p`);
              }
            }}
            onResize={(e) => {
              const v = e.currentTarget;
              if (v.videoWidth && v.videoHeight) {
                setVideoRes(`${v.videoHeight}p`);
              }
            }}
            onWaiting={startBufferingDelayed}
            onCanPlay={stopBuffering}
            onTimeUpdate={stopBuffering}
            onPause={stopBuffering}
            onPlaying={() => {
              stopBuffering();
              setAutoplayBlocked(false);
            }}
            className={`h-full w-full ${videoFitClass}`}
          >
            <track kind="captions" />
          </video>
        )}

        {/* Top-left Stream Status Badge */}
        <div
          className={`pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-2 transition-opacity duration-300 ${
            isFullscreen && !showFsControls ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium backdrop-blur-md ${badge.color}`}
          >
            <span className="h-1.5 w-1.5 rounded-full bg-current" />
            {badge.label}
            {formatResolutionSuffix(streamStats, isHost, videoRes)}
            {streamStats?.kbps !== null && streamStats?.kbps !== undefined
              ? ` • ${(streamStats.kbps / 1000).toFixed(1)} Mbps`
              : ''}
            {streamStats?.route ? ` (${streamStats.route})` : ''}
          </span>
          {playback.lastActorBanner && (
            <span className="rounded-full bg-black/70 px-2.5 py-1 text-[11px] text-zinc-200 backdrop-blur-md">
              {playback.lastActorBanner}
            </span>
          )}
        </div>

        {/* Empty / Waiting Overlay */}
        {isHost && !objectUrl && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-cinema-surface/80 p-6 text-center">
            <p className="text-base font-semibold text-white sm:text-lg">
              Choose a movie below to begin
            </p>
            <p className="mt-1 max-w-sm text-xs sm:text-sm text-zinc-400">
              Select an MP4 or WebM video from your laptop. Playback starts as soon as your
              friend joins.
            </p>
          </div>
        )}

        {!isHost && !hasRemoteStream && streamStatus !== STREAM_STATUS.FAILED && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-cinema-surface/85 p-6 text-center">
            <Loader2 className="h-9 w-9 animate-spin text-blue-400" />
            <p className="mt-3 text-base font-semibold text-white">
              {streamStatus === STREAM_STATUS.CONNECTING
                ? 'Connecting to Host Stream...'
                : 'Waiting for Host to Start Movie'}
            </p>
            <p className="mt-1 max-w-sm text-xs sm:text-sm text-zinc-400">
              {streamStatus === STREAM_STATUS.CONNECTING
                ? 'Negotiating peer-to-peer stream with the host.'
                : 'The movie will appear here as soon as the host selects a video file.'}
            </p>
            {streamStatus === STREAM_STATUS.CONNECTING && onRetryStream && (
              <button
                type="button"
                onClick={onRetryStream}
                className="btn-theater-secondary mt-4 !px-4 !py-2 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Reconnect Stream
              </button>
            )}
          </div>
        )}

        {/* Guest Mobile Autoplay Gate: Start Watching Button */}
        {!isHost && hasRemoteStream && !guestStarted && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/75 p-6 text-center backdrop-blur-sm">
            <p className="mb-3 text-sm font-medium text-zinc-200">
              Movie stream is live and ready
            </p>
            <button
              type="button"
              onClick={handleGuestStartWatching}
              className="btn-primary px-7 py-3.5 text-base shadow-xl shadow-black/50"
            >
              <Play className="h-5 w-5 fill-current" />
              Start Watching
            </button>
            <p className="mt-2.5 text-xs text-zinc-400">
              Tap to enable synchronized video and movie audio
            </p>
          </div>
        )}

        {/* Fallback if iOS/Android blocked unmuted audio */}
        {!isHost && guestStarted && autoplayBlocked && (
          <button
            type="button"
            onClick={handleGuestStartWatching}
            className="absolute right-3 top-3 z-20 inline-flex items-center gap-1.5 rounded-full bg-[#1f2de6] px-3 py-1.5 text-xs font-semibold text-white shadow-lg"
          >
            <Volume2 className="h-3.5 w-3.5" />
            Tap to Unmute Audio
          </button>
        )}

        {/* Buffering / Reconnecting Indicator */}
        {((buffering && playback.isPlaying) ||
          streamStatus === STREAM_STATUS.RECONNECTING) &&
          (isHost ? Boolean(objectUrl) : hasRemoteStream) && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/35">
              <div className="flex items-center gap-2 rounded-full bg-black/80 px-4 py-2 text-xs font-medium text-white backdrop-blur-md">
                <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
                {streamStatus === STREAM_STATUS.RECONNECTING
                  ? 'Reconnecting peer stream...'
                  : 'Buffering...'}
              </div>
            </div>
          )}

        {/* Stream Failure Overlay */}
        {streamStatus === STREAM_STATUS.FAILED && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/85 p-6 text-center">
            <WifiOff className="h-9 w-9 text-red-400" />
            <p className="mt-3 text-base font-semibold text-white">
              Video Stream Connection Failed
            </p>
            <p className="mt-1 max-w-md text-xs sm:text-sm text-zinc-400">
              {streamError ||
                'Could not establish a peer-to-peer media link across networks.'}
            </p>
            <button
              type="button"
              onClick={onRetryStream}
              className="btn-primary mt-4 !px-4 !py-2.5 text-sm"
            >
              <RefreshCw className="h-4 w-4" />
              Retry Stream Connection
            </button>
          </div>
        )}
      </div>

      {/* Player Controls Bar */}
      <div
        onPointerDown={() => {
          if (isFullscreen) scheduleHideControls();
        }}
        className={getControlsBarClass(isFullscreen, showFsControls)}
      >
        {/* Title & Sync Info */}
        <div className="mb-2 flex items-center justify-between gap-2">
          <p className="truncate text-xs font-semibold text-zinc-200 sm:text-sm">
            {movieTitle || 'No movie selected yet'}
          </p>
          {!canControl && (
            <span className="shrink-0 rounded-md bg-zinc-800 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
              Host controls only
            </span>
          )}
        </div>

        {/* Seek Progress Bar */}
        <div className="flex items-center gap-2.5">
          <span className="w-11 shrink-0 font-mono text-[11px] text-zinc-400">
            {formatDuration(playback.displayTime)}
          </span>
          <input
            type="range"
            aria-label="Seek movie timeline"
            min={0}
            max={duration > 0 ? duration : 100}
            step={0.5}
            value={Math.min(playback.displayTime, duration > 0 ? duration : 100)}
            disabled={!canControl || duration <= 0}
            onChange={(e) => playback.seekTo(Number.parseFloat(e.target.value))}
            style={{
              background: `linear-gradient(to right, #1f2de6 ${progressPct}%, #27273f ${progressPct}%)`,
            }}
            className="cinema-range h-1.5 flex-1 rounded-full disabled:cursor-not-allowed disabled:opacity-50"
          />
          <span className="w-11 shrink-0 text-right font-mono text-[11px] text-zinc-400">
            {formatDuration(duration)}
          </span>
        </div>

        {/* Action Buttons */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={playback.togglePlay}
              disabled={!canControl || (!objectUrl && !hasRemoteStream)}
              aria-label={playback.isPlaying ? 'Pause' : 'Play'}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#1f2de6] text-white transition hover:bg-[#1924bd] active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {playback.isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="h-4 w-4 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={() => playback.seekBy(-10)}
              disabled={!canControl || duration <= 0}
              aria-label="Seek backward 10 seconds"
              title="Back 10s"
              className="flex h-10 items-center gap-1 rounded-xl border border-cinema-border bg-cinema-elevated px-2.5 text-xs font-medium text-zinc-200 transition hover:border-blue-500/50 disabled:opacity-40"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">10s</span>
            </button>

            <button
              type="button"
              onClick={() => playback.seekBy(10)}
              disabled={!canControl || duration <= 0}
              aria-label="Seek forward 10 seconds"
              title="Forward 10s"
              className="flex h-10 items-center gap-1 rounded-xl border border-cinema-border bg-cinema-elevated px-2.5 text-xs font-medium text-zinc-200 transition hover:border-blue-500/50 disabled:opacity-40"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">10s</span>
            </button>

            {isHost && hasNextMovie && onPlayNext && (
              <button
                type="button"
                onClick={onPlayNext}
                aria-label="Play next movie in queue"
                title="Play next movie"
                className="flex h-10 items-center gap-1 rounded-xl border border-blue-500/40 bg-[#1f2de6]/20 px-2.5 text-xs font-medium text-blue-200 transition hover:bg-[#1f2de6] hover:text-white"
              >
                <SkipForward className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Next</span>
              </button>
            )}

            <button
              type="button"
              onClick={playback.requestSync}
              aria-label="Sync playback"
              title="Re-sync playback"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-cinema-border bg-cinema-elevated text-zinc-300 transition hover:border-blue-500/50 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-2">
            {/* Volume */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-cinema-border bg-cinema-elevated text-zinc-200 transition hover:border-blue-500/50"
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4 text-red-400" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <input
                type="range"
                aria-label="Volume"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={handleVolumeChange}
                className="cinema-range hidden w-20 sm:block"
              />
            </div>

            {/* Playback Speed */}
            <select
              aria-label="Playback speed"
              value={playback.playbackRate}
              disabled={!canControl}
              onChange={(e) => playback.changeRate(Number.parseFloat(e.target.value))}
              className="h-10 rounded-xl border border-cinema-border bg-cinema-elevated px-2 text-xs font-medium text-zinc-200 focus:border-blue-500 focus:outline-none disabled:opacity-40"
            >
              <option value={0.75}>0.75x</option>
              <option value={1}>1x</option>
              <option value={1.25}>1.25x</option>
              <option value={1.5}>1.5x</option>
            </select>

            {/* 3D Theater Mode Toggle (non-fullscreen) */}
            {!isFullscreen && (
              <button
                type="button"
                onClick={() => setTheater3D((prev) => !prev)}
                aria-label={theater3D ? 'Disable 3D theater perspective' : 'Enable 3D theater perspective'}
                aria-pressed={theater3D}
                title="Toggle 3D Theater depth"
                className={`hidden h-10 items-center gap-1 rounded-xl border px-2.5 text-xs font-medium transition sm:flex ${
                  theater3D
                    ? 'border-blue-500/70 bg-[#1f2de6]/25 text-blue-200'
                    : 'border-cinema-border bg-cinema-elevated text-zinc-300 hover:border-blue-500/50'
                }`}
              >
                <Box className="h-3.5 w-3.5" />
                <span>3D</span>
              </button>
            )}

            {/* Fit / Fill Toggle in Fullscreen */}
            {isFullscreen && (
              <button
                type="button"
                onClick={() => setFillScreen((prev) => !prev)}
                aria-label={fillScreen ? 'Fit video to screen' : 'Fill screen'}
                title={fillScreen ? 'Fit video' : 'Zoom to fill screen'}
                className={`flex h-10 items-center gap-1 rounded-xl border px-2.5 text-xs font-medium transition ${
                  fillScreen
                    ? 'border-blue-500 bg-[#1f2de6]/30 text-blue-200'
                    : 'border-cinema-border bg-cinema-elevated text-zinc-200 hover:border-blue-500/50'
                }`}
              >
                <Scan className="h-3.5 w-3.5" />
                <span>{fillScreen ? 'Fit' : 'Fill'}</span>
              </button>
            )}

            {/* Fullscreen */}
            <button
              type="button"
              onClick={handleFullscreenToggle}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-cinema-border bg-cinema-elevated text-zinc-200 transition hover:border-blue-500/50 hover:text-white"
            >
              {isFullscreen ? (
                <Minimize className="h-4 w-4" />
              ) : (
                <Maximize className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        {streamError && streamStatus !== STREAM_STATUS.FAILED && (
          <div className="mt-2 flex items-center gap-2 text-xs text-amber-300">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{streamError}</span>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
