const express = require('express');
const { runQuery } = require('../db/database');
const { authenticate, authorize, attachUserIfPresent } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { requireFields, parsePositiveInt } = require('../middleware/validate');
const { writeAuditLog } = require('../middleware/rateLimiter');
const { awardXpAndEvaluateBadges } = require('../utils/rewards');

const router = express.Router();

// List all courses with lesson counts and current user's completion progress
router.get('/', attachUserIfPresent, (req, res) => {
  const { subject, grade, q } = req.query;
  const conditions = [];
  const params = [];

  if (subject && subject !== 'All') {
    conditions.push('c.subject = ?');
    params.push(subject);
  }
  if (grade && grade !== 'All') {
    conditions.push('c.grade = ?');
    params.push(Number(grade));
  }
  if (q && String(q).trim()) {
    conditions.push('(c.title LIKE ? OR c.description LIKE ? OR c.title_pa LIKE ? OR c.title_hi LIKE ?)');
    const term = `%${String(q).trim()}%`;
    params.push(term, term, term, term);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const courses = runQuery(
    `SELECT c.*,
            (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS lesson_count,
            (SELECT COUNT(*) FROM activities a WHERE a.course_id = c.id) AS activity_count,
            (SELECT COUNT(*) FROM assessments q WHERE q.course_id = c.id) AS assessment_count
     FROM courses c
     ${whereClause}
     ORDER BY c.id ASC`,
    params,
    'all'
  );

  let completedByCourse = {};
  if (req.user) {
    const rows = runQuery(
      `SELECT course_id, COUNT(*) AS completed_count
       FROM lesson_progress
       WHERE user_id = ? AND status = 'completed'
       GROUP BY course_id`,
      [req.user.id],
      'all'
    );
    completedByCourse = Object.fromEntries(rows.map((r) => [r.course_id, r.completed_count]));
  }

  const enriched = courses.map((c) => {
    const completed = completedByCourse[c.id] || 0;
    const pct = c.lesson_count > 0 ? Math.round((completed / c.lesson_count) * 100) : 0;
    return { ...c, completed_lessons: completed, completion_pct: pct };
  });

  res.json({ ok: true, data: { courses: enriched } });
});

// Get single course with ordered lessons, activities, and assessments
router.get('/:id', attachUserIfPresent, (req, res, next) => {
  try {
    const courseId = parsePositiveInt(req.params.id, 'course id');
    const course = runQuery(`SELECT * FROM courses WHERE id = ?`, [courseId], 'get');
    if (!course) throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');

    const lessons = runQuery(
      `SELECT * FROM lessons WHERE course_id = ? ORDER BY order_index ASC, id ASC`,
      [courseId],
      'all'
    ).map((l) => ({
      ...l,
      key_takeaways: JSON.parse(l.key_takeaways_json || '[]')
    }));

    let completedIds = new Set();
    if (req.user) {
      const done = runQuery(
        `SELECT lesson_id FROM lesson_progress WHERE user_id = ? AND course_id = ? AND status = 'completed'`,
        [req.user.id, courseId],
        'all'
      );
      completedIds = new Set(done.map((r) => r.lesson_id));
    }

    const activities = runQuery(
      `SELECT id, course_id, title, title_pa, activity_type, difficulty, xp_reward FROM activities WHERE course_id = ?`,
      [courseId],
      'all'
    );
    const assessments = runQuery(
      `SELECT id, course_id, title, title_pa, grade, duration_minutes, pass_percentage, total_marks FROM assessments WHERE course_id = ?`,
      [courseId],
      'all'
    );

    res.json({
      ok: true,
      data: {
        course,
        lessons: lessons.map((l) => ({ ...l, completed: completedIds.has(l.id) })),
        activities,
        assessments
      }
    });
  } catch (err) {
    next(err);
  }
});

// Export compressed offline bundle for low-bandwidth rural Nabha students
router.get('/:id/offline-bundle', (req, res, next) => {
  try {
    const courseId = parsePositiveInt(req.params.id, 'course id');
    const course = runQuery(`SELECT * FROM courses WHERE id = ?`, [courseId], 'get');
    if (!course) throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');

    const lessons = runQuery(`SELECT * FROM lessons WHERE course_id = ? ORDER BY order_index ASC`, [courseId], 'all');
    const activities = runQuery(`SELECT * FROM activities WHERE course_id = ?`, [courseId], 'all');

    const bundle = {
      schemaVersion: '1.0',
      generatedAt: new Date().toISOString(),
      course,
      lessons: lessons.map((l) => ({ ...l, key_takeaways: JSON.parse(l.key_takeaways_json || '[]') })),
      activities: activities.map((a) => ({ ...a, payload: JSON.parse(a.payload_json || '{}') }))
    };

    res.setHeader('Content-Disposition', `attachment; filename="nabha-offline-${course.slug}.json"`);
    res.json({ ok: true, data: { bundle, byteSize: Buffer.byteLength(JSON.stringify(bundle), 'utf8') } });
  } catch (err) {
    next(err);
  }
});

// Teacher/Admin: create new course
router.post('/', authenticate, authorize('teacher', 'admin'), (req, res, next) => {
  try {
    requireFields(req.body, ['title', 'subject', 'grade', 'description']);
    const title = String(req.body.title).trim();
    const grade = Number(req.body.grade);
    if (!Number.isInteger(grade) || grade < 6 || grade > 12) {
      throw new AppError('Grade must be an integer between 6 and 12.', 400, 'VALIDATION_ERROR');
    }
    const baseSlug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'course';
    const slug = `${baseSlug}-${Date.now().toString(36)}`;
    const info = runQuery(
      `INSERT INTO courses (slug, title, title_pa, title_hi, subject, grade, medium, difficulty, estimated_minutes, description, description_pa, cover_theme, created_by, is_offline_ready)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        slug,
        title,
        String(req.body.title_pa || title).trim(),
        String(req.body.title_hi || title).trim(),
        String(req.body.subject).trim(),
        grade,
        req.body.medium || 'Bilingual (EN/PA)',
        req.body.difficulty || 'Foundation',
        Number(req.body.estimated_minutes) || 40,
        String(req.body.description).trim(),
        String(req.body.description_pa || req.body.description).trim(),
        req.body.cover_theme || 'emerald',
        req.user.id
      ],
      'run'
    );

    const course = runQuery(`SELECT * FROM courses WHERE id = ?`, [Number(info.lastInsertRowid)], 'get');
    writeAuditLog(req.user.id, 'CREATE_COURSE', `courses/${course.id}`, { title: course.title }, req.ip);
    res.status(201).json({ ok: true, data: { course } });
  } catch (err) {
    next(err);
  }
});

// Teacher/Admin: add lesson to a course
router.post('/:id/lessons', authenticate, authorize('teacher', 'admin'), (req, res, next) => {
  try {
    const courseId = parsePositiveInt(req.params.id, 'course id');
    requireFields(req.body, ['title', 'content_markdown']);
    const course = runQuery(`SELECT id FROM courses WHERE id = ?`, [courseId], 'get');
    if (!course) throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');

    const maxOrder = runQuery(`SELECT COALESCE(MAX(order_index), 0) AS m FROM lessons WHERE course_id = ?`, [courseId], 'get');
    const info = runQuery(
      `INSERT INTO lessons (course_id, order_index, title, title_pa, duration_minutes, content_markdown, content_pa, key_takeaways_json, rural_context_example, xp_reward)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        courseId,
        maxOrder.m + 1,
        String(req.body.title).trim(),
        String(req.body.title_pa || req.body.title).trim(),
        Number(req.body.duration_minutes) || 12,
        String(req.body.content_markdown).trim(),
        String(req.body.content_pa || req.body.content_markdown).trim(),
        JSON.stringify(Array.isArray(req.body.key_takeaways) ? req.body.key_takeaways : []),
        String(req.body.rural_context_example || '').trim(),
        Number(req.body.xp_reward) || 50
      ],
      'run'
    );

    const lesson = runQuery(`SELECT * FROM lessons WHERE id = ?`, [Number(info.lastInsertRowid)], 'get');
    writeAuditLog(req.user.id, 'CREATE_LESSON', `lessons/${lesson.id}`, { courseId, title: lesson.title }, req.ip);
    res.status(201).json({ ok: true, data: { lesson } });
  } catch (err) {
    next(err);
  }
});

