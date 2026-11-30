const express = require('express');
const { runQuery } = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');
const { getTelemetrySnapshot } = require('../utils/telemetry');

const router = express.Router();

// Public platform snapshot + Nabha cluster metrics
router.get('/public-pulse', (_req, res) => {
  const stats = {
    schoolsCount: runQuery(`SELECT COUNT(*) AS c FROM schools`, [], 'get').c,
    coursesCount: runQuery(`SELECT COUNT(*) AS c FROM courses`, [], 'get').c,
    lessonsCount: runQuery(`SELECT COUNT(*) AS c FROM lessons`, [], 'get').c,
    activitiesCount: runQuery(`SELECT COUNT(*) AS c FROM activities`, [], 'get').c,
    assessmentsCount: runQuery(`SELECT COUNT(*) AS c FROM assessments`, [], 'get').c,
    studentsOnboarded: runQuery(`SELECT COALESCE(SUM(student_count), 0) AS c FROM schools`, [], 'get').c
  };
  const leaderboard = runQuery(
    `SELECT u.id, u.full_name, u.grade, u.xp, u.streak_days, u.avatar_initials, s.name AS school_name, s.village
     FROM users u
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE u.role = 'student'
     ORDER BY u.xp DESC
     LIMIT 8`,
    [],
    'all'
  );
  res.json({ ok: true, data: { stats, leaderboard } });
});

// Teacher & Admin cohort analytics across Nabha schools
router.get('/overview', authenticate, authorize('teacher', 'admin'), (_req, res) => {
  const students = runQuery(
    `SELECT u.id, u.full_name, u.email, u.grade, u.xp, u.streak_days, u.last_active_at,
            s.name AS school_name, s.village, s.connectivity_tier,
            (SELECT COUNT(*) FROM lesson_progress lp WHERE lp.user_id = u.id AND lp.status = 'completed') AS completed_lessons,
            (SELECT ROUND(AVG(percentage)) FROM assessment_submissions sub WHERE sub.user_id = u.id) AS avg_score
     FROM users u
     LEFT JOIN schools s ON s.id = u.school_id
     WHERE u.role = 'student'
     ORDER BY u.xp DESC`,
    [],
    'all'
  );

  const subjectMastery = runQuery(
    `SELECT c.subject,
            COUNT(DISTINCT sub.id) AS submissions,
            COALESCE(ROUND(AVG(sub.percentage)), 0) AS avg_percentage
     FROM courses c
     LEFT JOIN assessments a ON a.course_id = c.id
     LEFT JOIN assessment_submissions sub ON sub.assessment_id = a.id
     GROUP BY c.subject
     ORDER BY avg_percentage DESC`,
    [],
    'all'
  );

  const recentAuditLogs = runQuery(
    `SELECT al.*, u.full_name, u.role
     FROM audit_logs al
     LEFT JOIN users u ON u.id = al.user_id
     ORDER BY al.id DESC
     LIMIT 15`,
    [],
    'all'
  );

  res.json({
    ok: true,
    data: {
      students,
      subjectMastery,
      recentAuditLogs
    }
  });
});

// Live Backend Telemetry, SQL Query Log, & REST API Catalog (for Backend Subject Showcase)
router.get('/telemetry', (_req, res) => {
  const snapshot = getTelemetrySnapshot();
  const tableCounts = [
    'schools', 'users', 'courses', 'lessons', 'lesson_progress',
    'activities', 'activity_attempts', 'assessments', 'assessment_questions',
    'assessment_submissions', 'badges', 'user_badges', 'audit_logs'
  ].map((table) => ({
    table,
    rows: runQuery(`SELECT COUNT(*) AS c FROM ${table}`, [], 'get').c
  }));

  const apiCatalog = [
    { method: 'POST', path: '/api/v1/auth/register', auth: 'Public', desc: 'Register new rural student or teacher with bcrypt hash & JWT' },
    { method: 'POST', path: '/api/v1/auth/login', auth: 'Public', desc: 'Authenticate user, issue HTTP-only cookie + Bearer JWT' },
    { method: 'GET', path: '/api/v1/courses', auth: 'Optional JWT', desc: 'Query bilingual courses filtered by subject, grade, search term' },
    { method: 'GET', path: '/api/v1/courses/:id/offline-bundle', auth: 'Public', desc: 'Export offline-ready JSON course bundle for 2G/3G village sync' },
    { method: 'POST', path: '/api/v1/courses', auth: 'Teacher / Admin', desc: 'RBAC-protected endpoint to author a new curriculum module' },
    { method: 'POST', path: '/api/v1/courses/lessons/:id/complete', auth: 'Authenticated', desc: 'Idempotent lesson completion with XP award & badge evaluation' },
    { method: 'POST', path: '/api/v1/activities/:id/submit', auth: 'Authenticated', desc: 'Server-side validation of interactive activity submissions' },
    { method: 'GET', path: '/api/v1/assessments/:id', auth: 'Public', desc: 'Serves sanitized assessment questions without correct_index leaks' },
    { method: 'POST', path: '/api/v1/assessments/:id/submit', auth: 'Authenticated', desc: 'Server-side auto-grading, score breakdown & badge unlock' },
    { method: 'POST', path: '/api/v1/progress/sync', auth: 'Authenticated', desc: 'Batch sync offline-completed lessons once connectivity returns' },
    { method: 'GET', path: '/api/v1/analytics/overview', auth: 'Teacher / Admin', desc: 'Cohort mastery, Nabha school metrics & security audit logs' }
  ];

  res.json({
    ok: true,
    data: {
      ...snapshot,
      tableCounts,
      apiCatalog
    }
  });
});

module.exports = router;
