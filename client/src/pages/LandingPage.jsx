import React from 'react';
import { Link } from 'react-router-dom';
import {
  Film,
  Lock,
  MessageSquare,
  Mic,
  MonitorSmartphone,
  Play,
  Radio,
  Share2,
  Sparkles,
  Users,
} from 'lucide-react';
import { Navbar } from '../components/Navbar';
import { Logo } from '../components/Logo';

const STEPS = [
  {
    step: '01',
    title: 'Create a Private Room',
    description:
      'Enter your name on your laptop to generate a secure 6-character watch code and shareable link.',
    icon: Sparkles,
  },
  {
    step: '02',
    title: 'Select Your Local Movie',
    description:
      'Pick any browser-supported MP4 or WebM movie directly from your computer — nothing is uploaded to the cloud.',
    icon: Film,
  },
  {
    step: '03',
    title: 'Friend Joins on Any Device',
    description:
      'Your friend opens CineSync in Chrome on Android or Safari on iPhone, enters the code, and taps Start Watching.',
    icon: MonitorSmartphone,
  },
  {
    step: '04',
    title: 'Watch, Talk & Chat in Sync',
    description:
      'Both of you watch the exact same timestamp, hear movie audio, control playback, chat, and talk over voice.',
    icon: Radio,
  },
];

const FEATURES = [
  {
    title: 'Peer-to-Peer WebRTC Streaming',
    description:
      'Streams video and audio directly from your laptop to your friend’s phone with STUN/TURN relay fallback across states.',
    icon: Play,
  },
  {
    title: 'Zero Cloud Uploads',
    description:
      'Your movie file stays 100% local on your machine. No waiting for multi-gigabyte uploads and no server storage.',
    icon: Lock,
  },
  {
    title: 'Authoritative Playback Sync',
    description:
      'Play, pause, or seek from either laptop or phone. Server-sequenced state keeps both screens aligned.',
    icon: Users,
  },
  {
    title: 'Two-Way Voice Calling',
    description:
      'Optional crystal-clear WebRTC voice channel with echo cancellation, noise suppression, and quick mute controls.',
    icon: Mic,
  },
  {
    title: 'Real-Time Watch Chat',
    description:
      'React and message live with timestamps, mobile-friendly keyboard layout, and instant delivery.',
    icon: MessageSquare,
  },
  {
    title: 'Mobile-First Responsive UI',
    description:
      'Built for Windows/Mac laptops as host and Android Chrome or iPhone Safari as guest — zero app install required.',
    icon: Share2,
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen flex flex-col bg-cinema-bg text-zinc-100">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="relative overflow-hidden px-4 pt-12 pb-16 sm:px-6 sm:pt-20 sm:pb-24 lg:px-8">
          {/* Ambient radial glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-0 -z-0 h-[420px] w-[760px] -translate-x-1/2 rounded-full bg-gradient-to-b from-violet-600/25 via-purple-700/10 to-transparent blur-3xl"
          />

          <div className="relative z-10 mx-auto max-w-4xl text-center">
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-4 py-1.5 text-xs font-medium text-violet-300">
              <span className="h-2 w-2 rounded-full bg-violet-400 animate-pulse" />
              Private P2P Watch Parties • Laptop to Mobile
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl lg:text-6xl">
              Watch Together,{' '}
              <span className="cinema-gradient-text">Anywhere.</span>
            </h1>

            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-zinc-300 sm:text-lg">
              Distance doesn&apos;t matter when movies bring us together. Stream a local movie
              from your laptop straight to your friend&apos;s phone with synchronized playback,
              live chat, and voice calling.
            </p>

            <div className="mt-8 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:items-center sm:gap-4">
              <Link
                to="/create"
                className="btn-primary w-full py-3.5 text-base sm:w-auto sm:min-w-[200px]"
              >
                <Play className="h-4 w-4 fill-current" />
                Create Room
              </Link>
              <Link
                to="/join"
                className="btn-secondary w-full py-3.5 text-base sm:w-auto sm:min-w-[200px]"
              >
                <Users className="h-4 w-4" />
                Join Room
              </Link>
            </div>

            <p className="mt-4 text-xs text-zinc-500">
              No accounts required • Works in Chrome &amp; iOS Safari • 100% private 2-person rooms
            </p>
          </div>
        </section>

        {/* How It Works */}
        <section className="border-t border-cinema-border/60 bg-cinema-surface/40 px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="text-center">
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                How It Works
              </h2>
              <p className="mt-2 text-sm text-zinc-400 sm:text-base">
                Start your private screening in under a minute.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.step}
                    className="glass-card relative flex flex-col p-6 transition hover:border-violet-500/40"
                  >
                    <div className="mb-4 flex items-center justify-between">
                      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="font-mono text-xs font-semibold text-violet-400/80">
                        STEP {item.step}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-white">{item.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                      {item.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Features */}
        <section className="border-t border-cinema-border/60 px-4 py-16 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-6xl">
            <div className="text-center">
              <h2 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
                Engineered for Real-World Movie Nights
              </h2>
              <p className="mt-2 text-sm text-zinc-400 sm:text-base">
                Built with WebRTC, Socket.IO, and responsive mobile controls from the ground up.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <div
                    key={feature.title}
                    className="glass-card p-6 transition hover:border-violet-500/40"
                  >
                    <div className="mb-4 inline-flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600/20 to-fuchsia-600/20 text-violet-300 border border-violet-500/20">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="text-base font-semibold text-white">{feature.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-400">
                      {feature.description}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-cinema-border/60 bg-cinema-surface/50 px-4 py-8 sm:px-6 lg:px-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row">
          <Logo compact showTagline />
          <p className="text-center text-xs text-zinc-500">
            Peer-to-peer local movie streaming • No files stored on servers
          </p>
        </div>
      </footer>
    </div>
  );
}
