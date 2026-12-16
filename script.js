(() => {
  'use strict';

  const STORAGE_KEY = 'fitstreak_app_v2';
  const LEGACY_STREAK_KEY = 'fitstreak_count';
  const MAX_WATER_GLASSES = 8;
  const ML_PER_GLASS = 250;
  const DEFAULT_TIMER_SEC = 60;
  const MIN_TIMER_SEC = 5;
  const MAX_TIMER_SEC = 10800; // 180 minutes
  const RING_CIRCUMFERENCE = 2 * Math.PI * 52; // r = 52 -> ~326.73

  const DEFAULT_TASKS = [
    { id: 'task-water', text: '💧 Drink 8 Glasses of Water (2.0L)', done: false },
    { id: 'task-workout', text: '🏋️ 30 Mins Workout / Brisk Walk', done: false },
    { id: 'task-diet', text: '🥗 Avoid Junk Food & Sugar Today', done: false },
    { id: 'task-sleep', text: '😴 7+ Hours Quality Sleep', done: false },
  ];

  // --- Date Helpers (Local Timezone) ---
  function toDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getTodayKey() {
    return toDateKey(new Date());
  }

  function getOffsetDateKey(daysOffset) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + daysOffset);
    return toDateKey(d);
  }

  function formatDisplayDate(date) {
    return date.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  }

  function formatDurationClock(totalSeconds) {
    const sec = Math.max(0, Math.floor(totalSeconds));
    const hrs = Math.floor(sec / 3600);
    const mins = Math.floor((sec % 3600) / 60);
    const rem = sec % 60;
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
    }
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  function formatDurationLabel(totalSeconds) {
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    if (mins > 0 && secs > 0) return `${mins}m ${secs}s`;
    if (mins > 0) return `${mins} min`;
    return `${secs} sec`;
  }

  function getCurrentWeekDates() {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const jsDay = today.getDay();
    const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
    const monday = new Date(today);
    monday.setDate(today.getDate() + diffToMonday);

    const days = [];
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      days.push({
        date: d,
        key: toDateKey(d),
        dayShort: d.toLocaleDateString(undefined, { weekday: 'short' }),
        dayNum: d.getDate(),
      });
    }
    return days;
  }

  // --- State Management ---
  function createDefaultState() {
    const legacyStreak = parseInt(localStorage.getItem(LEGACY_STREAK_KEY), 10);
    const initialStreak = Number.isFinite(legacyStreak) && legacyStreak > 0 ? legacyStreak : 0;

    return {
      lastActiveDate: getTodayKey(),
      streak: initialStreak,
      bestStreak: initialStreak,
      completedDates: [],
      tasks: DEFAULT_TASKS.map((t) => ({ ...t })),
      waterGlasses: 0,
      timerDurationSec: DEFAULT_TIMER_SEC,
      timerSetsToday: 0,
      timerSound: true,
      profile: {
        weight: '',
        height: '',
        age: '',
        gender: 'male',
        activity: '1.55',
        goal: 'fit',
      },
      coachPlan: null,
    };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const base = createDefaultState();

      const savedDur = parseInt(parsed.timerDurationSec, 10);
      const timerDurationSec =
        Number.isFinite(savedDur) && savedDur >= MIN_TIMER_SEC && savedDur <= MAX_TIMER_SEC
          ? savedDur
          : DEFAULT_TIMER_SEC;

      return {
        ...base,
        ...parsed,
        timerDurationSec,
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : base.tasks,
        completedDates: Array.isArray(parsed.completedDates) ? parsed.completedDates : [],
        profile: { ...base.profile, ...(parsed.profile || {}) },
      };
    } catch {
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      localStorage.setItem(LEGACY_STREAK_KEY, String(state.streak));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  function handleDayRollover() {
    const todayKey = getTodayKey();
    if (state.lastActiveDate === todayKey) return;

    const yesterdayKey = getOffsetDateKey(-1);
    const keptStreak =
      state.completedDates.includes(todayKey) ||
      state.completedDates.includes(yesterdayKey);

    if (!keptStreak && state.completedDates.length > 0) {
      state.streak = 0;
    }

    state.tasks = state.tasks.map((task) => ({ ...task, done: false }));
    state.waterGlasses = 0;
    state.timerSetsToday = 0;
    state.lastActiveDate = todayKey;
    saveState();
  }

  let state = loadState();
  handleDayRollover();

  // --- DOM Elements ---
  const bg3dCanvas = document.getElementById('bg3dCanvas');
  const model3dCanvas = document.getElementById('model3dCanvas');
  const vitalityLabel = document.getElementById('vitalityLabel');

  const dateLabel = document.getElementById('dateLabel');
  const streakCountEl = document.getElementById('streakCount');
  const bestStreakEl = document.getElementById('bestStreak');
  const resetAllBtn = document.getElementById('resetAllBtn');
  const resetBtnLabel = document.getElementById('resetBtnLabel');

  const weekGrid = document.getElementById('weekGrid');
  const weekRangeLabel = document.getElementById('weekRangeLabel');
  const weeklySummary = document.getElementById('weeklySummary');

  const addTaskForm = document.getElementById('addTaskForm');
  const newTaskInput = document.getElementById('newTaskInput');
  const taskListEl = document.getElementById('taskList');
  const emptyTasksMsg = document.getElementById('emptyTasksMsg');
  const taskCounterEl = document.getElementById('taskCounter');
  const progressBar = document.getElementById('progressBar');
  const taskProgressWrap = document.getElementById('taskProgressWrap');
  const progressPercent = document.getElementById('progressPercent');
  const statusText = document.getElementById('statusText');
  const completeDayBtn = document.getElementById('completeDayBtn');

  const waterGlassesEl = document.getElementById('waterGlasses');
  const waterCountLabel = document.getElementById('waterCountLabel');
  const waterMlLabel = document.getElementById('waterMlLabel');
  const waterStatusLabel = document.getElementById('waterStatusLabel');
  const waterProgressBar = document.getElementById('waterProgressBar');
  const addWaterBtn = document.getElementById('addWaterBtn');
  const removeWaterBtn = document.getElementById('removeWaterBtn');
  const resetWaterBtn = document.getElementById('resetWaterBtn');

  const timerSubtitle = document.getElementById('timerSubtitle');
  const timerPresets = document.getElementById('timerPresets');
  const customTimerForm = document.getElementById('customTimerForm');
  const timerMinInput = document.getElementById('timerMinInput');
  const timerSecInput = document.getElementById('timerSecInput');
  const setsCompletedLabel = document.getElementById('setsCompletedLabel');
  const soundToggleBtn = document.getElementById('soundToggleBtn');
  const soundOnIcon = document.getElementById('soundOnIcon');
  const soundOffIcon = document.getElementById('soundOffIcon');
  const timerRingProgress = document.getElementById('timerRingProgress');
  const timerDisplay = document.getElementById('timerDisplay');
  const timerStatusText = document.getElementById('timerStatusText');
  const timerToggleBtn = document.getElementById('timerToggleBtn');
  const timerResetBtn = document.getElementById('timerResetBtn');

  const coachForm = document.getElementById('coachForm');
  const weightInput = document.getElementById('weightInput');
  const heightInput = document.getElementById('heightInput');
  const ageInput = document.getElementById('ageInput');
  const genderSelect = document.getElementById('genderSelect');
  const activitySelect = document.getElementById('activitySelect');
  const goalSelect = document.getElementById('goalSelect');
  const coachError = document.getElementById('coachError');
  const aiResult = document.getElementById('aiResult');
  const bmiValue = document.getElementById('bmiValue');
  const bmiCategory = document.getElementById('bmiCategory');
  const caloriesValue = document.getElementById('caloriesValue');
  const tdeeNote = document.getElementById('tdeeNote');
  const proteinValue = document.getElementById('proteinValue');
  const proteinPerKg = document.getElementById('proteinPerKg');
  const macroProteinBar = document.getElementById('macroProteinBar');
  const macroCarbsBar = document.getElementById('macroCarbsBar');
  const macroFatsBar = document.getElementById('macroFatsBar');
  const macroProteinG = document.getElementById('macroProteinG');
  const macroCarbsG = document.getElementById('macroCarbsG');
  const macroFatsG = document.getElementById('macroFatsG');
  const aiAdvice = document.getElementById('aiAdvice');
  const aiTipsList = document.getElementById('aiTipsList');

  const toastContainer = document.getElementById('toastContainer');

  // --- Shared Live Metrics for 3D Model ---
  function getVitalityPercent() {
    const totalTasks = state.tasks.length;
    const doneTasks = state.tasks.filter((t) => t.done).length;
    const taskScore = totalTasks > 0 ? doneTasks / totalTasks : 0;
    const waterScore = Math.min(1, state.waterGlasses / MAX_WATER_GLASSES);
    return Math.round((taskScore * 0.7 + waterScore * 0.3) * 100);
  }

  function updateVitalityBadge() {
    const pct = getVitalityPercent();
    vitalityLabel.textContent = `${pct}%`;
  }

  // --- Toast Helper ---
  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transform = 'translateY(6px)';
      toast.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
      setTimeout(() => toast.remove(), 220);
    }, 2800);
  }

  // --- Render Header & Weekly Calendar ---
  function renderHeader() {
    dateLabel.textContent = `${formatDisplayDate(new Date())} • Build habits & hit your targets`;
    streakCountEl.textContent = state.streak;
    bestStreakEl.textContent = state.bestStreak;
    updateVitalityBadge();
  }

  function renderWeeklyCalendar() {
    const todayKey = getTodayKey();
    const weekDays = getCurrentWeekDates();
    const first = weekDays[0].date;
    const last = weekDays[6].date;
    const fmt = (d) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    weekRangeLabel.textContent = `${fmt(first)} – ${fmt(last)}`;

    weekGrid.innerHTML = '';
    let weekCompleted = 0;

    weekDays.forEach((day) => {
      const isCompleted = state.completedDates.includes(day.key);
      const isToday = day.key === todayKey;
      const isPast = day.key < todayKey;
      const isFuture = day.key > todayKey;

      if (isCompleted) weekCompleted += 1;

      const tile = document.createElement('div');
      tile.className = 'day-tile';
      tile.setAttribute('role', 'listitem');
      if (isCompleted) tile.classList.add('completed');
      if (isToday) tile.classList.add('today');
      else if (isPast && !isCompleted) tile.classList.add('missed');
      else if (isFuture) tile.classList.add('future');

      const nameEl = document.createElement('span');
      nameEl.className = 'day-name';
      nameEl.textContent = day.dayShort;

      const numEl = document.createElement('span');
      numEl.className = 'day-num mono';
      numEl.textContent = day.dayNum;

      const statusEl = document.createElement('span');
      statusEl.className = 'day-status';
      statusEl.textContent = isCompleted ? '✓' : isToday ? '•' : isPast ? '–' : '';

      const tagEl = document.createElement('span');
      tagEl.className = 'day-tag';
      tagEl.textContent = isCompleted
        ? 'Done'
        : isToday
        ? 'Today'
        : isPast
        ? 'Missed'
        : 'Upcoming';

      tile.append(nameEl, numEl, statusEl, tagEl);
      weekGrid.appendChild(tile);
    });

    weeklySummary.textContent = `${weekCompleted} / 7 Days`;
  }

  // --- Render & Logic: Custom Daily Tasks ---
  function renderTasks() {
    taskListEl.innerHTML = '';
    const total = state.tasks.length;
    const completed = state.tasks.filter((t) => t.done).length;
    const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
    const todayCompleted = state.completedDates.includes(getTodayKey());

    emptyTasksMsg.classList.toggle('hidden', total > 0);
    taskCounterEl.textContent = `${completed} / ${total}`;
    progressBar.style.width = `${percent}%`;
    progressPercent.textContent = `${percent}%`;
    taskProgressWrap.setAttribute('aria-valuenow', String(percent));

    state.tasks.forEach((task) => {
      const item = document.createElement('div');
      item.className = `task-item${task.done ? ' done' : ''}`;
      item.setAttribute('role', 'listitem');

      const label = document.createElement('label');
      label.className = 'task-label';

      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.className = 'task-cb';
      cb.checked = task.done;
      cb.addEventListener('change', () => {
        task.done = cb.checked;
        saveState();
        renderTasks();
        updateVitalityBadge();
      });

      const span = document.createElement('span');
      span.className = 'task-text';
      span.textContent = task.text;

      label.append(cb, span);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'task-delete-btn';
      delBtn.title = 'Delete task';
      delBtn.setAttribute('aria-label', `Delete ${task.text}`);
      delBtn.innerHTML = `
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <polyline points="3 6 5 6 21 6"></polyline>
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
          <path d="M10 11v6"></path>
          <path d="M14 11v6"></path>
        </svg>
      `;
      delBtn.addEventListener('click', () => {
        state.tasks = state.tasks.filter((t) => t.id !== task.id);
        saveState();
        renderTasks();
        updateVitalityBadge();
        showToast('Task removed');
      });

      item.append(label, delBtn);
      taskListEl.appendChild(item);
    });

    if (todayCompleted) {
      statusText.textContent = 'Streak logged for today! Keep crushing it.';
      completeDayBtn.textContent = 'Completed for Today ✓';
      completeDayBtn.disabled = true;
    } else if (total === 0) {
      statusText.textContent = 'Add at least 1 task to track today’s streak.';
      completeDayBtn.textContent = 'Complete Today & Add Streak';
      completeDayBtn.disabled = true;
    } else if (completed === total) {
      statusText.textContent = 'All habits done! Tap below to lock in your streak.';
      completeDayBtn.textContent = 'Complete Today & Add Streak 🎉';
      completeDayBtn.disabled = false;
    } else {
      statusText.textContent = `Completed ${completed} of ${total} habits today.`;
      completeDayBtn.textContent = 'Complete Today & Add Streak';
      completeDayBtn.disabled = true;
    }

    updateVitalityBadge();
  }

  addTaskForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = newTaskInput.value.trim();
    if (!text) return;

    state.tasks.push({
      id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      text,
      done: false,
    });
    newTaskInput.value = '';
    saveState();
    renderTasks();
    showToast('Custom habit added', 'success');
  });

  completeDayBtn.addEventListener('click', () => {
    const todayKey = getTodayKey();
    if (state.completedDates.includes(todayKey)) return;

    state.completedDates.push(todayKey);
    state.streak += 1;
    if (state.streak > state.bestStreak) {
      state.bestStreak = state.streak;
    }
    saveState();
    renderHeader();
    renderWeeklyCalendar();
    renderTasks();
    showToast(`Day completed! ${state.streak}-day streak 🔥`, 'success');
  });

  // --- Render & Logic: Water Intake Tracker ---
  function renderWater() {
    const count = Math.max(0, Math.min(MAX_WATER_GLASSES, state.waterGlasses));
    state.waterGlasses = count;

    waterGlassesEl.innerHTML = '';
    for (let i = 1; i <= MAX_WATER_GLASSES; i += 1) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `glass-btn${i <= count ? ' filled' : ''}`;
      btn.setAttribute('aria-label', `Set water intake to ${i} of ${MAX_WATER_GLASSES} glasses`);
      btn.innerHTML = `
        <span class="glass-fill"></span>
        <span class="glass-num mono">${i}</span>
      `;
      btn.addEventListener('click', () => {
        const prev = state.waterGlasses;
        state.waterGlasses = prev === i ? i - 1 : i;
        saveState();
        renderWater();
        updateVitalityBadge();
        if (state.waterGlasses === MAX_WATER_GLASSES && prev < MAX_WATER_GLASSES) {
          showToast('Hydration goal reached! 8/8 glasses 💧', 'success');
        }
      });
      waterGlassesEl.appendChild(btn);
    }

    const totalMl = count * ML_PER_GLASS;
    const goalMl = MAX_WATER_GLASSES * ML_PER_GLASS;
    const pct = (count / MAX_WATER_GLASSES) * 100;

    waterCountLabel.textContent = `${count} / ${MAX_WATER_GLASSES}`;
    waterMlLabel.textContent = `${totalMl.toLocaleString()} ml / ${goalMl.toLocaleString()} ml`;
    waterProgressBar.style.width = `${pct}%`;

    if (count >= MAX_WATER_GLASSES) {
      waterStatusLabel.textContent = 'Goal Reached! 💧';
      waterStatusLabel.classList.add('goal-hit');
      addWaterBtn.textContent = 'Goal Reached ✓';
      addWaterBtn.disabled = true;
    } else {
      waterStatusLabel.textContent = `${MAX_WATER_GLASSES - count} glass${MAX_WATER_GLASSES - count === 1 ? '' : 'es'} left`;
      waterStatusLabel.classList.remove('goal-hit');
      addWaterBtn.textContent = '+1 Glass (250 ml)';
      addWaterBtn.disabled = false;
    }

    removeWaterBtn.disabled = count === 0;
    resetWaterBtn.disabled = count === 0;
    updateVitalityBadge();
  }

  addWaterBtn.addEventListener('click', () => {
    if (state.waterGlasses >= MAX_WATER_GLASSES) return;
    state.waterGlasses += 1;
    saveState();
    renderWater();
    if (state.waterGlasses === MAX_WATER_GLASSES) {
      showToast('Hydration goal reached! 8/8 glasses 💧', 'success');
    }
  });

  removeWaterBtn.addEventListener('click', () => {
    if (state.waterGlasses <= 0) return;
    state.waterGlasses -= 1;
    saveState();
    renderWater();
  });

  resetWaterBtn.addEventListener('click', () => {
    state.waterGlasses = 0;
    saveState();
    renderWater();
  });

  // --- Customizable Daily Workout Timer ---
  let timerRemaining = state.timerDurationSec;
  let timerIntervalId = null;
  let timerEndTimestamp = null;
  let timerRunning = false;

  function playChime() {
    if (!state.timerSound) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const notes = [659.25, 880, 1046.5];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        const start = ctx.currentTime + idx * 0.14;
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.exponentialRampToValueAtTime(0.14, start + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + 0.26);
      });
    } catch {
      // Ignore audio errors if blocked by browser policy
    }
  }

  function renderSoundToggle() {
    soundToggleBtn.setAttribute('aria-pressed', String(state.timerSound));
    soundOnIcon.classList.toggle('hidden', !state.timerSound);
    soundOffIcon.classList.toggle('hidden', state.timerSound);
  }

  function renderTimerConfigUI() {
    const dur = state.timerDurationSec;
    timerSubtitle.textContent = `Target: ${formatDurationLabel(dur)} • Saved automatically`;
    timerMinInput.value = String(Math.floor(dur / 60));
    timerSecInput.value = String(dur % 60);

    const chips = timerPresets.querySelectorAll('.preset-chip');
    chips.forEach((chip) => {
      const sec = parseInt(chip.dataset.seconds, 10);
      chip.classList.toggle('active', sec === dur);
    });
  }

  function renderTimer() {
    const totalDur = Math.max(MIN_TIMER_SEC, state.timerDurationSec);
    timerDisplay.textContent = formatDurationClock(timerRemaining);
    timerDisplay.style.fontSize = timerRemaining >= 3600 ? '21px' : '27px';

    const fractionLeft = Math.max(0, Math.min(1, timerRemaining / totalDur));
    const offset = RING_CIRCUMFERENCE * (1 - fractionLeft);
    timerRingProgress.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    timerRingProgress.style.strokeDashoffset = String(offset);

    setsCompletedLabel.textContent = `${state.timerSetsToday} ${state.timerSetsToday === 1 ? 'set' : 'sets'}`;

    if (timerRunning) {
      timerStatusText.textContent = 'Go!';
      timerToggleBtn.textContent = 'Pause';
      timerRingProgress.classList.remove('completed');
    } else if (timerRemaining === 0) {
      timerStatusText.textContent = 'Done!';
      timerToggleBtn.textContent = 'Start Again';
      timerRingProgress.classList.add('completed');
    } else if (timerRemaining < totalDur) {
      timerStatusText.textContent = 'Paused';
      timerToggleBtn.textContent = 'Resume';
      timerRingProgress.classList.remove('completed');
    } else {
      timerStatusText.textContent = 'Ready';
      timerToggleBtn.textContent = 'Start Workout';
      timerRingProgress.classList.remove('completed');
    }
  }

  function stopTimerInterval() {
    if (timerIntervalId) {
      clearInterval(timerIntervalId);
      timerIntervalId = null;
    }
    timerRunning = false;
  }

  function applyCustomTimerDuration(totalSec) {
    const clamped = Math.max(MIN_TIMER_SEC, Math.min(MAX_TIMER_SEC, totalSec));
    stopTimerInterval();
    state.timerDurationSec = clamped;
    timerRemaining = clamped;
    saveState();
    renderTimerConfigUI();
    renderTimer();
    showToast(`Workout timer set to ${formatDurationLabel(clamped)}`, 'success');
  }

  function startTimer() {
    if (timerRemaining === 0) {
      timerRemaining = state.timerDurationSec;
    }
    timerRunning = true;
    timerEndTimestamp = Date.now() + timerRemaining * 1000;
    renderTimer();

    timerIntervalId = setInterval(() => {
      const msLeft = Math.max(0, timerEndTimestamp - Date.now());
      const nextSec = Math.ceil(msLeft / 1000);
      if (nextSec !== timerRemaining) {
        timerRemaining = nextSec;
        renderTimer();
      }
      if (msLeft <= 0) {
        stopTimerInterval();
        timerRemaining = 0;
        state.timerSetsToday += 1;
        saveState();
        renderTimer();
        playChime();
        showToast(`${formatDurationLabel(state.timerDurationSec)} workout set complete! 🔥`, 'success');
      }
    }, 150);
  }

  timerPresets.addEventListener('click', (e) => {
    const chip = e.target.closest('.preset-chip');
    if (!chip) return;
    const sec = parseInt(chip.dataset.seconds, 10);
    if (Number.isFinite(sec)) {
      applyCustomTimerDuration(sec);
    }
  });

  customTimerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const mins = parseInt(timerMinInput.value, 10) || 0;
    const secs = parseInt(timerSecInput.value, 10) || 0;
    const total = mins * 60 + secs;
    if (total < MIN_TIMER_SEC) {
      showToast(`Minimum workout duration is ${MIN_TIMER_SEC} seconds`, 'warn');
      return;
    }
    if (total > MAX_TIMER_SEC) {
      showToast('Maximum workout duration is 180 minutes', 'warn');
      return;
    }
    applyCustomTimerDuration(total);
  });

  timerToggleBtn.addEventListener('click', () => {
    if (timerRunning) {
      stopTimerInterval();
      renderTimer();
    } else {
      startTimer();
    }
  });

  timerResetBtn.addEventListener('click', () => {
    stopTimerInterval();
    timerRemaining = state.timerDurationSec;
    renderTimer();
  });

  soundToggleBtn.addEventListener('click', () => {
    state.timerSound = !state.timerSound;
    saveState();
    renderSoundToggle();
  });

  // --- Smart BMI, Calorie & Protein Calculator + AI Coach ---
  function hydrateProfileInputs() {
    weightInput.value = state.profile.weight;
    heightInput.value = state.profile.height;
    ageInput.value = state.profile.age;
    genderSelect.value = state.profile.gender;
    activitySelect.value = state.profile.activity;
    goalSelect.value = state.profile.goal;
  }

  function bindProfileAutoSave() {
    const syncProfile = () => {
      state.profile = {
        weight: weightInput.value,
        height: heightInput.value,
        age: ageInput.value,
        gender: genderSelect.value,
        activity: activitySelect.value,
        goal: goalSelect.value,
      };
      saveState();
    };
    [weightInput, heightInput, ageInput, genderSelect, activitySelect, goalSelect].forEach((el) => {
      el.addEventListener('input', syncProfile);
      el.addEventListener('change', syncProfile);
    });
  }

  function buildCoachPlan(weight, heightCm, age, gender, activity, goal) {
    const heightM = heightCm / 100;
    const bmiNum = weight / (heightM * heightM);
    const bmi = bmiNum.toFixed(1);

    let category = 'Normal';
    let categoryClass = 'normal';
    if (bmiNum < 18.5) {
      category = 'Underweight';
      categoryClass = 'underweight';
    } else if (bmiNum >= 25 && bmiNum < 30) {
      category = 'Overweight';
      categoryClass = 'overweight';
    } else if (bmiNum >= 30) {
      category = 'Obese';
      categoryClass = 'obese';
    }

    const bmrBase = 10 * weight + 6.25 * heightCm - 5 * age;
    const bmr = gender === 'male' ? bmrBase + 5 : bmrBase - 161;
    const tdee = Math.round(bmr * activity);

    let calories = tdee;
    let proteinFactor = 1.6;
    let fatRatio = 0.28;
    let advice = '';
    let tips = [];

    if (goal === 'lose') {
      calories = Math.max(1200, tdee - 400);
      proteinFactor = 1.9;
      fatRatio = 0.27;
      advice = `Target ~${calories.toLocaleString()} kcal/day (400 kcal deficit from ${tdee.toLocaleString()} kcal maintenance) with high protein to preserve lean muscle.`;
      tips = [
        `Hit ${Math.round(weight * proteinFactor)}g protein daily via eggs, Greek yogurt, chicken, tofu, paneer, or lentils.`,
        'Pair 30 mins brisk walking or Zone-2 cardio with 3 weekly resistance sessions.',
        'Aim for 8 glasses of water before meals to control appetite and boost recovery.',
      ];
    } else if (goal === 'gain') {
      calories = tdee + 300;
      proteinFactor = 2.0;
      fatRatio = 0.25;
      advice = `Target ~${calories.toLocaleString()} kcal/day (300 kcal lean surplus above ${tdee.toLocaleString()} kcal maintenance) to fuel hypertrophy.`;
      tips = [
        `Consume ${Math.round(weight * proteinFactor)}g protein split across 4 meals (~${Math.round((weight * proteinFactor) / 4)}g per meal).`,
        'Focus on progressive overload (squats, presses, rows) 4 days/week + complex carbs.',
        'Prioritize 7–8 hours of sleep so muscle protein synthesis peaks overnight.',
      ];
    } else {
      calories = tdee;
      proteinFactor = 1.5;
      fatRatio = 0.28;
      advice = `Target ~${calories.toLocaleString()} kcal/day at maintenance to stay lean, energetic, and metabolically healthy.`;
      tips = [
        `Maintain ${Math.round(weight * proteinFactor)}g daily protein with whole foods and colorful veggies.`,
        'Use the customizable Workout Timer for quick HIIT bursts or structured daily sessions.',
        'Keep your 7-day habit streak alive with consistent hydration and mobility.',
      ];
    }

    const proteinG = Math.round(weight * proteinFactor);
    const fatsG = Math.round((calories * fatRatio) / 9);
    const remainingKcal = Math.max(200, calories - proteinG * 4 - fatsG * 9);
    const carbsG = Math.round(remainingKcal / 4);

    return {
      bmi,
      category,
      categoryClass,
      calories,
      tdee,
      proteinG,
      proteinPerKg: proteinFactor.toFixed(1),
      carbsG,
      fatsG,
      advice,
      tips,
    };
  }

  function renderCoachPlan() {
    const plan = state.coachPlan;
    if (!plan) {
      aiResult.classList.add('hidden');
      return;
    }

    bmiValue.textContent = plan.bmi;
    bmiCategory.textContent = plan.category;
    bmiCategory.className = `metric-tag ${plan.categoryClass}`;

    caloriesValue.textContent = plan.calories.toLocaleString();
    tdeeNote.textContent = `TDEE: ${plan.tdee.toLocaleString()} kcal`;

    proteinValue.textContent = `${plan.proteinG}g`;
    proteinPerKg.textContent = `${plan.proteinPerKg} g/kg target`;

    const totalMacroKcal = plan.proteinG * 4 + plan.carbsG * 4 + plan.fatsG * 9;
    const pPct = Math.round(((plan.proteinG * 4) / totalMacroKcal) * 100);
    const cPct = Math.round(((plan.carbsG * 4) / totalMacroKcal) * 100);
    const fPct = Math.max(0, 100 - pPct - cPct);

    macroProteinBar.style.width = `${pPct}%`;
    macroCarbsBar.style.width = `${cPct}%`;
    macroFatsBar.style.width = `${fPct}%`;

    macroProteinG.textContent = `${plan.proteinG}g`;
    macroCarbsG.textContent = `${plan.carbsG}g`;
    macroFatsG.textContent = `${plan.fatsG}g`;

    aiAdvice.textContent = plan.advice;
    aiTipsList.innerHTML = '';
    plan.tips.forEach((tip) => {
      const li = document.createElement('li');
      li.textContent = tip;
      aiTipsList.appendChild(li);
    });

    aiResult.classList.remove('hidden');
  }

  coachForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const weight = parseFloat(weightInput.value);
    const heightCm = parseFloat(heightInput.value);
    const age = parseFloat(ageInput.value);
    const gender = genderSelect.value;
    const activity = parseFloat(activitySelect.value);
    const goal = goalSelect.value;

    if (!Number.isFinite(weight) || weight < 25 || weight > 300) {
      coachError.textContent = 'Please enter a valid weight between 25 and 300 kg.';
      coachError.classList.remove('hidden');
      return;
    }
    if (!Number.isFinite(heightCm) || heightCm < 100 || heightCm > 250) {
      coachError.textContent = 'Please enter a valid height between 100 and 250 cm.';
      coachError.classList.remove('hidden');
      return;
    }
    if (!Number.isFinite(age) || age < 13 || age > 100) {
      coachError.textContent = 'Please enter a valid age between 13 and 100 years.';
      coachError.classList.remove('hidden');
      return;
    }

    coachError.classList.add('hidden');
    state.profile = {
      weight: String(weight),
      height: String(heightCm),
      age: String(age),
      gender,
      activity: String(activity),
      goal,
    };
    state.coachPlan = buildCoachPlan(weight, heightCm, age, gender, activity, goal);
    saveState();
    renderCoachPlan();
    showToast('AI Calorie & Protein Plan updated ✨', 'success');
  });

  // --- Two-Click Safe Reset Data ---
  let resetConfirmTimeout = null;
  let awaitingResetConfirm = false;

  resetAllBtn.addEventListener('click', () => {
    if (!awaitingResetConfirm) {
      awaitingResetConfirm = true;
      resetAllBtn.classList.add('confirming');
      resetBtnLabel.textContent = 'Confirm Reset?';
      resetConfirmTimeout = setTimeout(() => {
        awaitingResetConfirm = false;
        resetAllBtn.classList.remove('confirming');
        resetBtnLabel.textContent = 'Reset Data';
      }, 4000);
      return;
    }

    clearTimeout(resetConfirmTimeout);
    awaitingResetConfirm = false;
    resetAllBtn.classList.remove('confirming');
    resetBtnLabel.textContent = 'Reset Data';

    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LEGACY_STREAK_KEY);
    stopTimerInterval();

    state = createDefaultState();
    timerRemaining = state.timerDurationSec;
    saveState();
    hydrateProfileInputs();
    renderAll();
    showToast('All FitStreak data reset', 'warn');
  });

  // --- 3D Card Specular Tracking & Tilt ---
  function initCard3DEffects() {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const cards = document.querySelectorAll('.card-3d');
    cards.forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse') return;
        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        card.style.setProperty('--mx', `${x}px`);
        card.style.setProperty('--my', `${y}px`);
      });
    });
  }

  // --- 3D Studio Background Particles & Wireframe Rings ---
  function initBackground3D() {
    if (!bg3dCanvas) return;
    const ctx = bg3dCanvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0;
    let h = 0;
    let mouseX = 0;
    let mouseY = 0;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      bg3dCanvas.width = w * dpr;
      bg3dCanvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    resize();
    window.addEventListener('resize', resize);
    window.addEventListener('pointermove', (e) => {
      mouseX = (e.clientX / Math.max(1, w) - 0.5) * 2;
      mouseY = (e.clientY / Math.max(1, h) - 0.5) * 2;
    });

    const particles = Array.from({ length: 65 }, () => ({
      x: (Math.random() - 0.5) * 1800,
      y: (Math.random() - 0.5) * 1100,
      z: Math.random() * 900 + 120,
      r: Math.random() * 1.8 + 0.6,
      hue: Math.random() > 0.35 ? '56, 189, 248' : '249, 115, 22',
    }));

    let angle = 0;

    function drawFrame() {
      ctx.clearRect(0, 0, w, h);
      const cx = w * 0.5 + mouseX * 26;
      const cy = h * 0.42 + mouseY * 18;
      const fov = 420;

      // 3D depth particles
      particles.forEach((p) => {
        if (!prefersReduced) {
          p.z -= 0.7;
          if (p.z <= 80) {
            p.z = 1000;
            p.x = (Math.random() - 0.5) * 1800;
            p.y = (Math.random() - 0.5) * 1100;
          }
        }
        const scale = fov / p.z;
        const sx = cx + p.x * scale;
        const sy = cy + p.y * scale;
        if (sx < -20 || sx > w + 20 || sy < -20 || sy > h + 20) return;

        const alpha = Math.min(0.65, (1 - p.z / 1050) * 0.8);
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(0.5, p.r * scale), 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${p.hue}, ${alpha.toFixed(3)})`;
        ctx.fill();
      });

      // Subtle floating 3D gyroscope ring in background
      angle += prefersReduced ? 0 : 0.004;
      const ringRadius = Math.min(w, h) * 0.36;
      const steps = 48;
      ctx.beginPath();
      for (let i = 0; i <= steps; i += 1) {
        const t = (i / steps) * Math.PI * 2;
        const rx = Math.cos(t) * ringRadius;
        const ry = Math.sin(t) * ringRadius * Math.cos(0.95 + mouseY * 0.15);
        const rz = Math.sin(t) * ringRadius * Math.sin(0.95) + 520;
        const x3 = rx * Math.cos(angle) - rz * 0.12 * Math.sin(angle);
        const pScale = fov / (rz * 0.35 + 420);
        const px = cx + x3 * pScale;
        const py = cy + ry * pScale;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.07)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      if (!prefersReduced) {
        requestAnimationFrame(drawFrame);
      }
    }

    drawFrame();
  }

  // --- Interactive 3D Metallic Dumbbell + Vitality Halo Model ---
  function initModel3D() {
    if (!model3dCanvas) return;
    const ctx = model3dCanvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 110;
    model3dCanvas.width = size * dpr;
    model3dCanvas.height = size * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Build 3D Cylinder Mesh Helper
    function createCylinderFaces(xStart, xEnd, radius, segments, colorType) {
      const faces = [];
      const ringA = [];
      const ringB = [];
      for (let i = 0; i < segments; i += 1) {
        const a = (i / segments) * Math.PI * 2;
        const y = Math.cos(a) * radius;
        const z = Math.sin(a) * radius;
        ringA.push({ x: xStart, y, z });
        ringB.push({ x: xEnd, y, z });
      }
      for (let i = 0; i < segments; i += 1) {
        const next = (i + 1) % segments;
        faces.push({
          pts: [ringA[i], ringA[next], ringB[next], ringB[i]],
          colorType,
        });
      }
      // End caps
      faces.push({ pts: [...ringA].reverse(), colorType: `${colorType}-cap` });
      faces.push({ pts: ringB, colorType: `${colorType}-cap` });
      return faces;
    }

    // Realistic Dumbbell Geometry (along X axis)
    const meshFaces = [
      // Center Chrome Handle Bar
      ...createCylinderFaces(-20, 20, 4.5, 10, 'chrome'),
      // Left & Right Inner Collars
      ...createCylinderFaces(-25, -20, 9, 12, 'steel'),
      ...createCylinderFaces(20, 25, 9, 12, 'steel'),
      // Left & Right Inner Weight Plates
      ...createCylinderFaces(-33, -25, 19, 14, 'plate'),
      ...createCylinderFaces(25, 33, 19, 14, 'plate'),
      // Left & Right Accent Trim Rings
      ...createCylinderFaces(-35, -33, 19.6, 14, 'accent'),
      ...createCylinderFaces(33, 35, 19.6, 14, 'accent'),
      // Left & Right Outer Weight Plates
      ...createCylinderFaces(-42, -35, 16, 14, 'plate'),
      ...createCylinderFaces(35, 42, 16, 14, 'plate'),
    ];

    let rotY = 0.55;
    let rotX = -0.32;
    let velY = 0.012;
    let velX = 0;
    let dragging = false;
    let lastX = 0;
    let lastY = 0;
    let pulsePhase = 0;

    const stage = model3dCanvas.parentElement;
    stage.addEventListener('pointerdown', (e) => {
      dragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      stage.setPointerCapture(e.pointerId);
    });

    stage.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      velY = dx * 0.014;
      velX = dy * 0.014;
      rotY += velY;
      rotX = Math.max(-1.2, Math.min(1.2, rotX + velX));
    });

    const endDrag = () => {
      dragging = false;
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);

    function rotatePt(p, rx, ry) {
      const cosY = Math.cos(ry);
      const sinY = Math.sin(ry);
      const x1 = p.x * cosY - p.z * sinY;
      const z1 = p.x * sinY + p.z * cosY;
      const cosX = Math.cos(rx);
      const sinX = Math.sin(rx);
      const y2 = p.y * cosX - z1 * sinX;
      const z2 = p.y * sinX + z1 * cosX;
      return { x: x1, y: y2, z: z2 };
    }

    function shadeColor(type, intensity, vitality) {
      const i = Math.max(0.15, Math.min(1, intensity));
      if (type.startsWith('chrome')) {
        const v = Math.round(90 + i * 155);
        return `rgb(${v}, ${Math.min(255, v + 8)}, ${Math.min(255, v + 18)})`;
      }
      if (type.startsWith('steel')) {
        const v = Math.round(50 + i * 110);
        return `rgb(${v}, ${v + 8}, ${v + 20})`;
      }
      if (type.startsWith('accent')) {
        if (timerRunning) {
          const r = Math.round(180 + i * 75);
          const g = Math.round(70 + i * 75);
          return `rgb(${r}, ${g}, 24)`;
        }
        if (vitality >= 100) {
          const g = Math.round(120 + i * 125);
          return `rgb(34, ${g}, 94)`;
        }
        const g = Math.round(115 + i * 110);
        const b = Math.round(175 + i * 80);
        return `rgb(40, ${g}, ${b})`;
      }
      const r = Math.round(18 + i * 48);
      const g = Math.round(24 + i * 58);
      const b = Math.round(38 + i * 74);
      return `rgb(${r}, ${g}, ${b})`;
    }

    const lightDir = { x: -0.45, y: -0.68, z: -0.58 };
    const lightLen = Math.hypot(lightDir.x, lightDir.y, lightDir.z);
    lightDir.x /= lightLen;
    lightDir.y /= lightLen;
    lightDir.z /= lightLen;

    function render3D() {
      ctx.clearRect(0, 0, size, size);
      const cx = size / 2;
      const cy = size / 2;
      const fov = 210;
      const vitality = getVitalityPercent();

      if (!dragging) {
        const baseSpin = timerRunning ? 0.026 : 0.008;
        velY += (baseSpin - velY) * 0.05;
        velX *= 0.92;
        rotY += velY;
        rotX += velX;
      }

      pulsePhase += timerRunning ? 0.1 : 0.035;
      const bobY = Math.sin(pulsePhase) * (timerRunning ? 2.2 : 1.3);

      // Orbiting 3D Halo Progress Ring behind/around dumbbell
      const haloR = 44;
      const pctRatio = Math.max(0.06, vitality / 100);
      ctx.beginPath();
      ctx.arc(cx, cy, haloR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pctRatio);
      ctx.strokeStyle = timerRunning
        ? 'rgba(249, 115, 22, 0.78)'
        : vitality >= 100
        ? 'rgba(34, 197, 94, 0.85)'
        : 'rgba(56, 189, 248, 0.65)';
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.stroke();

      // Transform & Sort Faces (Painter's Algorithm)
      const projected = [];
      for (let f = 0; f < meshFaces.length; f += 1) {
        const face = meshFaces[f];
        const tPts = face.pts.map((p) => rotatePt(p, rotX, rotY));

        const a = tPts[0];
        const b = tPts[1];
        const c = tPts[2];
        const ux = b.x - a.x;
        const uy = b.y - a.y;
        const uz = b.z - a.z;
        const vx = c.x - a.x;
        const vy = c.y - a.y;
        const vz = c.z - a.z;
        let nx = uy * vz - uz * vy;
        let ny = uz * vx - ux * vz;
        let nz = ux * vy - uy * vx;
        const nLen = Math.hypot(nx, ny, nz) || 1;
        nx /= nLen;
        ny /= nLen;
        nz /= nLen;

        if (nz >= 0.15) continue;

        const avgZ = tPts.reduce((acc, p) => acc + p.z, 0) / tPts.length;
        const diffuse = Math.max(0, nx * lightDir.x + ny * lightDir.y + nz * lightDir.z);
        const specular = Math.pow(Math.max(0, -nz * 0.7 + diffuse * 0.5), 6) * 0.45;

        const screenPts = tPts.map((p) => {
          const s = fov / (fov + p.z + 75);
          return {
            x: cx + p.x * s,
            y: cy + bobY + p.y * s,
          };
        });

        projected.push({
          avgZ,
          screenPts,
          fill: shadeColor(face.colorType, 0.25 + diffuse * 0.65 + specular, vitality),
        });
      }

      projected.sort((a, b) => b.avgZ - a.avgZ);

      for (let i = 0; i < projected.length; i += 1) {
        const poly = projected[i];
        ctx.beginPath();
        poly.screenPts.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.closePath();
        ctx.fillStyle = poly.fill;
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
        ctx.lineWidth = 0.5;
        ctx.stroke();
      }

      requestAnimationFrame(render3D);
    }

    render3D();
  }

  function renderAll() {
    renderHeader();
    renderWeeklyCalendar();
    renderTasks();
    renderWater();
    renderSoundToggle();
    renderTimerConfigUI();
    renderTimer();
    renderCoachPlan();
  }

  // --- Initialize App ---
  hydrateProfileInputs();
  bindProfileAutoSave();
  renderAll();
  initCard3DEffects();
  initBackground3D();
  initModel3D();
})();