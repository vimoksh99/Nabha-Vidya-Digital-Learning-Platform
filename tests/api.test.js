const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { createApp } = require('../server');
const { closeDatabase } = require('../src/db/database');

let server;
let baseUrl;

async function api(path, { method = 'GET', token = null, body = undefined } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });
  const json = await res.json();
  return { status: res.status, headers: res.headers, json };
}

describe('Nabha Vidya Platform API', () => {
  let studentToken;
  let teacherToken;
  let freshStudentToken;
  let freshStudentId;

  before(async () => {
    const app = createApp({ dbPath: ':memory:', forceSeed: true });
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    closeDatabase();
  });

  it('GET /api/v1/health returns service status', async () => {
    const { status, json } = await api('/api/v1/health');
    assert.equal(status, 200);
    assert.equal(json.ok, true);
    assert.equal(json.version, '1.0.0');
  });

  it('GET /api/v1/analytics/public-pulse and /schools return seeded Nabha data', async () => {
    const pulse = await api('/api/v1/analytics/public-pulse');
    assert.equal(pulse.status, 200);
    assert.equal(pulse.json.data.stats.schoolsCount, 5);
    assert.equal(pulse.json.data.stats.coursesCount, 5);
    assert.ok(pulse.json.data.leaderboard.length >= 3);

    const schools = await api('/api/v1/schools');
    assert.equal(schools.status, 200);
    assert.equal(schools.json.data.schools.length, 5);
  });

  it('Authentication: login, register validation, /me, and preferences', async () => {
    const badLogin = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'simran@nabhavidya.in', password: 'wrong-password' }
    });
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.json.error.code, 'INVALID_CREDENTIALS');

    const studentLogin = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'simran@nabhavidya.in', password: 'Nabha@2026' }
    });
    assert.equal(studentLogin.status, 200);
    assert.ok(studentLogin.json.data.token);
    assert.equal(studentLogin.json.data.user.password_hash, undefined);
    studentToken = studentLogin.json.data.token;

    const teacherLogin = await api('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'gurpreet.teacher@nabhavidya.in', password: 'Teacher@2026' }
    });
    assert.equal(teacherLogin.status, 200);
    teacherToken = teacherLogin.json.data.token;

    // Unauthenticated /me fails
    const unauthMe = await api('/api/v1/auth/me');
    assert.equal(unauthMe.status, 401);

    // Register validation checks
    const invalidEmail = await api('/api/v1/auth/register', {
      method: 'POST',
      body: { full_name: 'Test', email: 'not-an-email', password: 'Password123' }
    });
    assert.equal(invalidEmail.status, 400);
    assert.equal(invalidEmail.json.error.code, 'INVALID_EMAIL');

    const invalidSchool = await api('/api/v1/auth/register', {
      method: 'POST',
      body: { full_name: 'Test', email: 'new@nabhavidya.in', password: 'Password123', school_id: 9999 }
    });
    assert.equal(invalidSchool.status, 400);
    assert.equal(invalidSchool.json.error.code, 'INVALID_SCHOOL');

    // Valid registration cannot escalate role to admin
    const reg = await api('/api/v1/auth/register', {
      method: 'POST',
      body: {
        full_name: 'Sukhmani Kaur',
        email: 'sukhmani@nabhavidya.in',
        password: 'Password123',
        role: 'admin',
        grade: 8,
        school_id: 1
      }
    });
    assert.equal(reg.status, 201);
    assert.equal(reg.json.data.user.role, 'student');
    freshStudentToken = reg.json.data.token;
    freshStudentId = reg.json.data.user.id;

    // Duplicate email rejected
    const dupReg = await api('/api/v1/auth/register', {
      method: 'POST',
      body: { full_name: 'Dup', email: 'sukhmani@nabhavidya.in', password: 'Password123' }
    });
    assert.equal(dupReg.status, 409);

    // Preferences update
    const pref = await api('/api/v1/auth/preferences', {
      method: 'PATCH',
      token: freshStudentToken,
      body: { preferred_lang: 'pa', school_id: 2 }
    });
    assert.equal(pref.status, 200);
    assert.equal(pref.json.data.user.preferred_lang, 'pa');
    assert.equal(pref.json.data.user.school_id, 2);
  });

  it('Courses, filtering, offline bundles, and idempotent lesson completion', async () => {
    const filtered = await api('/api/v1/courses?subject=Mathematics&grade=8');
    assert.equal(filtered.status, 200);
    assert.equal(filtered.json.data.courses.length, 1);

    const courseDetail = await api('/api/v1/courses/1', { token: freshStudentToken });
    assert.equal(courseDetail.status, 200);
    assert.ok(courseDetail.json.data.lessons.length >= 3);

    const bundle = await api('/api/v1/courses/1/offline-bundle');
    assert.equal(bundle.status, 200);
    assert.equal(bundle.json.data.bundle.schemaVersion, '1.0');
    assert.ok(bundle.json.data.byteSize > 0);
    assert.match(bundle.headers.get('content-disposition') || '', /attachment/);

    const firstLessonId = courseDetail.json.data.lessons[0].id;
    const secondLessonId = courseDetail.json.data.lessons[1].id;

    const complete1 = await api(`/api/v1/courses/lessons/${firstLessonId}/complete`, {
      method: 'POST',
      token: freshStudentToken,
      body: { time_spent_seconds: 180 }
    });
    assert.equal(complete1.status, 200);
    assert.equal(complete1.json.data.alreadyCompleted, false);
    assert.ok(complete1.json.data.xpEarned > 0);

    // Repeat completion must be idempotent with 0 extra XP
    const completeRepeat = await api(`/api/v1/courses/lessons/${firstLessonId}/complete`, {
      method: 'POST',
      token: freshStudentToken,
      body: { time_spent_seconds: 240 }
    });
    assert.equal(completeRepeat.status, 200);
    assert.equal(completeRepeat.json.data.alreadyCompleted, true);
    assert.equal(completeRepeat.json.data.xpEarned, 0);

    // Batch offline sync should skip already completed firstLessonId and sync secondLessonId
    const syncRes = await api('/api/v1/progress/sync', {
      method: 'POST',
      token: freshStudentToken,
      body: { completedLessonIds: [firstLessonId, secondLessonId] }
    });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.json.data.syncedCount, 1);
    assert.ok(syncRes.json.data.xpEarned > 0);
  });

  it('Interactive activities grading across types', async () => {
    const list = await api('/api/v1/activities', { token: freshStudentToken });
    assert.equal(list.status, 200);
    const fillAct = list.json.data.activities.find((a) => a.activity_type === 'fill_blank');
    assert.ok(fillAct);

    const sub = await api(`/api/v1/activities/${fillAct.id}/submit`, {
      method: 'POST',
      token: freshStudentToken,
      body: { answers: { f1: '10000', f2: '30000', f3: '1000' } }
    });
    assert.equal(sub.status, 200);
    assert.equal(sub.json.data.accuracyPct, 100);
    assert.equal(sub.json.data.score, sub.json.data.maxScore);
  });

  it('Assessments protect answer keys on GET and grade accurately on POST', async () => {
    const quiz = await api('/api/v1/assessments/1');
    assert.equal(quiz.status, 200);
    for (const q of quiz.json.data.questions) {
      assert.equal(q.correct_index, undefined);
      assert.equal(q.explanation, undefined);
    }

    // All correct answers for assessment 1: [2, 1, 1, 1, 2]
    const submit = await api('/api/v1/assessments/1/submit', {
      method: 'POST',
      token: freshStudentToken,
      body: { answers: [2, 1, 1, 1, 2], time_taken_seconds: 210 }
    });
    assert.equal(submit.status, 201);
    assert.equal(submit.json.data.percentage, 100);
    assert.equal(submit.json.data.passed, true);
    assert.equal(submit.json.data.review.length, 5);
    assert.ok(submit.json.data.newlyUnlockedBadges.some((b) => b.code === 'quiz_maestro'));
  });

  it('RBAC enforcement & Educator authoring endpoints', async () => {
    // Student blocked from educator endpoints
    const studentOverview = await api('/api/v1/analytics/overview', { token: studentToken });
    assert.equal(studentOverview.status, 403);

    const studentCreateCourse = await api('/api/v1/courses', {
      method: 'POST',
      token: studentToken,
      body: { title: 'Blocked', subject: 'Science', grade: 8, description: 'No access' }
    });
    assert.equal(studentCreateCourse.status, 403);

    const studentInspect = await api(`/api/v1/progress/student/${freshStudentId}`, { token: studentToken });
    assert.equal(studentInspect.status, 403);

    // Teacher allowed to create course, lesson, assessment, school & view analytics
    const newCourse = await api('/api/v1/courses', {
      method: 'POST',
      token: teacherToken,
      body: {
        title: 'Solar Micro-Irrigation Basics',
        subject: 'Science',
        grade: 10,
        description: 'Clean energy pumping for Nabha farms.'
      }
    });
    assert.equal(newCourse.status, 201);
    const createdCourseId = newCourse.json.data.course.id;

    const newLesson = await api(`/api/v1/courses/${createdCourseId}/lessons`, {
      method: 'POST',
      token: teacherToken,
      body: {
        title: 'Photovoltaic Pump Sizing',
        content_markdown: '### Sizing Solar Panels\nCalculate head & daily liters needed.'
      }
    });
    assert.equal(newLesson.status, 201);

    const badAssessment = await api('/api/v1/assessments', {
      method: 'POST',
      token: teacherToken,
      body: {
        course_id: 9999,
        title: 'Invalid Course Quiz',
        questions: [{ question_text: 'Q1', options: ['A', 'B'], correct_index: 0 }]
      }
    });
    assert.equal(badAssessment.status, 404);

    const newAssessment = await api('/api/v1/assessments', {
      method: 'POST',
      token: teacherToken,
      body: {
        course_id: createdCourseId,
        title: 'Solar Irrigation Check',
        questions: [
          { question_text: 'Which energy powers solar pumps?', options: ['Sunlight', 'Diesel', 'Coal'], correct_index: 0, marks: 5 }
        ]
      }
    });
    assert.equal(newAssessment.status, 201);
    assert.equal(newAssessment.json.data.assessment.total_marks, 5);

    const overview = await api('/api/v1/analytics/overview', { token: teacherToken });
    assert.equal(overview.status, 200);
    assert.ok(overview.json.data.students.length >= 4);
    assert.ok(overview.json.data.recentAuditLogs.length > 0);

    const studentReport = await api(`/api/v1/progress/student/${freshStudentId}`, { token: teacherToken });
    assert.equal(studentReport.status, 200);
    assert.equal(studentReport.json.data.user.id, freshStudentId);

    const newSchool = await api('/api/v1/schools', {
      method: 'POST',
      token: teacherToken,
      body: { name: 'Govt. High School Dhingi', village: 'Dhingi', udise_code: '03170499999' }
    });
    assert.equal(newSchool.status, 201);

    const dupSchool = await api('/api/v1/schools', {
      method: 'POST',
      token: teacherToken,
      body: { name: 'Dup School', village: 'Dhingi', udise_code: '03170499999' }
    });
    assert.equal(dupSchool.status, 409);
  });

  it('Telemetry & API 404 handling', async () => {
    const telemetry = await api('/api/v1/analytics/telemetry');
    assert.equal(telemetry.status, 200);
    assert.equal(telemetry.json.data.tableCounts.length, 13);
    assert.ok(telemetry.json.data.recentRequests.length > 0);
    assert.ok(telemetry.json.data.recentSql.length > 0);

    const missing = await api('/api/v1/does-not-exist');
    assert.equal(missing.status, 404);
    assert.equal(missing.json.ok, false);
    assert.equal(missing.json.error.code, 'NOT_FOUND');
  });
});
