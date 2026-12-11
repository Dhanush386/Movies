import { useCallback, useEffect, useRef, useState } from 'react';
import {
  captureVideoElementStream,
  checkBrowserStreamingSupport,
  validateLocalMovieFile,
} from '../utils/mediaSupport';

export function useLocalMovie(videoRef) {
  const [movieFile, setMovieFile] = useState(null);
  const [objectUrl, setObjectUrl] = useState('');
  const [movieTitle, setMovieTitle] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [duration, setDuration] = useState(0);
  const [resolution, setResolution] = useState('');
  const [loadProgress, setLoadProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const objectUrlRef = useRef('');
  const capturedStreamRef = useRef(null);

  const support = checkBrowserStreamingSupport();

  const cleanupCurrentMovie = useCallback(() => {
    if (capturedStreamRef.current) {
      capturedStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      capturedStreamRef.current = null;
    }

    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = '';
    }

    if (videoRef.current) {
      videoRef.current.removeAttribute('src');
      videoRef.current.load();
    }

    setObjectUrl('');
    setReady(false);
    setLoadProgress(0);
    setDuration(0);
    setResolution('');
  }, [videoRef]);

  useEffect(() => {
    return () => {
      cleanupCurrentMovie();
    };
  }, [cleanupCurrentMovie]);

  const selectMovieFile = useCallback(
    (file) => {
      setError('');

      if (!support.hasWebRTC || !support.hasCaptureStream) {
        setError(
          'Your browser does not support WebRTC captureStream(). Please use Google Chrome or Microsoft Edge on your laptop to stream a local movie.'
        );
        return false;
      }

      const validation = validateLocalMovieFile(file);
      if (!validation.valid) {
        setError(validation.error);
        return false;
      }

      cleanupCurrentMovie();

      const nextUrl = URL.createObjectURL(file);
      objectUrlRef.current = nextUrl;

      setMovieFile(file);
      setObjectUrl(nextUrl);
      setMovieTitle(file.name);
      setFileSize(file.size);
      setLoading(true);
      setReady(false);
      setLoadProgress(15);

      return true;
    },
    [cleanupCurrentMovie, support.hasCaptureStream, support.hasWebRTC]
  );

  const handleLoadedMetadata = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    const dur = Number.isFinite(video.duration) ? video.duration : 0;
    setDuration(dur);
    if (video.videoWidth && video.videoHeight) {
      setResolution(`${video.videoWidth}×${video.videoHeight}`);
    }
    setLoadProgress(65);
  }, [videoRef]);

  const handleLoadedData = useCallback(() => {
    setLoadProgress(90);
  }, []);

  const handleCanPlay = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;

    if (video.videoWidth === 0 && video.videoHeight === 0) {
      setLoading(false);
      setReady(false);
      setError(
        'This file has an unsupported video codec (audio-only or HEVC/MKV unsupported by browser). Please choose an H.264/VP8/VP9 MP4 or WebM file.'
      );
      return;
    }

    setLoadProgress(100);
    setLoading(false);
    setReady(true);
  }, [videoRef]);

  const handleMediaError = useCallback(() => {
    setLoading(false);
    setReady(false);
    setLoadProgress(0);
    setError(
      'Unable to decode this movie file. The container or codec (e.g. HEVC/AC3) may not be supported by your browser. Try an MP4 (H.264/AAC) or WebM file.'
    );
  }, []);

  const getCaptureStream = useCallback(() => {
    const video = videoRef.current;
    if (!video || !ready) return null;

    if (capturedStreamRef.current) {
      const liveTracks = capturedStreamRef.current
        .getTracks()
        .filter((t) => t.readyState === 'live');
      if (liveTracks.length > 0) {
        return capturedStreamRef.current;
      }
    }

    const stream = captureVideoElementStream(video);
    capturedStreamRef.current = stream;
    return stream;
  }, [ready, videoRef]);

  return {
    movieFile,
    objectUrl,
    movieTitle,
    fileSize,
    duration,
    resolution,
    loadProgress,
    ready,
    loading,
    error,
    support,
    selectMovieFile,
    cleanupCurrentMovie,
    getCaptureStream,
    mediaHandlers: {
      onLoadedMetadata: handleLoadedMetadata,
      onLoadedData: handleLoadedData,
      onCanPlay: handleCanPlay,
      onError: handleMediaError,
    },
  };
}
