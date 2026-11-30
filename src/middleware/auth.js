const jwt = require('jsonwebtoken');
const env = require('../config/env');
const { runQuery } = require('../db/database');
const { AppError } = require('./errorHandler');

function extractToken(req) {
  const authHeader = req.headers.authorization || '';
  if (authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (req.cookies && req.cookies.nabha_token) {
    return req.cookies.nabha_token;
  }
  return null;
}

function signUserToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
      schoolId: user.school_id
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

function attachUserIfPresent(req, _res, next) {
  const token = extractToken(req);
  if (!token) return next();
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const user = runQuery(
      `SELECT u.id, u.full_name, u.email, u.role, u.grade, u.school_id, u.preferred_lang,
              u.xp, u.streak_days, u.avatar_initials, s.name AS school_name, s.village
       FROM users u
       LEFT JOIN schools s ON s.id = u.school_id
       WHERE u.id = ?`,
      [payload.sub],
      'get'
    );
    if (user) {
      req.user = user;
    }
  } catch {
    // Ignore invalid optional token
  }
  next();
}

function authenticate(req, _res, next) {
  const token = extractToken(req);
  if (!token) {
    return next(new AppError('Authentication required. Please sign in.', 401, 'UNAUTHORIZED'));
  }
  try {
    const payload = jwt.verify(token, env.jwtSecret);
    const user = runQuery(
      `SELECT u.id, u.full_name, u.email, u.role, u.grade, u.school_id, u.preferred_lang,
              u.xp, u.streak_days, u.avatar_initials, s.name AS school_name, s.village
       FROM users u
       LEFT JOIN schools s ON s.id = u.school_id
       WHERE u.id = ?`,
      [payload.sub],
      'get'
    );
    if (!user) {
      return next(new AppError('Account no longer exists.', 401, 'UNAUTHORIZED'));
    }
    req.user = user;
    req.jwtPayload = payload;
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new AppError('Session expired. Please sign in again.', 401, 'TOKEN_EXPIRED'));
    }
    return next(new AppError('Invalid authentication token.', 401, 'INVALID_TOKEN'));
  }
}

function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          `Access denied for role "${req.user.role}". Required: ${allowedRoles.join(' or ')}.`,
          403,
          'FORBIDDEN'
        )
      );
    }
    next();
  };
}

module.exports = {
  signUserToken,
  attachUserIfPresent,
  authenticate,
  authorize
};
