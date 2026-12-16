(() => {
  'use strict';

  const LINE_WIDTH = 31;
  const TAIL_SEQUENCE = [0, 1, 2, 3, 2, 1];
  const REACTIONS = ['purr', 'chirp', 'playful', 'sleep'];
  const CLOCK_STORAGE_KEY = 'clock_24h';

  const MOOD_LINES = {
    calm: '',
    purr: '             ~ * ~             ',
    chirp: '             meow~             ',
    playful: '              * *              ',
    sleep: '              z Z              '
  };

  const EAR_LINES = {
    normal: '           /\\_____/\\           ',
    left: '           -\\_____/\\           ',
    right: '           /\\_____/-           ',
    perked: '           /^_____^\\           '
  };

  const EYE_INNER = {
    left: ' o   o   ',
    center: '  o   o  ',
    right: '   o   o ',
    blink: '  -   -  ',
    happy: '  ^   ^  ',
    wide: '  O   O  ',
    wink: '  ^   o  '
  };

  const MUZZLE_LINES = {
    calm: '         ( ==  ^  == )         ',
    purr: '         ( ==  w  == )         ',
    chirp: '         ( ==  o  == )         ',
    playful: '         ( =~  w  ~= )         ',
    sleep: '         ( ==  ^  == )         '
  };

  const BODY_PREFIXES = [
    '          )         (',
    '         (           )',
    '        ( (  )   (  ) )',
    '       (__(__)___(__)__)'
  ];

  const TAIL_POSTURES = [
    ['    _     ', '  (      ', '  )     ', '__/    '],
    ['      _   ', '      )  ', '    /   ', '__/    '],
    ['          ', '     _   ', '     )  ', '___/   '],
    ['          ', '         ', '      _ ', '____/  ']
  ];

  const catStage = document.getElementById('cat-stage');
  const catEl = document.getElementById('cat');
  const clockEl = document.getElementById('clock');
  const dateEl = document.getElementById('date');
  const searchForm = document.getElementById('search-form');
  const searchInput = document.getElementById('search-input');

  const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  const state = {
    mood: 'calm',
    gaze: 'center',
    blinking: false,
    earTwitch: 'normal',
    tailStep: 0,
    reactionIndex: -1,
    lastFrame: '',
    targetX: 0,
    targetY: 0,
    currentX: 0,
    currentY: 0,
    rafId: 0,
    tailTimer: 0,
    blinkTimer: 0,
    blinkResetTimer: 0,
    reactionTimer: 0,
    hopTimer: 0,
    lastClockText: '',
    lastDateText: '',
    use24h: readClockPreference()
  };

  function readClockPreference() {
    try {
      const saved = localStorage.getItem(CLOCK_STORAGE_KEY);
      return saved === null ? true : saved === 'true';
    } catch (_) {
      return true;
    }
  }

  function writeClockPreference(value) {
    try {
      localStorage.setItem(CLOCK_STORAGE_KEY, String(value));
    } catch (_) {
      // Ignore storage errors in restricted contexts.
    }
  }

  function padLine(text) {
    return text.padEnd(LINE_WIDTH, ' ');
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function composeCatFrame() {
    const moodLine = MOOD_LINES[state.mood] || MOOD_LINES.calm;

    let earKey = state.earTwitch;
    if (state.mood === 'purr' || state.mood === 'playful') {
      earKey = 'perked';
    } else if (state.mood === 'sleep') {
      earKey = 'normal';
    }
    const earLine = EAR_LINES[earKey] || EAR_LINES.normal;

    let eyeKey = state.gaze;
    if (state.mood === 'sleep' || state.blinking) {
      eyeKey = 'blink';
    } else if (state.mood === 'purr') {
      eyeKey = 'happy';
    } else if (state.mood === 'chirp') {
      eyeKey = 'wide';
    } else if (state.mood === 'playful') {
      eyeKey = 'wink';
    }
    const eyeLine = '          /' + (EYE_INNER[eyeKey] || EYE_INNER.center) + '\\          ';
    const muzzleLine = MUZZLE_LINES[state.mood] || MUZZLE_LINES.calm;

    const postureIndex = reducedMotionQuery.matches
      ? 0
      : TAIL_SEQUENCE[state.tailStep % TAIL_SEQUENCE.length];
    const tail = TAIL_POSTURES[postureIndex];

    const lines = [
      padLine(moodLine),
      padLine(earLine),
      padLine(eyeLine),
      padLine(muzzleLine),
      padLine(BODY_PREFIXES[0] + tail[0]),
      padLine(BODY_PREFIXES[1] + tail[1]),
      padLine(BODY_PREFIXES[2] + tail[2]),
      padLine(BODY_PREFIXES[3] + tail[3])
    ];

    return lines.join('\n');
  }

  function renderCat() {
    const nextFrame = composeCatFrame();
    if (nextFrame !== state.lastFrame) {
      state.lastFrame = nextFrame;
      catEl.textContent = nextFrame;
    }
  }

  function getTailInterval() {
    if (state.mood === 'purr' || state.mood === 'playful') {
      return 170;
    }
    return 460;
  }

  function startTailTimer() {
    window.clearInterval(state.tailTimer);
    state.tailTimer = 0;

    if (reducedMotionQuery.matches || state.mood === 'sleep') {
      return;
    }

    state.tailTimer = window.setInterval(() => {
      state.tailStep = (state.tailStep + 1) % TAIL_SEQUENCE.length;
      renderCat();
    }, getTailInterval());
  }

  function scheduleBlinkOrTwitch() {
    window.clearTimeout(state.blinkTimer);
    window.clearTimeout(state.blinkResetTimer);
    state.blinkTimer = 0;
    state.blinkResetTimer = 0;

    if (reducedMotionQuery.matches) {
      return;
    }

    const delay = 3200 + Math.random() * 3400;
    state.blinkTimer = window.setTimeout(() => {
      if (state.mood === 'calm') {
        if (Math.random() < 0.25) {
          state.earTwitch = Math.random() < 0.5 ? 'left' : 'right';
          renderCat();
          state.blinkResetTimer = window.setTimeout(() => {
            state.earTwitch = 'normal';
            renderCat();
          }, 170);
        } else {
          state.blinking = true;
          renderCat();
          state.blinkResetTimer = window.setTimeout(() => {
            state.blinking = false;
            renderCat();
          }, 140);
        }
      }
      scheduleBlinkOrTwitch();
    }, delay);
  }

  function clearReactionTimers() {
    window.clearTimeout(state.reactionTimer);
    window.clearTimeout(state.hopTimer);
    state.reactionTimer = 0;
    state.hopTimer = 0;
    catEl.classList.remove('is-hopping');
  }

  function triggerReaction() {
    clearReactionTimers();

    if (state.mood === 'sleep') {
      state.mood = 'calm';
      state.blinking = false;
      state.earTwitch = 'normal';
      renderCat();
      startTailTimer();
      return;
    }

    state.reactionIndex = (state.reactionIndex + 1) % REACTIONS.length;
    const nextMood = REACTIONS[state.reactionIndex];
    state.mood = nextMood;
    state.blinking = false;
    state.earTwitch = 'normal';

    if (nextMood === 'chirp' && !reducedMotionQuery.matches) {
      catEl.classList.add('is-hopping');
      state.hopTimer = window.setTimeout(() => {
        catEl.classList.remove('is-hopping');
      }, 220);
    }

    renderCat();
    startTailTimer();

    const duration = nextMood === 'sleep' ? 4500 : 1800;
    state.reactionTimer = window.setTimeout(() => {
      state.mood = 'calm';
      renderCat();
      startTailTimer();
    }, duration);
  }

  function stepParallax() {
    state.rafId = 0;
    const dx = state.targetX - state.currentX;
    const dy = state.targetY - state.currentY;

    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) {
      state.currentX = state.targetX;
      state.currentY = state.targetY;
      catStage.style.transform =
        'translate3d(' + state.currentX.toFixed(2) + 'px, ' + state.currentY.toFixed(2) + 'px, 0)';
      return;
    }

    state.currentX += dx * 0.14;
    state.currentY += dy * 0.14;
    catStage.style.transform =
      'translate3d(' + state.currentX.toFixed(2) + 'px, ' + state.currentY.toFixed(2) + 'px, 0)';
    state.rafId = window.requestAnimationFrame(stepParallax);
  }

  function handlePointerMove(event) {
    const rect = catStage.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;
    const dx = event.clientX - centerX;
    const dy = event.clientY - centerY;

    let nextGaze = 'center';
    if (dx < -70) {
      nextGaze = 'left';
    } else if (dx > 70) {
      nextGaze = 'right';
    }

    if (nextGaze !== state.gaze) {
      state.gaze = nextGaze;
      renderCat();
    }

    if (reducedMotionQuery.matches) {
      return;
    }

    state.targetX = clamp(dx / 45, -6, 6);
    state.targetY = clamp(dy / 55, -4, 4);

    if (!state.rafId) {
      state.rafId = window.requestAnimationFrame(stepParallax);
    }
  }

  function resetPointerState() {
    state.gaze = 'center';
    renderCat();

    if (reducedMotionQuery.matches) {
      return;
    }

    state.targetX = 0;
    state.targetY = 0;
    if (!state.rafId) {
      state.rafId = window.requestAnimationFrame(stepParallax);
    }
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
      weekday: 'long',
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
    writeClockPreference(state.use24h);
    updateClock();
  }

  function handleSearch(event) {
    event.preventDefault();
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

  function isEditableElement(el) {
    if (!el) {
      return false;
    }
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
  }

  function handleGlobalKeydown(event) {
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      if (!isEditableElement(document.activeElement)) {
        event.preventDefault();
        searchInput.focus();
      }
    }
  }

  function handleSearchKeydown(event) {
    if (event.key === 'Escape') {
      if (searchInput.value) {
        searchInput.value = '';
      } else {
        searchInput.blur();
      }
    }
  }

  function handleActivateKey(callback) {
    return (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        callback();
      }
    };
  }

  function handleReducedMotionChange() {
    if (reducedMotionQuery.matches) {
      window.clearInterval(state.tailTimer);
      window.clearTimeout(state.blinkTimer);
      window.clearTimeout(state.blinkResetTimer);
      window.cancelAnimationFrame(state.rafId);
      state.tailTimer = 0;
      state.blinkTimer = 0;
      state.blinkResetTimer = 0;
      state.rafId = 0;
      state.blinking = false;
      state.earTwitch = 'normal';
      state.targetX = 0;
      state.targetY = 0;
      state.currentX = 0;
      state.currentY = 0;
      catStage.style.transform = '';
      renderCat();
    } else {
      renderCat();
      startTailTimer();
      scheduleBlinkOrTwitch();
    }
  }

  catEl.addEventListener('click', triggerReaction);
  catEl.addEventListener('keydown', handleActivateKey(triggerReaction));
  clockEl.addEventListener('click', toggleClockFormat);
  clockEl.addEventListener('keydown', handleActivateKey(toggleClockFormat));
  searchForm.addEventListener('submit', handleSearch);
  searchInput.addEventListener('keydown', handleSearchKeydown);
  document.addEventListener('pointermove', handlePointerMove, { passive: true });
  document.addEventListener('pointerleave', resetPointerState);
  document.addEventListener('keydown', handleGlobalKeydown);
  reducedMotionQuery.addEventListener('change', handleReducedMotionChange);

  renderCat();
  updateClock();
  window.setInterval(updateClock, 1000);
  startTailTimer();
  scheduleBlinkOrTwitch();
})();
