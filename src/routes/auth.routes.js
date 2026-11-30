const express = require('express');
const bcrypt = require('bcryptjs');
const { runQuery } = require('../db/database');
const { signUserToken, authenticate } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { requireFields } = require('../middleware/validate');
const { writeAuditLog } = require('../middleware/rateLimiter');

const router = express.Router();

function sanitizeUser(user) {
  if (!user) return null;
  const { password_hash: _ignored, ...safe } = user;
  return safe;
}

function getFullUserById(id) {
  return runQuery(
    `SELECT u.id, u.full_name, u.email, u.role, u.grade, u.school_id, u.preferred_lang,
            u.xp, u.streak_days, u.avatar_initials, u.last_active_at, u.created_at,
            s.name AS school_name, s.name_pa AS school_name_pa, s.village, s.connectivity_tier
     FROM users u
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE u.id = ?`,
    [id],
    'get'
  );
}

router.post('/register', (req, res, next) => {
  try {
    requireFields(req.body, ['full_name', 'email', 'password']);
    const fullName = String(req.body.full_name).trim();
    const email = String(req.body.email).trim().toLowerCase();
    const password = String(req.body.password);
    const role = ['student', 'teacher'].includes(req.body.role) ? req.body.role : 'student';
    const grade = role === 'student' ? Math.min(12, Math.max(6, Number(req.body.grade) || 8)) : null;
    const preferredLang = ['en', 'pa', 'hi'].includes(req.body.preferred_lang) ? req.body.preferred_lang : 'en';
    const schoolId = req.body.school_id ? Number(req.body.school_id) : 1;

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError('Please provide a valid email address.', 400, 'INVALID_EMAIL');
    }
    if (password.length < 6) {
      throw new AppError('Password must be at least 6 characters long.', 400, 'WEAK_PASSWORD');
    }

    const schoolExists = runQuery(`SELECT id FROM schools WHERE id = ?`, [schoolId], 'get');
    if (!schoolExists) {
      throw new AppError('Selected school does not exist.', 400, 'INVALID_SCHOOL');
    }

    const existing = runQuery(`SELECT id FROM users WHERE email = ?`, [email], 'get');
    if (existing) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const initials = fullName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'NV';

    const info = runQuery(
      `INSERT INTO users (full_name, email, password_hash, role, grade, school_id, preferred_lang, xp, streak_days, avatar_initials)
       VALUES (?, ?, ?, ?, ?, ?, ?, 50, 1, ?)`,
      [fullName, email, passwordHash, role, grade, schoolId, preferredLang, initials],
      'run'
    );

    const user = getFullUserById(Number(info.lastInsertRowid));
    const token = signUserToken(user);

    writeAuditLog(user.id, 'REGISTER', `users/${user.id}`, { role: user.role, schoolId }, req.ip);

    res.cookie('nabha_token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 86400 * 1000 });
    res.status(201).json({
      ok: true,
      data: { token, user: sanitizeUser(user) }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/login', (req, res, next) => {
  try {
    requireFields(req.body, ['email', 'password']);
    const email = String(req.body.email).trim().toLowerCase();
    const password = String(req.body.password);

    const rawUser = runQuery(`SELECT * FROM users WHERE email = ?`, [email], 'get');
    if (!rawUser || !bcrypt.compareSync(password, rawUser.password_hash)) {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    runQuery(`UPDATE users SET last_active_at = datetime('now') WHERE id = ?`, [rawUser.id], 'run');
    const user = getFullUserById(rawUser.id);
    const token = signUserToken(user);

    writeAuditLog(user.id, 'LOGIN', `auth/login`, { role: user.role }, req.ip);

    res.cookie('nabha_token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 86400 * 1000 });
    res.json({
      ok: true,
      data: { token, user: sanitizeUser(user) }
    });
  } catch (err) {
    next(err);
  }
});

router.post('/logout', (req, res) => {
  res.clearCookie('nabha_token');
  res.json({ ok: true, data: { message: 'Signed out cleanly.' } });
});

router.get('/me', authenticate, (req, res) => {
  const user = getFullUserById(req.user.id);
  res.json({ ok: true, data: { user: sanitizeUser(user) } });
});

router.patch('/preferences', authenticate, (req, res, next) => {
  try {
    const lang = ['en', 'pa', 'hi'].includes(req.body.preferred_lang) ? req.body.preferred_lang : req.user.preferred_lang;
    let schoolId = req.user.school_id;
    if (req.body.school_id !== undefined && req.body.school_id !== null) {
      const candidateSchoolId = Number(req.body.school_id);
      const schoolExists = runQuery(`SELECT id FROM schools WHERE id = ?`, [candidateSchoolId], 'get');
      if (!schoolExists) {
        throw new AppError('Selected school does not exist.', 400, 'INVALID_SCHOOL');
      }
      schoolId = candidateSchoolId;
    }
    runQuery(
      `UPDATE users SET preferred_lang = ?, school_id = ?, last_active_at = datetime('now') WHERE id = ?`,
      [lang, schoolId, req.user.id],
      'run'
    );
    const updated = getFullUserById(req.user.id);
    res.json({ ok: true, data: { user: sanitizeUser(updated) } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
