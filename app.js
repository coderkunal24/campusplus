import {
  DEFAULT_MIN_ATTENDANCE,
  MAX_DEADLINES,
  MAX_SUBJECTS,
  buildTodaysPlan,
  getLocalIsoDate,
  getSampleDataset,
  validateDeadlineInput,
  validateStoredState,
  validateSubjectInput,
} from './logic.js';

const STORAGE_KEY = 'campuspulse.state.v1';

/**
 * Application state held in memory and mirrored to localStorage.
 */
let appState = {
  version: 1,
  theme: 'light',
  subjects: [],
  deadlines: [],
};

let deadlineFilter = 'all';
let statusTimerId = null;

// DOM references
const els = {
  rootHtml: document.documentElement,
  themeToggle: document.getElementById('theme-toggle'),
  loadSampleBtn: document.getElementById('load-sample-btn'),
  deleteDataBtn: document.getElementById('delete-data-btn'),
  confirmDeleteBar: document.getElementById('confirm-delete-bar'),
  confirmDeleteYes: document.getElementById('confirm-delete-yes'),
  confirmDeleteCancel: document.getElementById('confirm-delete-cancel'),
  statusBanner: document.getElementById('status-banner'),

  kpiActions: document.getElementById('kpi-actions'),
  kpiActionsSub: document.getElementById('kpi-actions-sub'),
  kpiAtRisk: document.getElementById('kpi-at-risk'),
  kpiAtRiskSub: document.getElementById('kpi-at-risk-sub'),
  kpiOverdue: document.getElementById('kpi-overdue'),
  kpiOverdueSub: document.getElementById('kpi-overdue-sub'),
  kpiEffort: document.getElementById('kpi-effort'),
  kpiEffortSub: document.getElementById('kpi-effort-sub'),

  planDateLabel: document.getElementById('plan-date-label'),
  todaysPlanList: document.getElementById('todays-plan-list'),

  attendanceCountLabel: document.getElementById('attendance-count-label'),
  subjectForm: document.getElementById('subject-form'),
  subjectEditId: document.getElementById('subject-edit-id'),
  subjectName: document.getElementById('subject-name'),
  subjectAttended: document.getElementById('subject-attended'),
  subjectTotal: document.getElementById('subject-total'),
  subjectMin: document.getElementById('subject-min'),
  subjectSubmitBtn: document.getElementById('subject-submit-btn'),
  subjectCancelBtn: document.getElementById('subject-cancel-btn'),
  subjectList: document.getElementById('subject-list'),

  deadlineForm: document.getElementById('deadline-form'),
  deadlineEditId: document.getElementById('deadline-edit-id'),
  deadlineTitle: document.getElementById('deadline-title'),
  deadlineDue: document.getElementById('deadline-due'),
  deadlineEffort: document.getElementById('deadline-effort'),
  deadlineSubject: document.getElementById('deadline-subject'),
  deadlineSubmitBtn: document.getElementById('deadline-submit-btn'),
  deadlineCancelBtn: document.getElementById('deadline-cancel-btn'),
  deadlineList: document.getElementById('deadline-list'),
  filterTabs: Array.from(document.querySelectorAll('.filter-tab')),
};

const subjectErrorEls = {
  name: document.getElementById('subject-name-error'),
  attended: document.getElementById('subject-attended-error'),
  total: document.getElementById('subject-total-error'),
  minPercent: document.getElementById('subject-min-error'),
};

const subjectInputEls = {
  name: els.subjectName,
  attended: els.subjectAttended,
  total: els.subjectTotal,
  minPercent: els.subjectMin,
};

const deadlineErrorEls = {
  title: document.getElementById('deadline-title-error'),
  dueDate: document.getElementById('deadline-due-error'),
  effortHours: document.getElementById('deadline-effort-error'),
  subject: document.getElementById('deadline-subject-error'),
};

const deadlineInputEls = {
  title: els.deadlineTitle,
  dueDate: els.deadlineDue,
  effortHours: els.deadlineEffort,
  subject: els.deadlineSubject,
};

/**
 * Creates a DOM element safely using properties/textContent (never innerHTML).
 */
