(() => {
  const { request, getToken, setToken, getOfflineQueue, queueOfflineLesson, syncOfflineQueue, saveOfflineBundle, getOfflineBundle } = window.NabhaApi;
  const { t, setLang } = window.NabhaI18n;
  const { renderRingChart, renderBarChart } = window.NabhaCharts;

  const state = {
    view: 'overview',
    user: null,
    pulse: null,
    schools: [],
    courses: [],
    selectedCourseDetail: null,
    activities: [],
    activeActivity: null,
    activityDraft: {},
    assessments: [],
    activeQuiz: null,
    quizAnswers: {},
    quizTimerId: null,
    quizSecondsLeft: 0,
    quizResult: null,
    progressReport: null,
    educatorData: null,
    telemetry: null,
    courseFilters: { subject: 'All', grade: 'All', q: '' },
    authMode: 'login',
    lessonLang: 'en'
  };

  const mainEl = document.getElementById('main-content');

  // Escape HTML safely
  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    const container = document.getElementById('toast-container');
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => el.remove(), 4200);
  }

  function formatMarkdown(md) {
    let text = esc(md || '');
    text = text.replace(/```[\w]*\n([\s\S]*?)```/g, '<pre class="code-block"><code>$1</code></pre>');
    text = text.replace(/^### (.+)$/gm, '<h3 style="margin:1rem 0 0.45rem;color:#0E3B2E;">$1</h3>');
    text = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    text = text.replace(/`([^`]+)`/g, '<code class="mono" style="background:#F2ECE0;padding:0.1rem 0.35rem;border-radius:5px;">$1</code>');
    text = text.replace(/^- (.+)$/gm, '<li>$1</li>');
    text = text.replace(/(<li>.*<\/li>\n?)+/g, '<ul style="padding-left:1.25rem;margin:0.5rem 0;">$&</ul>');
    text = text.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');
    text = text.replace(/\n\n/g, '</p><p>');
    return `<p>${text}</p>`;
  }

  function updateNetworkIndicator() {
    const dot = document.querySelector('#network-status .status-dot');
    const lbl = document.getElementById('network-label');
    const syncBtn = document.getElementById('sync-queue-btn');
    const online = navigator.onLine;
    dot.className = `status-dot ${online ? 'online' : 'offline'}`;
    lbl.textContent = online ? 'Online' : 'Offline Mode';
    const qLen = getOfflineQueue().length;
    if (qLen > 0) {
      syncBtn.classList.remove('hidden');
      syncBtn.textContent = `Sync (${qLen})`;
    } else {
      syncBtn.classList.add('hidden');
    }
  }

  function updateTranslations() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      el.textContent = t(key);
    });
  }

  function renderUserArea() {
    const area = document.getElementById('user-badge-area');
    if (!state.user) {
      area.innerHTML = `<button class="btn btn-primary btn-sm" data-action="open-auth">${esc(t('signIn'))}</button>`;
      return;
    }
    area.innerHTML = `
      <div class="user-pill">
        <span class="user-avatar">${esc(state.user.avatar_initials)}</span>
        <div>
          <div style="font-weight:700;line-height:1.1;">${esc(state.user.full_name.split(' ')[0])}</div>
          <div style="font-size:0.68rem;color:#76837C;">${esc(state.user.role.toUpperCase())} · ${state.user.xp} XP</div>
        </div>
        <button class="btn btn-outline btn-sm" style="padding:0.22rem 0.6rem;font-size:0.72rem;" data-action="logout">${esc(t('signOut'))}</button>
      </div>
    `;
  }

  async function refreshSession() {
    if (!getToken()) {
      state.user = null;
      renderUserArea();
      return;
    }
    try {
      const data = await request('/api/v1/auth/me');
      state.user = data.user;
    } catch {
      setToken(null);
      state.user = null;
    }
    renderUserArea();
  }

  async function demoSignIn(email, password) {
    try {
      const data = await request('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password })
      });
      setToken(data.token);
      state.user = data.user;
      renderUserArea();
      closeAuthModal();
      showToast(`Signed in as ${data.user.full_name} (${data.user.role})`);
      await navigate(state.view);
    } catch (err) {
      showToast(err.message);
    }
  }

  function openAuthModal() {
    const select = document.getElementById('auth-school');
    if (select && state.schools.length) {
      select.innerHTML = state.schools.map((s) => `<option value="${s.id}">${esc(s.name)} (${esc(s.village)})</option>`).join('');
    }
    document.getElementById('auth-error').classList.add('hidden');
    document.getElementById('auth-modal').classList.remove('hidden');
  }

  function closeAuthModal() {
    document.getElementById('auth-modal').classList.add('hidden');
  }

  function stopQuizTimer() {
    if (state.quizTimerId) {
      clearInterval(state.quizTimerId);
      state.quizTimerId = null;
    }
  }

  async function navigate(view) {
    if (view !== 'assessments') stopQuizTimer();
    state.view = view;
    window.location.hash = view;

    document.querySelectorAll('.nav-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });

    mainEl.innerHTML = `<div class="card"><p class="muted">Loading ${esc(view)} workspace...</p></div>`;

    try {
      if (view === 'overview') await loadOverview();
      else if (view === 'courses') await loadCourses();
      else if (view === 'activities') await loadActivities();
      else if (view === 'assessments') await loadAssessments();
      else if (view === 'progress') await loadProgress();
      else if (view === 'educator') await loadEducator();
    } catch (err) {
      mainEl.innerHTML = `<div class="card"><h3>Unable to load view</h3><p class="muted">${esc(err.message)}</p></div>`;
    }
  }

  // ==================== VIEW 1: OVERVIEW ====================
  async function loadOverview() {
    const [pulse, schoolsData] = await Promise.all([
      request('/api/v1/analytics/public-pulse'),
      request('/api/v1/schools')
    ]);
    state.pulse = pulse;
    state.schools = schoolsData.schools;

    const stats = pulse.stats;
    mainEl.innerHTML = `
      <section class="hero-editorial">
        <div style="position:relative;z-index:1;">
          <span class="eyebrow">${esc(t('heroEyebrow'))}</span>
          <h1>${esc(t('heroTitle'))}</h1>
          <p class="hero-lead">${esc(t('heroLead'))}</p>
          <div class="hero-cta-row">
            <button class="btn btn-gold" data-action="go-view" data-target="courses">${esc(t('exploreCourses'))}</button>
            <button class="btn btn-outline" style="background:rgba(255,255,255,0.12);color:#FFFDF8;border-color:rgba(255,255,255,0.28);" data-action="go-view" data-target="activities">${esc(t('openActivities'))}</button>
            ${!state.user ? `<button class="btn btn-outline" style="background:transparent;color:#E2A948;border-color:rgba(226,169,72,0.5);" data-action="open-auth">Quick Demo Sign-In</button>` : ''}
          </div>
        </div>

        <div class="hero-glass-panel">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:0.78rem;font-weight:700;letter-spacing:0.08em;text-transform:uppercase;color:#E2A948;">Live Nabha Cluster Pulse</span>
            <span class="badge-pill emerald">Offline Ready</span>
          </div>
          <div class="hero-metrics-grid">
            <div class="hero-metric">
              <div class="hero-metric-val">${stats.studentsOnboarded}</div>
              <div class="hero-metric-lbl">Rural Students Reached</div>
            </div>
            <div class="hero-metric">
              <div class="hero-metric-val">${stats.schoolsCount}</div>
              <div class="hero-metric-lbl">Nabha Block Schools</div>
            </div>
            <div class="hero-metric">
              <div class="hero-metric-val">${stats.coursesCount} / ${stats.lessonsCount}</div>
              <div class="hero-metric-lbl">Courses / Lessons</div>
            </div>
            <div class="hero-metric">
              <div class="hero-metric-val">${stats.activitiesCount + stats.assessmentsCount}</div>
              <div class="hero-metric-lbl">Labs &amp; Assessments</div>
            </div>
          </div>
        </div>
      </section>

      <div class="grid-2">
        <section class="card">
          <div class="section-head">
            <div>
              <span class="eyebrow" style="color:var(--gold-600);">Block Directory</span>
              <h2>${esc(t('nabhaSchools'))}</h2>
            </div>
            <span class="badge-pill gold">Patiala District</span>
          </div>
          <div style="overflow-x:auto;">
            <table class="data-table">
              <thead>
                <tr>
                  <th>School &amp; Village</th>
                  <th>Network</th>
                  <th>Students</th>
                  <th>XP</th>
                </tr>
              </thead>
              <tbody>
                ${state.schools.map((s) => `
                  <tr>
                    <td>
                      <strong>${esc(s.name)}</strong><br/>
                      <span class="muted" style="font-size:0.78rem;">${esc(s.name_pa)} · ${esc(s.village)}</span>
                    </td>
                    <td><span class="badge-pill">${esc(s.connectivity_tier)}</span></td>
                    <td>${s.student_count}</td>
                    <td><strong>${s.total_xp}</strong></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <div class="section-head">
            <div>
              <span class="eyebrow" style="color:var(--gold-600);">Merit Standings</span>
              <h2>${esc(t('scholarLeaderboard'))}</h2>
            </div>
            <span class="badge-pill emerald">Real-Time XP</span>
          </div>
          ${pulse.leaderboard.map((st, idx) => `
            <div class="lesson-list-item" style="margin-bottom:0.55rem;">
              <div style="display:flex;align-items:center;gap:0.75rem;">
                <span class="badge-pill ${idx === 0 ? 'gold' : ''}">#${idx + 1}</span>
                <div class="user-avatar" style="width:34px;height:34px;">${esc(st.avatar_initials)}</div>
                <div>
                  <strong>${esc(st.full_name)}</strong>
                  <div class="muted" style="font-size:0.76rem;">Class ${st.grade || 8} · ${esc(st.village || 'Nabha')}</div>
                </div>
              </div>
              <div style="text-align:right;">
                <strong style="color:var(--emerald-800);">${st.xp} XP</strong>
                <div class="muted" style="font-size:0.74rem;">🔥 ${st.streak_days}d streak</div>
              </div>
            </div>
          `).join('')}
        </section>
      </div>
    `;
  }

  // ==================== VIEW 2: COURSES & LESSONS ====================
  async function loadCourses() {
    const params = new URLSearchParams();
    if (state.courseFilters.subject !== 'All') params.set('subject', state.courseFilters.subject);
    if (state.courseFilters.grade !== 'All') params.set('grade', state.courseFilters.grade);
    if (state.courseFilters.q.trim()) params.set('q', state.courseFilters.q.trim());

    const data = await request(`/api/v1/courses?${params.toString()}`);
    state.courses = data.courses;

    const subjects = ['All', 'Computer Science', 'Mathematics', 'Science', 'English', 'Coding & Logic'];
    const grades = ['All', '6', '7', '8', '9', '10'];

    mainEl.innerHTML = `
      <div class="section-head">
        <div>
          <span class="eyebrow" style="color:var(--gold-600);">PSEB &amp; Rural STEM Aligned</span>
          <h2>Bilingual Digital Curriculum</h2>
        </div>
        <span class="badge-pill gold">Offline Bundles Enabled</span>
      </div>

      <div class="filter-bar">
        <select id="filter-subject" class="input-control">
          ${subjects.map((s) => `<option value="${s}" ${state.courseFilters.subject === s ? 'selected' : ''}>Subject: ${s}</option>`).join('')}
        </select>
        <select id="filter-grade" class="input-control">
          ${grades.map((g) => `<option value="${g}" ${state.courseFilters.grade === g ? 'selected' : ''}>${g === 'All' ? 'All Classes' : 'Class ' + g}</option>`).join('')}
        </select>
        <input id="filter-search" class="input-control" style="flex:1;min-width:210px;" type="search" placeholder="Search English or ਪੰਜਾਬੀ lessons..." value="${esc(state.courseFilters.q)}" />
        <button class="btn btn-primary btn-sm" data-action="apply-course-filters">Filter</button>
      </div>

      ${state.selectedCourseDetail ? renderCourseDetailPanel(state.selectedCourseDetail) : ''}

      <div class="grid-3">
        ${state.courses.length === 0 ? `
          <div class="card" style="grid-column:1 / -1;text-align:center;padding:2.25rem;">
            <h3>No matching courses found</h3>
            <p class="muted">Try clearing your search term or switching Subject / Class filters.</p>
          </div>
        ` : state.courses.map((c) => {
          const isCached = Boolean(getOfflineBundle(c.id));
          return `
          <article class="card card-interactive">
            <div class="course-banner theme-${esc(c.cover_theme)}">
              <div>
                <div style="font-size:0.72rem;text-transform:uppercase;letter-spacing:0.08em;opacity:0.85;">${esc(c.subject)} · Class ${c.grade}</div>
                <h3 style="color:#FFFDF8;font-size:1.15rem;margin-top:0.2rem;">${esc(c.title)}</h3>
              </div>
              <span class="badge-pill" style="background:rgba(255,255,255,0.18);color:#fff;">${c.estimated_minutes}m</span>
            </div>
            <p style="font-size:0.84rem;font-weight:600;color:var(--emerald-800);margin-bottom:0.35rem;">${esc(c.title_pa)}</p>
            <p class="muted" style="font-size:0.86rem;">${esc(c.description)}</p>
            <div style="display:flex;justify-content:space-between;font-size:0.78rem;font-weight:600;margin-top:0.75rem;">
              <span>${c.lesson_count} Lessons · ${c.activity_count} Labs</span>
              <span>${c.completion_pct}% Complete</span>
            </div>
            <div class="progress-track"><div class="progress-fill" style="width:${c.completion_pct}%"></div></div>
            <div style="display:flex;gap:0.5rem;margin-top:0.9rem;flex-wrap:wrap;">
              <button class="btn btn-primary btn-sm" data-action="open-course" data-course-id="${c.id}">Open Lessons</button>
              <button class="btn btn-outline btn-sm" data-action="download-offline" data-course-id="${c.id}">
                ${isCached ? '✓ Offline Ready' : '⬇ Save Offline Pack'}
              </button>
            </div>
          </article>
        `;
        }).join('')}
      </div>
    `;
  }

  function renderCourseDetailPanel(detail) {
    const { course, lessons } = detail;
    return `
      <section class="card" style="margin-bottom:1.75rem;border:1.5px solid var(--gold-500);">
        <div class="section-head" style="margin-bottom:0.85rem;">
          <div>
            <span class="badge-pill gold">${esc(course.subject)} · Class ${course.grade}</span>
            <h2 style="margin-top:0.35rem;">${esc(course.title)}</h2>
            <p class="muted" style="margin:0.2rem 0 0;">${esc(course.title_pa)}</p>
          </div>
          <button class="btn btn-outline btn-sm" data-action="close-course-detail">Close Syllabus</button>
        </div>
        <div>
          ${lessons.map((l) => `
            <div class="lesson-list-item">
              <div>
                <div style="display:flex;align-items:center;gap:0.5rem;">
                  <span class="badge-pill ${l.completed ? 'emerald' : ''}">${l.completed ? '✓ Completed' : 'Lesson ' + l.order_index}</span>
                  <strong>${esc(l.title)}</strong>
                </div>
                <div class="muted" style="font-size:0.8rem;margin-top:0.2rem;">${esc(l.title_pa)} · ${l.duration_minutes} mins · +${l.xp_reward} XP</div>
              </div>
              <button class="btn btn-primary btn-sm" data-action="read-lesson" data-lesson-id="${l.id}">
                ${l.completed ? 'Review Lesson' : 'Start Lesson'}
              </button>
            </div>
          `).join('')}
        </div>
      </section>
    `;
  }

  function openLessonReader(lesson) {
    const body = document.getElementById('lesson-modal-body');
    const takeaways = lesson.key_takeaways || JSON.parse(lesson.key_takeaways_json || '[]');
    const showPa = state.lessonLang === 'pa';

    body.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;padding-right:2.2rem;">
        <span class="badge-pill gold">Lesson ${lesson.order_index} · ${lesson.duration_minutes} min · +${lesson.xp_reward} XP</span>
        <div style="display:flex;gap:0.35rem;">
          <button class="btn btn-sm ${!showPa ? 'btn-primary' : 'btn-outline'}" data-action="set-lesson-lang" data-lang="en" data-lesson-id="${lesson.id}">English</button>
          <button class="btn btn-sm ${showPa ? 'btn-primary' : 'btn-outline'}" data-action="set-lesson-lang" data-lang="pa" data-lesson-id="${lesson.id}">ਪੰਜਾਬੀ</button>
        </div>
      </div>

      <h2 style="margin-top:0.85rem;color:var(--emerald-900);">${esc(showPa ? lesson.title_pa : lesson.title)}</h2>
      <p class="muted" style="font-size:0.85rem;">${esc(showPa ? lesson.title : lesson.title_pa)}</p>

      <div style="margin-top:1rem;">
        ${showPa ? `<p style="font-size:1.02rem;line-height:1.7;">${esc(lesson.content_pa)}</p>` : formatMarkdown(lesson.content_markdown)}
      </div>

      ${lesson.rural_context_example ? `
        <div class="rural-callout">
          <strong>🌾 Nabha Real-World Context:</strong>
          <p style="margin:0.3rem 0 0;">${esc(lesson.rural_context_example)}</p>
        </div>
      ` : ''}

      ${takeaways.length ? `
        <div style="background:var(--bg-sand);padding:1rem;border-radius:12px;margin:1rem 0;">
          <strong>Key Takeaways</strong>
          <ul style="margin:0.4rem 0 0;padding-left:1.2rem;">
            ${takeaways.map((tk) => `<li>${esc(tk)}</li>`).join('')}
          </ul>
        </div>
      ` : ''}

      <div style="display:flex;justify-content:flex-end;gap:0.75rem;margin-top:1.25rem;">
        <button class="btn btn-gold" data-action="complete-lesson" data-lesson-id="${lesson.id}">
          ${lesson.completed ? '✓ Completed (Mark Reviewed)' : `Mark Complete & Earn +${lesson.xp_reward} XP`}
        </button>
      </div>
    `;
    document.getElementById('lesson-modal').classList.remove('hidden');
  }

  // ==================== VIEW 3: INTERACTIVE ACTIVITIES ====================
  async function loadActivities() {
    const data = await request('/api/v1/activities');
    state.activities = data.activities;

    mainEl.innerHTML = `
      <div class="section-head">
        <div>
          <span class="eyebrow" style="color:var(--gold-600);">Hands-On Skill Building</span>
          <h2>Interactive Learning Activity Lab</h2>
        </div>
        <span class="badge-pill emerald">Instant Scoring &amp; Feedback</span>
      </div>

      ${state.activeActivity ? renderActiveActivityBox(state.activeActivity) : ''}

      <div class="grid-3">
        ${state.activities.map((a) => `
          <article class="card card-interactive">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.55rem;">
              <span class="badge-pill gold">${esc(a.activity_type.replace('_', ' ').toUpperCase())}</span>
              <span class="badge-pill emerald">+${a.xp_reward} XP</span>
            </div>
            <h3>${esc(a.title)}</h3>
            <p class="muted" style="font-size:0.82rem;margin:0.25rem 0 0.65rem;">${esc(a.title_pa)} · ${esc(a.course_title)}</p>
            <p style="font-size:0.86rem;">${esc(a.instructions)}</p>
            <div style="display:flex;justify-content:space-between;align-items:center;margin-top:1rem;">
              <span class="muted" style="font-size:0.78rem;">
                ${a.best_accuracy !== null ? `Best: <strong>${a.best_accuracy}%</strong> (${a.attempts_count} tries)` : 'Not attempted yet'}
              </span>
              <button class="btn btn-primary btn-sm" data-action="launch-activity" data-activity-id="${a.id}">Launch Lab</button>
            </div>
          </article>
        `).join('')}
      </div>
    `;
  }

  function renderActiveActivityBox(act) {
    const p = act.payload || {};
    let bodyHtml = '';

    if (act.activity_type === 'match') {
      const pairs = p.pairs || [];
      const selectedLeft = state.activityDraft.selectedLeft || null;
      const matches = state.activityDraft.matches || {};
      const shuffledRight = state.activityDraft.shuffledRight || pairs.map((x) => x.right);

      bodyHtml = `
        <p class="muted">1) Click a scenario on the left, then 2) click its matching solution on the right.</p>
        <div class="match-board">
          <div>
            ${pairs.map((pair) => `
              <button type="button" class="match-item ${selectedLeft === pair.id ? 'selected' : ''} ${matches[pair.id] ? 'paired' : ''}"
                data-action="match-left" data-pair-id="${pair.id}">
                <div>${esc(pair.left)}</div>
                ${matches[pair.id] ? `<div style="font-size:0.75rem;color:var(--emerald-800);margin-top:0.25rem;">↳ ${esc(matches[pair.id])}</div>` : ''}
              </button>
            `).join('')}
          </div>
          <div>
            ${shuffledRight.map((rText) => `
              <button type="button" class="match-item" data-action="match-right" data-right-text="${esc(rText)}">${esc(rText)}</button>
            `).join('')}
          </div>
        </div>
      `;
    } else if (act.activity_type === 'fill_blank') {
      bodyHtml = (p.items || []).map((item, idx) => `
        <div class="lesson-list-item" style="flex-direction:column;align-items:stretch;">
          <div style="font-weight:600;">${idx + 1}. ${esc(item.prompt)}</div>
          <div style="display:flex;gap:0.75rem;align-items:center;margin-top:0.5rem;">
            <input type="text" class="input-control" data-fill-id="${item.id}" value="${esc(state.activityDraft[item.id] || '')}" placeholder="Enter answer..." />
            <span class="muted" style="font-size:0.78rem;">Hint: ${esc(item.hint)}</span>
          </div>
        </div>
      `).join('');
    } else if (act.activity_type === 'flashcards') {
      const flipped = state.activityDraft.flipped || {};
      const mastered = state.activityDraft.mastered || {};
      bodyHtml = `
        <p class="muted">Click any card to flip it, then check "Mastered" once you know the concept.</p>
        <div class="flashcards-grid">
          ${(p.cards || []).map((card) => `
            <div>
              <div class="flashcard ${flipped[card.id] ? 'flipped' : ''}" data-action="flip-card" data-card-id="${card.id}">
                <div class="flashcard-inner">
                  <div class="flashcard-face flashcard-front">
                    <span class="badge-pill" style="background:rgba(255,255,255,0.16);color:#fff;width:fit-content;">Prompt</span>
                    <strong style="font-size:0.98rem;">${esc(card.front)}</strong>
                    <span style="font-size:0.74rem;opacity:0.75;">Click to reveal answer ↻</span>
                  </div>
                  <div class="flashcard-face flashcard-back">
                    <span class="badge-pill gold" style="width:fit-content;">Answer</span>
                    <div style="font-size:0.88rem;font-weight:600;">${esc(card.back)}</div>
                    <span style="font-size:0.72rem;color:var(--ink-muted);">Click to flip back</span>
                  </div>
                </div>
              </div>
              <label style="display:flex;align-items:center;gap:0.4rem;margin-top:0.45rem;font-size:0.82rem;font-weight:600;cursor:pointer;">
                <input type="checkbox" data-action="toggle-mastered" data-card-id="${card.id}" ${mastered[card.id] ? 'checked' : ''} />
                Mark concept mastered
              </label>
            </div>
          `).join('')}
        </div>
      `;
    } else if (act.activity_type === 'logic_lab') {
      bodyHtml = (p.challenges || []).map((ch, idx) => `
        <div class="card" style="background:var(--bg-parchment);margin-bottom:0.85rem;">
          <strong>Challenge ${idx + 1}: ${esc(ch.question)}</strong>
          <pre class="code-block">${esc(ch.code)}</pre>
          <input type="text" class="input-control" data-logic-id="${ch.id}" value="${esc(state.activityDraft[ch.id] || '')}" placeholder="Exact console output..." />
        </div>
      `).join('');
    }

    return `
      <section class="card" style="margin-bottom:1.75rem;border:1.5px solid var(--emerald-800);">
        <div class="section-head" style="margin-bottom:0.85rem;">
          <div>
            <span class="badge-pill emerald">Active Lab</span>
            <h2 style="margin-top:0.25rem;">${esc(act.title)}</h2>
          </div>
          <button class="btn btn-outline btn-sm" data-action="close-activity">Close Lab</button>
        </div>
        ${bodyHtml}
        ${state.activityDraft.result ? `
          <div class="rural-callout" style="margin-top:1rem;">
            <strong>Score: ${state.activityDraft.result.score}/${state.activityDraft.result.maxScore} (${state.activityDraft.result.accuracyPct}%) · +${state.activityDraft.result.xpEarned} XP Earned!</strong>
          </div>
        ` : ''}
        <div style="display:flex;justify-content:flex-end;gap:0.75rem;margin-top:1rem;">
          <button class="btn btn-gold" data-action="submit-activity" data-activity-id="${act.id}">Submit Activity for Grading</button>
        </div>
      </section>
    `;
  }

  // ==================== VIEW 4: TIMED ASSESSMENTS ====================
  async function loadAssessments() {
    const data = await request('/api/v1/assessments');
    state.assessments = data.assessments;

    mainEl.innerHTML = `
      <div class="section-head">
        <div>
          <span class="eyebrow" style="color:var(--gold-600);">Instant Evaluation</span>
          <h2>Assessments &amp; Mastery Exams</h2>
        </div>
        <span class="badge-pill gold">Timed Practice &amp; Review</span>
      </div>

      ${state.activeQuiz ? renderActiveQuizPanel() : ''}
      ${state.quizResult ? renderQuizResultPanel(state.quizResult) : ''}

      <div class="grid-2">
        ${state.assessments.map((a) => `
          <article class="card card-interactive">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="badge-pill">${esc(a.subject)} · Class ${a.grade}</span>
              ${a.latest_submission ? `<span class="badge-pill emerald">Last: ${a.latest_submission.percentage}%</span>` : '<span class="badge-pill gold">New</span>'}
            </div>
            <h3 style="margin-top:0.65rem;">${esc(a.title)}</h3>
            <p class="muted" style="font-size:0.84rem;margin:0.2rem 0 0.85rem;">${esc(a.title_pa)}</p>
            <div style="display:flex;gap:1rem;font-size:0.8rem;color:var(--ink-secondary);margin-bottom:1rem;">
              <span>⏱ ${a.duration_minutes} mins</span>
              <span>❓ ${a.question_count} Questions</span>
              <span>🎯 Pass: ${a.pass_percentage}%</span>
            </div>
            <button class="btn btn-primary btn-sm" data-action="start-quiz" data-assessment-id="${a.id}">
              ${a.latest_submission ? 'Retake Assessment' : 'Start Timed Assessment'}
            </button>
          </article>
        `).join('')}
      </div>
    `;
  }

  function renderActiveQuizPanel() {
    const { assessment, questions } = state.activeQuiz;
    const mins = Math.floor(state.quizSecondsLeft / 60);
    const secs = String(state.quizSecondsLeft % 60).padStart(2, '0');
    return `
      <section class="card" style="margin-bottom:1.75rem;border:2px solid var(--emerald-800);">
        <div class="section-head">
          <div>
            <span class="badge-pill emerald">Live Assessment</span>
            <h2 style="margin-top:0.3rem;">${esc(assessment.title)}</h2>
          </div>
          <div style="display:flex;align-items:center;gap:0.75rem;">
            <span class="quiz-timer" id="quiz-clock">${mins}:${secs}</span>
            <button class="btn btn-outline btn-sm" data-action="cancel-quiz">Exit</button>
          </div>
        </div>
        ${questions.map((q, qIdx) => `
          <div style="margin-bottom:1.35rem;padding-bottom:1rem;border-bottom:1px solid var(--border-hairline);">
            <div style="font-weight:700;margin-bottom:0.25rem;">Q${qIdx + 1}. ${esc(q.question_text)} <span class="muted" style="font-weight:500;font-size:0.8rem;">(${q.marks} marks)</span></div>
            ${q.question_pa ? `<div class="muted" style="font-size:0.86rem;margin-bottom:0.65rem;">${esc(q.question_pa)}</div>` : ''}
            ${q.options.map((opt, oIdx) => `
              <button type="button" class="quiz-option ${state.quizAnswers[qIdx] === oIdx ? 'selected' : ''}"
                data-action="select-quiz-opt" data-q-idx="${qIdx}" data-o-idx="${oIdx}">
                <span class="badge-pill">${String.fromCharCode(65 + oIdx)}</span>
                <span>${esc(opt)}</span>
              </button>
            `).join('')}
          </div>
        `).join('')}
        <div style="display:flex;justify-content:flex-end;">
          <button class="btn btn-gold" data-action="submit-quiz" data-assessment-id="${assessment.id}">Submit Answers &amp; Grade Now</button>
        </div>
      </section>
    `;
  }

  function renderQuizResultPanel(res) {
    return `
      <section class="card" style="margin-bottom:1.75rem;border:2px solid var(--gold-500);">
        <div class="section-head">
          <div>
            <span class="badge-pill ${res.passed ? 'emerald' : 'gold'}">${res.passed ? 'PASSED WITH MERIT' : 'KEEP PRACTICING'}</span>
            <h2 style="margin-top:0.35rem;">${esc(res.assessmentTitle)} — ${res.percentage}% (${res.score}/${res.totalMarks})</h2>
            <p class="muted">+${res.xpEarned} XP credited to your Nabha Scholar profile.</p>
          </div>
          <button class="btn btn-outline btn-sm" data-action="dismiss-quiz-result">Close Review</button>
        </div>
        ${res.review.map((item, i) => `
          <div class="lesson-list-item" style="flex-direction:column;align-items:flex-start;border-left:4px solid ${item.isCorrect ? '#16A34A' : '#DC2626'};">
            <strong>Q${i + 1}: ${esc(item.questionText)} (${item.marksAwarded}/${item.maxMarks})</strong>
            <div style="font-size:0.84rem;margin-top:0.25rem;">
              Your answer: <strong>${item.selectedIndex >= 0 ? esc(item.options[item.selectedIndex]) : 'Unanswered'}</strong>
              · Correct: <strong style="color:var(--emerald-800);">${esc(item.options[item.correctIndex])}</strong>
            </div>
            <div class="muted" style="font-size:0.82rem;margin-top:0.25rem;">💡 ${esc(item.explanation)}</div>
          </div>
        `).join('')}
      </section>
    `;
  }

  // ==================== VIEW 5: PROGRESS & CERTIFICATE ====================
  async function loadProgress() {
    if (!state.user) {
      mainEl.innerHTML = `
        <div class="card" style="text-align:center;padding:3rem;">
          <span class="eyebrow" style="color:var(--gold-600);">Personal Learning Record</span>
          <h2>Sign In to View Your Progress &amp; Certificate</h2>
          <p class="muted" style="max-width:48ch;margin:0.75rem auto 1.25rem;">Track lesson completion across Nabha courses, unlock heritage badges, and print your verified Certificate of Excellence.</p>
          <button class="btn btn-primary" data-action="open-auth">Open Sign-In / 1-Click Demo</button>
        </div>
      `;
      return;
    }

    const report = await request('/api/v1/progress/me');
    state.progressReport = report;
    const { user, summary, courseBreakdown, assessmentHistory, badges } = report;

    mainEl.innerHTML = `
      <div class="section-head">
        <div>
          <span class="eyebrow" style="color:var(--gold-600);">Verified Scholar Portfolio</span>
          <h2>${esc(user.full_name)} — Progress Tracker</h2>
          <p class="muted">${esc(user.school_name || 'Nabha Cluster')} · ${esc(user.village || 'Nabha')}</p>
        </div>
        ${summary.certificateEligible ? `<button class="btn btn-gold no-print" data-action="print-certificate">🖨 Print Certificate</button>` : ''}
      </div>

      <div class="grid-4 no-print" style="margin-bottom:1.5rem;">
        <div class="card" style="display:flex;align-items:center;gap:1rem;">
          ${renderRingChart(summary.overallCompletionPct, 'Curriculum')}
          <div>
            <div style="font-size:0.78rem;color:var(--ink-muted);font-weight:700;">LESSONS DONE</div>
            <div style="font-family:var(--font-display);font-size:1.5rem;font-weight:700;">${summary.completedLessons} / ${summary.totalLessons}</div>
          </div>
        </div>
        <div class="card">
          <div style="font-size:0.78rem;color:var(--ink-muted);font-weight:700;">TOTAL EXPERIENCE</div>
          <div style="font-family:var(--font-display);font-size:2rem;font-weight:700;color:var(--emerald-800);">${summary.xp} XP</div>
          <div class="muted" style="font-size:0.82rem;">🔥 ${summary.streakDays}-day study streak</div>
        </div>
        <div class="card">
          <div style="font-size:0.78rem;color:var(--ink-muted);font-weight:700;">ASSESSMENT AVERAGE</div>
          <div style="font-family:var(--font-display);font-size:2rem;font-weight:700;color:var(--gold-600);">${summary.avgAssessmentPct}%</div>
          <div class="muted" style="font-size:0.82rem;">Across ${summary.assessmentsTaken} graded exams</div>
        </div>
        <div class="card">
          <div style="font-size:0.78rem;color:var(--ink-muted);font-weight:700;">INTERACTIVE LABS</div>
          <div style="font-family:var(--font-display);font-size:2rem;font-weight:700;">${summary.activitiesCompleted}</div>
          <div class="muted" style="font-size:0.82rem;">Completed practice sessions</div>
        </div>
      </div>

      <div class="grid-2 no-print">
        <section class="card">
          <h3>Subject Completion Breakdown</h3>
          <div style="margin-top:1rem;">
            ${renderBarChart(courseBreakdown.map((c) => ({ label: `${c.title} (${c.completed_lessons}/${c.total_lessons})`, value: c.completion_pct })))}
          </div>
        </section>

        <section class="card">
          <h3>Achievement Badges</h3>
          <div class="grid-2" style="margin-top:1rem;gap:0.75rem;">
            ${badges.map((b) => `
              <div style="padding:0.85rem;border-radius:12px;border:1px solid ${b.unlocked ? 'var(--border-gold)' : 'var(--border-hairline)'};background:${b.unlocked ? 'var(--gold-100)' : 'var(--bg-parchment)'};opacity:${b.unlocked ? '1' : '0.55'};">
                <div style="font-size:1.45rem;">${b.icon}</div>
                <strong>${esc(b.name)}</strong>
                <div class="muted" style="font-size:0.76rem;">${esc(b.name_pa)} · ${b.unlocked ? 'Unlocked' : b.xp_threshold + ' XP'}</div>
              </div>
            `).join('')}
          </div>
        </section>
      </div>

      <section class="card no-print" style="margin-top:1.35rem;">
        <h3>Assessment Submission History</h3>
        ${assessmentHistory.length ? `
          <table class="data-table" style="margin-top:0.75rem;">
            <thead><tr><th>Assessment</th><th>Subject</th><th>Score</th><th>Status</th><th>Submitted</th></tr></thead>
            <tbody>
              ${assessmentHistory.map((h) => `
                <tr>
                  <td><strong>${esc(h.assessment_title)}</strong></td>
                  <td>${esc(h.subject)}</td>
                  <td>${h.score}/${h.total_marks} (${h.percentage}%)</td>
                  <td><span class="badge-pill ${h.passed ? 'emerald' : 'gold'}">${h.passed ? 'Passed' : 'Retry'}</span></td>
                  <td class="muted">${esc(h.submitted_at)}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        ` : '<p class="muted" style="margin-top:0.65rem;">Complete an assessment to record verified exam history.</p>'}
      </section>

      ${summary.certificateEligible ? `
        <section class="certificate-frame">
          <div class="certificate-seal">NV</div>
          <span class="eyebrow" style="color:var(--gold-600);">Nabha Block Digital Education Council · Patiala</span>
          <h2 style="font-size:2rem;color:var(--emerald-900);margin:0.35rem 0;">Certificate of Digital Excellence</h2>
          <p class="muted">This certifies that</p>
          <h3 style="font-size:1.75rem;color:var(--gold-600);margin:0.35rem 0;">${esc(user.full_name)}</h3>
          <p style="max-width:56ch;margin:0.5rem auto;">
            of <strong>${esc(user.school_name || 'Nabha Rural Cluster')}</strong> (UDISE: ${esc(user.udise_code || '031704')}) has demonstrated mastery across bilingual STEM, Digital Literacy, and Problem-Solving modules with <strong>${summary.xp} XP</strong> and <strong>${summary.avgAssessmentPct}%</strong> assessment average.
          </p>
          <div style="display:flex;justify-content:space-around;margin-top:1.75rem;font-size:0.82rem;color:var(--ink-secondary);">
            <div><strong>Credential ID:</strong> NV-${user.id}-2026</div>
            <div><strong>Verified By:</strong> Nabha Vidya Academic Council</div>
          </div>
        </section>
      ` : ''}
    `;
  }

  function openStudentInspectorModal(report) {
    const body = document.getElementById('lesson-modal-body');
    const { user, summary, courseBreakdown } = report;
    body.innerHTML = `
      <div style="padding-right:2.2rem;">
        <span class="badge-pill emerald">Educator Inspection · Class ${user.grade || '—'}</span>
        <h2 style="margin-top:0.5rem;">${esc(user.full_name)}</h2>
        <p class="muted">${esc(user.school_name || 'Nabha Cluster')} · ${esc(user.village || 'Nabha')} · ${summary.xp} XP · 🔥 ${summary.streakDays}d streak</p>
      </div>
      <div class="grid-3" style="margin:1rem 0;">
        <div class="card" style="padding:0.9rem;">
          <div class="muted" style="font-size:0.74rem;font-weight:700;">COMPLETION</div>
          <div style="font-size:1.35rem;font-weight:700;color:var(--emerald-800);">${summary.overallCompletionPct}% (${summary.completedLessons}/${summary.totalLessons})</div>
        </div>
        <div class="card" style="padding:0.9rem;">
          <div class="muted" style="font-size:0.74rem;font-weight:700;">ASSESSMENT AVG</div>
          <div style="font-size:1.35rem;font-weight:700;color:var(--gold-600);">${summary.avgAssessmentPct}%</div>
        </div>
        <div class="card" style="padding:0.9rem;">
          <div class="muted" style="font-size:0.74rem;font-weight:700;">LABS DONE</div>
          <div style="font-size:1.35rem;font-weight:700;">${summary.activitiesCompleted}</div>
        </div>
      </div>
      <h3 style="margin-bottom:0.55rem;">Course Progress</h3>
      ${renderBarChart(courseBreakdown.map((c) => ({ label: `${c.title} (${c.completed_lessons}/${c.total_lessons})`, value: c.completion_pct })))}
    `;
    document.getElementById('lesson-modal').classList.remove('hidden');
  }

  async function submitActiveQuiz(assessmentId) {
    if (!state.activeQuiz) return;
    const totalQ = state.activeQuiz.questions.length;
    const answersArr = Array.from({ length: totalQ }, (_, i) => state.quizAnswers[i] ?? -1);
    const totalDuration = (state.activeQuiz.assessment.duration_minutes || 10) * 60;
    const res = await request(`/api/v1/assessments/${assessmentId}/submit`, {
      method: 'POST',
      body: JSON.stringify({
        answers: answersArr,
        time_taken_seconds: Math.max(10, totalDuration - state.quizSecondsLeft)
      })
    });
    stopQuizTimer();
    state.activeQuiz = null;
    state.quizResult = res;
    await refreshSession();
    showToast(`Assessment scored ${res.percentage}%! +${res.xpEarned} XP`);
    await loadAssessments();
  }

  // ==================== VIEW 6: EDUCATOR STUDIO ====================
  async function loadEducator() {
    if (!state.user || !['teacher', 'admin'].includes(state.user.role)) {
      mainEl.innerHTML = `
        <div class="card" style="text-align:center;padding:2.75rem;">
          <span class="badge-pill gold">Educator Portal · Teacher / Admin Only</span>
          <h2 style="margin-top:0.85rem;">Educator Analytics &amp; Authoring Studio</h2>
          <p class="muted" style="max-width:52ch;margin:0.65rem auto 1.25rem;">
            Sign in as Gurpreet Sir (Teacher) or Dr. Navjot (Block Coordinator) to manage Nabha curriculum, author lessons &amp; assessments, and monitor student analytics.
          </p>
          <div style="display:flex;justify-content:center;gap:0.75rem;flex-wrap:wrap;">
            <button class="btn btn-primary" data-action="quick-demo" data-email="gurpreet.teacher@nabhavidya.in" data-pass="Teacher@2026">1-Click Teacher Login</button>
            <button class="btn btn-gold" data-action="quick-demo" data-email="coordinator@nabhavidya.in" data-pass="Admin@2026">1-Click Admin Login</button>
          </div>
        </div>
      `;
      return;
    }

    const [overview, coursesData] = await Promise.all([
      request('/api/v1/analytics/overview'),
      request('/api/v1/courses')
    ]);
    state.educatorData = overview;

    mainEl.innerHTML = `
      <div class="section-head">
        <div>
          <span class="eyebrow" style="color:var(--gold-600);">Role: ${esc(state.user.role.toUpperCase())} · Cohort Intelligence</span>
          <h2>Nabha Educator Studio</h2>
        </div>
        <span class="badge-pill emerald">Educator Access</span>
      </div>

      <div class="grid-2" style="margin-bottom:1.35rem;">
        <section class="card">
          <h3>Subject Mastery Across Nabha Schools</h3>
          <div style="margin-top:1rem;">
            ${renderBarChart(overview.subjectMastery.map((m) => ({ label: `${m.subject} (${m.submissions} submissions)`, value: m.avg_percentage })))}
          </div>
        </section>

        <section class="card">
          <h3>Publish New Curriculum Course</h3>
          <form id="create-course-form" class="stacked-form" style="margin-top:0.85rem;">
            <input class="input-control" name="title" required placeholder="Course Title (e.g. Solar Irrigation Physics)" />
            <input class="input-control" name="title_pa" placeholder="Punjabi Title (optional)" />
            <div class="field-row">
              <select class="input-control" name="subject">
                <option>Science</option><option>Mathematics</option><option>Computer Science</option><option>English</option><option>Coding &amp; Logic</option>
              </select>
              <select class="input-control" name="grade">
                <option value="6">Class 6</option><option value="7">Class 7</option><option value="8" selected>Class 8</option><option value="9">Class 9</option><option value="10">Class 10</option>
              </select>
            </div>
            <textarea class="input-control" name="description" rows="2" required placeholder="Brief description for rural students..."></textarea>
            <button type="submit" class="btn btn-primary btn-sm">Publish Course</button>
          </form>
        </section>
      </div>

      <div class="grid-2">
        <section class="card">
          <h3>Student Roster &amp; Progress</h3>
          <table class="data-table" style="margin-top:0.75rem;">
            <thead><tr><th>Student</th><th>School</th><th>Lessons</th><th>Avg Score</th><th>XP</th></tr></thead>
            <tbody>
              ${overview.students.map((st) => `
                <tr>
                  <td>
                    <button type="button" class="btn btn-outline btn-sm" style="padding:0.15rem 0.45rem;font-size:0.78rem;margin-bottom:0.2rem;" data-action="inspect-student" data-student-id="${st.id}">
                      ${esc(st.full_name)}
                    </button><br/>
                    <span class="muted" style="font-size:0.76rem;">Class ${st.grade}</span>
                  </td>
                  <td>${esc(st.village || 'Nabha')}</td>
                  <td>${st.completed_lessons}</td>
                  <td>${st.avg_score !== null ? st.avg_score + '%' : '—'}</td>
                  <td><strong>${st.xp}</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </section>

        <section class="card">
          <h3>Quick Assessment Builder</h3>
          <form id="create-assessment-form" class="stacked-form" style="margin-top:0.85rem;">
            <select class="input-control" name="course_id">
              ${coursesData.courses.map((c) => `<option value="${c.id}">${esc(c.title)}</option>`).join('')}
            </select>
            <input class="input-control" name="title" required placeholder="Assessment Title" />
            <input class="input-control" name="question_text" required placeholder="Sample Question Text" />
            <div class="field-row">
              <input class="input-control" name="opt0" required placeholder="Option A" />
              <input class="input-control" name="opt1" required placeholder="Option B" />
            </div>
            <div class="field-row">
              <input class="input-control" name="opt2" required placeholder="Option C" />
              <select class="input-control" name="correct_index">
                <option value="0">Correct: A</option>
                <option value="1">Correct: B</option>
                <option value="2">Correct: C</option>
              </select>
            </div>
            <button type="submit" class="btn btn-gold btn-sm">Create Assessment</button>
          </form>
        </section>
      </div>

      <section class="card" style="margin-top:1.35rem;">
        <h3>Add Lesson Module to Existing Course</h3>
        <form id="create-lesson-form" class="stacked-form" style="margin-top:0.85rem;">
          <div class="field-row">
            <select class="input-control" name="course_id">
              ${coursesData.courses.map((c) => `<option value="${c.id}">${esc(c.title)}</option>`).join('')}
            </select>
            <input class="input-control" name="title" required placeholder="Lesson Title (English)" />
          </div>
          <div class="field-row">
            <input class="input-control" name="title_pa" placeholder="Punjabi Title (optional)" />
            <input class="input-control" name="rural_context_example" placeholder="Nabha Village Context Example (optional)" />
          </div>
          <textarea class="input-control" name="content_markdown" rows="2" required placeholder="Lesson content (Markdown supported)..."></textarea>
          <div style="display:flex;justify-content:flex-end;">
            <button type="submit" class="btn btn-primary btn-sm">Add Lesson Module</button>
          </div>
        </form>
      </section>

      <section class="card" style="margin-top:1.35rem;">
        <h3>Security &amp; Curriculum Audit Log</h3>
        <table class="data-table" style="margin-top:0.65rem;">
          <thead><tr><th>Action</th><th>Actor</th><th>Resource</th><th>Details</th><th>Timestamp</th></tr></thead>
          <tbody>
            ${overview.recentAuditLogs.map((l) => `
              <tr>
                <td><span class="badge-pill">${esc(l.action)}</span></td>
                <td>${esc(l.full_name || 'System')} (${esc(l.role || 'sys')})</td>
                <td class="mono" style="font-size:0.78rem;">${esc(l.resource)}</td>
                <td class="mono" style="font-size:0.75rem;">${esc(l.details_json)}</td>
                <td class="muted">${esc(l.created_at)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </section>
    `;
  }

  // ==================== EVENT DELEGATION ====================
  document.addEventListener('click', async (e) => {
    const target = e.target.closest('[data-action], .nav-pill, .demo-chip, .auth-tab');
    if (!target) return;

    if (target.classList.contains('nav-pill')) {
      await navigate(target.dataset.view);
      return;
    }

    if (target.classList.contains('demo-chip')) {
      await demoSignIn(target.dataset.demoEmail, target.dataset.demoPass);
      return;
    }

    if (target.classList.contains('auth-tab')) {
      state.authMode = target.dataset.authMode;
      document.querySelectorAll('.auth-tab').forEach((tEl) => tEl.classList.toggle('active', tEl === target));
      document.getElementById('register-fields').classList.toggle('hidden', state.authMode !== 'register');
      document.getElementById('auth-submit-btn').textContent = state.authMode === 'register' ? 'Create Account' : 'Sign In';
      document.getElementById('auth-modal-title').textContent = state.authMode === 'register' ? 'Register Rural Scholar / Educator' : 'Sign In to Nabha Vidya';
      return;
    }

    const action = target.dataset.action;
    if (!action) return;

    try {
    if (action === 'open-auth') openAuthModal();
    else if (action === 'logout') {
      await request('/api/v1/auth/logout', { method: 'POST' }).catch(() => {});
      setToken(null);
      state.user = null;
      renderUserArea();
      showToast('Signed out cleanly.');
      await navigate(state.view);
    } else if (action === 'go-view') {
      await navigate(target.dataset.target);
    } else if (action === 'quick-demo') {
      await demoSignIn(target.dataset.email, target.dataset.pass);
    } else if (action === 'inspect-student') {
      const sid = Number(target.dataset.studentId);
      const report = await request(`/api/v1/progress/student/${sid}`);
      openStudentInspectorModal(report);
    } else if (action === 'apply-course-filters') {
      state.courseFilters.subject = document.getElementById('filter-subject').value;
      state.courseFilters.grade = document.getElementById('filter-grade').value;
      state.courseFilters.q = document.getElementById('filter-search').value;
      await loadCourses();
    } else if (action === 'open-course') {
      const id = Number(target.dataset.courseId);
      try {
        state.selectedCourseDetail = await request(`/api/v1/courses/${id}`);
      } catch (err) {
        const cached = getOfflineBundle(id);
        if (cached) state.selectedCourseDetail = cached;
        else return showToast(err.message);
      }
      await loadCourses();
    } else if (action === 'close-course-detail') {
      state.selectedCourseDetail = null;
      await loadCourses();
    } else if (action === 'download-offline') {
      const id = Number(target.dataset.courseId);
      const data = await request(`/api/v1/courses/${id}/offline-bundle`);
      saveOfflineBundle(id, data.bundle);
      showToast(`Saved "${data.bundle.course.title}" (${Math.round(data.byteSize / 1024)} KB) for offline village study!`);
      await loadCourses();
    } else if (action === 'read-lesson') {
      const lid = Number(target.dataset.lessonId);
      const lesson = state.selectedCourseDetail?.lessons.find((l) => l.id === lid);
      if (lesson) openLessonReader(lesson);
    } else if (action === 'set-lesson-lang') {
      state.lessonLang = target.dataset.lang;
      const lid = Number(target.dataset.lessonId);
      const lesson = state.selectedCourseDetail?.lessons.find((l) => l.id === lid);
      if (lesson) openLessonReader(lesson);
    } else if (action === 'complete-lesson') {
      const lid = Number(target.dataset.lessonId);
      if (!state.user) {
        document.getElementById('lesson-modal').classList.add('hidden');
        openAuthModal();
        showToast('Sign in to save lesson progress & earn XP.');
        return;
      }
      if (!navigator.onLine) {
        queueOfflineLesson(lid);
        updateNetworkIndicator();
        document.getElementById('lesson-modal').classList.add('hidden');
        showToast('Offline: lesson completion queued to sync automatically when online.');
        return;
      }
      try {
        const res = await request(`/api/v1/courses/lessons/${lid}/complete`, {
          method: 'POST',
          body: JSON.stringify({ time_spent_seconds: 240 })
        });
        await refreshSession();
        if (state.selectedCourseDetail) {
          state.selectedCourseDetail = await request(`/api/v1/courses/${state.selectedCourseDetail.course.id}`);
        }
        document.getElementById('lesson-modal').classList.add('hidden');
        showToast(res.xpEarned > 0 ? `Lesson completed! +${res.xpEarned} XP earned!` : 'Lesson reviewed!');
        await loadCourses();
      } catch (err) {
        if (!navigator.onLine || err.name === 'TypeError') {
          queueOfflineLesson(lid);
          updateNetworkIndicator();
          document.getElementById('lesson-modal').classList.add('hidden');
          showToast('Connection lost: lesson queued offline for sync.');
          return;
        }
        throw err;
      }
    } else if (action === 'launch-activity') {
      const id = Number(target.dataset.activityId);
      const act = state.activities.find((a) => a.id === id);
      if (!act) return;
      state.activeActivity = act;
      const shuffledRight = act.activity_type === 'match'
        ? [...(act.payload.pairs || []).map((p) => p.right)].sort(() => Math.random() - 0.5)
        : [];
      state.activityDraft = { shuffledRight, matches: {}, flipped: {}, mastered: {} };
      await loadActivities();
    } else if (action === 'close-activity') {
      state.activeActivity = null;
      await loadActivities();
    } else if (action === 'match-left') {
      state.activityDraft.selectedLeft = target.dataset.pairId;
      mainEl.querySelectorAll('.match-item[data-pair-id]').forEach((b) => b.classList.toggle('selected', b.dataset.pairId === state.activityDraft.selectedLeft));
    } else if (action === 'match-right') {
      if (!state.activityDraft.selectedLeft) return showToast('Select a left-hand scenario first.');
      state.activityDraft.matches[state.activityDraft.selectedLeft] = target.dataset.rightText;
      state.activityDraft.selectedLeft = null;
      await loadActivities();
    } else if (action === 'flip-card') {
      const cid = target.dataset.cardId;
      state.activityDraft.flipped[cid] = !state.activityDraft.flipped[cid];
      target.classList.toggle('flipped', state.activityDraft.flipped[cid]);
    } else if (action === 'submit-activity') {
      if (!state.user) return openAuthModal();
      const act = state.activeActivity;
      let answers = {};
      if (act.activity_type === 'match') {
        answers = state.activityDraft.matches || {};
      } else if (act.activity_type === 'fill_blank') {
        mainEl.querySelectorAll('[data-fill-id]').forEach((inp) => {
          answers[inp.dataset.fillId] = inp.value;
          state.activityDraft[inp.dataset.fillId] = inp.value;
        });
      } else if (act.activity_type === 'logic_lab') {
        mainEl.querySelectorAll('[data-logic-id]').forEach((inp) => {
          answers[inp.dataset.logicId] = inp.value;
          state.activityDraft[inp.dataset.logicId] = inp.value;
        });
      } else if (act.activity_type === 'flashcards') {
        answers = {
          masteredIds: Object.keys(state.activityDraft.mastered || {}).filter((k) => state.activityDraft.mastered[k])
        };
      }
      const res = await request(`/api/v1/activities/${act.id}/submit`, {
        method: 'POST',
        body: JSON.stringify({ answers })
      });
      state.activityDraft.result = res;
      await refreshSession();
      showToast(`Activity graded: ${res.accuracyPct}% (+${res.xpEarned} XP)`);
      await loadActivities();
    } else if (action === 'start-quiz') {
      if (!state.user) return openAuthModal();
      const id = Number(target.dataset.assessmentId);
      const quizData = await request(`/api/v1/assessments/${id}`);
      state.activeQuiz = quizData;
      state.quizResult = null;
      state.quizAnswers = {};
      state.quizSecondsLeft = (quizData.assessment.duration_minutes || 10) * 60;
      stopQuizTimer();
      state.quizTimerId = setInterval(() => {
        state.quizSecondsLeft = Math.max(0, state.quizSecondsLeft - 1);
        const clock = document.getElementById('quiz-clock');
        if (clock) {
          clock.textContent = `${Math.floor(state.quizSecondsLeft / 60)}:${String(state.quizSecondsLeft % 60).padStart(2, '0')}`;
        }
        if (state.quizSecondsLeft === 0 && state.activeQuiz) {
          stopQuizTimer();
          showToast('Time expired! Auto-submitting assessment...');
          submitActiveQuiz(state.activeQuiz.assessment.id).catch((err) => showToast(err.message));
        }
      }, 1000);
      await loadAssessments();
    } else if (action === 'cancel-quiz') {
      stopQuizTimer();
      state.activeQuiz = null;
      await loadAssessments();
    } else if (action === 'select-quiz-opt') {
      const qIdx = Number(target.dataset.qIdx);
      const oIdx = Number(target.dataset.oIdx);
      state.quizAnswers[qIdx] = oIdx;
      mainEl.querySelectorAll(`[data-q-idx="${qIdx}"]`).forEach((btn) => {
        btn.classList.toggle('selected', Number(btn.dataset.oIdx) === oIdx);
      });
    } else if (action === 'submit-quiz') {
      const id = Number(target.dataset.assessmentId);
      await submitActiveQuiz(id);
    } else if (action === 'dismiss-quiz-result') {
      state.quizResult = null;
      await loadAssessments();
    } else if (action === 'print-certificate') {
      window.print();
    }
    } catch (err) {
      showToast(err.message || 'Operation failed');
    }
  });

  document.addEventListener('change', (e) => {
    if (e.target.matches('[data-action="toggle-mastered"]')) {
      const cid = e.target.dataset.cardId;
      state.activityDraft.mastered = state.activityDraft.mastered || {};
      state.activityDraft.mastered[cid] = e.target.checked;
    }
  });

  // Form submissions (Auth, Educator Create Course, Educator Create Assessment)
  document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errBox = document.getElementById('auth-error');
    errBox.classList.add('hidden');
    const email = document.getElementById('auth-email').value;
    const password = document.getElementById('auth-password').value;

    try {
      let data;
      if (state.authMode === 'register') {
        data = await request('/api/v1/auth/register', {
          method: 'POST',
          body: JSON.stringify({
            full_name: document.getElementById('auth-name').value,
            role: document.getElementById('auth-role').value,
            grade: Number(document.getElementById('auth-grade').value),
            school_id: Number(document.getElementById('auth-school').value),
            preferred_lang: document.getElementById('lang-switcher').value,
            email,
            password
          })
        });
      } else {
        data = await request('/api/v1/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password })
        });
      }
      setToken(data.token);
      state.user = data.user;
      renderUserArea();
      closeAuthModal();
      showToast(`Welcome, ${data.user.full_name}!`);
      await navigate(state.view);
    } catch (err) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
    }
  });

  document.addEventListener('submit', async (e) => {
    try {
      if (e.target.id === 'create-course-form') {
        e.preventDefault();
        const fd = new FormData(e.target);
        await request('/api/v1/courses', {
          method: 'POST',
          body: JSON.stringify(Object.fromEntries(fd.entries()))
        });
        showToast('New course published to Nabha curriculum!');
        await loadEducator();
      } else if (e.target.id === 'create-assessment-form') {
        e.preventDefault();
        const fd = new FormData(e.target);
        const d = Object.fromEntries(fd.entries());
        await request('/api/v1/assessments', {
          method: 'POST',
          body: JSON.stringify({
            course_id: Number(d.course_id),
            title: d.title,
            questions: [{
              question_text: d.question_text,
              options: [d.opt0, d.opt1, d.opt2],
              correct_index: Number(d.correct_index),
              marks: 4
            }]
          })
        });
        showToast('New assessment published!');
        await loadEducator();
      } else if (e.target.id === 'create-lesson-form') {
        e.preventDefault();
        const fd = new FormData(e.target);
        const d = Object.fromEntries(fd.entries());
        await request(`/api/v1/courses/${Number(d.course_id)}/lessons`, {
          method: 'POST',
          body: JSON.stringify({
            title: d.title,
            title_pa: d.title_pa,
            rural_context_example: d.rural_context_example,
            content_markdown: d.content_markdown
          })
        });
        showToast('New lesson module added to course!');
        await loadEducator();
      }
    } catch (err) {
      showToast(err.message || 'Submission failed');
    }
  });

  document.getElementById('close-auth-modal').addEventListener('click', closeAuthModal);
  document.getElementById('close-lesson-modal').addEventListener('click', () => {
    document.getElementById('lesson-modal').classList.add('hidden');
  });

  document.getElementById('lang-switcher').addEventListener('change', async (e) => {
    setLang(e.target.value);
    updateTranslations();
    if (state.user) {
      await request('/api/v1/auth/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ preferred_lang: e.target.value })
      }).catch(() => {});
    }
    await navigate(state.view);
  });

  document.getElementById('sync-queue-btn').addEventListener('click', async () => {
    if (!state.user) return openAuthModal();
    try {
      const res = await syncOfflineQueue();
      updateNetworkIndicator();
      showToast(`Synced ${res.syncedCount} offline lessons (+${res.xpEarned || 0} XP)!`);
      await refreshSession();
    } catch (err) {
      showToast(err.message || 'Sync failed');
    }
  });

  window.addEventListener('online', updateNetworkIndicator);
  window.addEventListener('offline', updateNetworkIndicator);

  // Boot
  (async function init() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
    document.getElementById('lang-switcher').value = window.NabhaI18n.currentLang;
    updateTranslations();
    updateNetworkIndicator();
    await refreshSession();
    const initialView = (window.location.hash || '#overview').replace('#', '');
    const validViews = ['overview', 'courses', 'activities', 'assessments', 'progress', 'educator'];
    await navigate(validViews.includes(initialView) ? initialView : 'overview');
  })();
})();
