import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WatchPartyProvider } from './context/WatchPartyContext';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { CreateRoomPage } from './pages/CreateRoomPage';
import { JoinRoomPage } from './pages/JoinRoomPage';
import { WatchRoomPage } from './pages/WatchRoomPage';

function ProtectedRoute({ children }) {
  const { authEnabled, user, loading } = useAuth();
  const location = useLocation();

  if (!authEnabled) {
    return children;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-cinema-bg text-zinc-300">
        Checking account session...
      </div>
    );
  }

  if (!user) {
    const redirectTarget = encodeURIComponent(
      `${location.pathname}${location.search || ''}`
    );
    return <Navigate to={`/login?redirect=${redirectTarget}`} replace />;
  }

  return children;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/create"
        element={
          <ProtectedRoute>
            <CreateRoomPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/join"
        element={
          <ProtectedRoute>
            <JoinRoomPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/join/:code"
        element={
          <ProtectedRoute>
            <JoinRoomPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/room/:code"
        element={
          <ProtectedRoute>
            <WatchRoomPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <WatchPartyProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
      </WatchPartyProvider>
    </AuthProvider>
  );
}
