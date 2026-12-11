-- CineSync Supabase Postgres Schema
-- Run this SQL once in your Supabase Dashboard -> SQL Editor.

create table if not exists public.cinesync_rooms (
  code text primary key,
  host_id uuid not null,
  settings jsonb not null default '{"guestCanControlPlayback":true,"movieTitle":"","movieDuration":0,"movieReady":false}'::jsonb,
  playback jsonb not null default '{"isPlaying":false,"currentTime":0,"playbackRate":1,"seq":0,"updatedAt":0,"lastActorId":null,"lastActorName":null,"lastCommand":"init","recentCommandIds":[]}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.cinesync_participants (
  id uuid primary key,
  room_code text not null references public.cinesync_rooms(code) on delete cascade,
  token text not null,
  role text not null check (role in ('host', 'guest')),
  display_name text not null,
  online boolean not null default true,
  stream_status text not null default 'idle',
  voice_active boolean not null default false,
  voice_muted boolean not null default false,
  joined_at bigint not null,
  disconnected_at bigint
);

create index if not exists idx_cinesync_participants_room
  on public.cinesync_participants(room_code);

create table if not exists public.cinesync_messages (
  id uuid primary key,
  room_code text not null references public.cinesync_rooms(code) on delete cascade,
  sender_id uuid not null,
  sender_name text not null,
  sender_role text not null,
  text text not null,
  timestamp bigint not null
);

create index if not exists idx_cinesync_messages_room_ts
  on public.cinesync_messages(room_code, timestamp asc);

-- Security: Enable Row Level Security (RLS) with no public anon policies.
-- All reads/writes occur strictly through Vercel /api/* Serverless Functions using SUPABASE_SERVICE_ROLE_KEY.
alter table public.cinesync_rooms enable row level security;
alter table public.cinesync_participants enable row level security;
alter table public.cinesync_messages enable row level security;
