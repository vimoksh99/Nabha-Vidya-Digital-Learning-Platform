const express = require('express');
const { runQuery } = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { requireFields } = require('../middleware/validate');

const router = express.Router();

router.get('/', (_req, res) => {
  const schools = runQuery(
    `SELECT s.*,
            COALESCE(SUM(u.xp), 0) AS total_xp,
            COUNT(DISTINCT CASE WHEN u.role = 'student' THEN u.id END) AS active_platform_students
     FROM schools s
     LEFT JOIN users u ON u.school_id = s.id
     GROUP BY s.id
     ORDER BY total_xp DESC, s.student_count DESC`,
    [],
    'all'
  );
  res.json({ ok: true, data: { schools } });
});

router.post('/', authenticate, authorize('admin', 'teacher'), (req, res, next) => {
  try {
    requireFields(req.body, ['name', 'village', 'udise_code']);
    const udiseCode = String(req.body.udise_code).trim();
    const existing = runQuery(`SELECT id FROM schools WHERE udise_code = ?`, [udiseCode], 'get');
    if (existing) {
      throw new AppError('A school with this UDISE code already exists.', 409, 'UDISE_EXISTS');
    }
    const info = runQuery(
      `INSERT INTO schools (name, name_pa, village, udise_code, connectivity_tier, student_count)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        String(req.body.name).trim(),
        String(req.body.name_pa || req.body.name).trim(),
        String(req.body.village).trim(),
        udiseCode,
        req.body.connectivity_tier || '3G-Moderate',
        Number(req.body.student_count) || 100
      ],
      'run'
    );
    const created = runQuery(`SELECT * FROM schools WHERE id = ?`, [Number(info.lastInsertRowid)], 'get');
    res.status(201).json({ ok: true, data: { school: created } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
