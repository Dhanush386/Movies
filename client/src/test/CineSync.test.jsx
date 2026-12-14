import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { LandingPage } from '../pages/LandingPage';
import { LoginPage } from '../pages/LoginPage';
import { CreateRoomPage } from '../pages/CreateRoomPage';
import { JoinRoomPage } from '../pages/JoinRoomPage';
import { WatchRoomPage } from '../pages/WatchRoomPage';
import { ChatPanel } from '../components/ChatPanel';
import { VoiceCallPanel } from '../components/VoiceCallPanel';
import { VideoPlayer } from '../components/VideoPlayer';
import { ROLES, STREAM_STATUS } from '@shared/events';

const mockCreateRoom = vi.fn();
const mockJoinRoom = vi.fn();
const mockWatchPartyState = {
  socket: null,
  socketConnected: true,
  room: null,
  participant: null,
  iceServers: [],
  chatMessages: [],
  chatSeenByPeer: {},
  playbackState: null,
  roomError: null,
  roomClosedReason: null,
  kickedReason: null,
  createRoom: mockCreateRoom,
  joinRoom: mockJoinRoom,
  rejoinIfSaved: vi.fn(),
  leaveRoom: vi.fn(),
  closeRoom: vi.fn(),
  kickGuest: vi.fn(),
  updateSettings: vi.fn(),
  sendChatMessage: vi.fn(),
  markChatSeen: vi.fn(),
  clearError: vi.fn(),
  clearEndNotices: vi.fn(),
};

const mockSignIn = vi.fn();
const mockSignUp = vi.fn();
const mockAuthState = {
  authEnabled: false,
  user: null,
  session: null,
  loading: false,
  usage: {
    limit: 3,
    moviesUsed: 0,
    freeRemaining: 3,
    extraCredits: 0,
    isUnlimited: false,
    moviesRemaining: 3,
    monthKey: '',
    resetsAt: '',
  },
  usageLoading: false,
  fetchUsage: vi.fn(),
  updateUsage: vi.fn(),
  signIn: mockSignIn,
  signUp: mockSignUp,
  signOut: vi.fn(),
};

vi.mock('../context/AuthContext', () => ({
  useAuth: () => mockAuthState,
}));

vi.mock('../context/WatchPartyContext', () => ({
  useWatchParty: () => mockWatchPartyState,
}));

vi.mock('../services/socket', () => ({
  fetchRoomStatus: vi.fn(async () => ({
    ok: false,
    status: 404,
    data: { exists: false, error: 'Room not found.' },
  })),
}));