function createEl(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

function showStatus(message, isWarning = false) {
  if (statusTimerId !== null) {
    window.clearTimeout(statusTimerId);
  }
  els.statusBanner.textContent = message;
  els.statusBanner.classList.toggle('is-warning', isWarning);
  els.statusBanner.hidden = false;
  statusTimerId = window.setTimeout(() => {
    els.statusBanner.hidden = true;
    statusTimerId = null;
  }, 4500);
}

function applyTheme(theme) {
  const resolved = theme === 'dark' ? 'dark' : 'light';
  appState.theme = resolved;
  els.rootHtml.setAttribute('data-theme', resolved);
  const isDark = resolved === 'dark';
  els.themeToggle.setAttribute('aria-pressed', String(isDark));
  els.themeToggle.textContent = isDark ? 'Light mode' : 'Dark mode';
}

function loadInitialState() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const { state, recovered, warnings } = validateStoredState(raw);
    appState = state;
    if (!raw && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      appState.theme = 'dark';
    }
    if (recovered) {
      persistState();
      showStatus(warnings[0] || 'Recovered saved data safely.', true);
    }
  } catch {
    appState = {
      version: 1,
      theme: 'light',
      subjects: [],
      deadlines: [],
    };
    showStatus('Local storage is unavailable in this browser session.', true);
  }
  applyTheme(appState.theme);
}

function persistState() {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(appState));
  } catch {
    showStatus('Could not save changes to browser storage.', true);
  }
}

function clearFormErrors(inputMap, errorMap) {
  for (const key of Object.keys(errorMap)) {
    errorMap[key].textContent = '';
  }
  for (const key of Object.keys(inputMap)) {
    inputMap[key].setAttribute('aria-invalid', 'false');
  }
}

function showFormErrors(errors, inputMap, errorMap) {
  let firstInvalid = null;
  for (const [field, message] of Object.entries(errors)) {
    if (errorMap[field]) {
      errorMap[field].textContent = message;
    }
    if (inputMap[field]) {
      inputMap[field].setAttribute('aria-invalid', 'true');
      if (!firstInvalid) {
        firstInvalid = inputMap[field];
      }
    }
  }
  if (firstInvalid) {
    firstInvalid.focus();
  }
}

function resetSubjectForm() {
  els.subjectForm.reset();
  els.subjectEditId.value = '';
  els.subjectMin.value = String(DEFAULT_MIN_ATTENDANCE);
  els.subjectSubmitBtn.textContent = 'Add subject';
  els.subjectCancelBtn.hidden = true;
  clearFormErrors(subjectInputEls, subjectErrorEls);
}

function resetDeadlineForm() {
  els.deadlineForm.reset();
  els.deadlineEditId.value = '';
  els.deadlineDue.value = getLocalIsoDate();
  els.deadlineSubmitBtn.textContent = 'Add deadline';
  els.deadlineCancelBtn.hidden = true;
  clearFormErrors(deadlineInputEls, deadlineErrorEls);
}

function formatReadableDate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

function renderKpis(summary) {
  els.kpiActions.textContent = String(summary.actionCount);
  els.kpiActionsSub.textContent =
    summary.actionCount === 0 ? 'Nothing urgent right now' : 'Prioritized for today';

  els.kpiAtRisk.textContent = String(summary.atRiskCount);
  els.kpiAtRisk.classList.toggle('is-alert', summary.atRiskCount > 0);
  els.kpiAtRisk.classList.toggle('is-teal', summary.atRiskCount === 0 && summary.totalSubjects > 0);
  els.kpiAtRiskSub.textContent =
    summary.borderlineCount > 0
      ? `${summary.borderlineCount} more at exact threshold`
      : 'Below target attendance';

  els.kpiOverdue.textContent = String(summary.overdueCount);
  els.kpiOverdue.classList.toggle('is-alert', summary.overdueCount > 0);
  els.kpiOverdueSub.textContent =
    summary.pendingDeadlinesCount === 0
      ? 'No active deadlines'
      : `${summary.pendingDeadlinesCount} active ${summary.pendingDeadlinesCount === 1 ? 'task' : 'tasks'}`;

  els.kpiEffort.textContent = `${summary.pendingEffortHours}h`;
  els.kpiEffortSub.textContent = 'Estimated hours remaining';
}

