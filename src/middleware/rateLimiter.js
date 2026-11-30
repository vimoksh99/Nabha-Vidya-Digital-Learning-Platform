const { recordRequest } = require('../utils/telemetry');
const { runQuery } = require('../db/database');

const buckets = new Map();

/**
 * Lightweight sliding-window rate limiter (zero external Redis dependency).
 */
function createRateLimiter({ windowMs = 60_000, maxRequests = 120 } = {}) {
  return (req, res, next) => {
    const key = req.ip || '127.0.0.1';
    const now = Date.now();
    const history = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      res.setHeader('Retry-After', Math.ceil(windowMs / 1000));
      return res.status(429).json({
        ok: false,
        error: {
          code: 'RATE_LIMITED',
          message: 'Too many requests. Please wait a moment before retrying.'
        }
      });
    }
    history.push(now);
    buckets.set(key, history);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - history.length)));
    next();
  };
}

/**
 * Request telemetry middleware capturing method, path, status, latency, and user role.
 */
function requestTelemetry(req, res, next) {
  if (!req.originalUrl.startsWith('/api')) return next();
  const start = performance.now();
  res.on('finish', () => {
    const durationMs = Math.round((performance.now() - start) * 100) / 100;
    recordRequest({
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs,
      role: req.user ? req.user.role : 'guest'
    });
  });
  next();
}

function writeAuditLog(userId, action, resource, details = {}, ip = '127.0.0.1') {
  try {
    runQuery(
      `INSERT INTO audit_logs (user_id, action, resource, details_json, ip_address)
       VALUES (?, ?, ?, ?, ?)`,
      [userId || null, action, resource, JSON.stringify(details), ip],
      'run'
    );
  } catch {
    // Non-blocking audit logging
  }
}

module.exports = {
  createRateLimiter,
  requestTelemetry,
  writeAuditLog
};
