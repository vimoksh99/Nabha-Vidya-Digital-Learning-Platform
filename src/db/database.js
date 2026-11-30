const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const env = require('../config/env');
const { recordSql } = require('../utils/telemetry');

let dbInstance = null;

function ensureDirectoryExists(filePath) {
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

function getDb() {
  if (!dbInstance) {
    throw new Error('Database not initialized. Call initDatabase() first.');
  }
  return dbInstance;
}

/**
 * Execute a prepared SQL statement with timing telemetry.
 */
function runQuery(sql, params = [], mode = 'all') {
  const db = getDb();
  const start = performance.now();
  const stmt = db.prepare(sql);
  let result;
  if (mode === 'get') {
    result = stmt.get(...params);
  } else if (mode === 'run') {
    result = stmt.run(...params);
  } else {
    result = stmt.all(...params);
  }
  const durationMs = Math.round((performance.now() - start) * 100) / 100;
  recordSql({
    sql: sql.replace(/\s+/g, ' ').trim().slice(0, 160),
    mode,
    durationMs
  });
  return result;
}

function createSchema(db) {
  db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS schools (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      name_pa TEXT NOT NULL,
      village TEXT NOT NULL,
      block TEXT NOT NULL DEFAULT 'Nabha',
      district TEXT NOT NULL DEFAULT 'Patiala',
      udise_code TEXT NOT NULL UNIQUE,
      connectivity_tier TEXT NOT NULL DEFAULT '3G-Moderate',
      student_count INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('student', 'teacher', 'admin')),
      grade INTEGER CHECK (grade IS NULL OR (grade >= 6 AND grade <= 12)),
      school_id INTEGER REFERENCES schools(id) ON DELETE SET NULL,
      preferred_lang TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'pa', 'hi')),
      xp INTEGER NOT NULL DEFAULT 0,
      streak_days INTEGER NOT NULL DEFAULT 1,
      avatar_initials TEXT NOT NULL DEFAULT 'NV',
      last_active_at TEXT NOT NULL DEFAULT (datetime('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS courses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slug TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      title_pa TEXT NOT NULL,
      title_hi TEXT NOT NULL,
      subject TEXT NOT NULL,
      grade INTEGER NOT NULL,
      medium TEXT NOT NULL DEFAULT 'Bilingual (EN/PA)',
      difficulty TEXT NOT NULL DEFAULT 'Foundation',
      estimated_minutes INTEGER NOT NULL DEFAULT 45,
      description TEXT NOT NULL,
      description_pa TEXT NOT NULL,
      cover_theme TEXT NOT NULL DEFAULT 'emerald',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      is_offline_ready INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS lessons (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      order_index INTEGER NOT NULL,
      title TEXT NOT NULL,
      title_pa TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 12,
      content_markdown TEXT NOT NULL,
      content_pa TEXT NOT NULL,
      key_takeaways_json TEXT NOT NULL DEFAULT '[]',
      rural_context_example TEXT NOT NULL DEFAULT '',
      xp_reward INTEGER NOT NULL DEFAULT 50,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS lesson_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('in_progress', 'completed')),
      time_spent_seconds INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, lesson_id)
    );

    CREATE TABLE IF NOT EXISTS activities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      title_pa TEXT NOT NULL,
      activity_type TEXT NOT NULL CHECK (activity_type IN ('match', 'fill_blank', 'flashcards', 'logic_lab')),
      difficulty TEXT NOT NULL DEFAULT 'Interactive',
      instructions TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      xp_reward INTEGER NOT NULL DEFAULT 60,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS activity_attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      activity_id INTEGER NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
      score INTEGER NOT NULL,
      max_score INTEGER NOT NULL,
      accuracy_pct INTEGER NOT NULL,
      xp_earned INTEGER NOT NULL DEFAULT 0,
      answers_json TEXT NOT NULL DEFAULT '{}',
      completed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS assessments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      title_pa TEXT NOT NULL,
      grade INTEGER NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 15,
      pass_percentage INTEGER NOT NULL DEFAULT 60,
      total_marks INTEGER NOT NULL DEFAULT 20,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS assessment_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      assessment_id INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
      order_index INTEGER NOT NULL,
      question_text TEXT NOT NULL,
      question_pa TEXT NOT NULL DEFAULT '',
      options_json TEXT NOT NULL,
      correct_index INTEGER NOT NULL,
      explanation TEXT NOT NULL,
      marks INTEGER NOT NULL DEFAULT 4
    );

    CREATE TABLE IF NOT EXISTS assessment_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      assessment_id INTEGER NOT NULL REFERENCES assessments(id) ON DELETE CASCADE,
      score INTEGER NOT NULL,
      total_marks INTEGER NOT NULL,
      percentage INTEGER NOT NULL,
      passed INTEGER NOT NULL DEFAULT 0,
      answers_json TEXT NOT NULL DEFAULT '[]',
      time_taken_seconds INTEGER NOT NULL DEFAULT 0,
      submitted_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS badges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      name_pa TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL,
      tier TEXT NOT NULL DEFAULT 'gold',
      xp_threshold INTEGER NOT NULL DEFAULT 100
    );

    CREATE TABLE IF NOT EXISTS user_badges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
      awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, badge_id)
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      resource TEXT NOT NULL,
      details_json TEXT NOT NULL DEFAULT '{}',
      ip_address TEXT NOT NULL DEFAULT '127.0.0.1',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

function initDatabase({ dbPath = env.dbPath, forceSeed = false } = {}) {
  if (dbPath !== ':memory:') {
    ensureDirectoryExists(dbPath);
  }
  const db = new DatabaseSync(dbPath);
  dbInstance = db;
  createSchema(db);

  const countRow = db.prepare('SELECT COUNT(*) AS count FROM users').get();
  if (forceSeed || countRow.count === 0) {
    const { seedDatabase } = require('./seed');
    seedDatabase(db, { reset: forceSeed });
  }
  return db;
}

function closeDatabase() {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}

module.exports = {
  initDatabase,
  getDb,
  runQuery,
  closeDatabase
};
