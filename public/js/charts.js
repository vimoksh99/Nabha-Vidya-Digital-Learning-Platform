window.NabhaCharts = {
  renderRingChart(percentage, label = 'Mastery', size = 126) {
    const pct = Math.max(0, Math.min(100, Number(percentage) || 0));
    const r = 46;
    const circ = 2 * Math.PI * r;
    const offset = circ - (pct / 100) * circ;
    return `
      <svg width="${size}" height="${size}" viewBox="0 0 120 120" aria-label="${pct}% ${label}">
        <circle cx="60" cy="60" r="${r}" fill="none" stroke="#EDE5D6" stroke-width="11"></circle>
        <circle cx="60" cy="60" r="${r}" fill="none" stroke="url(#nabhaRingGrad)" stroke-width="11"
          stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${offset}"
          transform="rotate(-90 60 60)"></circle>
        <defs>
          <linearGradient id="nabhaRingGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0E3B2E" />
            <stop offset="100%" stop-color="#C88B2B" />
          </linearGradient>
        </defs>
        <text x="60" y="58" text-anchor="middle" font-family="Fraunces, serif" font-size="22" font-weight="700" fill="#0E3B2E">${pct}%</text>
        <text x="60" y="75" text-anchor="middle" font-family="Plus Jakarta Sans, sans-serif" font-size="10" font-weight="600" fill="#76837C">${label}</text>
      </svg>
    `;
  },

  renderBarChart(items) {
    if (!items || items.length === 0) return '<p class="muted">No analytics data yet.</p>';
    return `
      <div class="bar-chart">
        ${items
          .map(
            (item) => `
          <div style="margin-bottom:0.85rem;">
            <div style="display:flex;justify-content:space-between;font-size:0.84rem;font-weight:600;margin-bottom:0.25rem;">
              <span>${item.label}</span>
              <span style="color:#0E3B2E;">${item.value}%</span>
            </div>
            <div class="progress-track">
              <div class="progress-fill" style="width:${Math.max(4, Math.min(100, item.value))}%"></div>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }
};
