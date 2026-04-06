'use strict';

const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;
const DATA_DIR = path.join(__dirname, 'data');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');
const STATE_FILE = path.join(DATA_DIR, 'state.json');

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// --- Helpers ---
function readJSON(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function writeJSON(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
}

function getPhaseDetails(jug, seed) {
  if (!jug.seedType || !jug.startTime) {
    return { phase: 'empty', phaseProgress: 0, totalProgress: 0, timeRemaining: 0 };
  }
  const now = Date.now();
  const elapsed = now - jug.startTime;
  const soakMs = seed.soakHours * 3600000;
  const growMs = seed.growHours * 3600000;
  const totalMs = soakMs + growMs;
  const totalProgress = Math.min(1, elapsed / totalMs);
  const harvestAt = jug.startTime + totalMs;
  const soakEndsAt = jug.startTime + soakMs;

  if (elapsed < soakMs) {
    return { phase: 'soaking', phaseProgress: elapsed / soakMs, totalProgress, timeRemaining: soakMs - elapsed, harvestAt, soakEndsAt };
  } else if (elapsed < totalMs) {
    return { phase: 'sprouting', phaseProgress: (elapsed - soakMs) / growMs, totalProgress, timeRemaining: totalMs - elapsed, harvestAt, soakEndsAt };
  } else {
    return { phase: 'ready', phaseProgress: 1, totalProgress: 1, timeRemaining: 0, harvestAt, soakEndsAt, overdueMs: elapsed - totalMs };
  }
}

function computeNutrition(jug, seed, phaseDetails) {
  if (!jug.seedType || !jug.startTime) return null;
  const dryGrams = jug.amountDl * seed.gramsPer100ml;
  const p = phaseDetails.totalProgress;
  const currentGrams = dryGrams * (1 + p * (seed.yieldMultiplier - 1));
  const dry = seed.nutrition.dry;
  const spr = seed.nutrition.sprouted;
  const lerp = (a, b, t) => a + (b - a) * t;
  const per100g = {};
  const total = {};
  for (const k of Object.keys(dry)) {
    per100g[k] = lerp(dry[k], spr[k], p);
    total[k] = per100g[k] * currentGrams / 100;
  }
  return {
    dryGrams: Math.round(dryGrams),
    currentGrams: Math.round(currentGrams),
    estimatedYieldGrams: Math.round(dryGrams * seed.yieldMultiplier),
    per100g,
    total,
    progress: p
  };
}

function computeSchedule(config, state) {
  const now = Date.now();
  const upcoming = [];

  state.jugs.forEach(jug => {
    if (!jug.seedType || !jug.startTime) return;
    const seed = config.seeds[jug.seedType];
    if (!seed) return;
    const totalMs = (seed.soakHours + seed.growHours) * 3600000;
    const harvestAt = jug.startTime + totalMs;
    const pd = getPhaseDetails(jug, seed);
    upcoming.push({
      jugId: jug.id, seedType: jug.seedType, seedName: seed.name,
      harvestAt, startTime: jug.startTime,
      soakEndsAt: jug.startTime + seed.soakHours * 3600000,
      phase: pd.phase, totalProgress: pd.totalProgress, timeRemaining: pd.timeRemaining,
      isReady: harvestAt <= now
    });
  });

  upcoming.sort((a, b) => a.harvestAt - b.harvestAt);

  const suggestions = [];
  const emptyJugs = state.jugs.filter(j => !j.seedType || !j.startTime);
  const windowEnd = now + 14 * 24 * 3600000;

  if (emptyJugs.length > 0) {
    const harvestTimes = upcoming.map(u => u.harvestAt);
    const availableSeeds = Object.entries(state.inventory)
      .filter(([k, v]) => config.seeds[k] && v >= (config.seeds[k].gramsPer100ml * 1.0))
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);
    if (availableSeeds.length === 0) availableSeeds.push(...Object.keys(config.seeds));

    emptyJugs.forEach((jug, i) => {
      const seedType = availableSeeds[i % Math.max(1, availableSeeds.length)];
      if (!seedType || !config.seeds[seedType]) return;
      const seed = config.seeds[seedType];
      const cycleMs = (seed.soakHours + seed.growHours) * 3600000;

      const allTimes = [now, ...harvestTimes, windowEnd].sort((a, b) => a - b);
      let maxGap = 0;
      let gapMid = now + cycleMs / 2;
      for (let j = 0; j < allTimes.length - 1; j++) {
        const gap = allTimes[j + 1] - allTimes[j];
        if (gap > maxGap) { maxGap = gap; gapMid = (allTimes[j] + allTimes[j + 1]) / 2; }
      }

      const suggestedStart = Math.max(now, gapMid - cycleMs / 2);
      const suggestedHarvest = suggestedStart + cycleMs;
      suggestions.push({ jugId: jug.id, seedType, seedName: seed.name, suggestedStart, suggestedHarvest, startNow: suggestedStart <= now + 3600000 });
      harvestTimes.push(suggestedHarvest);
    });
  }

  return { upcoming, suggestions };
}

