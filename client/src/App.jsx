import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { WatchPartyProvider } from './context/WatchPartyContext';
import { LandingPage } from './pages/LandingPage';
import { CreateRoomPage } from './pages/CreateRoomPage';
import { JoinRoomPage } from './pages/JoinRoomPage';
import { WatchRoomPage } from './pages/WatchRoomPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/create" element={<CreateRoomPage />} />
      <Route path="/join" element={<JoinRoomPage />} />
      <Route path="/join/:code" element={<JoinRoomPage />} />
      <Route path="/room/:code" element={<WatchRoomPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <WatchPartyProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </WatchPartyProvider>
  );
}