describe('CineSync Frontend Component Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWatchPartyState.room = null;
    mockAuthState.authEnabled = false;
    mockAuthState.user = null;
    mockAuthState.usage = {
      limit: 3,
      moviesUsed: 0,
      freeRemaining: 3,
      extraCredits: 0,
      isUnlimited: false,
      moviesRemaining: 3,
      monthKey: '',
      resetsAt: '',
    };
  });

  it('renders LandingPage with tagline, Create Room, and Join Room CTAs', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', { name: /Watch Together,\s*Anywhere\./i })
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Distance doesn't matter when movies bring us together/i)
    ).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /Create Room/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /Join Room/i }).length).toBeGreaterThan(0);
  });

  it('validates display name on CreateRoomPage and shows generated 6-character code', async () => {
    mockCreateRoom.mockResolvedValueOnce({
      room: { code: 'XYZ789' },
    });

    const { rerender } = render(
      <MemoryRouter>
        <CreateRoomPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Generate Private Room/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/enter your display name/i);

    fireEvent.change(screen.getByLabelText(/Your Display Name/i), {
      target: { value: 'Alex' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Generate Private Room/i }));

    await waitFor(() => {
      expect(mockCreateRoom).toHaveBeenCalledWith('Alex', 6);
    });

    mockWatchPartyState.room = { code: 'XYZ789' };
    rerender(
      <MemoryRouter>
        <CreateRoomPage />
      </MemoryRouter>
    );

    expect(screen.getByTestId('generated-room-code')).toHaveTextContent('XYZ789');
    expect(screen.getByRole('button', { name: /Copy Code/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Share Invitation/i })).toBeInTheDocument();
  });

  it('validates room code on JoinRoomPage', () => {
    render(
      <MemoryRouter>
        <JoinRoomPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Your Display Name/i), {
      target: { value: 'Sam' },
    });
    fireEvent.change(screen.getByLabelText(/6-Character Room Code/i), {
      target: { value: 'AB1' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Join Watch Party/i }));

    expect(screen.getByRole('alert')).toHaveTextContent(/6 characters/i);
  });

  it('renders Guest VideoPlayer with Start Watching button when remote stream is ready', () => {
    const hostVideoRef = { current: null };
    const guestVideoRef = { current: null };
    const mockPlayback = {
      displayTime: 30,
      isPlaying: false,
      playbackRate: 1,
      lastActorBanner: '',
      togglePlay: vi.fn(),
      seekTo: vi.fn(),
      seekBy: vi.fn(),
      changeRate: vi.fn(),
      requestSync: vi.fn(),
      onHostNativePlay: vi.fn(),
      onHostNativePause: vi.fn(),
    };

    render(
      <VideoPlayer
        role={ROLES.GUEST}
        movieTitle="Interstellar.mp4"
        objectUrl=""
        hostVideoRef={hostVideoRef}
        guestVideoRef={guestVideoRef}
        mediaHandlers={{}}
        hasRemoteStream={true}
        streamStatus={STREAM_STATUS.STREAMING}
        streamError=""
        onRetryStream={vi.fn()}
        playback={mockPlayback}
        duration={1200}
        canControl={true}
      />
    );

    expect(screen.getByRole('button', { name: /Start Watching/i })).toBeInTheDocument();
    expect(screen.getByText('Interstellar.mp4')).toBeInTheDocument();
    expect(screen.getByLabelText(/Seek movie timeline/i)).toBeInTheDocument();
  });

  it('renders ChatPanel empty state, sends messages, and displays Seen status', async () => {
    const onSendMessage = vi.fn().mockResolvedValue({ ok: true });
    const { rerender } = render(
      <ChatPanel
        messages={[]}
        currentParticipantId="p1"
        onSendMessage={onSendMessage}
      />
    );

    expect(screen.getByText(/No messages yet/i)).toBeInTheDocument();
    const input = screen.getByLabelText(/Chat message/i);
    fireEvent.change(input, { target: { value: 'Ready for movie night!' } });
    fireEvent.click(screen.getByLabelText(/Send message/i));

    await waitFor(() => {
      expect(onSendMessage).toHaveBeenCalledWith('Ready for movie night!');
    });

    rerender(
      <ChatPanel
        messages={[
          {
            id: 'm1',
            senderId: 'p1',
            senderName: 'Alex',
            senderRole: ROLES.HOST,
            text: 'Ready for movie night!',
            timestamp: 1000,
          },
        ]}
        currentParticipantId="p1"
        chatSeenByPeer={{ p2: { seenByName: 'Sam', lastSeenTimestamp: 1000 } }}
        onSendMessage={onSendMessage}
      />
    );
    expect(screen.getByText('Seen')).toBeInTheDocument();
  });

  it('renders VoiceCallPanel controls and permission error state', () => {
    const onStartCall = vi.fn();
    render(
      <VoiceCallPanel
        inCall={false}
        muted={false}
        voiceStatus="error"
        voiceError="Microphone permission was denied."
        peerInVoice={false}
        onStartCall={onStartCall}
        onToggleMute={vi.fn()}
        onEndCall={vi.fn()}
      />
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/Microphone permission was denied/i);
    fireEvent.click(screen.getByRole('button', { name: /Start Voice Call/i }));
    expect(onStartCall).toHaveBeenCalled();
  });

  it('renders WatchRoomPage mobile navigation tabs and switches panels', () => {
    window.innerWidth = 390;
    mockWatchPartyState.room = {
      code: 'ABC789',
      hostId: 'p1',
      participants: [
        { id: 'p1', role: ROLES.HOST, displayName: 'Alex', online: true, streamStatus: 'idle' },
        { id: 'p2', role: ROLES.GUEST, displayName: 'Sam', online: true, streamStatus: 'waiting_for_host' },
      ],
      settings: { guestCanControlPlayback: true, movieTitle: '', movieDuration: 0 },
    };
    mockWatchPartyState.participant = {
      id: 'p2',
      role: ROLES.GUEST,
      displayName: 'Sam',
      online: true,
    };

    render(
      <MemoryRouter initialEntries={['/room/ABC789']}>
        <Routes>
          <Route path="/room/:code" element={<WatchRoomPage />} />
        </Routes>
      </MemoryRouter>
    );

    const mobileNav = screen.getByRole('navigation', {
      name: /Mobile watch room navigation/i,
    });
    expect(mobileNav).toBeInTheDocument();
    expect(screen.getByText('ABC789')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Participants \(2\)/i }));
    expect(screen.getAllByText(/Watchers \(2\/6\)/i).length).toBeGreaterThan(0);
  });

  it('renders LoginPage with 3 free movies/month badge, validation, and Sign Up toggle', async () => {
    mockAuthState.authEnabled = true;
    mockSignIn.mockResolvedValueOnce({ user: { id: 'u1', email: 'test@gmail.com' } });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/3 movies\/month/i)).toBeInTheDocument();
    const submitSignIn = () =>
      screen.getAllByRole('button', { name: /^Sign In$/i })[1];

    fireEvent.click(submitSignIn());
    expect(screen.getByRole('alert')).toHaveTextContent(/valid email/i);

    fireEvent.change(screen.getByLabelText(/Email Address/i), {
      target: { value: 'test@gmail.com' },
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'secret123' },
    });
    fireEvent.click(submitSignIn());

    await waitFor(() => {
      expect(mockSignIn).toHaveBeenCalledWith('test@gmail.com', 'secret123');
    });

    fireEvent.click(screen.getByRole('button', { name: /Sign Up Free/i }));
    expect(
      screen.getByRole('heading', { name: /Create Free Account/i })
    ).toBeInTheDocument();
  });

  it('disables CreateRoomPage when monthly 3-movie limit is reached and offers upgrade CTA', () => {
    mockAuthState.authEnabled = true;
    mockAuthState.user = { id: 'u1', email: 'test@gmail.com' };
    mockAuthState.usage = {
      limit: 3,
      moviesUsed: 3,
      freeRemaining: 0,
      extraCredits: 0,
      isUnlimited: false,
      moviesRemaining: 0,
      monthKey: '2026-12',
      resetsAt: '',
    };

    render(
      <MemoryRouter>
        <CreateRoomPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('alert')).toHaveTextContent(/3\/3 movies used/i);
    expect(
      screen.getByRole('button', { name: /Get Extra Movies/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Generate Private Room/i })
    ).toBeDisabled();
  });

  it('hides free 0/3 counter and extra pass CTA when account has Unlimited access', () => {
    mockAuthState.authEnabled = true;
    mockAuthState.user = { id: 'admin-1', email: 'dhanush74244@gmail.com' };
    mockAuthState.usage = {
      limit: 3,
      moviesUsed: 0,
      freeRemaining: 3,
      extraCredits: 0,
      isUnlimited: true,
      moviesRemaining: 999,
      monthKey: '2026-12',
      resetsAt: '',
    };

    render(
      <MemoryRouter>
        <CreateRoomPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Unlimited Access Active/i)).toBeInTheDocument();
    expect(
      screen.getByText(/No monthly or device movie limits on your account/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Free used:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/0\/3/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Buy Extra Passes/i })).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /Generate Private Room/i })
    ).not.toBeDisabled();
  });
});
