import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Film,
  FolderOpen,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { formatDuration, formatFileSize } from '../utils/formatters';

export function MovieSelector({
  movieTitle,
  fileSize,
  duration,
  resolution,
  loadProgress,
  ready,
  loading,
  error,
  support,
  streamQuality = 'hd',
  onChangeStreamQuality,
  onSelectFile,
  compact = false,
}) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (files) => {
    const file = files?.[0];
    if (file) {
      onSelectFile(file);
    }
  };

  return (
    <div className={`glass-card ${compact ? 'p-4' : 'p-5 sm:p-6'}`}>
      <input
        ref={inputRef}
        type="file"
        accept="video/mp4,video/webm,video/ogg,.mp4,.m4v,.webm,.ogv,.mov"
        className="hidden"
        data-testid="movie-file-input"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {!support.hasCaptureStream && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs sm:text-sm text-amber-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <span>
            This browser does not support <code className="font-mono">captureStream()</code>.
            Please host from Google Chrome or Microsoft Edge on a laptop or desktop.
          </span>
        </div>
      )}

      {!movieTitle ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            handleFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-7 text-center transition ${
            dragging
              ? 'border-violet-400 bg-violet-500/10'
              : 'border-cinema-border bg-cinema-bg/50 hover:border-violet-500/50'
          }`}
        >
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-violet-500/15 text-violet-400">
            <Film className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-white">
            Select a Local Movie File
          </h3>
          <p className="mt-1 max-w-md text-xs sm:text-sm text-zinc-400">
            Choose an MP4 or WebM file from your computer. It stays on your device and
            streams directly via WebRTC.
          </p>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="btn-primary mt-4"
          >
            <FolderOpen className="h-4 w-4" />
            Choose Movie File
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              {loading ? (
                <Loader2 className="h-4 w-4 shrink-0 animate-spin text-violet-400" />
              ) : ready ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
              ) : (
                <Film className="h-4 w-4 shrink-0 text-zinc-400" />
              )}
              <span className="truncate text-sm font-semibold text-white" title={movieTitle}>
                {movieTitle}
              </span>
            </div>

            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
              <span>{formatFileSize(fileSize)}</span>
              {duration > 0 && <span>Duration: {formatDuration(duration)}</span>}
              {resolution && <span>{resolution}</span>}
              {loading && <span>Loading {loadProgress}%</span>}
            </div>

            {loading && (
              <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-cinema-bg">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500 transition-all duration-300"
                  style={{ width: `${loadProgress}%` }}
                />
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onChangeStreamQuality && (
              <select
                aria-label="Stream quality"
                value={streamQuality}
                onChange={(e) => onChangeStreamQuality(e.target.value)}
                className="h-9 rounded-xl border border-cinema-border bg-cinema-elevated px-2.5 text-xs font-medium text-zinc-200 focus:border-violet-500 focus:outline-none"
              >
                <option value="fullhd">Full HD 1080p (~9 Mbps)</option>
                <option value="hd">HD 720p/1080p (~5.5 Mbps)</option>
                <option value="balanced">Balanced (~2.5 Mbps)</option>
                <option value="saver">Data Saver (~1.2 Mbps)</option>
                <option value="auto">Auto (Uncapped)</option>
              </select>
            )}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="btn-secondary !px-3.5 !py-2 text-xs"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Change Movie
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs sm:text-sm text-red-300"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
