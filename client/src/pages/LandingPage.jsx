import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { PRICING_PLANS, QUOTA_LIMITS } from '@shared/events';
import { useAuth } from '../context/AuthContext';

const WATCHERS = [
  { initials: 'RM', tone: '1', name: 'Rohan Mehta', sub: 'Windows Chrome · Hosting 1080p stream', st: 'Playing', stClass: '', age: 'Live' },
  { initials: 'KN', tone: '3', name: 'Kavya Nair', sub: 'Android Chrome · TURN connected', st: 'Aligned', stClass: 'is-done', age: '0.1s' },
  { initials: 'DP', tone: '4', name: 'Dev Patel', sub: 'iPhone Safari · Voice unmuted', st: 'Playing', stClass: '', age: 'Live' },
  { initials: 'MI', tone: '2', name: 'Meera Iyer', sub: 'Seeked timeline to 00:42:18', st: 'Syncing', stClass: 'is-you', age: '2m' },
  { initials: 'AR', tone: '5', name: 'Arjun Rao', sub: 'Android Chrome · Read chat receipt', st: 'Aligned', stClass: 'is-done', age: '4m' },
  { initials: 'NV', tone: '3', name: 'Nisha Verma', sub: 'iPadOS Safari · Joined via room link', st: 'Aligned', stClass: 'is-done', age: '6m' },
  { initials: 'KG', tone: '1', name: 'Karan Gill', sub: 'Voice noise suppression active', st: 'Playing', stClass: '', age: '9m' },
  { initials: 'TB', tone: '4', name: 'Tanya Bose', sub: 'Playback rate matched at 1.0x', st: 'Aligned', stClass: 'is-done', age: '12m' },
  { initials: 'SS', tone: '2', name: 'Siddharth Sen', sub: 'Buffer stabilized at 600 ms', st: 'Aligned', stClass: 'is-done', age: '15m' },
];

const STEPS = [
  {
    num: '1',
    title: 'Private room code',
    body: 'Generate a unique 6-character code and shareable link on your laptop.',
  },
  {
    num: '2',
    title: 'Local movie selection',
    body: 'Open an MP4 or WebM file directly from disk with zero cloud uploads.',
  },
  {
    num: '3',
    title: 'Mobile browser join',
    body: 'Guests open Chrome on Android or Safari on iPhone and tap Start Watching.',
  },
  {
    num: '4',
    title: 'Synchronized screening',
    body: 'Shared play, pause, seek, live chat receipts, and two-way voice stay aligned.',
  },
];

const FAQS = [
  {
    q: 'Local movie file privacy',
    a: 'Your selected MP4 or WebM file never leaves your computer except as encrypted peer-to-peer WebRTC video and audio tracks.',
  },
  {
    q: 'Mobile browser app access',
    a: 'No app download is needed. Guests enter the 6-character room code or open the invite link directly in Android Chrome or iOS Safari.',
  },
  {
    q: 'Late-join playback sync',
    a: 'Guests arriving after playback starts receive the live stream immediately and align automatically to the room timestamp.',
  },
  {
    q: 'Monthly CineSync movie quota',
    a: `Every verified account includes ${QUOTA_LIMITS.FREE_MOVIES_PER_MONTH} free watch parties per month. Extra passes (${PRICING_PLANS.map((p) => `₹${p.priceInr}`).join(', ')}) are available via Razorpay.`,
  },
  {
    q: 'CineSync price refunds',
    a: 'If a payment fails or debits twice without crediting movie passes, a full refund returns within 5 to 7 working days.',
  },
];

