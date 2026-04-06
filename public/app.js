// ===== STATE =====
let S = null;
let tab = 'hub';

// ===== API =====
const api = {
  async get(path) {
    const r = await fetch(path);
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
  async post(path, body) {
    const r = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
  async put(path, body) {
    const r = await fetch(path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  },
  async del(path) {
    const r = await fetch(path, { method: 'DELETE' });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  }
};

// ===== UTILS =====
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));

function fmtDuration(ms) {
  if (ms <= 0) return 'now';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  if (h >= 24) { const d = Math.floor(h / 24), rh = h % 24; return rh ? `${d}d ${rh}h` : `${d}d`; }
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function fmtDateTime(ts) {
  return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function fmtDateShort(ts) {
  return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric' });
}

function phaseName(p) { return { soaking: 'Soaking', sprouting: 'Sprouting', ready: 'Ready!', empty: 'Empty' }[p] || p; }

function phaseColor(p) {
  return { soaking: 'var(--blue)', sprouting: 'var(--green-mid)', ready: 'var(--accent)', empty: 'var(--text-muted)' }[p] || 'var(--text-muted)';
}

function nutriLabel(k) {
  return { calories: 'Calories', protein: 'Protein', carbs: 'Carbs', fat: 'Fat', fiber: 'Fiber', vitaminC: 'Vit. C', iron: 'Iron', folate: 'Folate' }[k] || k;
}
function nutriUnit(k) {
  return { calories: ' kcal', protein: 'g', carbs: 'g', fat: 'g', fiber: 'g', vitaminC: 'mg', iron: 'mg', folate: 'µg' }[k] || '';
}
function nutriColor(k) {
  return { calories: '#ff7043', protein: '#42a5f5', carbs: '#ffca28', fat: '#ec407a', fiber: '#66bb6a', vitaminC: '#26c6da', iron: '#a1887f', folate: '#ba68c8' }[k] || 'var(--text)';
}
// Daily recommended values for % bars
const DV = { calories: 2000, protein: 50, carbs: 275, fat: 78, fiber: 28, vitaminC: 90, iron: 18, folate: 400 };

function fmt(n, dec = 1) { return typeof n === 'number' ? n.toFixed(dec) : '—'; }

// ===== REFRESH =====
async function refresh() {
  try {
    S = await api.get('/api/state');
    render();
  } catch (e) {
    console.error('Refresh failed:', e);
    document.getElementById('app-main').innerHTML =
      `<div class="empty-state"><div class="empty-state-icon">⚠</div><div>Cannot reach server. Is it running?</div></div>`;
  }
}

// ===== RENDER =====
function render() {
  renderHeader();
  renderNav();
  renderMain();
}

function renderHeader() {
  const count = S?.notifications?.length || 0;
  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  document.getElementById('app-header').innerHTML = `
    <div class="logo">
      <span class="logo-glyph">🌱</span>
      <span class="logo-text">gr<span class="logo-accent">o</span>d</span>
    </div>
    <div class="header-right">
      <span class="header-clock">${now}</span>
      <button class="notif-btn" onclick="setTab('hub')" title="${count} notification${count !== 1 ? 's' : ''}">
        🔔${count > 0 ? `<span class="notif-badge">${count}</span>` : ''}
      </button>
    </div>
  `;
}

function renderNav() {
  const tabs = [
    { id: 'hub', label: 'Hub' },
    { id: 'schedule', label: 'Schedule' },
    { id: 'nutrition', label: 'Nutrition' },
    { id: 'seeds', label: 'Seeds' },
    { id: 'inventory', label: 'Inventory' }
  ];
  document.getElementById('app-nav').innerHTML = tabs.map(t =>
    `<button class="nav-tab${tab === t.id ? ' active' : ''}" onclick="setTab('${t.id}')">${t.label}</button>`
  ).join('');
}

function renderMain() {
  const el = document.getElementById('app-main');
  if (!S) { el.innerHTML = '<div class="empty-state"><div class="empty-state-icon">🌱</div><div>Loading...</div></div>'; return; }
  switch (tab) {
    case 'hub':       el.innerHTML = renderHub(); break;
    case 'schedule':  el.innerHTML = renderSchedule(); break;
    case 'nutrition': el.innerHTML = renderNutrition(); break;
    case 'seeds':     el.innerHTML = renderSeeds(); break;
    case 'inventory': el.innerHTML = renderInventory(); break;
  }
}

// ===== HUB =====
function renderHub() {
  const notes = S.notifications || [];
  const notesHtml = notes.length ? `<div class="notif-panel">${notes.map(n => `
    <div class="notif-item ${n.type}">
      <span class="notif-icon">${{ ready:'✅', soon:'⏳', rinse:'💧', stock:'⚠️' }[n.type] || '•'}</span>
      <span class="notif-msg">${n.message}</span>
      ${n.type === 'ready' ? `<button class="btn btn-primary btn-sm" onclick="harvestJug(${n.jugId})">Harvest</button>` : ''}
      ${n.type === 'rinse'  ? `<button class="btn btn-blue btn-sm"    onclick="rinseJug(${n.jugId})">Rinsed ✓</button>` : ''}
    </div>`).join('')}</div>` : '';

  const jugsHtml = S.state.jugs.map(j => renderJugCard(j)).join('');
  return `${notesHtml}<div class="jug-grid">${jugsHtml}</div>`;
}

function renderJugCard(jug) {
  const phase = jug.phase || 'empty';
  const seed = jug.seedType ? S.config.seeds[jug.seedType] : null;

  if (phase === 'empty') return renderEmptyCard(jug);

  const now = Date.now();
  const soakMs = seed.soakHours * 3600000;
  const totalMs = (seed.soakHours + seed.growHours) * 3600000;
  const elapsed = now - jug.startTime;
  const totalProgress = Math.min(1, elapsed / totalMs);
  const soakEndsAt = jug.startTime + soakMs;
  const harvestAt = jug.startTime + totalMs;
  const isOverdue = elapsed > totalMs;
  const timeRemaining = Math.max(0, totalMs - elapsed);

  const needsRinse = phase === 'sprouting' && jug.lastRinsedAt &&
    (now - jug.lastRinsedAt) > (S.config.settings.rinseIntervalHours || 12) * 3600000;

  const n = jug.nutrition;
  let timerHtml = '';
  if (isOverdue) {
    timerHtml = `<div class="jug-timer overdue">⚠ Overdue by ${fmtDuration(elapsed - totalMs)}</div>`;
  } else if (phase === 'soaking') {
    timerHtml = `<div class="jug-timer">Sprouting ${fmtDateTime(soakEndsAt)}<br>Harvest ${fmtDateTime(harvestAt)}</div>`;
  } else {
    timerHtml = `<div class="jug-timer">Harvest in ${fmtDuration(timeRemaining)}<br>${fmtDateTime(harvestAt)}</div>`;
  }

  return `
    <div class="jug-card phase-${phase}">
      <div class="jug-header">
        <span class="jug-number">Jug ${jug.id}</span>
        <span class="phase-badge ${phase}">${phaseName(phase)}</span>
      </div>
      <div class="jug-seed" style="color:${seed?.color || 'var(--text)'}">${seed?.name || jug.seedType}</div>
      <div class="jug-amount">${jug.amountDl}dl dry · ${n?.currentGrams ?? '?'}g now · ~${n?.estimatedYieldGrams ?? '?'}g yield${jug.bakingSodaMl ? ` · 🧂 ${jug.bakingSodaMl}ml soda` : ''}</div>
      ${needsRinse ? '<div class="rinse-warn">💧 Needs rinsing</div>' : ''}
      <div class="progress-wrap"><div class="progress-bar ${phase}" style="width:${totalProgress * 100}%"></div></div>
      ${timerHtml}
      <div class="jug-actions">
        ${phase === 'ready' || isOverdue ? `<button class="btn btn-primary" onclick="harvestJug(${jug.id})">Harvest</button>` : ''}
        ${phase === 'sprouting' ? `<button class="btn btn-blue" onclick="rinseJug(${jug.id})">Rinsed 💧</button>` : ''}
        <button class="btn btn-ghost" onclick="emptyJug(${jug.id})">Discard</button>
      </div>
    </div>`;
}

function renderEmptyCard(jug) {
  const sug = S.schedule?.suggestions?.find(s => s.jugId === jug.id);
  let sugHtml = '';
  if (sug) {
    const seed = S.config.seeds[sug.seedType];
    const startIn = sug.suggestedStart - Date.now();
    sugHtml = `<div class="suggestion-box">
      <div class="suggestion-label">Suggested</div>
      <div class="suggestion-text">${seed?.name || sug.seedType}<br>
      Start ${startIn <= 60000 ? 'now' : 'in ' + fmtDuration(startIn)}<br>
      Harvest ${fmtDateTime(sug.suggestedHarvest)}</div>
    </div>`;
  }
  return `
    <div class="jug-card phase-empty">
      <div class="jug-header">
        <span class="jug-number">Jug ${jug.id}</span>
        <span class="phase-badge empty">Empty</span>
      </div>
      ${sugHtml}
      <div class="empty-body"><div class="empty-icon">○</div><div class="empty-label">No batch running</div></div>
      <div class="jug-actions"><button class="btn btn-primary" onclick="startJugModal(${jug.id})">Start Soaking</button></div>
    </div>`;
}

// ===== SCHEDULE =====
function renderSchedule() {
  const now = Date.now();
  const windowStart = now - 24 * 3600000;          // 1 day ago
  const windowEnd   = windowStart + 14 * 24 * 3600000; // 14-day window
  const windowMs    = windowEnd - windowStart;

  function pct(t) { return Math.max(0, Math.min(100, (t - windowStart) / windowMs * 100)); }
  function barW(t1, t2) { return Math.max(0, pct(t2) - pct(t1)); }

  // Day ticks
  const ticks = [];
  for (let i = 0; i <= 14; i++) {
    const t = windowStart + i * 24 * 3600000;
    ticks.push({ p: pct(t), label: fmtDateShort(t) });
  }
  const ticksHtml = ticks.map(({ p, label }) =>
    `<div class="gantt-day-tick" style="left:${p}%">${label}</div>`).join('');

  const gridLinesHtml = ticks.slice(1, -1).map(({ p }) =>
    `<div class="gantt-grid-line" style="left:${p}%"></div>`).join('');
  const nowLine = `<div class="gantt-now-line" style="left:${pct(now)}%"></div>`;

  function makeBars(startTime, soakMs, harvestTime, suggested = false) {
    const cls = suggested ? ' suggested' : '';
    const soakEnd = startTime + soakMs;
    let html = '';
    const sl = pct(startTime), sw = barW(startTime, soakEnd);
    const gl = pct(soakEnd),   gw = barW(soakEnd, harvestTime);
    const hp = pct(harvestTime);
    if (sw > 0.1) html += `<div class="gantt-bar soak${cls}" style="left:${sl}%;width:${sw}%"></div>`;
    if (gw > 0.1) html += `<div class="gantt-bar grow${cls}" style="left:${gl}%;width:${gw}%"></div>`;
    if (hp >= 0 && hp <= 100) html += `<div class="gantt-harvest${cls}" style="left:${hp}%" title="${fmtDateTime(harvestTime)}"></div>`;
    return html;
  }

  const rowsHtml = S.state.jugs.map(jug => {
    const seed = jug.seedType ? S.config.seeds[jug.seedType] : null;
    let barsHtml = '';
    if (seed && jug.startTime) {
      const soakMs = seed.soakHours * 3600000;
      const harvestTime = jug.startTime + (seed.soakHours + seed.growHours) * 3600000;
      barsHtml = makeBars(jug.startTime, soakMs, harvestTime);
    }
    const sug = S.schedule?.suggestions?.find(s => s.jugId === jug.id);
    if (sug && S.config.seeds[sug.seedType]) {
      const s2 = S.config.seeds[sug.seedType];
      barsHtml += makeBars(sug.suggestedStart, s2.soakHours * 3600000, sug.suggestedHarvest, true);
    }
    const shortName = seed ? seed.name.split(' ')[0] : '';
    return `
      <div class="gantt-row">
        <div class="gantt-label">Jug ${jug.id}${shortName ? ' · ' + shortName : ''}</div>
        <div class="gantt-timeline">${gridLinesHtml}${nowLine}${barsHtml}</div>
      </div>`;
  }).join('');

  const upcoming = S.schedule?.upcoming || [];
  const upcomingHtml = upcoming.length ? `
    <div class="card mt-20 upcoming-list">
      <div class="mb-16 fw-700 text-sm">Upcoming Harvests</div>
      ${upcoming.map(u => `
        <div class="upcoming-row">
          <div>
            <div class="fw-700 text-sm">${u.seedName} — Jug ${u.jugId}</div>
            <div class="text-xs text-sub">${fmtDateTime(u.harvestAt)}</div>
          </div>
          <div style="text-align:right">
            <div class="text-sm text-accent">${u.isReady ? '✓ Ready now' : fmtDuration(u.timeRemaining)}</div>
            <div class="text-xs text-muted">${Math.round(u.totalProgress * 100)}% done</div>
          </div>
        </div>`).join('')}
    </div>` : '';

  return `
    <div class="section-header"><div class="section-title">Rotation Schedule</div></div>
    <div class="card">
      <div class="gantt-legend">
        <div class="gantt-legend-item"><div class="legend-swatch" style="background:var(--blue)"></div>Soaking</div>
        <div class="gantt-legend-item"><div class="legend-swatch" style="background:var(--green-mid)"></div>Sprouting</div>
        <div class="gantt-legend-item"><div class="legend-diamond"></div>Harvest</div>
        <div class="gantt-legend-item"><div class="legend-diamond suggested"></div>Suggested</div>
        <div class="gantt-legend-item"><div class="legend-now"></div>Now</div>
      </div>
      <div class="gantt-wrap"><div class="gantt-inner">
        <div class="gantt-header">${ticksHtml}</div>
        ${rowsHtml}
      </div></div>
    </div>
    ${upcomingHtml}`;
}

// ===== NUTRITION =====
function renderNutrition() {
  const active = S.state.jugs.filter(j => j.phase && j.phase !== 'empty' && j.nutrition);
  if (!active.length) {
    return `<div class="empty-state"><div class="empty-state-icon">🧬</div><div>No active batches yet.</div></div>`;
  }

  const nutrients = ['calories', 'protein', 'carbs', 'fat', 'fiber', 'vitaminC', 'iron', 'folate'];
  const totalHarvest = Object.fromEntries(nutrients.map(k => [k, 0]));
  active.forEach(jug => {
    const seed = S.config.seeds[jug.seedType];
    const harvestG = jug.amountDl * seed.gramsPer100ml * seed.yieldMultiplier;
    nutrients.forEach(k => { totalHarvest[k] += (seed.nutrition.sprouted[k] || 0) * harvestG / 100; });
  });

  const totalsHtml = `
    <div class="totals-card">
      <div class="totals-label">Combined harvest nutrition (all active batches at full sprout)</div>
      <div class="totals-row">
        ${nutrients.map(k => `
          <div class="total-item">
            <div class="total-val" style="color:${nutriColor(k)}">${fmt(totalHarvest[k], k === 'folate' ? 0 : 1)}<span style="font-size:0.6em;font-weight:400">${nutriUnit(k)}</span></div>
            <div class="total-name">${nutriLabel(k)}</div>
          </div>`).join('')}
      </div>
    </div>`;

  const cardsHtml = active.map(jug => {
    const n = jug.nutrition;
    const seed = S.config.seeds[jug.seedType];
    const phase = jug.phase;
    const p = n.progress;

    const rowsHtml = nutrients.map(k => {
      const val = n.total[k];
      const harvestVal = (seed.nutrition.sprouted[k] || 0) * n.estimatedYieldGrams / 100;
      const dvPct = Math.min(100, (val / DV[k]) * 100);
      return `
        <div class="nutri-row">
          <div class="nutri-label-wrap">
            <div class="nutri-label">${nutriLabel(k)}</div>
            <div class="nutri-bar-track">
              <div class="nutri-bar-fill" style="width:${dvPct}%;background:${nutriColor(k)}"></div>
            </div>
          </div>
          <div class="nutri-vals">
            <div class="nutri-val-main" style="color:${nutriColor(k)}">${fmt(val, k === 'folate' ? 0 : 1)}${nutriUnit(k)}</div>
            <div class="nutri-val-sub">→ ${fmt(harvestVal, k === 'folate' ? 0 : 1)} at harvest</div>
          </div>
        </div>`;
    }).join('');

    return `
      <div class="nutrition-card">
        <div class="nutri-title" style="color:${seed.color || 'var(--text)'}">${seed.name}</div>
        <div class="nutri-subtitle">Jug ${jug.id} · ${phaseName(phase)} · ${Math.round(p * 100)}% · ${n.currentGrams}g → ~${n.estimatedYieldGrams}g${jug.bakingSodaMl ? ` · 🧂 ${jug.bakingSodaMl}ml soda` : ''}</div>
        <div style="font-size:0.68rem;color:var(--text-muted);margin-bottom:10px">Total grams of nutrient in the entire batch</div>
        <div class="nutri-progress">
          <div class="nutri-progress-bar" style="width:${p * 100}%;background:${phaseColor(phase)}"></div>
        </div>
        ${rowsHtml}
      </div>`;
  }).join('');

  return `
    <div class="section-header"><div class="section-title">Live Nutritional Stats</div></div>
    ${totalsHtml}
    <div class="nutrition-grid">${cardsHtml}</div>
    <div class="text-xs text-muted mt-16">
      All values are <strong style="color:var(--text-sub)">total grams of nutrient in the entire batch</strong> — not per 100g. As seeds absorb water the batch grows heavier; per-100g density drops for most nutrients but total grams still rise. Bars show % of typical daily recommended value. Values linearly interpolated between dry and sprouted state.
    </div>`;
}

// ===== SEEDS =====
function renderSeeds() {
  const seeds = Object.values(S.config.seeds);
  if (!seeds.length) {
    return `<div class="section-header"><div class="section-title">Seed Types</div><button class="btn btn-primary" onclick="addSeedModal()">+ Add Seed</button></div>
      <div class="empty-state"><div class="empty-state-icon">🫘</div><div>No seed types configured.</div></div>`;
  }
  const cardsHtml = seeds.map(s => `
    <div class="seed-card" style="--seed-clr:${s.color || 'var(--accent)'}">
      <div class="seed-name">${s.name}</div>
      <div class="seed-stats">
        <div><div class="seed-stat-label">Soak</div><div class="seed-stat-val">${s.soakHours}h</div></div>
        <div><div class="seed-stat-label">Grow</div><div class="seed-stat-val">${s.growHours}h</div></div>
        <div><div class="seed-stat-label">Cycle</div><div class="seed-stat-val">${fmtDuration((s.soakHours + s.growHours) * 3600000)}</div></div>
        <div><div class="seed-stat-label">Yield</div><div class="seed-stat-val">${s.yieldMultiplier}×</div></div>
        <div><div class="seed-stat-label">Density</div><div class="seed-stat-val">${s.gramsPer100ml}g/dl</div></div>
        <div><div class="seed-stat-label">Alert at</div><div class="seed-stat-val">${s.lowStockThresholdGrams}g</div></div>
      </div>
      <div class="seed-nutri-hint">
        Protein ${s.nutrition.dry.protein}→${s.nutrition.sprouted.protein}g/100g &nbsp;·&nbsp;
        Vit C ${s.nutrition.dry.vitaminC}→${s.nutrition.sprouted.vitaminC}mg/100g &nbsp;·&nbsp;
        Folate ${s.nutrition.dry.folate}→${s.nutrition.sprouted.folate}µg/100g
      </div>
      <div class="seed-actions">
        <button class="btn btn-ghost" onclick="editSeedModal('${s.id}')">Edit</button>
        <button class="btn btn-danger" onclick="deleteSeed('${s.id}')">Delete</button>
      </div>
    </div>`).join('');

  return `
    <div class="section-header">
      <div class="section-title">Seed Types</div>
      <button class="btn btn-primary" onclick="addSeedModal()">+ Add Seed</button>
    </div>
    <div class="seeds-grid">${cardsHtml}</div>`;
}

// ===== INVENTORY =====
function renderInventory() {
  const seeds = Object.values(S.config.seeds);
  const rowsHtml = seeds.map(s => {
    const amt = S.state.inventory[s.id] || 0;
    const isOut = amt === 0, isLow = amt < s.lowStockThresholdGrams;
    const dotCls = isOut ? 'dot-out' : isLow ? 'dot-low' : 'dot-ok';
    const status = isOut ? '<span class="text-red">Out of stock</span>' : isLow ? '<span class="text-orange">Low stock</span>' : '<span class="text-accent">OK</span>';
    const gramsPerBatch = 1.5 * s.gramsPer100ml;
    const cycleDays = (s.soakHours + s.growHours) / 24;
    const daysLeft = gramsPerBatch > 0 ? Math.round((amt / gramsPerBatch) * cycleDays) : 0;
    return `
      <tr>
        <td><span class="stock-dot ${dotCls}"></span><span style="font-weight:600">${s.name}</span></td>
        <td>
          <input type="number" class="inv-input" value="${Math.round(amt)}" min="0" step="50"
            onchange="updateInventory('${s.id}', this.value)">
          <span class="text-xs text-muted"> g</span>
        </td>
        <td class="text-sm">${status}</td>
        <td class="text-sm text-sub">${amt > 0 ? '~' + daysLeft + 'd' : '—'}</td>
        <td><button class="btn btn-ghost btn-sm" onclick="restockModal('${s.id}')">+ Restock</button></td>
      </tr>`;
  }).join('');

  return `
    <div class="section-header"><div class="section-title">Seed Inventory</div></div>
    <div class="card">
      <table class="inv-table">
        <thead><tr><th>Seed</th><th>Stock</th><th>Status</th><th>Est. Days</th><th></th></tr></thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    </div>
    <div class="text-xs text-muted mt-16">Days estimate assumes 1.5dl batches per cycle. Edit amounts directly in the table.</div>`;
}

// ===== MODALS =====
function showModal(html) {
  document.getElementById('modal-container').innerHTML = html;
  document.getElementById('modal-overlay').classList.remove('hidden');
}
function closeModal() {
  document.getElementById('modal-overlay').classList.add('hidden');
}
document.getElementById('modal-overlay').addEventListener('click', e => {
  if (e.target === document.getElementById('modal-overlay')) closeModal();
});

// --- Start Jug ---
function startJugModal(jugId) {
  const seeds = Object.values(S.config.seeds);
  const now = new Date();
  const nowStr = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const firstSeed = seeds[0];
  const defaultSoda = firstSeed?.bakingSodaMl || 0;
  showModal(`
    <div class="modal-title">Start Soaking — Jug ${jugId}</div>
    <div class="form-group">
      <label class="form-label">Seed Type</label>
      <select class="form-select" id="sj-seed" onchange="onSeedChange(${jugId})">${seeds.map(s =>
        `<option value="${s.id}">${s.name}</option>`).join('')}</select>
    </div>
    <div class="form-row">
      <div class="form-group">
        <label class="form-label">Amount (dl dry seed)</label>
        <input type="number" class="form-input" id="sj-amt" value="1.5" min="0.5" max="15" step="0.5" oninput="updateStartPreview(${jugId})">
      </div>
      <div class="form-group" id="sj-soda-group">
        <label class="form-label">Baking soda (ml) <span style="color:var(--text-muted)">0 = none</span></label>
        <input type="number" class="form-input" id="sj-soda" value="${defaultSoda}" min="0" max="20" step="0.5" oninput="updateStartPreview(${jugId})">
      </div>
    </div>
    <div class="form-group">
      <label class="form-label">Soaking started at</label>
      <input type="datetime-local" class="form-input" id="sj-time" value="${nowStr}" oninput="updateStartPreview(${jugId})">
    </div>
    <div id="sj-preview"></div>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="confirmStartJug(${jugId})">Start Soaking</button>
    </div>`);
  updateStartPreview(jugId);
}

function onSeedChange(jugId) {
  const seedType = document.getElementById('sj-seed')?.value;
  const seed = S.config.seeds[seedType];
  const sodaInput = document.getElementById('sj-soda');
  if (sodaInput && seed) sodaInput.value = seed.bakingSodaMl || 0;
  updateStartPreview(jugId);
}

function updateStartPreview(jugId) {
  const seedType = document.getElementById('sj-seed')?.value;
  const amt = parseFloat(document.getElementById('sj-amt')?.value || 1.5);
  const tStr = document.getElementById('sj-time')?.value;
  const el = document.getElementById('sj-preview');
  if (!el || !seedType || !S.config.seeds[seedType]) return;
  const s = S.config.seeds[seedType];
  const startMs = tStr ? new Date(tStr).getTime() : Date.now();
  const soakEnd = startMs + s.soakHours * 3600000;
  const harvestAt = startMs + (s.soakHours + s.growHours) * 3600000;
  const dryG = Math.round(amt * s.gramsPer100ml);
  const yieldG = Math.round(dryG * s.yieldMultiplier);
  const inStock = S.state.inventory[seedType] || 0;
  const stockOk = inStock >= dryG;
  const soda = parseFloat(document.getElementById('sj-soda')?.value || 0);
  el.innerHTML = `
    <div class="preview-box">
      <div class="preview-title">Preview</div>
      <div class="preview-grid">
        <div class="preview-item"><span>Dry weight: </span><span>${dryG}g</span></div>
        <div class="preview-item"><span>Est. yield: </span><span>~${yieldG}g</span></div>
        <div class="preview-item"><span>Sprouting: </span><span>${fmtDateTime(soakEnd)}</span></div>
        <div class="preview-item"><span>Harvest: </span><span>${fmtDateTime(harvestAt)}</span></div>
        <div class="preview-item"><span>In stock: </span><span style="color:${stockOk ? 'var(--accent)' : 'var(--orange)'}">${Math.round(inStock)}g ${stockOk ? '✓' : '⚠ low'}</span></div>
        ${soda > 0 ? `<div class="preview-item"><span>Baking soda: </span><span>🧂 ${soda}ml</span></div>` : ''}
      </div>
    </div>`;
}

async function confirmStartJug(jugId) {
  const seedType = document.getElementById('sj-seed').value;
  const amountDl = parseFloat(document.getElementById('sj-amt').value);
  const tStr = document.getElementById('sj-time').value;
  const startTime = tStr ? new Date(tStr).getTime() : Date.now();
  const bakingSodaMl = parseFloat(document.getElementById('sj-soda')?.value || 0);
  try {
    await api.post(`/api/jug/${jugId}/start`, { seedType, amountDl, startTime, bakingSodaMl });
    closeModal();
    await refresh();
  } catch (e) { alert('Error: ' + e.message); }
}

// --- Jug actions ---
async function harvestJug(jugId) {
  if (!confirm(`Harvest Jug ${jugId}?`)) return;
  try { await api.post(`/api/jug/${jugId}/harvest`, {}); await refresh(); }
  catch (e) { alert('Error: ' + e.message); }
}
async function emptyJug(jugId) {
  if (!confirm(`Discard contents of Jug ${jugId}?`)) return;
  try { await api.post(`/api/jug/${jugId}/empty`, {}); await refresh(); }
  catch (e) { alert('Error: ' + e.message); }
}
async function rinseJug(jugId) {
  try { await api.post(`/api/jug/${jugId}/rinse`, {}); await refresh(); }
  catch (e) { alert('Error: ' + e.message); }
}

// --- Edit Seed ---
function editSeedModal(seedId) {
  const s = S.config.seeds[seedId];
  if (!s) return;
  const nkeys = ['calories','protein','carbs','fat','fiber','vitaminC','iron','folate'];
  const nutriFields = (prefix, vals) => nkeys.map(k => `
    <div class="form-group">
      <label class="form-label">${nutriLabel(k)} (${nutriUnit(k).trim()})</label>
      <input type="number" class="form-input" id="${prefix}-${k}" value="${vals[k]}" min="0" step="0.1">
    </div>`).join('');

  showModal(`
    <div class="modal-title">Edit: ${s.name}</div>
    <div class="form-group"><label class="form-label">Name</label>
      <input type="text" class="form-input" id="es-name" value="${s.name}"></div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Soak (hours)</label>
        <input type="number" class="form-input" id="es-soak" value="${s.soakHours}" min="1" max="72"></div>
      <div class="form-group"><label class="form-label">Grow (hours)</label>
        <input type="number" class="form-input" id="es-grow" value="${s.growHours}" min="12" max="240"></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Density (g per dl)</label>
        <input type="number" class="form-input" id="es-density" value="${s.gramsPer100ml}" min="20" max="200"></div>
      <div class="form-group"><label class="form-label">Yield multiplier</label>
        <input type="number" class="form-input" id="es-yield" value="${s.yieldMultiplier}" min="1" max="6" step="0.1"></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Low stock alert (g)</label>
        <input type="number" class="form-input" id="es-threshold" value="${s.lowStockThresholdGrams}" min="0"></div>
      <div class="form-group"><label class="form-label">Color</label>
        <input type="color" class="form-input" id="es-color" value="${s.color || '#00e676'}" style="height:41px;padding:4px"></div>
    </div>
    <div class="form-group">
      <label class="form-label">Baking soda per jug (ml) — 0 to disable</label>
      <input type="number" class="form-input" id="es-soda" value="${s.bakingSodaMl || 0}" min="0" max="20" step="0.5">
    </div>
    <details><summary>Nutritional data (per 100g)</summary>
      <div class="details-inner">
        <div class="text-xs text-muted mb-16">Dry seed values (per 100g dry)</div>
        <div class="form-row">${nutriFields('ed', s.nutrition.dry)}</div>
        <div class="text-xs text-muted mb-16" style="margin-top:12px">Sprouted values (per 100g sprouted)</div>
        <div class="form-row">${nutriFields('es', s.nutrition.sprouted)}</div>
      </div>
    </details>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="confirmEditSeed('${seedId}')">Save</button>
    </div>`);
}

async function confirmEditSeed(seedId) {
  const nkeys = ['calories','protein','carbs','fat','fiber','vitaminC','iron','folate'];
  const g = id => parseFloat(document.getElementById(id)?.value || 0);
  const data = {
    name: document.getElementById('es-name').value,
    soakHours: g('es-soak'), growHours: g('es-grow'),
    gramsPer100ml: g('es-density'), yieldMultiplier: g('es-yield'),
    lowStockThresholdGrams: g('es-threshold'),
    color: document.getElementById('es-color').value,
    bakingSodaMl: g('es-soda'),
    nutrition: {
      dry:      Object.fromEntries(nkeys.map(k => [k, g(`ed-${k}`)])),
      sprouted: Object.fromEntries(nkeys.map(k => [k, g(`es-${k}`)]))
    }
  };
  try { await api.put(`/api/seeds/${seedId}`, data); closeModal(); await refresh(); }
  catch (e) { alert('Error: ' + e.message); }
}

// --- Add Seed ---
function addSeedModal() {
  showModal(`
    <div class="modal-title">Add Seed Type</div>
    <div class="form-group"><label class="form-label">ID (no spaces, e.g. "wheat_berries")</label>
      <input type="text" class="form-input" id="as-id" placeholder="wheat_berries"></div>
    <div class="form-group"><label class="form-label">Name</label>
      <input type="text" class="form-input" id="as-name" placeholder="Vete"></div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Soak (hours)</label>
        <input type="number" class="form-input" id="as-soak" value="8" min="1"></div>
      <div class="form-group"><label class="form-label">Grow (hours)</label>
        <input type="number" class="form-input" id="as-grow" value="48" min="12"></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Density (g per dl)</label>
        <input type="number" class="form-input" id="as-density" value="75"></div>
      <div class="form-group"><label class="form-label">Yield multiplier</label>
        <input type="number" class="form-input" id="as-yield" value="2.0" step="0.1"></div>
    </div>
    <div class="form-row">
      <div class="form-group"><label class="form-label">Low stock alert (g)</label>
        <input type="number" class="form-input" id="as-threshold" value="200"></div>
      <div class="form-group"><label class="form-label">Color</label>
        <input type="color" class="form-input" id="as-color" value="#00e676" style="height:41px;padding:4px"></div>
    </div>
    <div class="text-xs text-muted mb-16">Nutritional data can be edited after adding via the Edit button.</div>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="confirmAddSeed()">Add</button>
    </div>`);
}

async function confirmAddSeed() {
  const id = document.getElementById('as-id').value.trim().replace(/\s+/g, '_');
  if (!id) { alert('ID is required'); return; }
  const g = i => parseFloat(document.getElementById(i)?.value || 0);
  const data = {
    name: document.getElementById('as-name').value,
    soakHours: g('as-soak'), growHours: g('as-grow'),
    gramsPer100ml: g('as-density'), yieldMultiplier: g('as-yield'),
    lowStockThresholdGrams: g('as-threshold'),
    color: document.getElementById('as-color').value,
    nutrition: {
      dry:      { calories:350, protein:15, carbs:65, fat:2, fiber:8, vitaminC:2, iron:4, folate:100 },
      sprouted: { calories:120, protein:7,  carbs:25, fat:1, fiber:4, vitaminC:10, iron:2, folate:60 }
    }
  };
  try { await api.put(`/api/seeds/${id}`, data); closeModal(); await refresh(); }
  catch (e) { alert('Error: ' + e.message); }
}

async function deleteSeed(id) {
  const name = S.config.seeds[id]?.name;
  if (!confirm(`Delete "${name}"? Active jugs using this seed will show errors.`)) return;
  try { await api.del(`/api/seeds/${id}`); await refresh(); }
  catch (e) { alert('Error: ' + e.message); }
}

// --- Inventory ---
async function updateInventory(seedType, value) {
  try {
    await api.put(`/api/inventory/${seedType}`, { amountGrams: parseFloat(value) });
    if (S?.state?.inventory) S.state.inventory[seedType] = parseFloat(value);
  } catch (e) { console.error(e); }
}

function restockModal(seedType) {
  const s = S.config.seeds[seedType];
  const cur = Math.round(S.state.inventory[seedType] || 0);
  showModal(`
    <div class="modal-title">Restock: ${s.name}</div>
    <div class="form-group"><label class="form-label">Current stock: ${cur}g</label>
      <label class="form-label">Add amount (grams)</label>
      <input type="number" class="form-input" id="rs-amt" value="500" min="0" step="50"></div>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="confirmRestock('${seedType}', ${cur})">Add to Stock</button>
    </div>`);
}

async function confirmRestock(seedType, current) {
  const add = parseFloat(document.getElementById('rs-amt').value);
  try { await api.put(`/api/inventory/${seedType}`, { amountGrams: current + add }); closeModal(); await refresh(); }
  catch (e) { alert('Error: ' + e.message); }
}

// ===== NAVIGATION =====
function setTab(newTab) {
  tab = newTab;
  renderNav();
  renderMain();
}

// ===== INIT =====
(async function init() {
  await refresh();
  // Update clock every minute; full refresh every 60s
  setInterval(() => { renderHeader(); }, 30000);
  setInterval(refresh, 60000);
})();
