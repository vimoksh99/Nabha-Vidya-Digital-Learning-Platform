const express = require('express');
const { runQuery, getDb } = require('../db/database');
const { authenticate, authorize, attachUserIfPresent } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { requireFields, parsePositiveInt } = require('../middleware/validate');
const { writeAuditLog } = require('../middleware/rateLimiter');
const { awardXpAndEvaluateBadges } = require('../utils/rewards');

const router = express.Router();

// List all assessments with question count & user's latest submission
router.get('/', attachUserIfPresent, (req, res) => {
  const assessments = runQuery(
    `SELECT a.*, c.title AS course_title, c.subject,
            (SELECT COUNT(*) FROM assessment_questions q WHERE q.assessment_id = a.id) AS question_count
     FROM assessments a
     JOIN courses c ON c.id = a.course_id
     ORDER BY a.id ASC`,
    [],
    'all'
  );

  let latestByAssessment = {};
  if (req.user) {
    const subs = runQuery(
      `SELECT s1.*
       FROM assessment_submissions s1
       INNER JOIN (
         SELECT assessment_id, MAX(id) AS max_id
         FROM assessment_submissions
         WHERE user_id = ?
         GROUP BY assessment_id
       ) s2 ON s1.id = s2.max_id`,
      [req.user.id],
      'all'
    );
    latestByAssessment = Object.fromEntries(subs.map((s) => [s.assessment_id, s]));
  }

  res.json({
    ok: true,
    data: {
      assessments: assessments.map((a) => ({
        ...a,
        latest_submission: latestByAssessment[a.id] || null
      }))
    }
  });
});

// Get assessment questions (strips correct_index & explanation so client cannot cheat!)
router.get('/:id', (req, res, next) => {
  try {
    const assessmentId = parsePositiveInt(req.params.id, 'assessment id');
    const assessment = runQuery(
      `SELECT a.*, c.title AS course_title, c.subject
       FROM assessments a
       JOIN courses c ON c.id = a.course_id
       WHERE a.id = ?`,
      [assessmentId],
      'get'
    );
    if (!assessment) throw new AppError('Assessment not found.', 404, 'ASSESSMENT_NOT_FOUND');

    const questions = runQuery(
      `SELECT id, order_index, question_text, question_pa, options_json, marks
       FROM assessment_questions
       WHERE assessment_id = ?
       ORDER BY order_index ASC, id ASC`,
      [assessmentId],
      'all'
    ).map((q) => ({
      ...q,
      options: JSON.parse(q.options_json || '[]')
    }));

    res.json({ ok: true, data: { assessment, questions } });
  } catch (err) {
    next(err);
  }
});

