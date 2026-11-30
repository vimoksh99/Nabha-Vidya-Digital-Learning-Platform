const express = require('express');
const { runQuery } = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { parsePositiveInt } = require('../middleware/validate');
const { writeAuditLog } = require('../middleware/rateLimiter');
const { awardXpAndEvaluateBadges } = require('../utils/rewards');

const router = express.Router();

function buildStudentProgressReport(userId) {
  const user = runQuery(
    `SELECT u.id, u.full_name, u.email, u.role, u.grade, u.xp, u.streak_days, u.avatar_initials,
            s.name AS school_name, s.village, s.udise_code
     FROM users u
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE u.id = ?`,
    [userId],
    'get'
  );
  if (!user) return null;

  const courseBreakdown = runQuery(
    `SELECT c.id, c.title, c.title_pa, c.subject, c.cover_theme,
            (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) AS total_lessons,
            (SELECT COUNT(*) FROM lesson_progress lp WHERE lp.course_id = c.id AND lp.user_id = ? AND lp.status = 'completed') AS completed_lessons
     FROM courses c
     ORDER BY c.id ASC`,
    [userId],
    'all'
  ).map((c) => ({
    ...c,
    completion_pct: c.total_lessons > 0 ? Math.round((c.completed_lessons / c.total_lessons) * 100) : 0
  }));

  const totals = courseBreakdown.reduce(
    (acc, c) => {
      acc.totalLessons += c.total_lessons;
      acc.completedLessons += c.completed_lessons;
      return acc;
    },
    { totalLessons: 0, completedLessons: 0 }
  );

  const assessmentHistory = runQuery(
    `SELECT s.*, a.title AS assessment_title, c.subject
     FROM assessment_submissions s
     JOIN assessments a ON a.id = s.assessment_id
     JOIN courses c ON c.id = a.course_id
     WHERE s.user_id = ?
     ORDER BY s.submitted_at DESC, s.id DESC
     LIMIT 12`,
    [userId],
    'all'
  );

  const activityHistory = runQuery(
    `SELECT aa.*, act.title AS activity_title, act.activity_type
     FROM activity_attempts aa
     JOIN activities act ON act.id = aa.activity_id
     WHERE aa.user_id = ?
     ORDER BY aa.completed_at DESC, aa.id DESC
     LIMIT 12`,
    [userId],
    'all'
  );

  const badges = runQuery(
    `SELECT b.*, ub.awarded_at
     FROM badges b
     LEFT JOIN user_badges ub ON ub.badge_id = b.id AND ub.user_id = ?
     ORDER BY b.xp_threshold ASC`,
    [userId],
    'all'
  ).map((b) => ({ ...b, unlocked: Boolean(b.awarded_at) }));

  const avgAssessmentPct = assessmentHistory.length
    ? Math.round(assessmentHistory.reduce((s, r) => s + r.percentage, 0) / assessmentHistory.length)
    : 0;

  const overallCompletionPct = totals.totalLessons > 0
    ? Math.round((totals.completedLessons / totals.totalLessons) * 100)
    : 0;

  return {
    user,
    summary: {
      overallCompletionPct,
      completedLessons: totals.completedLessons,
      totalLessons: totals.totalLessons,
      avgAssessmentPct,
      assessmentsTaken: assessmentHistory.length,
      activitiesCompleted: activityHistory.length,
      xp: user.xp,
      streakDays: user.streak_days,
      certificateEligible: totals.completedLessons >= 3 && avgAssessmentPct >= 60
    },
    courseBreakdown,
    assessmentHistory,
    activityHistory,
    badges
  };
}

router.get('/me', authenticate, (req, res) => {
  const report = buildStudentProgressReport(req.user.id);
  res.json({ ok: true, data: report });
});

router.get('/student/:id', authenticate, authorize('teacher', 'admin'), (req, res, next) => {
  try {
    const studentId = parsePositiveInt(req.params.id, 'student id');
    const report = buildStudentProgressReport(studentId);
    if (!report) throw new AppError('Student not found.', 404, 'USER_NOT_FOUND');
    res.json({ ok: true, data: report });
  } catch (err) {
    next(err);
  }
});

// Offline progress batch sync endpoint (for rural low-connectivity sync)
router.post('/sync', authenticate, (req, res, next) => {
  try {
    const completedLessonIds = Array.isArray(req.body?.completedLessonIds)
      ? req.body.completedLessonIds.map(Number).filter((n) => Number.isInteger(n) && n > 0)
      : [];

    let syncedCount = 0;
    let totalXpAdded = 0;

    for (const lessonId of completedLessonIds) {
      const lesson = runQuery(`SELECT id, course_id, xp_reward FROM lessons WHERE id = ?`, [lessonId], 'get');
      if (!lesson) continue;
      const exists = runQuery(
        `SELECT id FROM lesson_progress WHERE user_id = ? AND lesson_id = ? AND status = 'completed'`,
        [req.user.id, lessonId],
        'get'
      );
      if (!exists) {
        runQuery(
          `INSERT INTO lesson_progress (user_id, lesson_id, course_id, status, time_spent_seconds)
           VALUES (?, ?, ?, 'completed', 300)`,
          [req.user.id, lessonId, lesson.course_id],
          'run'
        );
        syncedCount += 1;
        totalXpAdded += lesson.xp_reward;
      }
    }

    const reward = awardXpAndEvaluateBadges(req.user.id, totalXpAdded, syncedCount > 0 ? ['first_lesson'] : []);
    writeAuditLog(req.user.id, 'OFFLINE_SYNC', 'progress/sync', { syncedCount, totalXpAdded }, req.ip);

    res.json({
      ok: true,
      data: {
        syncedCount,
        xpEarned: totalXpAdded,
        totalXp: reward.xp,
        newlyUnlockedBadges: reward.newlyUnlocked
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