function computeNotifications(config, state) {
  const notes = [];
  const now = Date.now();

  state.jugs.forEach(jug => {
    if (!jug.seedType || !jug.startTime) return;
    const seed = config.seeds[jug.seedType];
    if (!seed) return;
    const totalMs = (seed.soakHours + seed.growHours) * 3600000;
    const harvestAt = jug.startTime + totalMs;
    const pd = getPhaseDetails(jug, seed);

    if (harvestAt <= now) {
      notes.push({ type: 'ready', jugId: jug.id, seedName: seed.name, message: `Jug ${jug.id} (${seed.name}) is ready to harvest!` });
    } else if (harvestAt - now < 4 * 3600000) {
      const hrs = Math.ceil((harvestAt - now) / 3600000);
      notes.push({ type: 'soon', jugId: jug.id, seedName: seed.name, message: `Jug ${jug.id} (${seed.name}) ready in ~${hrs}h` });
    }

    if (pd.phase === 'sprouting' && jug.lastRinsedAt) {
      const sinceRinse = now - jug.lastRinsedAt;
      const interval = (config.settings.rinseIntervalHours || 12) * 3600000;
      if (sinceRinse > interval) {
        notes.push({ type: 'rinse', jugId: jug.id, seedName: seed.name, message: `Jug ${jug.id} (${seed.name}) needs rinsing` });
      }
    }
  });

  Object.entries(state.inventory).forEach(([seedType, amount]) => {
    const seed = config.seeds[seedType];
    if (!seed) return;
    if (amount < seed.lowStockThresholdGrams) {
      notes.push({ type: 'stock', seedType, seedName: seed.name, amount, message: `Low stock: ${seed.name} (${Math.round(amount)}g left)` });
    }
  });

  return notes;
}

// --- Routes ---

app.get('/api/state', (req, res) => {
  try {
    const config = readJSON(CONFIG_FILE);
    const state = readJSON(STATE_FILE);
    const enrichedJugs = state.jugs.map(jug => {
      if (!jug.seedType || !jug.startTime) return { ...jug, phase: 'empty' };
      const seed = config.seeds[jug.seedType];
      if (!seed) return { ...jug, phase: 'empty' };
      const pd = getPhaseDetails(jug, seed);
      const nutrition = computeNutrition(jug, seed, pd);
      return { ...jug, ...pd, nutrition };
    });
    const schedule = computeSchedule(config, state);
    const notifications = computeNotifications(config, state);
    res.json({ config, state: { ...state, jugs: enrichedJugs }, schedule, notifications });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/jug/:id/start', (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { seedType, amountDl, startTime, bakingSodaMl } = req.body;
    const config = readJSON(CONFIG_FILE);
    const state = readJSON(STATE_FILE);
    const jug = state.jugs.find(j => j.id === id);
    if (!jug) return res.status(404).json({ error: 'Jug not found' });
    const seed = config.seeds[seedType];
    if (!seed) return res.status(400).json({ error: 'Unknown seed type' });
    const dryGrams = parseFloat(amountDl) * seed.gramsPer100ml;
    if (state.inventory[seedType] !== undefined) {
      state.inventory[seedType] = Math.max(0, state.inventory[seedType] - dryGrams);
    }
    jug.seedType = seedType;
    jug.amountDl = parseFloat(amountDl);
    jug.startTime = startTime || Date.now();
    jug.lastRinsedAt = null;
    jug.bakingSodaMl = bakingSodaMl !== undefined ? parseFloat(bakingSodaMl) : (seed.bakingSodaMl || 0);
    writeJSON(STATE_FILE, state);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/jug/:id/harvest', (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const { yieldGrams } = req.body;
    const state = readJSON(STATE_FILE);
    const jug = state.jugs.find(j => j.id === id);
    if (!jug) return res.status(404).json({ error: 'Jug not found' });
    if (!state.harvestLog) state.harvestLog = [];
    state.harvestLog.push({ jugId: jug.id, seedType: jug.seedType, amountDl: jug.amountDl, startTime: jug.startTime, harvestTime: Date.now(), yieldGrams: yieldGrams || null, bakingSodaMl: jug.bakingSodaMl || 0 });
    jug.seedType = null; jug.amountDl = null; jug.startTime = null; jug.lastRinsedAt = null; jug.bakingSodaMl = null;
    writeJSON(STATE_FILE, state);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/jug/:id/empty', (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const state = readJSON(STATE_FILE);
    const jug = state.jugs.find(j => j.id === id);
    if (!jug) return res.status(404).json({ error: 'Jug not found' });
    jug.seedType = null; jug.amountDl = null; jug.startTime = null; jug.lastRinsedAt = null; jug.bakingSodaMl = null;
    writeJSON(STATE_FILE, state);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/jug/:id/rinse', (req, res) => {
  try {
    const id = parseInt(req.params.id);
    const state = readJSON(STATE_FILE);
    const jug = state.jugs.find(j => j.id === id);
    if (!jug) return res.status(404).json({ error: 'Jug not found' });
    jug.lastRinsedAt = Date.now();
    writeJSON(STATE_FILE, state);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/inventory/:seedType', (req, res) => {
  try {
    const { seedType } = req.params;
    const { amountGrams } = req.body;
    const state = readJSON(STATE_FILE);
    state.inventory[seedType] = Math.max(0, parseFloat(amountGrams));
    writeJSON(STATE_FILE, state);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/seeds/:id', (req, res) => {
  try {
    const { id } = req.params;
    const config = readJSON(CONFIG_FILE);
    config.seeds[id] = { id, ...(config.seeds[id] || {}), ...req.body };
    writeJSON(CONFIG_FILE, config);
    const state = readJSON(STATE_FILE);
    if (state.inventory[id] === undefined) {
      state.inventory[id] = 0;
      writeJSON(STATE_FILE, state);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/seeds/:id', (req, res) => {
  try {
    const { id } = req.params;
    const config = readJSON(CONFIG_FILE);
    delete config.seeds[id];
    writeJSON(CONFIG_FILE, config);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/settings', (req, res) => {
  try {
    const config = readJSON(CONFIG_FILE);
    config.settings = { ...config.settings, ...req.body };
    writeJSON(CONFIG_FILE, config);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`\n  grod running at http://localhost:${PORT}\n`);
});