// Submit answers -> Server-side grading & feedback generation
router.post('/:id/submit', authenticate, (req, res, next) => {
  try {
    const assessmentId = parsePositiveInt(req.params.id, 'assessment id');
    const assessment = runQuery(`SELECT * FROM assessments WHERE id = ?`, [assessmentId], 'get');
    if (!assessment) throw new AppError('Assessment not found.', 404, 'ASSESSMENT_NOT_FOUND');

    const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const timeTaken = Math.max(1, Number(req.body?.time_taken_seconds) || 120);

    const questions = runQuery(
      `SELECT * FROM assessment_questions WHERE assessment_id = ? ORDER BY order_index ASC, id ASC`,
      [assessmentId],
      'all'
    );
    if (questions.length === 0) {
      throw new AppError('Assessment has no questions configured.', 400, 'EMPTY_ASSESSMENT');
    }

    let score = 0;
    let totalMarks = 0;
    const review = questions.map((q, idx) => {
      totalMarks += q.marks;
      const selectedIndex = answers[idx] !== undefined && answers[idx] !== null ? Number(answers[idx]) : -1;
      const isCorrect = selectedIndex === q.correct_index;
      if (isCorrect) score += q.marks;
      return {
        questionId: q.id,
        questionText: q.question_text,
        selectedIndex,
        correctIndex: q.correct_index,
        isCorrect,
        marksAwarded: isCorrect ? q.marks : 0,
        maxMarks: q.marks,
        explanation: q.explanation,
        options: JSON.parse(q.options_json || '[]')
      };
    });

    const percentage = totalMarks > 0 ? Math.round((score / totalMarks) * 100) : 0;
    const passed = percentage >= assessment.pass_percentage ? 1 : 0;

    const info = runQuery(
      `INSERT INTO assessment_submissions (user_id, assessment_id, score, total_marks, percentage, passed, answers_json, time_taken_seconds)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, assessmentId, score, totalMarks, percentage, passed, JSON.stringify(answers), timeTaken],
      'run'
    );

    const xpEarned = passed ? Math.max(40, Math.round(percentage * 0.9)) : 20;
    const bonusBadges = percentage >= 80 ? ['quiz_maestro'] : [];
    const reward = awardXpAndEvaluateBadges(req.user.id, xpEarned, bonusBadges);

    writeAuditLog(
      req.user.id,
      'SUBMIT_ASSESSMENT',
      `assessments/${assessmentId}`,
      { score, totalMarks, percentage, passed: Boolean(passed) },
      req.ip
    );

    res.status(201).json({
      ok: true,
      data: {
        submissionId: Number(info.lastInsertRowid),
        assessmentTitle: assessment.title,
        score,
        totalMarks,
        percentage,
        passed: Boolean(passed),
        passPercentage: assessment.pass_percentage,
        xpEarned,
        totalXp: reward.xp,
        newlyUnlockedBadges: reward.newlyUnlocked,
        review
      }
    });
  } catch (err) {
    next(err);
  }
});

// Teacher/Admin: create new assessment with questions in one transaction
router.post('/', authenticate, authorize('teacher', 'admin'), (req, res, next) => {
  try {
    requireFields(req.body, ['course_id', 'title', 'questions']);
    const courseId = parsePositiveInt(req.body.course_id, 'course_id');
    const course = runQuery(`SELECT id FROM courses WHERE id = ?`, [courseId], 'get');
    if (!course) {
      throw new AppError('Course not found.', 404, 'COURSE_NOT_FOUND');
    }

    const questions = Array.isArray(req.body.questions) ? req.body.questions : [];
    if (questions.length === 0) {
      throw new AppError('At least one question is required.', 400, 'VALIDATION_ERROR');
    }

    for (const [idx, q] of questions.entries()) {
      if (!q || !String(q.question_text || '').trim()) {
        throw new AppError(`Question ${idx + 1} is missing question_text.`, 400, 'VALIDATION_ERROR');
      }
      if (!Array.isArray(q.options) || q.options.length < 2) {
        throw new AppError(`Question ${idx + 1} must provide at least 2 options.`, 400, 'VALIDATION_ERROR');
      }
      const correctIdx = Number(q.correct_index);
      if (!Number.isInteger(correctIdx) || correctIdx < 0 || correctIdx >= q.options.length) {
        throw new AppError(`Question ${idx + 1} has an out-of-range correct_index.`, 400, 'VALIDATION_ERROR');
      }
    }

    const totalMarks = questions.reduce((sum, q) => sum + (Number(q.marks) || 4), 0);
    const db = getDb();
    let assessmentId;

    db.exec('BEGIN TRANSACTION;');
    try {
      const info = runQuery(
        `INSERT INTO assessments (course_id, title, title_pa, grade, duration_minutes, pass_percentage, total_marks, created_by)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          courseId,
          String(req.body.title).trim(),
          String(req.body.title_pa || req.body.title).trim(),
          Number(req.body.grade) || 8,
          Number(req.body.duration_minutes) || 15,
          Number(req.body.pass_percentage) || 60,
          totalMarks,
          req.user.id
        ],
        'run'
      );

      assessmentId = Number(info.lastInsertRowid);
      questions.forEach((q, index) => {
        runQuery(
          `INSERT INTO assessment_questions (assessment_id, order_index, question_text, question_pa, options_json, correct_index, explanation, marks)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            assessmentId,
            index + 1,
            String(q.question_text).trim(),
            String(q.question_pa || '').trim(),
            JSON.stringify(q.options),
            Number(q.correct_index) || 0,
            String(q.explanation || 'Review the corresponding lesson module for details.').trim(),
            Number(q.marks) || 4
          ],
          'run'
        );
      });
      db.exec('COMMIT;');
    } catch (txErr) {
      db.exec('ROLLBACK;');
      throw txErr;
    }

    const created = runQuery(`SELECT * FROM assessments WHERE id = ?`, [assessmentId], 'get');
    writeAuditLog(req.user.id, 'CREATE_ASSESSMENT', `assessments/${assessmentId}`, { title: created.title }, req.ip);

    res.status(201).json({ ok: true, data: { assessment: created } });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
