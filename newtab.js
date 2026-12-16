(() => {
  'use strict';

  const CLOCK_STORAGE_KEY = 'clock_24h';
  const GLOW_STORAGE_KEY = 'koi_glow';
  const SHORTCUTS_STORAGE_KEY = 'koi_shortcuts';
  const MAX_SHORTCUTS = 8;

  const DEFAULT_SHORTCUTS = [
    { label: 'github', url: 'https://github.com' },
    { label: 'youtube', url: 'https://youtube.com' },
    { label: 'gmail', url: 'https://mail.google.com' },
    { label: 'gemini', url: 'https://gemini.google.com' }
  ];

  const GLYPHS = ['\u00b7', '.', ':', '-', '~', '=', '+', '*', '%', '&', '#', '@'];
  const GLYPH_COUNT = GLYPHS.length;

  const GOLD_BASE = 0;
  const SILVER_BASE = 24;
  const KOI_STEPS = 24;
  const CAUSTIC_BASE = 48;
  const CAUSTIC_STEPS = 8;
  const SPARK_BASE = 56;
  const SPARK_STEPS = 8;
  const EYE_GOLD_ROW = 64;
  const EYE_SILVER_ROW = 65;
  const TOTAL_PALETTE_ROWS = 66;

  const SPARK_COUNT = 90;
  const MAX_RIPPLES = 6;
  const RIPPLE_DURATION = 1.65;
  const RIPPLE_GLYPHS = [1, 2, 3, 4]; // '.', ':', '-', '~'
  const SPINE_NODES = 128;
  const U_MAX = 1.92;

  const pondCanvas = document.getElementById('pond-canvas');
  const mainCtx = pondCanvas.getContext('2d', { alpha: false });
  const koiCanvas = document.createElement('canvas');
  const koiCtx = koiCanvas.getContext('2d');
  const glowCanvas = document.createElement('canvas');
  const glowCtx = glowCanvas.getContext('2d');
  const atlasCanvas = document.createElement('canvas');
  const atlasCtx = atlasCanvas.getContext('2d');

  const clockEl = document.getElementById('clock');
  const dateEl = document.getElementById('date');
  const hudEl = typeof document.querySelector === 'function' ? document.querySelector('.hud') : null;
  const searchForm = document.getElementById('search-form');
  const searchInput = document.getElementById('search-input');
  const voiceBtn = document.getElementById('voice-btn');
  const statusPill = document.getElementById('status-pill');
  const shortcutsNav = document.getElementById('shortcuts');
  const shortcutListEl = document.getElementById('shortcut-list');
  const shortcutAddBtn = document.getElementById('shortcut-add');
  const shortcutForm = document.getElementById('shortcut-form');
  const shortcutLabelInput = document.getElementById('shortcut-label');
  const shortcutUrlInput = document.getElementById('shortcut-url');
  const shortcutCancelBtn = document.getElementById('shortcut-cancel');

  const GOLD_STOPS = [
    [0.00, 72, 32, 10, 0.45],
    [0.22, 146, 64, 16, 0.78],
    [0.46, 214, 118, 24, 0.93],
    [0.72, 250, 186, 52, 0.98],
    [0.88, 255, 226, 142, 1.00],
    [1.00, 255, 247, 216, 1.00]
  ];

  const SILVER_STOPS = [
    [0.00, 44, 54, 72, 0.45],
    [0.22, 92, 106, 130, 0.78],
    [0.46, 148, 164, 188, 0.93],
    [0.72, 208, 220, 236, 0.98],
    [0.88, 238, 243, 250, 1.00],
    [1.00, 255, 251, 242, 1.00]
  ];

  const state = {
    physW: 0,
    physH: 0,
    dpr: 1,
    cellW: 5,
    cellH: 9,
    fontPx: 9,
    cols: 0,
    rows: 0,
    frameId: 1,
    paused: false,
    glowEnabled: readBooleanPref(GLOW_STORAGE_KEY, true),
    use24h: readBooleanPref(CLOCK_STORAGE_KEY, true),
    simTime: 0,
    lastTimestamp: 0,
    needsRedraw: true,
    lastClockText: '',
    lastDateText: '',
    statusTimer: 0,
    resizeTimer: 0
  };

  let cellStamp = new Uint32Array(0);
  let cellScore = new Float32Array(0);
  let cellCode = new Uint16Array(0);
  let activeIndices = new Int32Array(0);
  let activeCount = 0;

  let causticSinPhase = new Float32Array(0);
  let causticCosPhase = new Float32Array(0);
  let causticColB = new Float32Array(0);
  let causticColC = new Float32Array(0);

  const spineX = new Float32Array(SPINE_NODES);
  const spineY = new Float32Array(SPINE_NODES);
  const spineTX = new Float32Array(SPINE_NODES);
  const spineTY = new Float32Array(SPINE_NODES);
  const spineNX = new Float32Array(SPINE_NODES);
  const spineNY = new Float32Array(SPINE_NODES);

  const finDistSin = new Float32Array(128);
  const finDistCos = new Float32Array(128);
  const finLeadCos = new Float32Array(128);
  const finLeadSin = new Float32Array(128);

  const sparks = [];
  const ripples = [];

  function readBooleanPref(key, fallback) {
    try {
      const saved = localStorage.getItem(key);
      return saved === null ? fallback : saved === 'true';
    } catch (_) {
      return fallback;
    }
  }

  function writeBooleanPref(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch (_) {
      // Ignore storage errors in restricted contexts.
    }
  }

  function clamp(value, min, max) {
    return value < min ? min : value > max ? max : value;
  }

  function sampleGradient(stops, t) {
    const clamped = clamp(t, 0, 1);
    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (clamped >= a[0] && clamped <= b[0]) {
        const span = b[0] - a[0] || 1;
        const f = (clamped - a[0]) / span;
        const r = Math.round(a[1] + (b[1] - a[1]) * f);
        const g = Math.round(a[2] + (b[2] - a[2]) * f);
        const bl = Math.round(a[3] + (b[3] - a[3]) * f);
        const al = +(a[4] + (b[4] - a[4]) * f).toFixed(3);
        return 'rgba(' + r + ',' + g + ',' + bl + ',' + al + ')';
      }
    }
    const last = stops[stops.length - 1];
    return 'rgba(' + last[1] + ',' + last[2] + ',' + last[3] + ',' + last[4] + ')';
  }

  function buildGlyphAtlas() {
    const cw = state.cellW;
    const ch = state.cellH;
    atlasCanvas.width = GLYPH_COUNT * cw;
    atlasCanvas.height = TOTAL_PALETTE_ROWS * ch;

    atlasCtx.clearRect(0, 0, atlasCanvas.width, atlasCanvas.height);
    atlasCtx.font = state.fontPx + 'px Consolas, "Courier New", monospace';
    atlasCtx.textAlign = 'center';
    atlasCtx.textBaseline = 'middle';

    const rowColors = new Array(TOTAL_PALETTE_ROWS);

    for (let i = 0; i < KOI_STEPS; i++) {
      const t = i / (KOI_STEPS - 1);
      rowColors[GOLD_BASE + i] = sampleGradient(GOLD_STOPS, t);
      rowColors[SILVER_BASE + i] = sampleGradient(SILVER_STOPS, t);
    }

    for (let i = 0; i < CAUSTIC_STEPS; i++) {
      const t = i / (CAUSTIC_STEPS - 1);
      const alpha = (0.12 + 0.22 * t).toFixed(3);
      const r = Math.round(82 + 32 * t);
      const g = Math.round(102 + 36 * t);
      const b = Math.round(132 + 40 * t);
      rowColors[CAUSTIC_BASE + i] = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
    }

    for (let i = 0; i < SPARK_STEPS; i++) {
      const t = i / (SPARK_STEPS - 1);
      const alpha = (0.34 + 0.64 * t).toFixed(3);
      const lift = 0.88 + 0.22 * t;
      const r = Math.min(255, Math.round(137 * lift));
      const g = Math.min(255, Math.round(112 * lift));
      const b = Math.min(255, Math.round(73 * lift));
      rowColors[SPARK_BASE + i] = 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
    }

    rowColors[EYE_GOLD_ROW] = 'rgba(20,11,5,0.96)';
    rowColors[EYE_SILVER_ROW] = 'rgba(15,19,27,0.96)';

    const halfW = cw * 0.5;
    const halfH = ch * 0.52;

    for (let row = 0; row < TOTAL_PALETTE_ROWS; row++) {
      atlasCtx.fillStyle = rowColors[row];
      const y = row * ch + halfH;
      for (let g = 0; g < GLYPH_COUNT; g++) {
        atlasCtx.fillText(GLYPHS[g], g * cw + halfW, y);
      }
    }
  }

  function initSparks() {
    sparks.length = 0;
    for (let i = 0; i < SPARK_COUNT; i++) {
      sparks.push({
        x: Math.random(),
        y: Math.random(),
        vx: (Math.random() - 0.5) * 0.008,
        vy: -0.003 - Math.random() * 0.007,
        twinkleSpeed: 0.9 + Math.random() * 1.9,
        phase: Math.random() * Math.PI * 2,
        swirlFactor: 0.4 + Math.random() * 0.8
      });
    }
  }

  function resizeCanvas() {
    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(240, window.innerHeight);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const physW = Math.floor(vw * dpr);
    const physH = Math.floor(vh * dpr);

    const fontCssPx = clamp(Math.round(Math.min(vw, vh) / 114), 7, 9);
    const fontPx = Math.max(7, Math.round(fontCssPx * dpr));

    atlasCtx.font = fontPx + 'px Consolas, "Courier New", monospace';
    const measuredW = atlasCtx.measureText('M').width;
    const cellW = Math.max(4, Math.round(measuredW));
    const cellH = Math.max(7, Math.round(fontPx * 1.04));

    state.dpr = dpr;
    state.physW = physW;
    state.physH = physH;
    state.fontPx = fontPx;
    state.cellW = cellW;
    state.cellH = cellH;
    state.cols = Math.ceil(physW / cellW);
    state.rows = Math.ceil(physH / cellH);

    pondCanvas.width = physW;
    pondCanvas.height = physH;
    koiCanvas.width = physW;
    koiCanvas.height = physH;
    glowCanvas.width = Math.max(1, Math.floor(physW * 0.34));
    glowCanvas.height = Math.max(1, Math.floor(physH * 0.34));

    const totalCells = state.cols * state.rows;
    cellStamp = new Uint32Array(totalCells);
    cellScore = new Float32Array(totalCells);
    cellCode = new Uint16Array(totalCells);
    activeIndices = new Int32Array(totalCells);
    state.frameId = 1;

    causticSinPhase = new Float32Array(state.cols);
    causticCosPhase = new Float32Array(state.cols);
    causticColB = new Float32Array(state.cols);
    causticColC = new Float32Array(state.cols);

    buildGlyphAtlas();
    state.needsRedraw = true;
  }

  function stampCell(px, py, score, paletteRow, glyphIdx) {
    const col = (px / state.cellW) | 0;
    const row = (py / state.cellH) | 0;
    if (col < 0 || col >= state.cols || row < 0 || row >= state.rows) {
      return;
    }
    const idx = row * state.cols + col;
    const fid = state.frameId;
    const packed = (paletteRow << 4) | glyphIdx;

    if (cellStamp[idx] !== fid) {
      cellStamp[idx] = fid;
      cellScore[idx] = score;
      cellCode[idx] = packed;
      activeIndices[activeCount++] = idx;
    } else if (score > cellScore[idx]) {
      cellScore[idx] = score;
      cellCode[idx] = packed;
    }
  }

  function bodyHalfWidth(u, maxHW) {
    if (u < 0.25) {
      const k = clamp(u * 4.0, 0, 1);
      return maxHW * (0.58 * Math.pow(k, 0.42) + 0.42 * Math.sin(k * Math.PI * 0.5));
    }
    const k = clamp((u - 0.25) / 0.75, 0, 1);
    const inv = 1 - k;
    return maxHW * (0.21 + 0.79 * inv * Math.sqrt(inv) * (1 + 0.22 * k));
  }

  function computeSpine(headTheta, cx, cy, orbitR, bodyLen, tailLen, swimTime, fishPhase) {
    const tailScale = 1 / (U_MAX - 1.0);
    for (let i = 0; i < SPINE_NODES; i++) {
      const u = (i / (SPINE_NODES - 1)) * U_MAX;
      const arc = u <= 1.0
        ? u * bodyLen
        : bodyLen + (u - 1.0) * tailScale * tailLen;

      const theta = headTheta - arc / orbitR;
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      const bx = cx + orbitR * cosT;
      const by = cy + orbitR * sinT;

      let amp;
      if (u < 0.16) {
        const q = (0.16 - u) / 0.16;
        amp = orbitR * (0.012 + 0.011 * q * Math.sqrt(q));
      } else if (u <= 1.0) {
        const q = (u - 0.16) / 0.84;
        amp = orbitR * (0.012 + 0.118 * q * Math.sqrt(q));
      } else {
        const tt = (u - 1.0) * tailScale;
        amp = orbitR * (0.130 + 0.142 * tt * (0.75 + 0.25 * tt));
      }

      const bankOffset =
        -0.028 * orbitR * Math.max(0, 1 - u * 1.32) +
        0.046 * orbitR * Math.max(0, u - 0.84);

      const wave = amp * Math.sin(swimTime - 4.75 * u + fishPhase) + bankOffset;

      spineX[i] = bx + cosT * wave;
      spineY[i] = by + sinT * wave;
    }

    for (let i = 0; i < SPINE_NODES; i++) {
      const prev = i > 0 ? i - 1 : 0;
      const next = i < SPINE_NODES - 1 ? i + 1 : SPINE_NODES - 1;
      let dx = spineX[prev] - spineX[next];
      let dy = spineY[prev] - spineY[next];
      const len = Math.hypot(dx, dy) || 1;
      dx /= len;
      dy /= len;
      spineTX[i] = dx;
      spineTY[i] = dy;
      spineNX[i] = -dy;
      spineNY[i] = dx;
    }
  }

  function sampleSpine(u, out) {
    const pos = clamp(u / U_MAX, 0, 1) * (SPINE_NODES - 1);
    const i0 = Math.min(SPINE_NODES - 2, pos | 0);
    const f = pos - i0;
    const i1 = i0 + 1;

    out.x = spineX[i0] + (spineX[i1] - spineX[i0]) * f;
    out.y = spineY[i0] + (spineY[i1] - spineY[i0]) * f;
    out.tx = spineTX[i0] + (spineTX[i1] - spineTX[i0]) * f;
    out.ty = spineTY[i0] + (spineTY[i1] - spineTY[i0]) * f;
    out.nx = spineNX[i0] + (spineNX[i1] - spineNX[i0]) * f;
    out.ny = spineNY[i0] + (spineNY[i1] - spineNY[i0]) * f;
  }

  const spinePoint = { x: 0, y: 0, tx: 0, ty: 0, nx: 0, ny: 0 };

  function rasterizePairedFin(
    uRoot,
    maxHW,
    finLen,
    leadAngleStart,
    leadAngleEnd,
    trailAngle,
    swimTime,
    fishPhase,
    paletteBase,
    minStepPx
  ) {
    sampleSpine(uRoot, spinePoint);
    const rootHW = bodyHalfWidth(uRoot, maxHW);
    const rx = spinePoint.x;
    const ry = spinePoint.y;
    const btx = -spinePoint.tx;
    const bty = -spinePoint.ty;
    const nx = spinePoint.nx;
    const ny = spinePoint.ny;

    const distSteps = Math.min(126, Math.max(14, Math.ceil(finLen / minStepPx)));
    const raySteps = Math.max(14, Math.ceil((finLen * 0.94) / minStepPx));

    for (let id = 0; id <= distSteps; id++) {
      const dist = id / distSteps;
      const p = swimTime - 3.2 * dist + fishPhase;
      finDistSin[id] = Math.sin(p);
      finDistCos[id] = Math.cos(p);
      const leadAngle = leadAngleStart + (leadAngleEnd - leadAngleStart) * dist;
      finLeadCos[id] = leadAngle;
      finLeadSin[id] = 1 - 0.80 * dist * (0.9 + 0.1 * dist);
    }

    for (let side = -1; side <= 1; side += 2) {
      const ax = rx + nx * (side * rootHW * 0.74);
      const ay = ry + ny * (side * rootHW * 0.74);

      for (let ir = 0; ir <= raySteps; ir++) {
        const ray = ir / raySteps;
        const rayWave = Math.cos(ray * 25.0);
        const rayStriation = 0.70 + 0.30 * rayWave;
        const invRay = 1 - ray;
        const reachScale =
          (0.45 + 0.55 * Math.sin(Math.sqrt(invRay) * invRay * 0.4 + invRay * 1.15 + 0.22)) *
          (0.94 + 0.06 * rayWave);
        const maxReach = finLen * reachScale;

        const rayPhase = -1.5 * ray + side * 0.45;
        const cosRP = Math.cos(rayPhase);
        const sinRP = Math.sin(rayPhase);
        const rayFade = 1 - 0.34 * ray;
        const isLeading = ray < 0.11;

        for (let id = 0; id <= distSteps; id++) {
          const dist = id / distSteps;
          const rPx = dist * maxReach;

          const angle = finLeadCos[id] * invRay + trailAngle * ray;
          const cosA = Math.cos(angle);
          const sinA = Math.sin(angle);

          const dirX = btx * cosA + nx * (side * sinA);
          const dirY = bty * cosA + ny * (side * sinA);

          const flutterSin = finDistSin[id] * cosRP + finDistCos[id] * sinRP;
          const flutter = 0.105 * finLen * dist * dist * flutterSin;

          const px = ax + dirX * rPx - dirY * flutter;
          const py = ay + dirY * rPx + dirX * flutter;

          const intensity = isLeading
            ? 0.65 * (1 - 0.54 * dist)
            : 0.48 * finLeadSin[id] * rayFade * rayStriation;

          if (intensity < 0.055) {
            continue;
          }

          const normI = intensity > 0.82 ? 0.82 : intensity;
          const glyphIdx = clamp((normI * (GLYPH_COUNT - 2)) | 0, 0, GLYPH_COUNT - 3);
          const palIdx = paletteBase + clamp((normI * (KOI_STEPS - 1)) | 0, 0, KOI_STEPS - 1);
          stampCell(px, py, 0.12 + normI * 0.68, palIdx, glyphIdx);
        }
      }
    }
  }

  function rasterizeKoi(fishIndex, headTheta, cx, cy, orbitR, swimTime) {
    const paletteBase = fishIndex === 0 ? GOLD_BASE : SILVER_BASE;
    const eyeRow = fishIndex === 0 ? EYE_GOLD_ROW : EYE_SILVER_ROW;
    const fishPhase = fishIndex * 0.72;

    const bodyLen = orbitR * 1.22;
    const tailLen = orbitR * 1.06;
    const maxHW = orbitR * 0.168;
    const minStepPx = Math.max(2.0, Math.min(state.cellW, state.cellH) * 0.54);

    computeSpine(headTheta, cx, cy, orbitR, bodyLen, tailLen, swimTime, fishPhase);

    // 1. Wide sweeping butterfly pectoral & pelvic veil fins.
    rasterizePairedFin(
      0.215,
      maxHW,
      orbitR * 0.52,
      1.20,
      0.68,
      0.24,
      swimTime,
      fishPhase,
      paletteBase,
      minStepPx
    );

    rasterizePairedFin(
      0.55,
      maxHW,
      orbitR * 0.25,
      0.92,
      0.52,
      0.20,
      swimTime,
      fishPhase,
      paletteBase,
      minStepPx
    );

    // 2. Delicate sensory barbels (whiskers) curving from the upper snout.
    sampleSpine(0.015, spinePoint);
    const snoutHW = bodyHalfWidth(0.015, maxHW);
    const barbelLen = orbitR * 0.135;
    const barbelSteps = Math.max(8, Math.ceil(barbelLen / minStepPx));
    for (let side = -1; side <= 1; side += 2) {
      const rootX = spinePoint.x + spinePoint.nx * (side * snoutHW * 0.58);
      const rootY = spinePoint.y + spinePoint.ny * (side * snoutHW * 0.58);
      for (let s = 1; s <= barbelSteps; s++) {
        const bt = s / barbelSteps;
        const curve = 0.45 + 0.75 * bt;
        const forward = (1 - 0.55 * bt * bt) * barbelLen * bt;
        const outward = side * curve * barbelLen * 0.65 * bt;
        const sway =
          0.016 * orbitR * bt * bt * Math.sin(swimTime * 1.15 - 2.4 * bt + fishPhase);

        const px = rootX + spinePoint.tx * forward + spinePoint.nx * (outward + sway);
        const py = rootY + spinePoint.ty * forward + spinePoint.ny * (outward + sway);

        const intensity = 0.58 * (1 - 0.76 * bt);
        const glyphIdx = clamp((intensity * 8) | 0, 0, 5);
        const palIdx = paletteBase + clamp(((0.25 + intensity) * (KOI_STEPS - 1)) | 0, 0, KOI_STEPS - 1);
        stampCell(px, py, 0.35 + intensity * 0.4, palIdx, glyphIdx);
      }
    }

    // 3. Long, twin-lobed ribbon caudal (tail) veil seamlessly anchored at u = 0.90.
    const tailStartU = 0.90;
    const tailUSpan = U_MAX - tailStartU;
    const tailStepsU = Math.max(42, Math.ceil((tailLen * 1.08) / minStepPx));
    const basePeduncle = bodyHalfWidth(tailStartU, maxHW);

    for (let iu = 0; iu <= tailStepsU; iu++) {
      const tt = iu / tailStepsU;
      const u = tailStartU + tt * tailUSpan;
      sampleSpine(u, spinePoint);

      // Smooth flare from muscular caudal peduncle into wide flowing butterfly veil.
      const flare = Math.sin(Math.sqrt(tt) * Math.PI * 0.76);
      const veilSpan = basePeduncle * (1 - 0.45 * tt) + orbitR * 0.275 * tt * (0.42 + 0.58 * flare);

      const flutterPhaseBase = -swimTime * 1.08 + tt * 4.2 + fishPhase;
      const sinFB = Math.sin(flutterPhaseBase);
      const cosFB = Math.cos(flutterPhaseBase);

      const wSteps = Math.max(12, Math.ceil((veilSpan * 2) / minStepPx));
      for (let iw = 0; iw <= wSteps; iw++) {
        const w = (iw / wSteps) * 2 - 1;
        const absW = w < 0 ? -w : w;

        const rayCos22 = Math.cos(w * 22.0);
        const maxRibbonT =
          0.72 + 0.28 * Math.sqrt(absW) * (0.86 + 0.14 * rayCos22);
        if (tt > maxRibbonT) {
          continue;
        }

        let forkMask = 1.0;
        if (tt > 0.36) {
          const forkWidth = 0.38 * ((tt - 0.36) / 0.64);
          if (absW < forkWidth) {
            const ratio = absW / (forkWidth || 1);
            forkMask = ratio * ratio * (3 - 2 * ratio);
            if (forkMask < 0.12) {
              continue;
            }
          }
        }

        const normT = tt / maxRibbonT;
        const wAngle = w * 6.5;
        const ribbonSin = Math.sin(wAngle) * cosFB + Math.cos(wAngle) * sinFB;
        const ribbonFlutter = 0.024 * orbitR * tt * ribbonSin;

        const lateral = w * veilSpan + ribbonFlutter;
        const px = spinePoint.x + spinePoint.nx * lateral;
        const py = spinePoint.y + spinePoint.ny * lateral;

        const rayPattern = 0.66 + 0.34 * Math.cos(w * 28.0);
        const intensity = absW > 0.82
          ? 0.65 * (1 - 0.72 * normT) * forkMask
          : (0.52 - 0.43 * normT) * rayPattern * forkMask;

        if (intensity < 0.05) {
          continue;
        }

        const clampedI = intensity > 0.85 ? 0.85 : intensity;
        const glyphIdx = clamp((clampedI * (GLYPH_COUNT - 2)) | 0, 0, GLYPH_COUNT - 3);
        const palIdx = paletteBase + clamp((clampedI * (KOI_STEPS - 1)) | 0, 0, KOI_STEPS - 1);
        stampCell(px, py, 0.16 + clampedI * 0.76, palIdx, glyphIdx);
      }
    }

    // 4. Sculpted 3D koi body with head crown, gill curve, obsidian eyes, and diamond scales.
    const bodyStepsU = Math.max(54, Math.ceil(bodyLen / minStepPx));
    for (let iu = 0; iu <= bodyStepsU; iu++) {
      const u = iu / bodyStepsU;
      sampleSpine(u, spinePoint);
      const hw = bodyHalfWidth(u, maxHW);
      const vSteps = Math.max(8, Math.ceil((hw * 2) / minStepPx));

      const sinScaleU = Math.sin(u * 134.0);
      const sinScaleU2 = sinScaleU * sinScaleU;
      const brocadePhaseA = u * 10.5 + fishIndex * 1.9;
      const sinBroA = Math.sin(brocadePhaseA);
      const cosBroA = Math.cos(brocadePhaseA);
      const brocadePhaseB = u * 5.8;
      const cosBroB = Math.cos(brocadePhaseB);
      const sinBroB = Math.sin(brocadePhaseB);
      const tailTaper = 1 - 0.10 * u * u;

      for (let iv = 0; iv <= vSteps; iv++) {
        const v = (iv / vSteps) * 2 - 1;
        const absV = v < 0 ? -v : v;
        if (absV > 1.0) {
          continue;
        }

        const px = spinePoint.x + spinePoint.nx * (v * hw);
        const py = spinePoint.y + spinePoint.ny * (v * hw);

        if (u > 0.076 && u < 0.118 && absV > 0.64 && absV < 0.95) {
          const eu = (u - 0.097) / 0.019;
          const ev = (absV - 0.80) / 0.13;
          const ed2 = eu * eu + ev * ev;
          if (ed2 < 1.0) {
            if (eu < -0.22 && ev > 0.12 && ed2 < 0.62) {
              stampCell(px, py, 2.6, paletteBase + KOI_STEPS - 1, 7);
            } else {
              stampCell(px, py, 2.5, eyeRow, ed2 < 0.55 ? 11 : 9);
            }
            continue;
          }
        }

        const domeH = Math.sqrt(Math.max(0, 1 - v * v));
        const domeCurve = domeH * (0.32 + 0.68 * Math.sqrt(domeH));
        const worldNX = spinePoint.nx * v;
        const worldNY = spinePoint.ny * v;
        const overheadLight = clamp(-0.30 * worldNX - 0.36 * worldNY + 0.88 * domeH, 0, 1);

        const gillCenter = 0.186 + 0.015 * (1 - absV);
        const gillDist = (u - gillCenter) / 0.012;
        const gillCrease = gillDist > -3 && gillDist < 3
          ? 1 - 0.25 * Math.exp(-gillDist * gillDist)
          : 1;

        let textureBoost;
        let colorShift;
        if (u >= 0.19) {
          const sinScaleV = Math.sin(v * 15.5);
          // sin(A+B)sin(A-B) = sin^2(A) - sin^2(B)
          const scales = 0.5 + 0.5 * (sinScaleU2 - sinScaleV * sinScaleV);

          const sinV25 = Math.sin(v * 2.5);
          const cosV25 = Math.cos(v * 2.5);
          const sinV28 = Math.sin(v * 2.8);
          const cosV28 = Math.cos(v * 2.8);
          const term1 = sinBroA * cosV25 + cosBroA * sinV25;
          const term2 = cosBroB * cosV28 + sinBroB * sinV28;
          const brocade = 0.5 + 0.5 * term1 * term2;

          textureBoost = 0.095 * scales + 0.08 * brocade;
          colorShift = 0.11 * brocade + 0.05 * scales;
        } else {
          textureBoost = 0.065 * domeH;
          colorShift = 0.055 * domeH;
        }

        let density =
          (0.19 + 0.52 * domeCurve + 0.22 * overheadLight + textureBoost) *
          gillCrease *
          tailTaper;

        density = clamp(density, 0.17, 0.99);
        const colorT = clamp(density * 0.88 + colorShift, 0.08, 0.99);

        const glyphIdx = clamp((density * GLYPH_COUNT) | 0, 1, GLYPH_COUNT - 1);
        const palIdx = paletteBase + clamp((colorT * (KOI_STEPS - 1)) | 0, 1, KOI_STEPS - 1);
        stampCell(px, py, 1.0 + density, palIdx, glyphIdx);
      }
    }

    // 5. Luminous flowing dorsal spine fin & crest ridge.
    const dorsalStart = 0.26;
    const dorsalEnd = 0.85;
    const dorsalSteps = Math.max(26, Math.ceil((bodyLen * (dorsalEnd - dorsalStart)) / minStepPx));

    for (let id = 0; id <= dorsalSteps; id++) {
      const dt = id / dorsalSteps;
      const u = dorsalStart + dt * (dorsalEnd - dorsalStart);
      sampleSpine(u, spinePoint);
      const hw = bodyHalfWidth(u, maxHW);

      const envelope = Math.sin(dt * Math.PI);
      const finSway =
        0.50 *
        hw *
        envelope *
        Math.sin(swimTime - 4.75 * u - 1.15 + fishPhase);

      const crestSteps = 5;
      for (let ic = 0; ic <= crestSteps; ic++) {
        const cf = ic / crestSteps;
        const offset = finSway * cf;
        const px = spinePoint.x + spinePoint.nx * offset;
        const py = spinePoint.y + spinePoint.ny * offset;

        const crestIntensity = clamp((0.97 - 0.34 * cf) * (0.76 + 0.24 * envelope), 0.35, 0.99);
        const glyphIdx = clamp((crestIntensity * GLYPH_COUNT) | 0, 3, GLYPH_COUNT - 1);
        const palIdx =
          paletteBase +
          clamp(((0.72 + 0.28 * crestIntensity) * (KOI_STEPS - 1)) | 0, 0, KOI_STEPS - 1);
        stampCell(px, py, 2.05 - cf * 0.25, palIdx, glyphIdx);
      }
    }
  }

  function drawBackgroundCausticsAndSparks(dt) {
    mainCtx.fillStyle = 'rgb(2, 3, 5)';
    mainCtx.fillRect(0, 0, state.physW, state.physH);

    const cols = state.cols;
    const rows = state.rows;
    const cw = state.cellW;
    const ch = state.cellH;
    const t = state.simTime;

    // Precompute 1D column waves so the 2D caustic pass runs with zero inner-loop trig calls.
    for (let c = 0; c < cols; c++) {
      const nx = c / cols;
      const phase = Math.sin(nx * 11.0 + t * 0.38) * 1.5;
      causticSinPhase[c] = Math.sin(phase);
      causticCosPhase[c] = Math.cos(phase);
      causticColB[c] = Math.cos(nx * 23.0 - t * 0.29);
      causticColC[c] = Math.sin(nx * 41.0 + t * 0.52);
    }

    mainCtx.imageSmoothingEnabled = false;

    for (let r = 0; r < rows; r++) {
      const ny = r / rows;
      const baseRowAngle = ny * 28.0 - t * 0.34;
      const sinRowBase = Math.sin(baseRowAngle);
      const cosRowBase = Math.cos(baseRowAngle);
      const rowWave1 = 0.34 * Math.sin(ny * 34.0 - t * 0.44);
      const rowWave2 = 0.24 * Math.cos(ny * 19.0 + t * 0.27);
      const py = r * ch;

      for (let c = (r * 3) & 1; c < cols; c += 2) {
        const band1 = sinRowBase * causticCosPhase[c] + cosRowBase * causticSinPhase[c];
        const band = 0.42 * band1 + rowWave1 * causticColB[c] + rowWave2 * causticColC[c];

        if (band > 0.54) {
          const strength = (band - 0.54) * 2.27;
          const clampedS = strength > 0.999 ? 0.999 : strength;
          const palRow = CAUSTIC_BASE + ((clampedS * CAUSTIC_STEPS) | 0);
          const glyphIdx = Math.min(4, (clampedS * 4.6) | 0);
          mainCtx.drawImage(
            atlasCanvas,
            glyphIdx * cw,
            palRow * ch,
            cw,
            ch,
            c * cw,
            py,
            cw,
            ch
          );
        }
      }
    }

    // Update and render drifting warm-gold '.' spark particles (rgb(137, 112, 73)).
    const cxNorm = 0.5;
    const cyNorm = 0.475;

    for (let i = 0; i < sparks.length; i++) {
      const sp = sparks[i];
      if (!state.paused && dt > 0) {
        const dx = sp.x - cxNorm;
        const dy = sp.y - cyNorm;
        const dist = Math.hypot(dx, dy) + 0.05;
        const swirl = (0.0085 * sp.swirlFactor) / (0.35 + dist);

        sp.x += (sp.vx - dy * swirl) * dt;
        sp.y += (sp.vy + dx * swirl) * dt;

        if (sp.x < 0) sp.x += 1;
        else if (sp.x >= 1) sp.x -= 1;
        if (sp.y < 0) sp.y += 1;
        else if (sp.y >= 1) sp.y -= 1;
      }

      const twinkle = 0.5 + 0.5 * Math.sin(t * sp.twinkleSpeed + sp.phase);
      const sparkStep = Math.min(SPARK_STEPS - 1, (twinkle * SPARK_STEPS) | 0);
      const sparkRow = SPARK_BASE + sparkStep;
      const sparkGlyph = twinkle < 0.22 ? 0 : 1;

      const col = clamp((sp.x * cols) | 0, 0, cols - 1);
      const row = clamp((sp.y * rows) | 0, 0, rows - 1);

      mainCtx.drawImage(
        atlasCanvas,
        sparkGlyph * cw,
        sparkRow * ch,
        cw,
        ch,
        col * cw,
        row * ch,
        cw,
        ch
      );
    }
  }

  function drawWaterRipples(dt) {
    if (ripples.length === 0) {
      return;
    }

    const cw = state.cellW;
    const ch = state.cellH;
    const cols = state.cols;
    const rows = state.rows;
    const minRadius = Math.min(cw, ch) * 1.4;
    const twoPi = Math.PI * 2;

    mainCtx.imageSmoothingEnabled = false;

    for (let i = ripples.length - 1; i >= 0; i--) {
      const ripple = ripples[i];
      if (!state.paused && dt > 0) {
        ripple.age += dt;
      }
      if (ripple.age >= ripple.duration) {
        ripples.splice(i, 1);
        continue;
      }

      const baseT = ripple.age / ripple.duration;

      for (let crest = 0; crest < 3; crest++) {
        const delay = crest * 0.14;
        const localT = (baseT - delay) / (1 - delay);
        if (localT <= 0 || localT >= 1) {
          continue;
        }

        const inv = 1 - localT;
        const easeOut = 1 - inv * inv * inv;
        const radius = minRadius + easeOut * ripple.maxRadius;

        const fadeIn = localT < 0.08 ? localT * 12.5 : 1;
        const fadeOut = inv * (1 - localT * 0.4);
        const crestWeight = 1 - crest * 0.22;
        const baseStrength = fadeIn * fadeOut * crestWeight;
        if (baseStrength < 0.08) {
          continue;
        }

        const samples = clamp(Math.ceil((twoPi * radius) / (cw * 1.15)), 16, 140);
        const angleStep = twoPi / samples;
        let prevCol = -1;
        let prevRow = -1;

        for (let s = 0; s < samples; s++) {
          const angle = s * angleStep;
          const shimmer = 0.72 + 0.28 * Math.sin(angle * 6.0 + crest * 2.1 - ripple.age * 3.4);
          const strength = baseStrength * shimmer;
          if (strength < 0.10) {
            continue;
          }

          const px = ripple.x + Math.cos(angle) * radius;
          const py = ripple.y + Math.sin(angle) * radius;
          const col = (px / cw) | 0;
          const row = (py / ch) | 0;

          if (col < 0 || col >= cols || row < 0 || row >= rows) {
            continue;
          }
          if (col === prevCol && row === prevRow) {
            continue;
          }
          prevCol = col;
          prevRow = row;

          const clampedS = strength > 0.999 ? 0.999 : strength;
          const palRow = CAUSTIC_BASE + ((clampedS * CAUSTIC_STEPS) | 0);
          const glyphIdx = RIPPLE_GLYPHS[(clampedS * RIPPLE_GLYPHS.length) | 0];

          mainCtx.drawImage(
            atlasCanvas,
            glyphIdx * cw,
            palRow * ch,
            cw,
            ch,
            col * cw,
            row * ch,
            cw,
            ch
          );
        }
      }
    }
  }

  function renderPondFrame(dt) {
    drawBackgroundCausticsAndSparks(dt);
    drawWaterRipples(dt);

    state.frameId = (state.frameId + 1) >>> 0;
    if (state.frameId === 0) {
      cellStamp.fill(0);
      state.frameId = 1;
    }
    activeCount = 0;

    const cx = state.physW * 0.5;
    const cy = state.physH * 0.475;
    const orbitR = Math.min(state.physW, state.physH) * 0.268;

    const orbitAngle =
      state.simTime * 0.45 + 0.022 * Math.sin(state.simTime * 2.2);
    const swimTime = state.simTime * 4.5;

    // Fish 1: Golden Koi & Fish 2: Silver/Pearl Koi (180 degrees apart in Yin-Yang orbit).
    rasterizeKoi(0, orbitAngle, cx, cy, orbitR, swimTime);
    rasterizeKoi(1, orbitAngle + Math.PI, cx, cy, orbitR, swimTime);

    koiCtx.clearRect(0, 0, state.physW, state.physH);
    koiCtx.imageSmoothingEnabled = false;

    const cw = state.cellW;
    const ch = state.cellH;
    const cols = state.cols;

    for (let i = 0; i < activeCount; i++) {
      const idx = activeIndices[i];
      const code = cellCode[idx];
      const palRow = code >> 4;
      const glyphIdx = code & 15;
      const row = (idx / cols) | 0;
      const col = idx - row * cols;

      koiCtx.drawImage(
        atlasCanvas,
        glyphIdx * cw,
        palRow * ch,
        cw,
        ch,
        col * cw,
        row * ch,
        cw,
        ch
      );
    }

    if (state.glowEnabled) {
      const gw = glowCanvas.width;
      const gh = glowCanvas.height;
      glowCtx.clearRect(0, 0, gw, gh);
      glowCtx.imageSmoothingEnabled = true;

      glowCtx.globalAlpha = 0.55;
      glowCtx.filter = 'blur(10px)';
      glowCtx.drawImage(koiCanvas, 0, 0, gw, gh);

      glowCtx.globalAlpha = 0.65;
      glowCtx.filter = 'blur(3.5px)';
      glowCtx.drawImage(koiCanvas, 0, 0, gw, gh);
      glowCtx.filter = 'none';
      glowCtx.globalAlpha = 1.0;

      mainCtx.save();
      mainCtx.imageSmoothingEnabled = true;
      mainCtx.globalCompositeOperation = 'lighter';
      mainCtx.globalAlpha = 0.62;
      mainCtx.drawImage(glowCanvas, 0, 0, state.physW, state.physH);
      mainCtx.restore();
    }

    mainCtx.imageSmoothingEnabled = false;
    mainCtx.drawImage(koiCanvas, 0, 0);
  }

  function animationLoop(timestamp) {
    if (!state.lastTimestamp) {
      state.lastTimestamp = timestamp;
    }
    const rawDt = (timestamp - state.lastTimestamp) / 1000;
    state.lastTimestamp = timestamp;
    const dt = clamp(rawDt, 0, 0.05);

    if (!state.paused) {
      state.simTime += dt;
      renderPondFrame(dt);
      state.needsRedraw = false;
    } else if (state.needsRedraw) {
      renderPondFrame(0);
      state.needsRedraw = false;
    }

    window.requestAnimationFrame(animationLoop);
  }

  function showStatus(text) {
    window.clearTimeout(state.statusTimer);
    statusPill.textContent = text;
    statusPill.classList.add('is-visible');
    state.statusTimer = window.setTimeout(() => {
      statusPill.classList.remove('is-visible');
    }, 1300);
  }

  function togglePause() {
    state.paused = !state.paused;
    state.needsRedraw = true;
    showStatus(state.paused ? 'paused' : 'swimming');
  }

  function toggleGlow() {
    state.glowEnabled = !state.glowEnabled;
    writeBooleanPref(GLOW_STORAGE_KEY, state.glowEnabled);
    state.needsRedraw = true;
    showStatus(state.glowEnabled ? 'glow: on' : 'glow: off');
  }

  function updateClock() {
    const now = new Date();
    const hours = now.getHours();
    const minutes = String(now.getMinutes()).padStart(2, '0');

    let clockText;
    if (state.use24h) {
      clockText = String(hours).padStart(2, '0') + ':' + minutes;
    } else {
      const suffix = hours >= 12 ? 'PM' : 'AM';
      const hour12 = hours % 12 || 12;
      clockText = String(hour12) + ':' + minutes + ' ' + suffix;
    }

    const dateText = new Intl.DateTimeFormat(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    }).format(now);

    if (clockText !== state.lastClockText) {
      state.lastClockText = clockText;
      clockEl.textContent = clockText;
      clockEl.setAttribute('datetime', now.toISOString());
    }

    if (dateText !== state.lastDateText) {
      state.lastDateText = dateText;
      dateEl.textContent = dateText;
    }
  }

  function toggleClockFormat() {
    state.use24h = !state.use24h;
    writeBooleanPref(CLOCK_STORAGE_KEY, state.use24h);
    updateClock();
  }

  function handleSearch(event) {
    if (event && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    const query = searchInput.value.trim();
    if (!query) {
      return;
    }

    if (/^https?:\/\//i.test(query)) {
      window.location.assign(query);
      return;
    }

    if (/^localhost(:\d+)?(\/.*)?$/i.test(query)) {
      window.location.assign('http://' + query);
      return;
    }

    if (!/\s/.test(query) && /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(query)) {
      window.location.assign('https://' + query);
      return;
    }

    if (typeof chrome !== 'undefined' && chrome.search && typeof chrome.search.query === 'function') {
      chrome.search.query({ text: query, disposition: 'CURRENT_TAB' });
      return;
    }

    window.location.assign('https://www.google.com/search?q=' + encodeURIComponent(query));
  }

  const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition || null;
  const DEFAULT_SEARCH_PLACEHOLDER = searchInput ? searchInput.placeholder : 'Search or enter address...';
  let recognition = null;
  let isListening = false;
  let voiceCancelled = false;

  function setListeningUI(active) {
    isListening = active;
    if (voiceBtn) {
      voiceBtn.classList.toggle('is-listening', active);
      voiceBtn.setAttribute('aria-pressed', active ? 'true' : 'false');
      voiceBtn.title = active ? 'Stop voice search' : 'Voice search';
    }
    if (hudEl) {
      hudEl.classList.toggle('is-listening', active);
    }
    if (searchInput) {
      searchInput.placeholder = active ? 'Listening...' : DEFAULT_SEARCH_PLACEHOLDER;
    }
  }

  function stopVoiceSearch(cancelled) {
    voiceCancelled = Boolean(cancelled);
    const activeRec = recognition;
    recognition = null;
    setListeningUI(false);

    if (activeRec) {
      try {
        if (cancelled && typeof activeRec.abort === 'function') {
          activeRec.abort();
        } else if (typeof activeRec.stop === 'function') {
          activeRec.stop();
        }
      } catch (_) {
        // Ignore stop errors if recognition already ended.
      }
    }
  }

  function startVoiceSearch() {
    if (!SpeechRecognitionCtor || isListening) {
      return;
    }

    const rec = new SpeechRecognitionCtor();
    rec.interimResults = true;
    rec.continuous = false;

    voiceCancelled = false;
    recognition = rec;
    if (searchInput) {
      searchInput.value = '';
    }
    setListeningUI(true);

    rec.onresult = (event) => {
      if (voiceCancelled || recognition !== rec) {
        return;
      }

      let finalTranscript = '';
      let interimTranscript = '';
      const results = event && event.results ? event.results : [];
      for (let i = 0; i < results.length; i++) {
        const res = results[i];
        const text = res && res[0] && res[0].transcript ? res[0].transcript : '';
        if (res && res.isFinal) {
          finalTranscript += text;
        } else {
          interimTranscript += text;
        }
      }

      const display = (finalTranscript || interimTranscript).trim();
      if (display && searchInput) {
        searchInput.value = display;
      }

      if (finalTranscript.trim()) {
        if (searchInput) {
          searchInput.value = finalTranscript.trim();
        }
        stopVoiceSearch(false);
        handleSearch();
      }
    };

    rec.onerror = (event) => {
      if (voiceCancelled || recognition !== rec) {
        return;
      }
      const code = event && event.error ? event.error : '';
      recognition = null;
      setListeningUI(false);

      if (code === 'not-allowed' || code === 'service-not-allowed') {
        showStatus('mic blocked');
      } else if (code === 'no-speech') {
        showStatus('no speech detected');
      } else if (code === 'audio-capture') {
        showStatus('no microphone found');
      } else if (code === 'network') {
        showStatus('voice network error');
      } else if (code !== 'aborted') {
        showStatus('voice search unavailable');
      }
    };

    rec.onend = () => {
      if (recognition === rec) {
        recognition = null;
        setListeningUI(false);
      }
    };

    try {
      rec.start();
    } catch (_) {
      recognition = null;
      setListeningUI(false);
      showStatus('voice search unavailable');
    }
  }

  function handleVoiceClick() {
    if (isListening) {
      stopVoiceSearch(true);
    } else {
      startVoiceSearch();
    }
  }

  function initVoiceSearch() {
    if (!voiceBtn) {
      return;
    }
    if (!SpeechRecognitionCtor) {
      voiceBtn.hidden = true;
      return;
    }
    voiceBtn.addEventListener('click', handleVoiceClick);
  }

  function isEditableElement(el) {
    if (!el) {
      return false;
    }
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
  }

  function handleGlobalKeydown(event) {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }
    if (event.key === 'Escape' && isListening) {
      event.preventDefault();
      stopVoiceSearch(true);
      return;
    }
    if (event.key === 'Escape' && shortcutForm && !shortcutForm.hidden) {
      event.preventDefault();
      closeShortcutForm(true);
      return;
    }
    if (isEditableElement(document.activeElement)) {
      return;
    }

    if (event.code === 'Space' || event.key === ' ') {
      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      if (activeTag === 'BUTTON' || activeTag === 'A') {
        return;
      }
      event.preventDefault();
      togglePause();
      return;
    }

    if (event.key === 'g' || event.key === 'G') {
      event.preventDefault();
      toggleGlow();
      return;
    }

    if (event.key === '/') {
      event.preventDefault();
      searchInput.focus();
    }
  }

  function handleSearchKeydown(event) {
    if (event.key === 'Escape') {
      if (isListening) {
        event.preventDefault();
        stopVoiceSearch(true);
        return;
      }
      if (searchInput.value) {
        searchInput.value = '';
      } else {
        searchInput.blur();
      }
    }
  }

  function handleClockKeydown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      toggleClockFormat();
    }
  }

  function handlePondPointerDown(event) {
    if (event.button && event.button !== 0) {
      return;
    }
    if (
      event.target &&
      typeof event.target.closest === 'function' &&
      event.target.closest('.hud, .shortcuts, .shortcut-popover')
    ) {
      return;
    }
    if (shortcutForm && !shortcutForm.hidden) {
      closeShortcutForm(false);
      return;
    }

    let px;
    let py;
    if (typeof pondCanvas.getBoundingClientRect === 'function') {
      const rect = pondCanvas.getBoundingClientRect();
      const scaleX = rect.width > 0 ? state.physW / rect.width : state.dpr;
      const scaleY = rect.height > 0 ? state.physH / rect.height : state.dpr;
      px = (event.clientX - rect.left) * scaleX;
      py = (event.clientY - rect.top) * scaleY;
    } else {
      px = event.clientX * state.dpr;
      py = event.clientY * state.dpr;
    }

    if (ripples.length >= MAX_RIPPLES) {
      ripples.shift();
    }

    ripples.push({
      x: px,
      y: py,
      age: 0,
      duration: RIPPLE_DURATION,
      maxRadius: Math.min(state.physW, state.physH) * 0.22
    });
    state.needsRedraw = true;
  }

  function normalizeShortcutUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed || /\s/.test(trimmed)) {
      return null;
    }
    if (/^(javascript|data|vbscript):/i.test(trimmed)) {
      return null;
    }

    let candidate;
    if (/^https?:\/\//i.test(trimmed)) {
      candidate = trimmed;
    } else if (/^localhost(:\d+)?(\/.*)?$/i.test(trimmed)) {
      candidate = 'http://' + trimmed;
    } else {
      candidate = 'https://' + trimmed;
    }

    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      if (!parsed.hostname || (parsed.hostname !== 'localhost' && parsed.hostname.indexOf('.') === -1)) {
        return null;
      }
      return parsed.href;
    } catch (_) {
      return null;
    }
  }

  function deriveShortcutLabel(rawLabel, normalizedUrl) {
    const clean = String(rawLabel || '').trim().slice(0, 16);
    if (clean) {
      return clean;
    }
    try {
      const host = new URL(normalizedUrl).hostname.replace(/^www\./i, '');
      return host.split('.')[0].slice(0, 16) || host.slice(0, 16);
    } catch (_) {
      return 'link';
    }
  }

  function readShortcuts() {
    try {
      const saved = localStorage.getItem(SHORTCUTS_STORAGE_KEY);
      if (saved === null) {
        return DEFAULT_SHORTCUTS.map((item) => ({ label: item.label, url: item.url }));
      }
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) {
        return DEFAULT_SHORTCUTS.map((item) => ({ label: item.label, url: item.url }));
      }
      const cleaned = [];
      for (let i = 0; i < parsed.length && cleaned.length < MAX_SHORTCUTS; i++) {
        const entry = parsed[i];
        if (!entry || typeof entry !== 'object') {
          continue;
        }
        const url = normalizeShortcutUrl(entry.url);
        if (!url) {
          continue;
        }
        cleaned.push({
          label: deriveShortcutLabel(entry.label, url),
          url
        });
      }
      return cleaned;
    } catch (_) {
      return DEFAULT_SHORTCUTS.map((item) => ({ label: item.label, url: item.url }));
    }
  }

  function writeShortcuts(list) {
    try {
      localStorage.setItem(SHORTCUTS_STORAGE_KEY, JSON.stringify(list));
    } catch (_) {
      // Ignore storage errors in restricted contexts.
    }
  }

  let shortcuts = readShortcuts();

  function renderShortcuts() {
    if (!shortcutListEl) {
      return;
    }
    shortcutListEl.textContent = '';

    for (let i = 0; i < shortcuts.length; i++) {
      const item = shortcuts[i];
      if (i > 0) {
        const sep = document.createElement('span');
        sep.className = 'shortcut-sep';
        sep.setAttribute('aria-hidden', 'true');
        sep.textContent = '\u00b7';
        shortcutListEl.appendChild(sep);
      }

      const wrap = document.createElement('span');
      wrap.className = 'shortcut-item';

      const link = document.createElement('a');
      link.className = 'shortcut-link';
      link.href = item.url;
      link.rel = 'noopener noreferrer';
      link.textContent = item.label;

      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'shortcut-remove';
      removeBtn.textContent = '\u00d7';
      removeBtn.title = 'Remove ' + item.label;
      removeBtn.setAttribute('aria-label', 'Remove ' + item.label);
      removeBtn.dataset.index = String(i);

      wrap.appendChild(link);
      wrap.appendChild(removeBtn);
      shortcutListEl.appendChild(wrap);
    }

    if (shortcutAddBtn) {
      shortcutAddBtn.hidden = shortcuts.length >= MAX_SHORTCUTS;
    }
  }

  function openShortcutForm() {
    if (!shortcutForm || shortcuts.length >= MAX_SHORTCUTS) {
      return;
    }
    shortcutForm.hidden = false;
    if (shortcutsNav) {
      shortcutsNav.classList.add('is-open');
    }
    if (shortcutAddBtn) {
      shortcutAddBtn.setAttribute('aria-expanded', 'true');
    }
    if (shortcutLabelInput) {
      shortcutLabelInput.focus();
    }
  }

  function closeShortcutForm(restoreFocus) {
    if (!shortcutForm) {
      return;
    }
    shortcutForm.hidden = true;
    if (shortcutLabelInput) {
      shortcutLabelInput.value = '';
    }
    if (shortcutUrlInput) {
      shortcutUrlInput.value = '';
    }
    if (shortcutsNav) {
      shortcutsNav.classList.remove('is-open');
    }
    if (shortcutAddBtn) {
      shortcutAddBtn.setAttribute('aria-expanded', 'false');
      if (restoreFocus && !shortcutAddBtn.hidden) {
        shortcutAddBtn.focus();
      }
    }
  }

  function handleShortcutAddClick() {
    if (shortcutForm && !shortcutForm.hidden) {
      closeShortcutForm(true);
    } else {
      openShortcutForm();
    }
  }

  function handleShortcutListClick(event) {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') {
      return;
    }
    const removeBtn = target.closest('.shortcut-remove');
    if (!removeBtn) {
      return;
    }
    event.preventDefault();
    const index = Number(removeBtn.dataset.index);
    if (!Number.isInteger(index) || index < 0 || index >= shortcuts.length) {
      return;
    }
    shortcuts.splice(index, 1);
    writeShortcuts(shortcuts);
    renderShortcuts();
  }

  function handleShortcutSubmit(event) {
    event.preventDefault();
    if (shortcuts.length >= MAX_SHORTCUTS) {
      closeShortcutForm(false);
      return;
    }
    const url = normalizeShortcutUrl(shortcutUrlInput ? shortcutUrlInput.value : '');
    if (!url) {
      if (shortcutUrlInput) {
        shortcutUrlInput.focus();
      }
      return;
    }
    const label = deriveShortcutLabel(shortcutLabelInput ? shortcutLabelInput.value : '', url);
    shortcuts.push({ label, url });
    writeShortcuts(shortcuts);
    renderShortcuts();
    closeShortcutForm(false);
  }

  function handleShortcutFormKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeShortcutForm(true);
    }
  }

  function handleResize() {
    window.clearTimeout(state.resizeTimer);
    state.resizeTimer = window.setTimeout(resizeCanvas, 100);
  }

  function handleVisibilityChange() {
    if (!document.hidden) {
      state.lastTimestamp = 0;
    }
  }

  window.addEventListener('resize', handleResize);
  document.addEventListener('visibilitychange', handleVisibilityChange);
  pondCanvas.addEventListener('pointerdown', handlePondPointerDown);
  document.addEventListener('keydown', handleGlobalKeydown);
  clockEl.addEventListener('click', toggleClockFormat);
  clockEl.addEventListener('keydown', handleClockKeydown);
  searchForm.addEventListener('submit', handleSearch);
  searchInput.addEventListener('keydown', handleSearchKeydown);
  if (shortcutAddBtn) {
    shortcutAddBtn.addEventListener('click', handleShortcutAddClick);
  }
  if (shortcutCancelBtn) {
    shortcutCancelBtn.addEventListener('click', () => closeShortcutForm(true));
  }
  if (shortcutListEl) {
    shortcutListEl.addEventListener('click', handleShortcutListClick);
  }
  if (shortcutForm) {
    shortcutForm.addEventListener('submit', handleShortcutSubmit);
    shortcutForm.addEventListener('keydown', handleShortcutFormKeydown);
  }

  initVoiceSearch();
  renderShortcuts();
  initSparks();
  resizeCanvas();
  updateClock();
  window.setInterval(updateClock, 1000);
  window.requestAnimationFrame(animationLoop);
})();
