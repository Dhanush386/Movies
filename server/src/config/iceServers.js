import crypto from 'node:crypto';
import { getConfig } from './env.js';

function buildTurnServerConfig(config, roomCode, participantId) {
  const turnUrls = config.turnUrl
    .split(',')
    .map((u) => u.trim())
    .filter(Boolean)
    .map((u) => (/^turns?:/i.test(u) ? u : `turn:${u}`));

  if (turnUrls.length === 0) return null;

  const urls = turnUrls.length === 1 ? turnUrls[0] : turnUrls;

  if (config.turnStaticAuthSecret) {
    const ttl = Number.isFinite(config.turnCredentialTtlSeconds)
      ? config.turnCredentialTtlSeconds
      : 43200;
    const expiry = Math.floor(Date.now() / 1000) + ttl;
    const username = `${expiry}:${roomCode}-${participantId}`;
    const hmac = crypto.createHmac('sha1', config.turnStaticAuthSecret);
    hmac.update(username);
    return {
      urls,
      username,
      credential: hmac.digest('base64'),
    };
  }

  if (config.turnUsername && config.turnCredential) {
    return {
      urls,
      username: config.turnUsername,
      credential: config.turnCredential,
    };
  }

  return null;
}

/**
 * Generates ICE server configuration (STUN + optional TURN) for an authorized room participant.
 * Supports both static TURN credentials and coturn REST API ephemeral HMAC-SHA1 credentials
 * (`use-auth-secret`) so TURN secrets never leave the server.
 */
export function getIceServersForParticipant(roomCode, participantId) {
  const config = getConfig();
  const iceServers = [];

  if (config.stunUrl) {
    iceServers.push({ urls: config.stunUrl });
  }
  if (config.stunUrlSecondary && config.stunUrlSecondary !== config.stunUrl) {
    iceServers.push({ urls: config.stunUrlSecondary });
  }
  iceServers.push({ urls: 'stun:stun.cloudflare.com:3478' });

  const turnConfig = buildTurnServerConfig(config, roomCode, participantId);
  if (turnConfig) {
    iceServers.push(turnConfig);
  }

  return iceServers;
}

/**
 * Resolves ICE servers asynchronously, supporting Cloudflare Realtime TURN (1 TB/mo free)
 * when CLOUDFLARE_TURN_KEY_ID and CLOUDFLARE_TURN_API_TOKEN are configured, with
 * fallback to static TURN / coturn / STUN configuration.
 */
export async function resolveIceServersForParticipant(roomCode, participantId) {
  const config = getConfig();

  if (config.cloudflareTurnKeyId && config.cloudflareTurnApiToken) {
    try {
      const ttl = Number.isFinite(config.turnCredentialTtlSeconds)
        ? Math.min(config.turnCredentialTtlSeconds, 86400)
        : 43200;
      const res = await fetch(
        `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(
          config.cloudflareTurnKeyId
        )}/credentials/generate-ice-servers`,
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${config.cloudflareTurnApiToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            ttl,
            customIdentifier: `${roomCode}-${participantId}`,
          }),
        }
      );

      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data?.iceServers) && data.iceServers.length > 0) {
          return data.iceServers;
        }
      }
    } catch (err) {
      console.error('[CineSync ICE] Cloudflare TURN fetch failed, using fallback:', err?.message);
    }
  }

  return getIceServersForParticipant(roomCode, participantId);
}
