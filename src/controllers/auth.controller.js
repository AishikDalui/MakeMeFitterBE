const { UserModel, RefreshTokenModel } = require('../models/user.model');
const {
  generateAccessToken,
  generateRefreshToken,
  getRefreshTokenExpiry,
  sanitizeUser,
} = require('../utils/jwt.utils');

/**
 * POST /api/v1/auth/signup
 * Register a new user
 */
async function signup(req, res, next) {
  try {
    const { email, password, firstName, lastName } = req.body;

    // Check if user already exists
    const existingUser = await UserModel.findByEmail(email);
    if (existingUser) {
      return res.status(409).json({
        success: false,
        error: 'An account with this email already exists.',
      });
    }

    // Create user
    const user = await UserModel.create({ email, password, firstName, lastName });

    // Generate tokens
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken();
    const refreshExpiry = getRefreshTokenExpiry();

    // Store refresh token (hashed)
    await RefreshTokenModel.create(user.id, refreshToken, refreshExpiry);

    res.status(201).json({
      success: true,
      data: {
        user: sanitizeUser(user),
        accessToken,
        refreshToken,
        expiresIn: '15m',
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/login
 * Authenticate user and return tokens
 * M1 FIX: Track failed login attempts for account lockout
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    // M1 FIX: Check if account is locked due to too many failed attempts
    const lockout = await UserModel.checkLoginLockout(email);
    if (lockout.isLocked) {
      return res.status(429).json({
        success: false,
        error: `Account temporarily locked due to too many failed login attempts. Try again in ${lockout.remainingMinutes} minute(s).`,
        code: 'ACCOUNT_LOCKED',
      });
    }

    // Find user
    const user = await UserModel.findByEmail(email);
    if (!user) {
      // M1 FIX: Record failed attempt even for non-existent users (prevent user enumeration)
      await UserModel.recordFailedLogin(email);
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
    }

    // Verify password
    const isValid = await UserModel.verifyPassword(password, user.password_hash);
    if (!isValid) {
      await UserModel.recordFailedLogin(email);
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
    }

    // M1 FIX: Clear failed attempts on successful login
    await UserModel.clearFailedLogins(email);

    // Generate tokens
    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken();
    const refreshExpiry = getRefreshTokenExpiry();

    // Store refresh token
    await RefreshTokenModel.create(user.id, refreshToken, refreshExpiry);

    res.status(200).json({
      success: true,
      data: {
        user: sanitizeUser(user),
        accessToken,
        refreshToken,
        expiresIn: '15m',
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/refresh
 * Rotate refresh token and issue new access token
 * M3 FIX: Detect refresh token reuse (theft detection)
 */
async function refresh(req, res, next) {
  try {
    const { refreshToken } = req.body;

    // Find valid (non-revoked, non-expired) refresh token
    const storedToken = await RefreshTokenModel.findValid(refreshToken);

    if (!storedToken) {
      // M3 FIX: Check if this is a reuse of an already-rotated token (theft detection)
      const reuseDetected = await RefreshTokenModel.detectReuse(refreshToken);
      if (reuseDetected) {
        // Token theft detected! Revoke ALL tokens for this user
        await RefreshTokenModel.revokeAllForUser(reuseDetected.user_id);
        console.warn(`[SECURITY ALERT] Refresh token reuse detected for user ${reuseDetected.user_id}. All tokens revoked.`);
        return res.status(401).json({
          success: false,
          error: 'Suspicious activity detected. All sessions have been invalidated. Please log in again.',
          code: 'TOKEN_REUSE_DETECTED',
        });
      }

      return res.status(401).json({
        success: false,
        error: 'Invalid or expired refresh token.',
      });
    }

    // Get the user
    const user = await UserModel.findById(storedToken.user_id);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'User not found.',
      });
    }

    // Generate new token pair (rotation)
    const newAccessToken = generateAccessToken(user);
    const newRefreshToken = generateRefreshToken();
    const refreshExpiry = getRefreshTokenExpiry();

    // Store new refresh token
    const newTokenRecord = await RefreshTokenModel.create(
      user.id,
      newRefreshToken,
      refreshExpiry
    );

    // Revoke old refresh token (link to replacement)
    await RefreshTokenModel.revoke(storedToken.id, newTokenRecord.id);

    res.status(200).json({
      success: true,
      data: {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
        expiresIn: '15m',
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/logout
 * Revoke all refresh tokens for the authenticated user
 */
async function logout(req, res, next) {
  try {
    await RefreshTokenModel.revokeAllForUser(req.user.id);

    res.status(200).json({
      success: true,
      message: 'Successfully logged out from all devices.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * GET /api/v1/auth/me
 * Get current authenticated user profile
 */
async function me(req, res, next) {
  try {
    res.status(200).json({
      success: true,
      data: {
        user: sanitizeUser(req.user),
      },
    });
  } catch (error) {
    next(error);
  }
}

const OAuthService = require('../services/oauthService');

/**
 * POST /api/v1/auth/oauth/google
 * Sign in or sign up with Google ID token
 */
async function oauthGoogle(req, res, next) {
  try {
    const { idToken } = req.body;
    const profile = await OAuthService.verifyGoogleToken(idToken);

    const user = await UserModel.findOrCreateByOAuth(profile);

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken();
    const refreshExpiry = getRefreshTokenExpiry();

    await RefreshTokenModel.create(user.id, refreshToken, refreshExpiry);

    res.status(200).json({
      success: true,
      data: {
        user: sanitizeUser(user),
        accessToken,
        refreshToken,
        expiresIn: '15m',
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/oauth/apple
 * Sign in or sign up with Apple Identity token
 */
async function oauthApple(req, res, next) {
  try {
    const { identityToken, userMeta } = req.body;
    const profile = await OAuthService.verifyAppleToken(identityToken, userMeta);

    const user = await UserModel.findOrCreateByOAuth(profile);

    const accessToken = generateAccessToken(user);
    const refreshToken = generateRefreshToken();
    const refreshExpiry = getRefreshTokenExpiry();

    await RefreshTokenModel.create(user.id, refreshToken, refreshExpiry);

    res.status(200).json({
      success: true,
      data: {
        user: sanitizeUser(user),
        accessToken,
        refreshToken,
        expiresIn: '15m',
      },
    });
  } catch (error) {
    next(error);
  }
}

/**
 * POST /api/v1/auth/change-password
 * Change password for authenticated user
 */
async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword } = req.body;
    const userWithPassword = await UserModel.findByEmail(req.user.email);

    if (userWithPassword.password_hash) {
      const isValid = await UserModel.verifyPassword(currentPassword, userWithPassword.password_hash);
      if (!isValid) {
        return res.status(401).json({
          success: false,
          error: 'Current password is incorrect.',
        });
      }
    }

    await UserModel.updatePassword(req.user.id, newPassword);
    // Invalidate refresh tokens on password change
    await RefreshTokenModel.revokeAllForUser(req.user.id);

    res.status(200).json({
      success: true,
      message: 'Password updated successfully. Please login again on your other devices.',
    });
  } catch (error) {
    next(error);
  }
}

/**
 * DELETE /api/v1/auth/account
 * GDPR account deletion
 * H1 FIX: Requires password re-entry and explicit confirmation phrase
 */
async function deleteAccount(req, res, next) {
  try {
    const { confirmPassword } = req.body;
    // confirmPhrase is already validated by deleteAccountValidation middleware

    // For password-based users, require password re-entry
    const userWithPassword = await UserModel.findByEmail(req.user.email);
    if (userWithPassword && userWithPassword.password_hash) {
      if (!confirmPassword) {
        return res.status(400).json({
          success: false,
          error: 'Password confirmation is required to delete your account.',
        });
      }
      const isValid = await UserModel.verifyPassword(confirmPassword, userWithPassword.password_hash);
      if (!isValid) {
        return res.status(401).json({
          success: false,
          error: 'Incorrect password. Account deletion cancelled.',
        });
      }
    }

    await UserModel.deleteAccount(req.user.id);

    res.status(200).json({
      success: true,
      message: 'Account and associated workout data deleted permanently.',
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  signup,
  login,
  refresh,
  logout,
  me,
  oauthGoogle,
  oauthApple,
  changePassword,
  deleteAccount,
};
