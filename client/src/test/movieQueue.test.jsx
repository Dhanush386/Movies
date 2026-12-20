import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MovieSelector } from '../components/MovieSelector';

describe('MovieSelector Queue UI', () => {
  const baseProps = {
    movieTitle: 'Movie-One.mp4',
    fileSize: 1024 * 1024 * 500,
    duration: 5400,
    resolution: '1920×1080',
    loadProgress: 100,
    ready: true,
    loading: false,
    error: '',
    support: { hasWebRTC: true, hasCaptureStream: true },
    onSelectFile: vi.fn(),
    queue: [
      { id: 'q1', title: 'Movie-Two.mp4', size: 1024 * 1024 * 600 },
      { id: 'q2', title: 'Movie-Three.webm', size: 1024 * 1024 * 450 },
    ],
    autoPlayNext: true,
    onToggleAutoPlayNext: vi.fn(),
    onAddMoviesToQueue: vi.fn(),
    onPlayQueuedMovie: vi.fn(),
    onRemoveFromQueue: vi.fn(),
    onMoveQueueItem: vi.fn(),
    onClearQueue: vi.fn(),
  };

  it('renders queued movies and handles reorder, play now, remove, and clear actions', () => {
    render(<MovieSelector {...baseProps} />);

    expect(screen.getByText('Up Next (2)')).toBeInTheDocument();
    expect(screen.getByText('Movie-Two.mp4')).toBeInTheDocument();
    expect(screen.getByText('Movie-Three.webm')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Play Movie-Two.mp4 now'));
    expect(baseProps.onPlayQueuedMovie).toHaveBeenCalledWith('q1');

    fireEvent.click(screen.getByLabelText('Move Movie-Three.webm up'));
    expect(baseProps.onMoveQueueItem).toHaveBeenCalledWith('q2', -1);

    fireEvent.click(screen.getByLabelText('Remove Movie-Two.mp4 from queue'));
    expect(baseProps.onRemoveFromQueue).toHaveBeenCalledWith('q1');

    fireEvent.click(screen.getByRole('button', { name: /clear/i }));
    expect(baseProps.onClearQueue).toHaveBeenCalled();

    fireEvent.click(screen.getByLabelText(/auto-play next/i));
    expect(baseProps.onToggleAutoPlayNext).toHaveBeenCalledWith(false);
  });
});
