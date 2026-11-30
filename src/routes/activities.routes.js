const express = require('express');
const { runQuery } = require('../db/database');
const { authenticate, attachUserIfPresent } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { parsePositiveInt } = require('../middleware/validate');
const { writeAuditLog } = require('../middleware/rateLimiter');
const { awardXpAndEvaluateBadges } = require('../utils/rewards');

const router = express.Router();

router.get('/', attachUserIfPresent, (req, res) => {
  const activities = runQuery(
    `SELECT a.*, c.title AS course_title, c.subject
     FROM activities a
     JOIN courses c ON c.id = a.course_id
     ORDER BY a.id ASC`,
    [],
    'all'
  );

  let bestByActivity = {};
  if (req.user) {
    const attempts = runQuery(
      `SELECT activity_id, MAX(accuracy_pct) AS best_accuracy, COUNT(*) AS attempts_count
       FROM activity_attempts
       WHERE user_id = ?
       GROUP BY activity_id`,
      [req.user.id],
      'all'
    );
    bestByActivity = Object.fromEntries(attempts.map((r) => [r.activity_id, r]));
  }

  res.json({
    ok: true,
    data: {
      activities: activities.map((a) => ({
        ...a,
        payload: JSON.parse(a.payload_json || '{}'),
        best_accuracy: bestByActivity[a.id]?.best_accuracy ?? null,
        attempts_count: bestByActivity[a.id]?.attempts_count ?? 0
      }))
    }
  });
});

router.post('/:id/submit', authenticate, (req, res, next) => {
  try {
    const activityId = parsePositiveInt(req.params.id, 'activity id');
    const activity = runQuery(`SELECT * FROM activities WHERE id = ?`, [activityId], 'get');
    if (!activity) throw new AppError('Activity not found.', 404, 'ACTIVITY_NOT_FOUND');

    const payload = JSON.parse(activity.payload_json || '{}');
    const answers = req.body?.answers || {};

    let score = 0;
    let maxScore = 0;
    const itemFeedback = [];

    if (activity.activity_type === 'match') {
      const pairs = payload.pairs || [];
      maxScore = pairs.length;
      for (const pair of pairs) {
        const chosen = String(answers[pair.id] || '').trim();
        const correct = chosen === pair.right;
        if (correct) score += 1;
        itemFeedback.push({ id: pair.id, correct, expected: pair.right });
      }
    } else if (activity.activity_type === 'fill_blank') {
      const items = payload.items || [];
      maxScore = items.length;
      for (const item of items) {
        const given = String(answers[item.id] || '').trim().toLowerCase();
        const expected = String(item.answer).trim().toLowerCase();
        const correct = given === expected;
        if (correct) score += 1;
        itemFeedback.push({ id: item.id, correct, expected: item.answer });
      }
    } else if (activity.activity_type === 'logic_lab') {
      const challenges = payload.challenges || [];
      maxScore = challenges.length;
      for (const ch of challenges) {
        const given = String(answers[ch.id] || '').trim().toUpperCase();
        const expected = String(ch.answer).trim().toUpperCase();
        const correct = given === expected;
        if (correct) score += 1;
        itemFeedback.push({ id: ch.id, correct, expected: ch.answer });
      }
    } else if (activity.activity_type === 'flashcards') {
      const cards = payload.cards || [];
      maxScore = cards.length;
      const masteredIds = Array.isArray(answers.masteredIds) ? answers.masteredIds : [];
      score = Math.min(maxScore, masteredIds.length);
      for (const c of cards) {
        itemFeedback.push({ id: c.id, correct: masteredIds.includes(c.id) });
      }
    }

    const accuracyPct = maxScore > 0 ? Math.round((score / maxScore) * 100) : 100;
    const xpEarned = Math.round((activity.xp_reward * accuracyPct) / 100);

    runQuery(
      `INSERT INTO activity_attempts (user_id, activity_id, score, max_score, accuracy_pct, xp_earned, answers_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, activityId, score, maxScore, accuracyPct, xpEarned, JSON.stringify(answers)],
      'run'
    );

    const reward = awardXpAndEvaluateBadges(req.user.id, xpEarned);
    writeAuditLog(req.user.id, 'SUBMIT_ACTIVITY', `activities/${activityId}`, { score, maxScore, accuracyPct }, req.ip);

    res.json({
      ok: true,
      data: {
        activityId,
        score,
        maxScore,
        accuracyPct,
        xpEarned,
        totalXp: reward.xp,
        newlyUnlockedBadges: reward.newlyUnlocked,
        feedback: itemFeedback
      }
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
