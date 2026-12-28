import { useCallback, useEffect, useRef, useState } from 'react';
import { ROLES, SOCKET_EVENTS } from '@shared/events';

let fallbackCmdSeq = 0;

function makeCommandId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  fallbackCmdSeq += 1;
  return `${Date.now()}-${fallbackCmdSeq}`;
}

const COMMAND_VERBS = {
  play: 'resumed playback',
  pause: 'paused',
  seek: 'seeked',
  rate: 'changed speed',
};

function getActorBanner(playbackState, isNewCommand) {
  if (!isNewCommand || !playbackState.lastActorName || playbackState.lastCommand === 'init') {
    return '';
  }
  const verb = COMMAND_VERBS[playbackState.lastCommand];
  return verb ? `${playbackState.lastActorName} ${verb}` : '';
}

function syncHostVideoElement(
  video,
  playbackState,
  isNewCommand,
  isApplyingRemoteRef,
  remoteGuardTimerRef
) {
  isApplyingRemoteRef.current = true;
  if (remoteGuardTimerRef.current) {
    clearTimeout(remoteGuardTimerRef.current);
  }

  const targetTime = playbackState.currentTime || 0;
  const drift = Math.abs((video.currentTime || 0) - targetTime);
  if ((isNewCommand && playbackState.lastCommand === 'seek') || drift > 1.5) {
    try {
      video.currentTime = targetTime;
    } catch {
      // Ignore seek before metadata ready
    }
  }

  if (playbackState.playbackRate && video.playbackRate !== playbackState.playbackRate) {
    video.playbackRate = playbackState.playbackRate;
  }

  if (playbackState.isPlaying && video.paused) {
    video.play().catch(() => {});
  } else if (!playbackState.isPlaying && !video.paused) {
    video.pause();
  }

  remoteGuardTimerRef.current = setTimeout(() => {
    isApplyingRemoteRef.current = false;
  }, 450);
}

export function usePlaybackSync({
  socket,
  role,
  canControl,
  playbackState,
  hostVideoRef,
  duration,
}) {
  const [displayTime, setDisplayTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [lastActorBanner, setLastActorBanner] = useState('');

  const lastSeqRef = useRef(-1);
  const isApplyingRemoteRef = useRef(false);
  const remoteGuardTimerRef = useRef(null);
  const anchorRef = useRef({
    baseTime: 0,
    receivedPerfNow: 0,
    isPlaying: false,
    rate: 1,
  });

  const getCurrentEstimatedTime = useCallback(() => {
    if (role === ROLES.HOST && hostVideoRef.current) {
      return hostVideoRef.current.currentTime || 0;
    }
    const anchor = anchorRef.current;
    if (!anchor.isPlaying) {
      return anchor.baseTime;
    }
    const elapsed = Math.max(0, (performance.now() - anchor.receivedPerfNow) / 1000);
    const projected = anchor.baseTime + elapsed * anchor.rate;
    return duration > 0 ? Math.min(projected, duration) : projected;
  }, [duration, hostVideoRef, role]);

  // Apply authoritative playback state from server
  useEffect(() => {
    if (!playbackState) return;

    if (typeof playbackState.seq === 'number' && playbackState.seq < lastSeqRef.current) {
      return;
    }
    const isNewCommand = playbackState.seq > lastSeqRef.current;
    lastSeqRef.current = playbackState.seq;

    anchorRef.current = {
      baseTime: playbackState.currentTime || 0,
      receivedPerfNow: performance.now(),
      isPlaying: Boolean(playbackState.isPlaying),
      rate: playbackState.playbackRate || 1,
    };

    setIsPlaying(Boolean(playbackState.isPlaying));
    setPlaybackRate(playbackState.playbackRate || 1);
    setDisplayTime(playbackState.currentTime || 0);

    const banner = getActorBanner(playbackState, isNewCommand);
    if (banner) {
      setLastActorBanner(banner);
    }

    if (role === ROLES.HOST && hostVideoRef.current) {
      syncHostVideoElement(
        hostVideoRef.current,
        playbackState,
        isNewCommand,
        isApplyingRemoteRef,
        remoteGuardTimerRef
      );
    }
  }, [hostVideoRef, playbackState, role]);

  // Smooth local timeline ticker (updates only the slider/clock at ~4fps without triggering room-wide context churn)
  useEffect(() => {
    const interval = setInterval(() => {
      setDisplayTime(getCurrentEstimatedTime());
    }, 250);
    return () => clearInterval(interval);
  }, [getCurrentEstimatedTime]);

  useEffect(() => {
    if (!lastActorBanner) return undefined;
    const t = setTimeout(() => setLastActorBanner(''), 2500);
    return () => clearTimeout(t);
  }, [lastActorBanner]);

  useEffect(() => {
    return () => {
      if (remoteGuardTimerRef.current) clearTimeout(remoteGuardTimerRef.current);
    };
  }, []);

  const sendCommand = useCallback(
    (eventName, targetTime, rate = playbackRate) => {
      if (!socket || !canControl) return;
      const safeTime = Math.max(0, Number.isFinite(targetTime) ? targetTime : 0);
      socket.emit(eventName, {
        currentTime: safeTime,
        playbackRate: rate,
        commandId: makeCommandId(),
      });
    },
    [canControl, playbackRate, socket]
  );

  const play = useCallback(() => {
    const current = getCurrentEstimatedTime();
    sendCommand(SOCKET_EVENTS.PLAYBACK_PLAY, current);
  }, [getCurrentEstimatedTime, sendCommand]);

  const pause = useCallback(() => {
    const current = getCurrentEstimatedTime();
    sendCommand(SOCKET_EVENTS.PLAYBACK_PAUSE, current);
  }, [getCurrentEstimatedTime, sendCommand]);

  const togglePlay = useCallback(() => {
    if (isPlaying) {
      pause();
    } else {
      play();
    }
  }, [isPlaying, pause, play]);

  const seekTo = useCallback(
    (seconds) => {
      const clamped = duration > 0 ? Math.min(Math.max(0, seconds), duration) : Math.max(0, seconds);
      sendCommand(SOCKET_EVENTS.PLAYBACK_SEEK, clamped);
    },
    [duration, sendCommand]
  );

  const seekBy = useCallback(
    (deltaSeconds) => {
      const target = getCurrentEstimatedTime() + deltaSeconds;
      seekTo(target);
    },
    [getCurrentEstimatedTime, seekTo]
  );

  const changeRate = useCallback(
    (nextRate) => {
      const current = getCurrentEstimatedTime();
      sendCommand(SOCKET_EVENTS.PLAYBACK_RATE, current, nextRate);
    },
    [getCurrentEstimatedTime, sendCommand]
  );

  const requestSync = useCallback(() => {
    if (socket) {
      socket.emit(SOCKET_EVENTS.PLAYBACK_SYNC, {});
    }
  }, [socket]);

  // Guarded host video element listeners (if user uses spacebar or native media keys)
  const onHostNativePlay = useCallback(() => {
    if (role !== ROLES.HOST || isApplyingRemoteRef.current) return;
    play();
  }, [play, role]);

  const onHostNativePause = useCallback(() => {
    if (role !== ROLES.HOST || isApplyingRemoteRef.current) return;
    pause();
  }, [pause, role]);

  return {
    displayTime,
    isPlaying,
    playbackRate,
    lastActorBanner,
    play,
    pause,
    togglePlay,
    seekTo,
    seekBy,
    changeRate,
    requestSync,
    onHostNativePlay,
    onHostNativePause,
  };
}
