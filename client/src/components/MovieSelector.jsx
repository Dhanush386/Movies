import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Film,
  FolderOpen,
  ListVideo,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  X,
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
  queue = [],
  autoPlayNext = true,
  onToggleAutoPlayNext,
  onAddMoviesToQueue,
  onPlayQueuedMovie,
  onRemoveFromQueue,
  onMoveQueueItem,
  onClearQueue,
  compact = false,
}) {
  const singleInputRef = useRef(null);
  const inputRef = useRef(null);
  const queueInputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const handlePrimaryFiles = (files) => {
    if (!files || files.length === 0) return;
    if (files.length > 1 && onAddMoviesToQueue) {
      onAddMoviesToQueue(files);
    } else {
      onSelectFile(files[0]);
    }
  };

  const handleQueueFiles = (files) => {
    if (!files || files.length === 0) return;
    if (onAddMoviesToQueue) {
      onAddMoviesToQueue(files);
    } else {
      onSelectFile(files[0]);
    }
  };

  return (
    <div className={`theater-card relative z-10 ${compact ? 'p-4' : 'p-5 sm:p-6'}`}>
      <input
        ref={singleInputRef}
        type="file"
        accept="video/mp4,video/webm,video/ogg,.mp4,.m4v,.webm,.ogv,.mov"
        className="hidden"
        data-testid="movie-single-file-input"
        onChange={(e) => {
          handlePrimaryFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <input
        ref={inputRef}
        type="file"
        multiple
        accept="video/mp4,video/webm,video/ogg,.mp4,.m4v,.webm,.ogv,.mov"
        className="hidden"
        data-testid="movie-file-input"
        onChange={(e) => {
          handlePrimaryFiles(e.target.files);
          e.target.value = '';
        }}
      />

      <input
        ref={queueInputRef}
        type="file"
        multiple
        accept="video/mp4,video/webm,video/ogg,.mp4,.m4v,.webm,.ogv,.mov"
        className="hidden"
        data-testid="movie-queue-input"
        onChange={(e) => {
          handleQueueFiles(e.target.files);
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
            handlePrimaryFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-7 text-center transition ${
            dragging
              ? 'border-blue-400 bg-[#1f2de6]/10'
              : 'border-cinema-border bg-cinema-bg/50 hover:border-blue-500/50'
          }`}
        >
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#1f2de6]/15 text-blue-400">
            <Film className="h-6 w-6" />
          </div>
          <h3 className="text-base font-semibold text-white">
            Select a Local Movie
          </h3>
          <p className="mt-1 max-w-md text-xs sm:text-sm text-zinc-400">
            Choose one MP4 or WebM movie, or add multiple movies to watch in a row.
            Files stay on your device and stream directly via WebRTC.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => singleInputRef.current?.click()}
              className="btn-primary"
            >
              <FolderOpen className="h-4 w-4" />
              Choose Movie
            </button>
            {onAddMoviesToQueue && (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="btn-theater-secondary"
              >
                <ListVideo className="h-4 w-4" />
                Select Multiple Movies
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                {loading ? (
                  <Loader2 className="h-4 w-4 shrink-0 animate-spin text-blue-400" />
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
                    className="h-full rounded-full bg-[#1f2de6] transition-all duration-300"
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
                  className="h-9 rounded-xl border border-cinema-border bg-cinema-elevated px-2.5 text-xs font-medium text-zinc-200 focus:border-blue-500 focus:outline-none"
                >
                  <option value="fullhd">Full HD 1080p (~9 Mbps)</option>
                  <option value="hd">HD 720p/1080p (~5.5 Mbps)</option>
                  <option value="balanced">Balanced (~2.5 Mbps)</option>
                  <option value="saver">Data Saver (~1.2 Mbps)</option>
                  <option value="auto">Auto (Uncapped)</option>
                </select>
              )}
              {onAddMoviesToQueue && (
                <button
                  type="button"
                  onClick={() => queueInputRef.current?.click()}
                  className="btn-primary !px-3.5 !py-2 text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add to Queue
                </button>
              )}
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="btn-theater-secondary !px-3.5 !py-2 text-xs"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Change Movie
              </button>
            </div>
          </div>

          {/* Up Next Queue List */}
          {queue.length > 0 && (
            <div className="rounded-xl border border-cinema-border/80 bg-cinema-bg/60 p-3">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                  <ListVideo className="h-4 w-4 text-blue-400" />
                  <span>Up Next ({queue.length})</span>
                </div>

                <div className="flex items-center gap-3">
                  {onToggleAutoPlayNext && (
                    <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-zinc-300">
                      <input
                        type="checkbox"
                        checked={autoPlayNext}
                        onChange={(e) => onToggleAutoPlayNext(e.target.checked)}
                        className="h-3.5 w-3.5 rounded accent-[#1f2de6]"
                      />
                      Auto-play next
                    </label>
                  )}
                  {onClearQueue && (
                    <button
                      type="button"
                      onClick={onClearQueue}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400 transition hover:text-red-300"
                    >
                      <Trash2 className="h-3 w-3" />
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <ul className="space-y-1.5">
                {queue.map((item, idx) => (
                  <li
                    key={item.id}
                    className="flex items-center justify-between gap-2 rounded-lg border border-cinema-border/60 bg-cinema-elevated/60 px-2.5 py-2"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-[#1f2de6]/20 font-mono text-[10px] font-semibold text-blue-300">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <p
                          className="truncate text-xs font-medium text-zinc-100"
                          title={item.title}
                        >
                          {item.title}
                        </p>
                        <p className="text-[10px] text-zinc-400">
                          {formatFileSize(item.size)}
                        </p>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      {onPlayQueuedMovie && (
                        <button
                          type="button"
                          onClick={() => onPlayQueuedMovie(item.id)}
                          aria-label={`Play ${item.title} now`}
                          title="Play now"
                          className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1f2de6]/25 text-blue-300 transition hover:bg-[#1f2de6] hover:text-white"
                        >
                          <Play className="h-3 w-3 fill-current" />
                        </button>
                      )}
                      {onMoveQueueItem && (
                        <>
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => onMoveQueueItem(item.id, -1)}
                            aria-label={`Move ${item.title} up`}
                            title="Move up"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-cinema-border text-zinc-300 transition hover:border-blue-500/50 disabled:opacity-30"
                          >
                            <ChevronUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === queue.length - 1}
                            onClick={() => onMoveQueueItem(item.id, 1)}
                            aria-label={`Move ${item.title} down`}
                            title="Move down"
                            className="flex h-7 w-7 items-center justify-center rounded-lg border border-cinema-border text-zinc-300 transition hover:border-blue-500/50 disabled:opacity-30"
                          >
                            <ChevronDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      {onRemoveFromQueue && (
                        <button
                          type="button"
                          onClick={() => onRemoveFromQueue(item.id)}
                          aria-label={`Remove ${item.title} from queue`}
                          title="Remove"
                          className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-red-500/15 hover:text-red-300"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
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
