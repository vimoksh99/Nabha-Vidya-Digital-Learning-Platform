window.NabhaApi = (() => {
  const TOKEN_KEY = 'nabha_jwt_token';
  const QUEUE_KEY = 'nabha_offline_lesson_queue';
  const BUNDLE_PREFIX = 'nabha_offline_bundle_';

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setToken(token) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  }

  async function request(path, options = {}) {
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(path, {
      ...options,
      headers,
      credentials: 'include'
    });

    const json = await res.json().catch(() => ({ ok: false, error: { message: 'Invalid JSON response' } }));
    if (!res.ok || json.ok === false) {
      const err = new Error(json.error?.message || `Request failed (${res.status})`);
      err.status = res.status;
      err.code = json.error?.code;
      throw err;
    }
    return json.data;
  }

  function getOfflineQueue() {
    try {
      return JSON.parse(localStorage.getItem(QUEUE_KEY) || '[]');
    } catch {
      return [];
    }
  }

  function queueOfflineLesson(lessonId) {
    const q = new Set(getOfflineQueue());
    q.add(Number(lessonId));
    localStorage.setItem(QUEUE_KEY, JSON.stringify([...q]));
    return q.size;
  }

  async function syncOfflineQueue() {
    const queue = getOfflineQueue();
    if (queue.length === 0) return { syncedCount: 0 };
    const data = await request('/api/v1/progress/sync', {
      method: 'POST',
      body: JSON.stringify({ completedLessonIds: queue })
    });
    localStorage.setItem(QUEUE_KEY, '[]');
    return data;
  }

  function saveOfflineBundle(courseId, bundle) {
    localStorage.setItem(`${BUNDLE_PREFIX}${courseId}`, JSON.stringify(bundle));
  }

  function getOfflineBundle(courseId) {
    try {
      const raw = localStorage.getItem(`${BUNDLE_PREFIX}${courseId}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  return {
    request,
    getToken,
    setToken,
    getOfflineQueue,
    queueOfflineLesson,
    syncOfflineQueue,
    saveOfflineBundle,
    getOfflineBundle
  };
})();