export function LandingPage() {
  const { authEnabled, user } = useAuth();
  const pack5 = PRICING_PLANS.find((p) => p.id === 'pack_5');
  const pack15 = PRICING_PLANS.find((p) => p.id === 'pack_15');
  const unlimited = PRICING_PLANS.find((p) => p.id === 'monthly_unlimited');

  useEffect(() => {
    if (
      import.meta.env.MODE === 'test' ||
      (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
    ) {
      return;
    }

    let cancelled = false;
    const importPublicAsset = (subpath) => {
      const url = `${window.location.origin}/assets/${subpath}`;
      return import(/* @vite-ignore */ url);
    };

    (async () => {
      try {
        delete document.documentElement.dataset.ready;
        window.tasteBackgrounds?.detect?.();
        const [sys, mot] = await Promise.all([
          importPublicAsset('system.js'),
          importPublicAsset('motion/motion.js'),
        ]);
        if (cancelled) return;
        sys.default?.init?.();
        mot.refresh?.();
      } catch {
        document.documentElement.dataset.ready = '1';
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <header className="nav">
        <div className="wrap nav__bar">
          <a className="skip-link" href="#top">
            Skip to content
          </a>
          <Link className="nav__logo" to="/">
            <img
              src="/favicon.svg"
              alt=""
              aria-hidden="true"
              style={{ width: '24px', height: '24px', borderRadius: '6px' }}
            />
            <span>CineSync</span>
          </Link>

          <nav className="nav__links" aria-label="Main">
            <div className="nav__item">
              <a className="nav__link" href="#features">
                Watch{' '}
                <svg className="chev" viewBox="0 0 12 12" aria-hidden="true">
                  <path
                    d="M3 4.5l3 3 3-3"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </a>
              <div className="nav__menu">
                <div className="wrap grid">
                  <div className="menu-col span-3">
                    <p className="t-label">Screening</p>
                    <a href="#player-room">
                      Synchronized player
                      <span>Shared play, pause, and seek</span>
                    </a>
                    <a href="#features">
                      WebRTC streaming
                      <span>Direct local MP4 and WebM tracks</span>
                    </a>
                  </div>
                  <div className="menu-col span-3">
                    <p className="t-label">Together</p>
                    <a href="#features">
                      Two-way voice
                      <span>Echo-cancelled audio channel</span>
                    </a>
                    <a href="#how-it-works">
                      Mobile browser join
                      <span>Works in Chrome and iOS Safari</span>
                    </a>
                  </div>
                  <Link className="menu-card span-3 start-10" to="/create">
                    <div className="panel panel--lit">
                      <div className="stage stage--fade-br">
                        <div className="at-corner" style={{ '--ax': '24px', '--ay': '24px' }}>
                          <div className="ui ui-panel ui-toggles" data-ui="toggles" data-ui-still>
                            <div className="ui-head">
                              <div className="ui-title">Room permissions</div>
                              <span className="ui-spacer" />
                              <div className="ui-meta">3 of 4 on</div>
                            </div>
                            <ul className="ui-toggles__list">
                              <li className="ui-tg">
                                <span className="ui-tg__text">
                                  <span className="ui-tg__label">Guest playback sync</span>
                                  <span className="ui-tg__sub">Play, pause, and seek</span>
                                </span>
                                <span className="ui-switch is-on" aria-hidden="true">
                                  <i />
                                </span>
                              </li>
                              <li className="ui-tg">
                                <span className="ui-tg__text">
                                  <span className="ui-tg__label">TURN relay fallback</span>
                                  <span className="ui-tg__sub">Cross-state connections</span>
                                </span>
                                <span className="ui-switch is-on" aria-hidden="true">
                                  <i />
                                </span>
                              </li>
                            </ul>
                          </div>
                        </div>
                      </div>
                    </div>
                    <span className="t-card">Host a room</span>
                    <span className="t-small muted">Start in under a minute</span>
                  </Link>
                </div>
              </div>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#features">
                Features
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#pricing">
                Pricing
              </a>
            </div>
            <div className="nav__item">
              <a className="nav__link" href="#faq">
                Questions
              </a>
            </div>
          </nav>

          <div className="nav__actions">
            {authEnabled && !user ? (
              <Link className="nav__link" to="/login">
                Sign In
              </Link>
            ) : (
              <Link className="nav__link" to="/join">
                Join Room
              </Link>
            )}
            <Link className="btn btn--primary" to="/create">
              Create Room
            </Link>
          </div>

          <button className="nav__toggle" type="button" aria-expanded="false" aria-label="Menu">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path
                d="M2 5h14M2 13h14"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
      </header>

      <main id="top">
        {/* Screen 1: Hero Split */}
        <section className="hero hero--split" data-enter aria-labelledby="hero-h">
          <div className="wrap">
            <div className="hero-text grid hero__grid">
              <div className="hero__text span-5">
                <p className="hero__kicker">
                  <span className="dot" aria-hidden="true" />
                  Private P2P watch parties for laptop and mobile
                </p>
                <h1 id="hero-h">Watch party app: Watch Together, Anywhere.</h1>
                <p className="hero__lead">
                  Distance doesn&apos;t matter when movies bring us together. Stream local MP4 or
                  WebM files from your laptop to a phone over WebRTC—3 free rooms a month.
                </p>
                <div className="btn-row">
                  <Link className="btn btn--primary" to="/create">
                    Create Room
                  </Link>
                  <Link className="btn btn--secondary" to="/join">
                    Join Room
                  </Link>
                </div>
              </div>

              <div
                className="hero__media span-6 start-7"
                role="img"
                aria-label="CineSync desktop watch room streaming a movie over WebRTC"
              >
                <div
                  style={{ position: 'absolute', inset: 0, zIndex: 0 }}
                  data-fx="gradient-mesh"
                  data-fx-seed="3"
                  data-fx-params='{"speed":0.22}'
                />
                <div className="stage stage--fade-br">
                  <div
                    className="at-corner to-edge"
                    style={{ '--ax': '44px', '--ay': '44px' }}
                  >
                    <div
                      className="ui ui-panel ui-win"
                      data-ui="window"
                      data-ui-still
                      data-open="Playing"
                      data-work="Syncing"
                      data-done="Aligned"
                    >
                      <div className="ui-win__bar">
                        <span className="ui-dots" aria-hidden="true">
                          <i />
                          <i />
                          <i />
                        </span>
                        <span className="ui-win__crumb">
                          Room K7M2P9 <i>/</i> <b>HD</b>
                        </span>
                        <span className="ui-spacer" />
                        <span className="ui-win__search" aria-hidden="true">
                          <span className="ui-win__ph">600 ms buffer</span>
                        </span>
                      </div>
                      <div className="ui-win__body">
                        <nav className="ui-win__side" aria-hidden="true">
                          <span className="ui-win__nav is-on">
                            Stream<em>2</em>
                          </span>
                          <span className="ui-win__nav">
                            Voice<em>On</em>
                          </span>
                          <span className="ui-win__nav">
                            Chat<em>4</em>
                          </span>
                          <span className="ui-win__label">Tracks</span>
                          <span className="ui-win__nav">Video 1080p</span>
                          <span className="ui-win__nav">Audio Stereo</span>
                        </nav>
                        <div className="ui-win__main">
                          <div className="ui-win__cols" aria-hidden="true">
                            <span>Participant</span>
                            <span>Stream state</span>
                            <span>Sync</span>
                            <span>Time</span>
                          </div>
                          <ul className="ui-win__rows">
                            {WATCHERS.slice(0, 6).map((row) => (
                              <li key={row.name} className="ui-win__row" data-row>
                                <span className="ui-avatar" data-tone={row.tone}>
                                  {row.initials}
                                </span>
                                <span className="ui-win__who">{row.name}</span>
                                <span className="ui-win__sub">{row.sub}</span>
                                <span className={`ui-win__st ${row.stClass}`} data-st>
                                  {row.st}
                                </span>
                                <span className="ui-win__age">{row.age}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="ly-float">
                  <div className="ly-float__row">
                    <span className="ly-live">WebRTC + TURN</span>
                    <span>1080p HD</span>
                  </div>
                  <div className="ly-float__title">Direct laptop-to-mobile stream</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Screen 2: App Frame on Dark Theater Band */}
        <section className="section ground-inverse" id="player-room" aria-labelledby="player-room-h">
          <div className="wrap">
            <div className="grid">
              <div className="span-5">
                <h2 id="player-room-h">
                  One synchronized watch room.{' '}
                  <span className="muted">Host on laptop, join from mobile.</span>
                </h2>
              </div>
              <div className="span-6 start-7 stack-4">
                <p className="t-lead">
                  Server-sequenced play, pause, and seek commands keep every watcher on the same
                  frame while two-way voice and live chat run alongside playback.
                </p>
                <Link className="link" to="/create">
                  Start a screening room
                </Link>
              </div>
            </div>

            <div
              className="ui app fill"
              role="img"
              aria-label="CineSync screening room showing connected watchers alongside live room chat"
              data-ui-pause-host
            >
              <div className="app__pane app__pane--list">
                <div
                  className="ui ui-panel ui-win"
                  data-ui="window"
                  data-ui-still
                  data-open="Playing"
                  data-work="Syncing"
                  data-done="Aligned"
                >
                  <div className="ui-win__bar">
                    <span className="ui-dots" aria-hidden="true">
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className="ui-win__crumb">
                      Watchers <i>/</i> <b>6 seats max</b>
                    </span>
                  </div>
                  <div className="ui-win__body">
                    <div className="ui-win__main">
                      <div className="ui-win__cols" aria-hidden="true">
                        <span>Member</span>
                        <span>Device &amp; stream</span>
                        <span>Status</span>
                        <span>Lag</span>
                      </div>
                      <ul className="ui-win__rows">
                        {WATCHERS.map((row) => (
                          <li key={row.name} className="ui-win__row" data-row>
                            <span className="ui-avatar" data-tone={row.tone}>
                              {row.initials}
                            </span>
                            <span className="ui-win__who">{row.name}</span>
                            <span className="ui-win__sub">{row.sub}</span>
                            <span className={`ui-win__st ${row.stClass}`} data-st>
                              {row.st}
                            </span>
                            <span className="ui-win__age">{row.age}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </div>

              <div className="app__pane app__pane--open" data-ui-loop>
                <div className="ui ui-panel ui-chat" data-ui="chat">
                  <div className="ui-head">
                    <span className="ui-agent" aria-hidden="true" />
                    <div className="ui-title">Room K7M2P9 Chat</div>
                    <span className="ui-chat__online">Connected</span>
                    <span className="ui-spacer" />
                  </div>
                  <div className="ui-chat__body">
                    <div className="ui-chat__day">00:42:18 · Playing at 1.0x</div>
                    <div className="ui-msg ui-msg--me" data-chat-q>
                      <span className="ui-msg__text">
                        Stream looks sharp on Android Chrome now. Audio is clear too.
                      </span>
                    </div>
                    <div className="ui-msg ui-msg--bot" data-chat-a>
                      <span className="ui-agent ui-msg__av" aria-hidden="true" />
                      <span className="ui-msg__col">
                        <span className="ui-chat__answer">
                          Seen by Rohan · Seeking both screens to <b>00:42:18</b> before the next
                          scene starts.
                        </span>
                      </span>
                    </div>
                    <div className="ui-msg ui-msg--me">
                      <span className="ui-msg__text">
                        Synced right away—opening the voice channel now.
                      </span>
                    </div>
                  </div>
                  <div className="ui-chat__input">
                    <span className="ui-chat__ph">Send a message to the room</span>
                    <span className="ui-chat__send" aria-hidden="true">
                      <svg viewBox="0 0 16 16" width="14" height="14">
                        <path
                          d="M8 13V3.5M3.8 7.5 8 3.3l4.2 4.2"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.7"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Screens 3 & 4: Features 2x2 on bg-mist */}
        <section className="section g2 bg-mist" id="features" aria-labelledby="features-h">
          <div className="wrap">
            <div className="group">
              <div className="section-head">
                <h2 id="features-h">
                  Engineered for real watch nights.{' '}
                  <span className="muted">Zero cloud uploads.</span>
                </h2>
              </div>
              <div className="grid">
                <article className="card card--open card--row span-6 m-nolift">
                  <h3>WebRTC peer-to-peer stream</h3>
                  <p>
                    Captures 1080p video and stereo audio from your laptop player with direct P2P
                    and TURN relay fallback across states.
                  </p>
                  <div
                    className="panel panel--lit"
                    data-fx="painterly-landscape"
                    data-fx-seed="11"
                    data-fx-params='{"drift":0}'
                  >
                    <div className="stage stage--fade-b">
                      <div
                        className="at-rise fit to-edge"
                        style={{ '--fit-max': '400px', '--ax': 'max(24px, 50% - 200px)', '--ay': '32px' }}
                        data-ui-loop
                      >
                        <div
                          className="ui ui-panel ui-stat"
                          data-ui="stat"
                          data-from="94"
                          data-to="99"
                          data-suffix="%"
                          data-ui-opts='{"fill":true}'
                        >
                          <div className="ui-stat__head">
                            <div className="ui-stat__top">
                              <span className="ui-stat__label">1080p frame delivery</span>
                              <span className="ui-stat__range">Direct P2P + TURN</span>
                            </div>
                            <div className="ui-stat__line">
                              <span className="ui-stat__num" data-stat-num>
                                99%
                              </span>
                              <span className="ui-chip ui-chip--plain ui-stat__delta">
                                600 ms jitter buffer
                              </span>
                            </div>
                          </div>
                          <div className="ui-stat__chart">
                            <svg
                              className="ui-stat__svg"
                              viewBox="0 0 400 120"
                              preserveAspectRatio="none"
                              aria-hidden="true"
                            >
                              <path
                                className="ui-stat__grid"
                                d="M0 30.5H400M0 60.5H400M0 90.5H400"
                              />
                              <g className="ui-stat__bars">
                                <rect rx="3" x="0" y="34" width="21" height="86" />
                                <rect rx="3" x="29" y="28" width="21" height="92" />
                                <rect rx="3" x="58" y="30" width="21" height="90" />
                                <rect rx="3" x="87" y="24" width="21" height="96" />
                                <rect rx="3" x="116" y="26" width="21" height="94" />
                                <rect rx="3" x="145" y="20" width="21" height="100" />
                                <rect rx="3" x="174" y="22" width="21" height="98" />
                                <rect rx="3" x="204" y="18" width="21" height="102" />
                                <rect rx="3" x="233" y="21" width="21" height="99" />
                                <rect rx="3" x="262" y="17" width="21" height="103" />
                                <rect rx="3" x="291" y="19" width="21" height="101" />
                                <rect rx="3" x="320" y="16" width="21" height="104" />
                                <rect rx="3" x="349" y="15" width="21" height="105" />
                                <rect rx="3" x="378" y="12" width="21" height="108" />
                              </g>
                            </svg>
                            <div className="ui-stat__axis" aria-hidden="true">
                              <span>Start</span>
                              <span>Mid-film</span>
                              <span>Live</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>

                <article className="card card--open card--row span-6 m-nolift">
                  <h3>Echo-free room voice channel</h3>
                  <p>
                    Starts an optional WebRTC audio call on demand with echo cancellation, noise
                    suppression, and one-tap microphone mute.
                  </p>
                  <div
                    className="panel panel--lit"
                    data-fx="painterly-landscape"
                    data-fx-seed="17"
                    data-fx-params='{"drift":0}'
                  >
                    <div className="stage stage--fade-b">
                      <div
                        className="at-rise fit"
                        style={{ '--fit-max': '340px', '--ax': 'max(24px, 50% - 170px)', '--ay': '32px' }}
                      >
                        <div className="ui ui-panel ui-voice" data-ui="voice" data-ui-still>
                          <div className="ui-voice__top">
                            <span className="ui-chip ui-chip--ink">Voice active</span>
                            <span className="ui-spacer" />
                            <span className="ui-voice__time" data-voice-time>
                              14:22
                            </span>
                          </div>
                          <div className="ui-voice__orb" data-voice-orb />
                          <div className="ui-voice__who">
                            <span className="ui-voice__name">Rohan &amp; Kavya</span>
                            <span className="ui-voice__with">Echo cancellation on</span>
                          </div>
                          <div className="ui-voice__cap" data-voice-cap>
                            Pause for ten seconds while I grab popcorn.
                          </div>
                          <div className="ui-voice__bar">
                            <span className="ui-voice__btn" aria-hidden="true">
                              <svg className="ui-icon" viewBox="0 0 16 16">
                                <rect x="6" y="2" width="4" height="8" rx="2" />
                                <path d="M3.5 8a4.5 4.5 0 0 0 9 0M8 12.5V14" />
                              </svg>
                            </span>
                            <span className="ui-voice__wave" aria-hidden="true">
                              <i style={{ '--h': 5 }} />
                              <i style={{ '--h': 9 }} />
                              <i style={{ '--h': 14 }} />
                              <i style={{ '--h': 10 }} />
                              <i style={{ '--h': 16 }} />
                              <i style={{ '--h': 12 }} />
                              <i style={{ '--h': 8 }} />
                            </span>
                            <span className="ui-voice__btn ui-voice__end" aria-hidden="true">
                              <svg className="ui-icon" viewBox="0 0 16 16">
                                <path d="M2.2 9.6c3.4-2.6 8.2-2.6 11.6 0l-1.1 1.9-2.5-.9V8.9a7.5 7.5 0 0 0-4.4 0v1.7l-2.5.9z" />
                              </svg>
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </div>

            <div className="group">
              <div className="grid">
                <article className="card card--open card--row span-6 m-nolift">
                  <h3>Watch-party chat with receipts</h3>
                  <p>
                    Delivers room-only messages in real time with Seen indicators, Enter-to-send,
                    and mobile keyboard-safe scrolling.
                  </p>
                  <div
                    className="panel panel--lit"
                    data-fx="painterly-landscape"
                    data-fx-seed="23"
                    data-fx-params='{"drift":0}'
                  >
                    <div className="stage stage--fade-b">
                      <div
                        className="at-rise fit"
                        style={{ '--fit-max': '400px', '--ax': 'max(24px, 50% - 200px)', '--ay': '32px' }}
                      >
                        <div className="ui ui-panel ui-chat" data-ui="chat" data-ui-still>
                          <div className="ui-head">
                            <span className="ui-agent" aria-hidden="true" />
                            <div className="ui-title">Watch Chat</div>
                            <span className="ui-chat__online">Seen</span>
                          </div>
                          <div className="ui-chat__body">
                            <div className="ui-msg ui-msg--me" data-chat-q>
                              <span className="ui-msg__text">Ready for the ending scene?</span>
                            </div>
                            <div className="ui-msg ui-msg--bot" data-chat-a>
                              <span className="ui-agent ui-msg__av" aria-hidden="true" />
                              <span className="ui-msg__col">
                                <span className="ui-chat__answer">
                                  Press play now—we are synced at <b>1:14:08</b>.
                                </span>
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>

                <article className="card card--open card--row span-6 m-nolift">
                  <h3>Live room permission controls</h3>
                  <p>
                    Hosts manage playback sharing, room capacity up to 6 watchers, guest removal,
                    and mobile fullscreen fit controls.
                  </p>
                  <div
                    className="panel panel--lit"
                    data-fx="painterly-landscape"
                    data-fx-seed="29"
                    data-fx-params='{"drift":0}'
                  >
                    <div className="stage stage--fade-b">
                      <div
                        className="at-right to-edge"
                        style={{ '--ax': '32px', '--ay': '36px' }}
                      >
                        <div className="ui ui-panel ui-toggles" data-ui="toggles" data-ui-still>
                          <div className="ui-head">
                            <div className="ui-title">Room K7M2P9 controls</div>
                            <span className="ui-spacer" />
                            <div className="ui-meta" data-tg-count>
                              3 of 4 on
                            </div>
                          </div>
                          <ul className="ui-toggles__list">
                            <li className="ui-tg">
                              <span className="ui-tg__text">
                                <span className="ui-tg__label">Shared playback controls</span>
                                <span className="ui-tg__sub">Guests can pause or seek</span>
                              </span>
                              <button
                                className="ui-switch is-on"
                                type="button"
                                role="switch"
                                aria-checked="true"
                                aria-label="Shared playback controls"
                              >
                                <i />
                              </button>
                            </li>
                            <li className="ui-tg">
                              <span className="ui-tg__text">
                                <span className="ui-tg__label">600 ms jitter smoothing</span>
                                <span className="ui-tg__sub">Prevents mobile stutter</span>
                              </span>
                              <button
                                className="ui-switch is-on"
                                type="button"
                                role="switch"
                                aria-checked="true"
                                aria-label="Jitter smoothing"
                              >
                                <i />
                              </button>
                            </li>
                            <li className="ui-tg">
                              <span className="ui-tg__text">
                                <span className="ui-tg__label">Auto-lock room at capacity</span>
                                <span className="ui-tg__sub">Max 6 watchers per code</span>
                              </span>
                              <button
                                className="ui-switch is-on"
                                type="button"
                                role="switch"
                                aria-checked="true"
                                aria-label="Auto lock room at capacity"
                              >
                                <i />
                              </button>
                            </li>
                          </ul>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            </div>
          </div>
        </section>

        {/* Screen 5: How It Works with Dealt Moment (iris-opens) */}
        <section
          className="section ground-surface"
          id="how-it-works"
          data-moment="iris-opens"
          data-moment-opts='{"from":"base"}'
          aria-labelledby="steps-h"
        >
          <div className="wrap">
            <div className="grid grid--top">
              <div className="span-5 stack-5">
                <h2 id="steps-h">
                  Four steps to screen together.{' '}
                  <span className="muted">No app install for guests.</span>
                </h2>
                <ul className="rows">
                  {STEPS.map((item) => (
                    <li key={item.num}>
                      <span className="rows__name">{item.title}</span>
                      <span className="rows__value muted">0{item.num}</span>
                      <p>{item.body}</p>
                    </li>
                  ))}
                </ul>
                <dl className="stats" style={{ marginTop: '12px' }}>
                  <div>
                    <dt className="t-small muted">Free parties / month</dt>
                    <dd className="t-stat">{QUOTA_LIMITS.FREE_MOVIES_PER_MONTH}</dd>
                  </div>
                  <div>
                    <dt className="t-small muted">Max watchers</dt>
                    <dd className="t-stat">6</dd>
                  </div>
                  <div>
                    <dt className="t-small muted">Server storage</dt>
                    <dd className="t-stat">0 MB</dd>
                  </div>
                </dl>
              </div>

              <div className="frame frame--split span-6 start-7 frame--lit">
                <div className="stage stage--fade-b">
                  <div
                    className="at-rise fit to-edge"
                    style={{ '--fit-max': '440px', '--ax': 'max(24px, 50% - 220px)', '--ay': '48px' }}
                  >
                    <div className="ui ui-panel ui-checks" data-ui="checklist" data-ui-still>
                      <div className="ui-checks__head">
                        <div className="ui-title">Watch party launch checklist</div>
                        <span className="ui-spacer" />
                        <div className="ui-meta" data-checks-count>
                          4 of 4
                        </div>
                      </div>
                      <div className="ui-checks__bar">
                        <i data-checks-bar style={{ '--k': 1 }} />
                      </div>
                      <ul className="ui-checks__list">
                        <li className="ui-check is-done">
                          <span className="ui-check__box">
                            <svg viewBox="0 0 16 16">
                              <path d="m4.5 8.2 2.3 2.3 4.7-5" />
                            </svg>
                          </span>
                          <span className="ui-check__label">Generate 6-character code K7M2P9</span>
                        </li>
                        <li className="ui-check is-done">
                          <span className="ui-check__box">
                            <svg viewBox="0 0 16 16">
                              <path d="m4.5 8.2 2.3 2.3 4.7-5" />
                            </svg>
                          </span>
                          <span className="ui-check__label">Select local MP4 or WebM file</span>
                        </li>
                        <li className="ui-check is-done">
                          <span className="ui-check__box">
                            <svg viewBox="0 0 16 16">
                              <path d="m4.5 8.2 2.3 2.3 4.7-5" />
                            </svg>
                          </span>
                          <span className="ui-check__label">Friend opens invite on phone</span>
                        </li>
                        <li className="ui-check is-done">
                          <span className="ui-check__box">
                            <svg viewBox="0 0 16 16">
                              <path d="m4.5 8.2 2.3 2.3 4.7-5" />
                            </svg>
                          </span>
                          <span className="ui-check__label">Stream video, audio, chat, and voice</span>
                        </li>
                      </ul>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Screen 6: Pricing */}
        <section className="section" id="pricing" aria-labelledby="pricing-h">
          <div className="wrap">
            <div className="section-head">
              <h2 id="pricing-h">
                Pricing.{' '}
                <span className="muted">
                  Three free movies every month, or add passes from ₹{pack5?.priceInr || 49}.
                </span>
              </h2>
            </div>

            <div className="grid">
              <article className="card card--plan plan span-4 m-nolift">
                <div className="plan__name">Free Plan</div>
                <div className="plan__price">
                  ₹0 <small>/month</small>
                </div>
                <p className="plan__for">
                  For weekend movie nights between laptop and mobile across states.
                </p>
                <Link className="plan__btn" to="/create">
                  Start Free
                </Link>
                <ul className="plan__list">
                  <li>{QUOTA_LIMITS.FREE_MOVIES_PER_MONTH} free watch parties per month</li>
                  <li>1080p WebRTC video and stereo audio</li>
                  <li>Synchronized playback, chat, and voice</li>
                </ul>
              </article>

              <article
                className="card card--plan plan is-featured span-4 m-nolift"
                data-glow="edge-glow"
              >
                <div className="plan__name">
                  {pack15?.name || '15 Movie Pack'} <span className="plan__badge">Popular</span>
                </div>
                <div className="plan__price">
                  ₹{pack15?.priceInr || 99} <small>one-time</small>
                </div>
                <p className="plan__for">
                  15 extra passes (5-pack also ₹{pack5?.priceInr || 49} in checkout).
                </p>
                <Link className="plan__btn plan__btn--primary" to="/create?upgrade=1">
                  Get {pack15?.name || '15 Movie Pack'}
                </Link>
                <ul className="plan__list">
                  <li>15 extra passes beyond monthly free quota</li>
                  <li>Priority P2P and TURN relay connectivity</li>
                  <li>UPI, Cards, and Netbanking via Razorpay</li>
                </ul>
              </article>

              <article className="card card--plan plan span-4 m-nolift">
                <div className="plan__name">{unlimited?.name || 'Unlimited Month'}</div>
                <div className="plan__price">
                  ₹{unlimited?.priceInr || 149} <small>/30 days</small>
                </div>
                <p className="plan__for">
                  For daily screenings with zero monthly or multi-device limits.
                </p>
                <Link className="plan__btn" to="/create?upgrade=1">
                  Get Unlimited Pass
                </Link>
                <ul className="plan__list">
                  <li>Unlimited watch rooms for 30 days</li>
                  <li>Bypasses monthly and device quotas</li>
                  <li>Instant activation through Razorpay</li>
                </ul>
              </article>
            </div>
          </div>
        </section>

        {/* Screen 7: Open FAQ */}
        <section className="section ground-surface" id="faq" aria-labelledby="faq-h">
          <div className="wrap">
            <div className="grid">
              <div className="span-5 stack-4">
                <h2 id="faq-h">Questions</h2>
                <p className="t-lead">
                  Answers on local file privacy, mobile browser support, monthly quotas, and
                  refunds.
                </p>
                <Link className="link" to="/contact">
                  Contact support
                </Link>
                <div className="ui ui-notify" data-ui="notify" data-ui-still style={{ marginTop: '16px' }}>
                  <ul className="ui-notify__list">
                    <li className="ui-note">
                      <span className="ui-agent ui-note__av" aria-hidden="true" />
                      <span className="ui-note__text">
                        <span className="ui-note__title">
                          Razorpay UPI verified<time>now</time>
                        </span>
                        <span className="ui-note__body">Extra passes credit immediately</span>
                      </span>
                    </li>
                    <li className="ui-note">
                      <span className="ui-avatar ui-note__av" data-tone="3">
                        CS
                      </span>
                      <span className="ui-note__text">
                        <span className="ui-note__title">
                          Support response within 24h<time>help</time>
                        </span>
                        <span className="ui-note__body">Local MP4 files stay on host disk</span>
                      </span>
                    </li>
                  </ul>
                </div>
              </div>
              <div className="faq span-6 start-7">
                {FAQS.map((item) => (
                  <div key={item.q} className="faq__item">
                    <h3>{item.q}</h3>
                    <p>{item.a}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Screen 8: Close + Statement Footer */}
      <footer className="footer closing footer--statement" aria-labelledby="close-h">
        <div className="wrap">
          <div className="closing__cta close--type">
            <div className="section-head">
              <h2 id="close-h">Host a private screening from your laptop</h2>
              <p className="t-small muted" style={{ marginTop: '8px' }}>
                Three free watch parties every month. Guests join in Chrome or Safari.
              </p>
            </div>
            <Link className="btn btn--primary btn--xl btn--wide" to="/create">
              <span>Create Room</span>
              <svg className="m-arrow" viewBox="0 0 12 12" aria-hidden="true">
                <path className="m-arrow__stem" d="M1 6h8" />
                <path className="m-arrow__head" d="M4.5 2.5 8 6l-3.5 3.5" />
              </svg>
            </Link>
          </div>

          <div className="closing__links">
            <div className="grid">
              <div className="span-4 stack-4">
                <Link className="nav__logo" to="/">
                  <img
                    src="/favicon.svg"
                    alt=""
                    aria-hidden="true"
                    style={{ width: '24px', height: '24px', borderRadius: '6px' }}
                  />
                  <span>CineSync</span>
                </Link>
                <p className="footer__lede">Watch Together, Anywhere. Peer-to-peer local movie streaming.</p>
              </div>
              <div className="span-2 footer__col">
                <h4>Product</h4>
                <ul>
                  <li>
                    <a href="#player-room">Watch Room</a>
                  </li>
                  <li>
                    <a href="#features">Features</a>
                  </li>
                  <li>
                    <a href="#how-it-works">How It Works</a>
                  </li>
                  <li>
                    <a href="#pricing">Pricing</a>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h4>Account</h4>
                <ul>
                  <li>
                    <Link to="/create">Create Room</Link>
                  </li>
                  <li>
                    <Link to="/join">Join Room</Link>
                  </li>
                  <li>
                    <Link to="/login">Sign In</Link>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h4>Policies</h4>
                <ul>
                  <li>
                    <Link to="/terms">Terms of Service</Link>
                  </li>
                  <li>
                    <Link to="/privacy">Privacy Policy</Link>
                  </li>
                  <li>
                    <Link to="/refund">Refund Policy</Link>
                  </li>
                </ul>
              </div>
              <div className="span-2 footer__col">
                <h4>Support</h4>
                <ul>
                  <li>
                    <Link to="/contact">Contact Us</Link>
                  </li>
                  <li>
                    <a href="#faq">Questions</a>
                  </li>
                </ul>
              </div>
            </div>

            <div className="footer__legal">
              <span>&copy; 2026 CineSync. All rights reserved.</span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '16px' }}>
                <Link to="/terms">Terms</Link>
                <Link to="/privacy">Privacy</Link>
                <Link to="/refund">Refunds</Link>
                <Link to="/contact">Contact</Link>
              </div>
            </div>
          </div>
        </div>
      </footer>
    </>
  );
}
