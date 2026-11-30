const { runQuery } = require('../db/database');

/**
 * Atomically add XP to a user and evaluate badge unlocks.
 */
function awardXpAndEvaluateBadges(userId, xpDelta = 0, bonusBadgeCodes = []) {
  if (xpDelta > 0) {
    runQuery(
      `UPDATE users SET xp = xp + ?, last_active_at = datetime('now') WHERE id = ?`,
      [xpDelta, userId],
      'run'
    );
  }

  const user = runQuery(`SELECT id, xp, streak_days FROM users WHERE id = ?`, [userId], 'get');
  if (!user) return { xp: 0, newlyUnlocked: [] };

  const allBadges = runQuery(`SELECT * FROM badges`, [], 'all');
  const existing = new Set(
    runQuery(`SELECT badge_id FROM user_badges WHERE user_id = ?`, [userId], 'all').map((r) => r.badge_id)
  );

  const newlyUnlocked = [];
  for (const badge of allBadges) {
    if (existing.has(badge.id)) continue;
    const qualifiesByXp = user.xp >= badge.xp_threshold;
    const qualifiesByCode = bonusBadgeCodes.includes(badge.code);
    const qualifiesStreak = badge.code === 'streak_7' && user.streak_days >= 7;
    if (qualifiesByXp || qualifiesByCode || qualifiesStreak) {
      runQuery(
        `INSERT OR IGNORE INTO user_badges (user_id, badge_id) VALUES (?, ?)`,
        [userId, badge.id],
        'run'
      );
      newlyUnlocked.push(badge);
    }
  }

  return { xp: user.xp, newlyUnlocked };
}

module.exports = { awardXpAndEvaluateBadges };
