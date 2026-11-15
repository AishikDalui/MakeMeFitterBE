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
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    // Find user
    const user = await UserModel.findByEmail(email);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
    }

    // Verify password
    const isValid = await UserModel.verifyPassword(password, user.password_hash);
    if (!isValid) {
      return res.status(401).json({
        success: false,
        error: 'Invalid email or password.',
      });
    }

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
 */
async function refresh(req, res, next) {
  try {
    const { refreshToken } = req.body;

    // Find valid (non-revoked, non-expired) refresh token
    const storedToken = await RefreshTokenModel.findValid(refreshToken);
    if (!storedToken) {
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
 */
async function deleteAccount(req, res, next) {
  try {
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
