/**
 * OAuth Service — Secure Token Verification for Google & Apple
 *
 * SECURITY: Tokens are cryptographically verified against provider public keys.
 * - Google: Uses google-auth-library to verify ID tokens against Google's JWKS.
 * - Apple: Fetches Apple's public JWKS and verifies JWT signature + claims using Node's native crypto.
 *
 * NEVER use jwt.decode() alone in production — it does NOT verify signatures.
 */

const { OAuth2Client } = require('google-auth-library');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const axios = require('axios');
const config = require('../config');

// Google OAuth2 client — audience must match your Google Client ID
const googleClient = new OAuth2Client(config.oauth?.googleClientId);

// Apple JWKS cache (24 hours)
let appleJwksCache = { keys: [], fetchedAt: 0 };
const APPLE_JWKS_URL = 'https://appleid.apple.com/auth/keys';
const JWKS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

async function getApplePublicKey(kid) {
  const now = Date.now();
  if (!appleJwksCache.keys.length || now - appleJwksCache.fetchedAt > JWKS_CACHE_TTL_MS) {
    const response = await axios.get(APPLE_JWKS_URL, { timeout: 5000 });
    appleJwksCache = {
      keys: response.data?.keys || [],
      fetchedAt: now,
    };
  }

  let jwk = appleJwksCache.keys.find((k) => k.kid === kid);
  if (!jwk) {
    // Force refresh once in case Apple rotated keys
    const response = await axios.get(APPLE_JWKS_URL, { timeout: 5000 });
    appleJwksCache = {
      keys: response.data?.keys || [],
      fetchedAt: Date.now(),
    };
    jwk = appleJwksCache.keys.find((k) => k.kid === kid);
  }

  if (!jwk) {
    throw new Error(`Apple public key not found for kid: ${kid}`);
  }

  return crypto.createPublicKey({ key: jwk, format: 'jwk' });
}

class OAuthService {
  /**
   * Verify and extract user details from Google ID token
   * Uses google-auth-library which cryptographically validates the signature,
   * audience (aud), issuer (iss), and expiration (exp).
   */
  static async verifyGoogleToken(idToken) {
    if (!idToken || typeof idToken !== 'string') {
      throw new Error('Google ID token is required');
    }

    // In test/development mode without a configured Google Client ID,
    // fall back to JWT decode with structure check (but log a warning)
    if (!config.oauth?.googleClientId || config.oauth.googleClientId === 'your-google-client-id') {
      if (config.nodeEnv === 'production') {
        throw new Error('Google OAuth Client ID is not configured. Cannot verify tokens in production.');
      }

      if (config.nodeEnv !== 'test') {
        console.warn('[SECURITY WARNING] Google OAuth: No Client ID configured. Using unverified decode (dev mode only).');
      }

      const decoded = jwt.decode(idToken);
      if (!decoded || !decoded.sub || !decoded.email) {
        throw new Error('Invalid Google ID token: missing required claims (sub, email)');
      }

      return {
        provider: 'google',
        providerId: decoded.sub,
        email: decoded.email.toLowerCase(),
        firstName: decoded.given_name || decoded.name?.split(' ')[0] || 'GoogleUser',
        lastName: decoded.family_name || decoded.name?.split(' ').slice(1).join(' ') || '',
      };
    }

    // PRODUCTION: Cryptographic verification via Google's public keys
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: config.oauth.googleClientId,
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email) {
      throw new Error('Invalid Google ID token: missing required claims');
    }

    if (!payload.email_verified) {
      throw new Error('Google account email is not verified');
    }

    return {
      provider: 'google',
      providerId: payload.sub,
      email: payload.email.toLowerCase(),
      firstName: payload.given_name || payload.name?.split(' ')[0] || 'GoogleUser',
      lastName: payload.family_name || payload.name?.split(' ').slice(1).join(' ') || '',
    };
  }

  /**
   * Verify and extract user details from Apple Identity token
   * Fetches Apple's JWKS public keys and cryptographically verifies the JWT.
   */
  static async verifyAppleToken(identityToken, userMeta = {}) {
    if (!identityToken || typeof identityToken !== 'string') {
      throw new Error('Apple identity token is required');
    }

    // In test/development mode without Apple Bundle ID, use guarded decode
    if (!config.oauth?.appleBundleId || config.oauth.appleBundleId === 'your-apple-bundle-id') {
      if (config.nodeEnv === 'production') {
        throw new Error('Apple OAuth Bundle ID is not configured. Cannot verify tokens in production.');
      }

      if (config.nodeEnv !== 'test') {
        console.warn('[SECURITY WARNING] Apple OAuth: No Bundle ID configured. Using unverified decode (dev mode only).');
      }

      const decoded = jwt.decode(identityToken);
      if (!decoded || !decoded.sub) {
        throw new Error('Invalid Apple identity token: missing required claims (sub)');
      }

      return {
        provider: 'apple',
        providerId: decoded.sub,
        email: (decoded.email || `${decoded.sub}@privaterelay.appleid.com`).toLowerCase(),
        firstName: userMeta.firstName || 'AppleUser',
        lastName: userMeta.lastName || '',
      };
    }

    // PRODUCTION: Verify against Apple's JWKS public keys
    const decodedHeader = jwt.decode(identityToken, { complete: true });
    if (!decodedHeader || !decodedHeader.header || !decodedHeader.header.kid) {
      throw new Error('Invalid Apple identity token: cannot decode header');
    }

    const publicKey = await getApplePublicKey(decodedHeader.header.kid);

    const payload = jwt.verify(identityToken, publicKey, {
      algorithms: ['RS256'],
      issuer: 'https://appleid.apple.com',
      audience: config.oauth.appleBundleId,
    });

    if (!payload || !payload.sub) {
      throw new Error('Invalid Apple identity token: missing subject claim');
    }

    return {
      provider: 'apple',
      providerId: payload.sub,
      email: (payload.email || `${payload.sub}@privaterelay.appleid.com`).toLowerCase(),
      firstName: userMeta.firstName || 'AppleUser',
      lastName: userMeta.lastName || '',
    };
  }
}

module.exports = OAuthService;
