import rateLimit from 'express-rate-limit';

/**
 * HTTP rate limiter for REST endpoints (room status checks, health checks).
 */
export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many requests from this IP. Please wait a moment and try again.',
  },
});

/**
 * Lightweight in-memory sliding-window rate limiter for Socket.IO events.
 */
export class SocketRateLimiter {
  constructor() {
    this.buckets = new Map();
  }

  /**
   * Checks whether `key` is within `maxEvents` over `windowMs`.
   */
  allow(key, maxEvents, windowMs) {
    const now = Date.now();
    let timestamps = this.buckets.get(key);
    if (!timestamps) {
      timestamps = [];
      this.buckets.set(key, timestamps);
    }

    const cutoff = now - windowMs;
    while (timestamps.length > 0 && timestamps[0] <= cutoff) {
      timestamps.shift();
    }

    if (timestamps.length >= maxEvents) {
      return false;
    }

    timestamps.push(now);
    return true;
  }

  clearPrefix(prefix) {
    for (const key of this.buckets.keys()) {
      if (key.startsWith(prefix)) {
        this.buckets.delete(key);
      }
    }
  }
}
