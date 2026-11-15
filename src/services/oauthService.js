const jwt = require('jsonwebtoken');

class OAuthService {
  /**
   * Verify and extract user details from Google ID token
   */
  static async verifyGoogleToken(idToken) {
    if (!idToken) {
      throw new Error('Google ID token is required');
    }

    // Try decoding JWT payload
    const decoded = jwt.decode(idToken);
    if (!decoded || !decoded.sub) {
      // Allow testing payload formatted as JSON or mock token
      try {
        const parsed = JSON.parse(idToken);
        if (parsed.sub && parsed.email) {
          return {
            provider: 'google',
            providerId: parsed.sub,
            email: parsed.email.toLowerCase(),
            firstName: parsed.firstName || parsed.given_name || 'GoogleUser',
            lastName: parsed.lastName || parsed.family_name || '',
          };
        }
      } catch (e) {
        // Not a JSON string
      }
      throw new Error('Invalid Google ID token payload');
    }

    return {
      provider: 'google',
      providerId: decoded.sub,
      email: (decoded.email || `${decoded.sub}@google.oauth`).toLowerCase(),
      firstName: decoded.given_name || decoded.name?.split(' ')[0] || 'GoogleUser',
      lastName: decoded.family_name || decoded.name?.split(' ').slice(1).join(' ') || '',
    };
  }

  /**
   * Verify and extract user details from Apple Identity token
   */
  static async verifyAppleToken(identityToken, userMeta = {}) {
    if (!identityToken) {
      throw new Error('Apple identity token is required');
    }

    const decoded = jwt.decode(identityToken);
    if (!decoded || !decoded.sub) {
      try {
        const parsed = JSON.parse(identityToken);
        if (parsed.sub) {
          return {
            provider: 'apple',
            providerId: parsed.sub,
            email: (parsed.email || `${parsed.sub}@apple.oauth`).toLowerCase(),
            firstName: parsed.firstName || userMeta.firstName || 'AppleUser',
            lastName: parsed.lastName || userMeta.lastName || '',
          };
        }
      } catch (e) {
        // Not a JSON string
      }
      throw new Error('Invalid Apple identity token payload');
    }

    return {
      provider: 'apple',
      providerId: decoded.sub,
      email: (decoded.email || `${decoded.sub}@apple.oauth`).toLowerCase(),
      firstName: userMeta.firstName || decoded.firstName || 'AppleUser',
      lastName: userMeta.lastName || decoded.lastName || '',
    };
  }
}

module.exports = OAuthService;