function renderTodaysPlan(plan, todayDate) {
  els.planDateLabel.textContent = `Plan for ${formatReadableDate(todayDate)}`;

  if (plan.actions.length === 0) {
    const empty = createEl('div', 'empty-state');
    const title = createEl('p', 'empty-state-title', 'No urgent actions queued yet');
    const copy = createEl(
      'p',
      'empty-state-copy',
      appState.subjects.length === 0 && appState.deadlines.length === 0
        ? 'Add a subject and deadline below, or click "Load sample data" to see your top 3 priorities.'
        : 'Every tracked subject is safely above target and all active deadlines are clear.'
    );
    empty.append(title, copy);
    els.todaysPlanList.replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  plan.actions.forEach((action, index) => {
    const card = createEl('article', 'plan-card');
    const top = createEl('div', 'plan-card-top');

    const metaRow = createEl('div', 'plan-meta-row');
    const leftMeta = createEl('span', 'plan-meta-text');
    const rankNum = createEl('span', 'plan-rank', `0${index + 1}`);
    const typeLabel = document.createTextNode(
      ` · ${action.type === 'attendance' ? 'Attendance' : 'Deadline'}`
    );
    leftMeta.append(rankNum, typeLabel);

    const urgencyClass =
      action.urgencyTag === 'Critical'
        ? 'state-text is-critical'
        : action.urgencyTag === 'High'
          ? 'state-text is-high'
          : 'state-text is-focus';
    const rightState = createEl('span', urgencyClass, action.urgencyTag);
    metaRow.append(leftMeta, rightState);

    const title = createEl('h3', 'plan-card-title', action.title);
    const metric = createEl('p', 'plan-card-metric', action.metricText);
    const reason = createEl('p', 'plan-card-reason', action.reason);

    top.append(metaRow, title, metric, reason);

    const footer = createEl('div', 'plan-card-footer');
    if (action.type === 'attendance') {
      const attendBtn = createEl('button', 'btn btn-teal btn-compact', 'Log attended today');
      attendBtn.type = 'button';
      attendBtn.addEventListener('click', () => incrementSubjectAttendance(action.sourceId, true));
      footer.append(attendBtn);
    } else {
      const doneBtn = createEl('button', 'btn btn-primary btn-compact', 'Mark task done');
      doneBtn.type = 'button';
      doneBtn.addEventListener('click', () => toggleDeadlineCompleted(action.sourceId));
      footer.append(doneBtn);
    }

    card.append(top, footer);
    fragment.append(card);
  });

  els.todaysPlanList.replaceChildren(fragment);
}

function renderSubjects(analyzedSubjects) {
  const count = analyzedSubjects.length;
  els.attendanceCountLabel.textContent = `${count} ${count === 1 ? 'subject' : 'subjects'}`;

  if (count === 0) {
    const empty = createEl('div', 'empty-state');
    const title = createEl('p', 'empty-state-title', 'No subjects added');
    const copy = createEl(
      'p',
      'empty-state-copy',
      'Enter attended and total classes above to calculate safe absences or recovery steps.'
    );
    empty.append(title, copy);
    els.subjectList.replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const subj of analyzedSubjects) {
    const card = createEl('article', 'item-card');

    const head = createEl('div', 'item-head');
    const title = createEl('h3', 'item-title', subj.name);
    const percentClass =
      subj.status === 'at-risk'
        ? 'item-percent is-at-risk'
        : subj.status === 'borderline'
          ? 'item-percent is-borderline'
          : subj.status === 'no-classes'
            ? 'item-percent is-no-classes'
            : 'item-percent is-safe';
    const percentEl = createEl('span', percentClass, `${subj.currentPercent}%`);
    head.append(title, percentEl);

    const statusToneClass =
      subj.status === 'at-risk'
        ? 'state-text is-critical'
        : subj.status === 'borderline'
          ? 'state-text is-high'
          : 'state-text is-focus';

    const meta = createEl('p', 'item-meta');
    const statusSpan = createEl('span', statusToneClass, subj.statusLabel);
    const detailsText = document.createTextNode(
      ` · ${subj.attended}/${subj.total} classes · Min ${subj.minPercent}%`
    );
    meta.append(statusSpan, detailsText);

    const meter = document.createElement('progress');
    meter.className = `meter is-${subj.status}`;
    meter.max = 100;
    meter.value = subj.currentPercent;
    meter.setAttribute('aria-label', `${subj.name} attendance ${subj.currentPercent} percent`);

    const guidance = createEl('p', 'item-guidance', subj.guidance);

    const actions = createEl('div', 'item-actions');
    const attendedBtn = createEl('button', 'btn btn-secondary btn-compact', '+1 Attended');
    attendedBtn.type = 'button';
    attendedBtn.setAttribute('aria-label', `Add 1 attended class for ${subj.name}`);
    attendedBtn.addEventListener('click', () => incrementSubjectAttendance(subj.id, true));

    const missedBtn = createEl('button', 'btn btn-secondary btn-compact', '+1 Missed');
    missedBtn.type = 'button';
    missedBtn.setAttribute('aria-label', `Add 1 missed class for ${subj.name}`);
    missedBtn.addEventListener('click', () => incrementSubjectAttendance(subj.id, false));

    const editBtn = createEl('button', 'btn btn-ghost btn-compact', 'Edit');
    editBtn.type = 'button';
    editBtn.setAttribute('aria-label', `Edit ${subj.name}`);
    editBtn.addEventListener('click', () => startEditSubject(subj.id));

    const deleteBtn = createEl('button', 'btn btn-ghost btn-compact', 'Delete');
    deleteBtn.type = 'button';
    deleteBtn.setAttribute('aria-label', `Delete ${subj.name}`);
    deleteBtn.addEventListener('click', () => deleteSubject(subj.id));

    actions.append(attendedBtn, missedBtn, editBtn, deleteBtn);
    card.append(head, meta, meter, guidance, actions);
    fragment.append(card);
  }

  els.subjectList.replaceChildren(fragment);
}

function renderDeadlines(rankedDeadlines) {
  const filtered = rankedDeadlines.filter((task) => {
    if (deadlineFilter === 'active') {
      return !task.completed;
    }
    if (deadlineFilter === 'completed') {
      return task.completed;
    }
    return true;
  });

  if (rankedDeadlines.length === 0) {
    const empty = createEl('div', 'empty-state');
    const title = createEl('p', 'empty-state-title', 'No deadlines added');
    const copy = createEl(
      'p',
      'empty-state-copy',
      'Add an assignment or exam with its due date and estimated hours to rank your workload.'
    );
    empty.append(title, copy);
    els.deadlineList.replaceChildren(empty);
    return;
  }

  if (filtered.length === 0) {
    const empty = createEl('div', 'empty-state');
    const title = createEl(
      'p',
      'empty-state-title',
      deadlineFilter === 'completed' ? 'No completed tasks yet' : 'All deadlines completed'
    );
    const copy = createEl(
      'p',
      'empty-state-copy',
      deadlineFilter === 'completed'
        ? 'Check off tasks as you finish them to keep track of progress.'
        : 'Switch to All or Done to review completed tasks.'
    );
    empty.append(title, copy);
    els.deadlineList.replaceChildren(empty);
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const task of filtered) {
    const card = createEl('article', task.completed ? 'item-card is-completed' : 'item-card');

    const mainRow = createEl('div', 'deadline-row-main');
    const checkBtn = createEl(
      'button',
      task.completed ? 'check-btn is-checked' : 'check-btn',
      task.completed ? '✓' : ''
    );
    checkBtn.type = 'button';
    checkBtn.setAttribute('aria-pressed', String(task.completed));
    checkBtn.setAttribute(
      'aria-label',
      task.completed ? `Mark ${task.title} as active` : `Mark ${task.title} as completed`
    );
    checkBtn.addEventListener('click', () => toggleDeadlineCompleted(task.id));

    const info = createEl('div', 'deadline-info');
    const title = createEl('h3', 'item-title', task.title);

    const urgencyToneClass = task.completed
      ? 'state-text is-focus'
      : task.isOverdue || task.daysUntilDue === 0
        ? 'state-text is-critical'
        : task.urgencyLabel === 'Urgent'
          ? 'state-text is-high'
          : 'state-text is-focus';

    const meta = createEl('p', 'item-meta');
    const urgencySpan = createEl('span', urgencyToneClass, task.urgencyLabel);
    const suffixParts = [task.dueSummary, `${task.effortHours}h effort`];
    if (task.subject) {
      suffixParts.push(task.subject);
    }
    const metaRest = document.createTextNode(` · ${suffixParts.join(' · ')} (${formatReadableDate(task.dueDate)})`);
    meta.append(urgencySpan, metaRest);

    info.append(title, meta);
    mainRow.append(checkBtn, info);

    const actions = createEl('div', 'item-actions');
    const editBtn = createEl('button', 'btn btn-ghost btn-compact', 'Edit');
    editBtn.type = 'button';
    editBtn.setAttribute('aria-label', `Edit ${task.title}`);
    editBtn.addEventListener('click', () => startEditDeadline(task.id));

    const deleteBtn = createEl('button', 'btn btn-ghost btn-compact', 'Delete');
    deleteBtn.type = 'button';
    deleteBtn.setAttribute('aria-label', `Delete ${task.title}`);
    deleteBtn.addEventListener('click', () => deleteDeadline(task.id));

    actions.append(editBtn, deleteBtn);
    card.append(mainRow, actions);
    fragment.append(card);
  }

  els.deadlineList.replaceChildren(fragment);
}

function renderApp() {
  const todayDate = getLocalIsoDate();
  const plan = buildTodaysPlan({
    subjects: appState.subjects,
    deadlines: appState.deadlines,
    todayDate,
  });

  renderKpis(plan.summary);
  renderTodaysPlan(plan, todayDate);
  renderSubjects(plan.analyzedSubjects);
  renderDeadlines(plan.rankedDeadlines);
}

function incrementSubjectAttendance(subjectId, didAttend) {
  const index = appState.subjects.findIndex((s) => s.id === subjectId);
  if (index === -1) {
    return;
  }
  const current = appState.subjects[index];
  const candidate = {
    ...current,
    attended: current.attended + (didAttend ? 1 : 0),
    total: current.total + 1,
  };
  const check = validateSubjectInput(candidate);
  if (!check.valid) {
    showStatus(Object.values(check.errors)[0] || 'Could not update class count.', true);
    return;
  }
  appState.subjects[index] = check.value;
  persistState();
  renderApp();
  showStatus(
    didAttend
      ? `Logged attended class for ${current.name}.`
      : `Logged missed class for ${current.name}.`
  );
}

function startEditSubject(subjectId) {
  const subj = appState.subjects.find((s) => s.id === subjectId);
  if (!subj) {
    return;
  }
  clearFormErrors(subjectInputEls, subjectErrorEls);
  els.subjectEditId.value = subj.id;
  els.subjectName.value = subj.name;
  els.subjectAttended.value = String(subj.attended);
  els.subjectTotal.value = String(subj.total);
  els.subjectMin.value = String(subj.minPercent);
  els.subjectSubmitBtn.textContent = 'Save subject';
  els.subjectCancelBtn.hidden = false;
  els.subjectName.focus();
}

function deleteSubject(subjectId) {
  const target = appState.subjects.find((s) => s.id === subjectId);
  if (!target) {
    return;
  }
  appState.subjects = appState.subjects.filter((s) => s.id !== subjectId);
  if (els.subjectEditId.value === subjectId) {
    resetSubjectForm();
  }
  persistState();
  renderApp();
  showStatus(`Removed ${target.name}.`);
}

function toggleDeadlineCompleted(deadlineId) {
  const index = appState.deadlines.findIndex((d) => d.id === deadlineId);
  if (index === -1) {
    return;
  }
  const updated = !appState.deadlines[index].completed;
  appState.deadlines[index] = {
    ...appState.deadlines[index],
    completed: updated,
  };
  persistState();
  renderApp();
  showStatus(
    updated
      ? `Completed "${appState.deadlines[index].title}".`
      : `Reopened "${appState.deadlines[index].title}".`
  );
}

function startEditDeadline(deadlineId) {
  const task = appState.deadlines.find((d) => d.id === deadlineId);
  if (!task) {
    return;
  }
  clearFormErrors(deadlineInputEls, deadlineErrorEls);
  els.deadlineEditId.value = task.id;
  els.deadlineTitle.value = task.title;
  els.deadlineDue.value = task.dueDate;
  els.deadlineEffort.value = String(task.effortHours);
  els.deadlineSubject.value = task.subject;
  els.deadlineSubmitBtn.textContent = 'Save deadline';
  els.deadlineCancelBtn.hidden = false;
  els.deadlineTitle.focus();
}

function deleteDeadline(deadlineId) {
  const target = appState.deadlines.find((d) => d.id === deadlineId);
  if (!target) {
    return;
  }
  appState.deadlines = appState.deadlines.filter((d) => d.id !== deadlineId);
  if (els.deadlineEditId.value === deadlineId) {
    resetDeadlineForm();
  }
  persistState();
  renderApp();
  showStatus(`Removed "${target.title}".`);
}

function handleSubjectSubmit(event) {
  event.preventDefault();
  clearFormErrors(subjectInputEls, subjectErrorEls);

  const editId = els.subjectEditId.value.trim();
  const check = validateSubjectInput({
    id: editId || undefined,
    name: els.subjectName.value,
    attended: els.subjectAttended.value,
    total: els.subjectTotal.value,
    minPercent: els.subjectMin.value,
  });

  if (!check.valid) {
    showFormErrors(check.errors, subjectInputEls, subjectErrorEls);
    return;
  }

  if (editId) {
    const idx = appState.subjects.findIndex((s) => s.id === editId);
    if (idx !== -1) {
      appState.subjects[idx] = check.value;
      persistState();
      resetSubjectForm();
      renderApp();
      showStatus(`Updated ${check.value.name}.`);
      return;
    }
  }

  if (appState.subjects.length >= MAX_SUBJECTS) {
    showStatus(`Maximum of ${MAX_SUBJECTS} subjects reached.`, true);
    return;
  }

  appState.subjects.push(check.value);
  persistState();
  resetSubjectForm();
  renderApp();
  showStatus(`Added ${check.value.name}.`);
}

function handleDeadlineSubmit(event) {
  event.preventDefault();
  clearFormErrors(deadlineInputEls, deadlineErrorEls);

  const editId = els.deadlineEditId.value.trim();
  const existing = editId ? appState.deadlines.find((d) => d.id === editId) : null;

  const check = validateDeadlineInput({
    id: editId || undefined,
    title: els.deadlineTitle.value,
    dueDate: els.deadlineDue.value,
    effortHours: els.deadlineEffort.value,
    subject: els.deadlineSubject.value,
    completed: existing ? existing.completed : false,
  });

  if (!check.valid) {
    showFormErrors(check.errors, deadlineInputEls, deadlineErrorEls);
    return;
  }

  if (existing) {
    const idx = appState.deadlines.findIndex((d) => d.id === editId);
    appState.deadlines[idx] = check.value;
    persistState();
    resetDeadlineForm();
    renderApp();
    showStatus(`Updated "${check.value.title}".`);
    return;
  }

  if (appState.deadlines.length >= MAX_DEADLINES) {
    showStatus(`Maximum of ${MAX_DEADLINES} deadlines reached.`, true);
    return;
  }

  appState.deadlines.push(check.value);
  persistState();
  resetDeadlineForm();
  renderApp();
  showStatus(`Added "${check.value.title}".`);
}

function handleLoadSampleData() {
  const sample = getSampleDataset(getLocalIsoDate());
  appState.subjects = sample.subjects;
  appState.deadlines = sample.deadlines;
  els.confirmDeleteBar.hidden = true;
  resetSubjectForm();
  resetDeadlineForm();
  persistState();
  renderApp();
  showStatus('Loaded sample semester data.');
}

function handleDeleteConfirm() {
  appState.subjects = [];
  appState.deadlines = [];
  els.confirmDeleteBar.hidden = true;
  resetSubjectForm();
  resetDeadlineForm();
  persistState();
  renderApp();
  showStatus('Deleted all saved subjects and deadlines.');
}

function initEvents() {
  els.themeToggle.addEventListener('click', () => {
    const nextTheme = appState.theme === 'dark' ? 'light' : 'dark';
    applyTheme(nextTheme);
    persistState();
  });

  els.loadSampleBtn.addEventListener('click', handleLoadSampleData);

  els.deleteDataBtn.addEventListener('click', () => {
    els.confirmDeleteBar.hidden = false;
    els.confirmDeleteCancel.focus();
  });

  els.confirmDeleteYes.addEventListener('click', handleDeleteConfirm);
  els.confirmDeleteCancel.addEventListener('click', () => {
    els.confirmDeleteBar.hidden = true;
    els.deleteDataBtn.focus();
  });

  els.subjectForm.addEventListener('submit', handleSubjectSubmit);
  els.subjectCancelBtn.addEventListener('click', resetSubjectForm);

  els.deadlineForm.addEventListener('submit', handleDeadlineSubmit);
  els.deadlineCancelBtn.addEventListener('click', resetDeadlineForm);

  for (const tab of els.filterTabs) {
    tab.addEventListener('click', () => {
      const selected = tab.dataset.filter || 'all';
      deadlineFilter = selected;
      for (const btn of els.filterTabs) {
        const active = btn === tab;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      }
      renderApp();
    });
  }
}

function init() {
  loadInitialState();
  resetSubjectForm();
  resetDeadlineForm();
  initEvents();
  renderApp();
}

init();