// Mark lesson completed & award XP
router.post('/lessons/:lessonId/complete', authenticate, (req, res, next) => {
  try {
    const lessonId = parsePositiveInt(req.params.lessonId, 'lesson id');
    const lesson = runQuery(`SELECT * FROM lessons WHERE id = ?`, [lessonId], 'get');
    if (!lesson) throw new AppError('Lesson not found.', 404, 'LESSON_NOT_FOUND');

    const existing = runQuery(
      `SELECT id FROM lesson_progress WHERE user_id = ? AND lesson_id = ? AND status = 'completed'`,
      [req.user.id, lessonId],
      'get'
    );

    const timeSpent = Math.max(0, Number(req.body?.time_spent_seconds) || 180);
    runQuery(
      `INSERT INTO lesson_progress (user_id, lesson_id, course_id, status, time_spent_seconds, completed_at, updated_at)
       VALUES (?, ?, ?, 'completed', ?, datetime('now'), datetime('now'))
       ON CONFLICT(user_id, lesson_id) DO UPDATE SET
         status = 'completed',
         time_spent_seconds = MAX(lesson_progress.time_spent_seconds, excluded.time_spent_seconds),
         updated_at = datetime('now')`,
      [req.user.id, lessonId, lesson.course_id, timeSpent],
      'run'
    );

    const xpEarned = existing ? 0 : lesson.xp_reward;
    const reward = awardXpAndEvaluateBadges(req.user.id, xpEarned, ['first_lesson']);

    writeAuditLog(req.user.id, 'COMPLETE_LESSON', `lessons/${lessonId}`, { xpEarned }, req.ip);

    res.json({
      ok: true,
      data: {
        lessonId,
        alreadyCompleted: Boolean(existing),
        xpEarned,
        totalXp: reward.xp,
        newlyUnlockedBadges: reward.newlyUnlocked
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
