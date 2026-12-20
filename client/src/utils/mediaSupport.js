export function checkBrowserStreamingSupport() {
  const hasWebRTC = typeof window !== 'undefined' && typeof window.RTCPeerConnection !== 'undefined';
  const testVideo =
    typeof document !== 'undefined' ? document.createElement('video') : null;
  const hasCaptureStream = Boolean(
    testVideo &&
      (typeof testVideo.captureStream === 'function' ||
        typeof testVideo.mozCaptureStream === 'function')
  );
  const hasMediaDevices =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);

  const isSecure =
    typeof window !== 'undefined'
      ? window.isSecureContext ||
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1'
      : true;

  return {
    hasWebRTC,
    hasCaptureStream,
    hasMediaDevices,
    isSecure,
  };
}

export function captureVideoElementStream(videoElement) {
  if (!videoElement) {
    throw new Error('Video player element is not ready.');
  }
  let stream = null;
  if (typeof videoElement.captureStream === 'function') {
    stream = videoElement.captureStream(24);
  } else if (typeof videoElement.mozCaptureStream === 'function') {
    stream = videoElement.mozCaptureStream(24);
  } else {
    throw new Error(
      'Your browser does not support video.captureStream(). Please use Google Chrome or Edge on a desktop/laptop to host.'
    );
  }

  // Hint WebRTC encoder to preserve movie motion and clarity
  stream.getVideoTracks().forEach((track) => {
    try {
      if ('contentHint' in track) {
        track.contentHint = 'motion';
      }
    } catch {
      // Ignore read-only contentHint implementations
    }
  });

  return stream;
}

const SUPPORTED_EXTENSIONS = ['.mp4', '.m4v', '.webm', '.ogg', '.ogv', '.mov', '.mkv'];

export function validateLocalMovieFile(file) {
  if (!file) {
    return { valid: false, error: 'No file selected.' };
  }

  const lowerName = file.name.toLowerCase();
  const hasSupportedExt = SUPPORTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
  const isVideoMime = file.type.startsWith('video/');

  if (!isVideoMime && !hasSupportedExt) {
    return {
      valid: false,
      error:
        'Unsupported file type. Please choose a browser-compatible MP4, WebM, or Ogg video file.',
    };
  }

  if (file.size === 0) {
    return { valid: false, error: 'The selected video file is empty.' };
  }

  return { valid: true };
}
