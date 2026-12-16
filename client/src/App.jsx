import React from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { WatchPartyProvider } from './context/WatchPartyContext';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { CreateRoomPage } from './pages/CreateRoomPage';
import { JoinRoomPage } from './pages/JoinRoomPage';
import { WatchRoomPage } from './pages/WatchRoomPage';
import { ContactPage, PrivacyPage, RefundPage, TermsPage } from './pages/LegalPages';

function ProtectedRoute({ children }) {
  const { authEnabled, user, loading } = useAuth();
  const location = useLocation();

  if (!authEnabled) {
    return children;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#eef0f3] text-[#0b0c0e]">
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
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/refund" element={<RefundPage />} />
      <Route path="/contact" element={<ContactPage />} />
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
