/**
 * Pure validation, attendance math, deadline ranking, and daily planning logic
 * for CampusPulse. Zero DOM or storage side effects.
 */

export const DEFAULT_MIN_ATTENDANCE = 75;
export const MAX_SUBJECTS = 50;
export const MAX_DEADLINES = 100;
export const MAX_CLASSES = 2000;
export const MAX_EFFORT_HOURS = 200;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/**
 * Formats a Date object as local YYYY-MM-DD.
 * @param {Date} [date]
 * @returns {string}
 */
export function getLocalIsoDate(date = new Date()) {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new TypeError('Invalid Date instance provided to getLocalIsoDate.');
  }
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses and validates a strict YYYY-MM-DD calendar date.
 * Returns UTC midnight timestamp in ms or null if invalid.
 * @param {unknown} value
 * @returns {number | null}
 */
function parseIsoDateUtcMs(value) {
  if (typeof value !== 'string') {
    return null;
  }
  const match = ISO_DATE_RE.exec(value.trim());
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const utcMs = Date.UTC(year, month - 1, day);
  const check = new Date(utcMs);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return utcMs;
}

/**
 * Checks whether a string is a valid calendar YYYY-MM-DD date.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isValidIsoDate(value) {
  return parseIsoDateUtcMs(value) !== null;
}

/**
 * Returns whole calendar day difference: (toIsoDate - fromIsoDate).
 * Positive means toIsoDate is in the future; negative means overdue.
 * @param {string} fromIsoDate
 * @param {string} toIsoDate
 * @returns {number}
 */
export function diffCalendarDays(fromIsoDate, toIsoDate) {
  const fromMs = parseIsoDateUtcMs(fromIsoDate);
  const toMs = parseIsoDateUtcMs(toIsoDate);
  if (fromMs === null) {
    throw new RangeError('Invalid reference date. Expected YYYY-MM-DD.');
  }
  if (toMs === null) {
    throw new RangeError('Invalid target date. Expected YYYY-MM-DD.');
  }
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

/**
 * Adds a signed integer number of days to a YYYY-MM-DD date.
 * @param {string} isoDate
 * @param {number} days
 * @returns {string}
 */
export function addCalendarDays(isoDate, days) {
  const baseMs = parseIsoDateUtcMs(isoDate);
  if (baseMs === null) {
    throw new RangeError('Invalid base date. Expected YYYY-MM-DD.');
  }
  if (!Number.isInteger(days)) {
    throw new RangeError('Day offset must be an integer.');
  }
  const shifted = new Date(baseMs + days * MS_PER_DAY);
  const year = String(shifted.getUTCFullYear()).padStart(4, '0');
  const month = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const day = String(shifted.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Sanitizes an ID string or creates a safe fallback identifier.
 * @param {unknown} id
 * @param {string} prefix
 * @returns {string}
 */
function normalizeId(id, prefix) {
  if (typeof id === 'string') {
    const cleaned = id.trim();
    if (/^[a-zA-Z0-9_-]{1,64}$/.test(cleaned)) {
      return cleaned;
    }
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Coerces a numeric form or JSON value cleanly, rejecting empty strings, booleans, Infinity, NaN.
 * @param {unknown} raw
 * @returns {number}
 */
function parseStrictNumber(raw) {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) ? raw : Number.NaN;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed === '') {
      return Number.NaN;
    }
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : Number.NaN;
  }
  return Number.NaN;
}

/**
 * Validates and normalizes a subject attendance record.
 * @param {unknown} input
 * @returns {{ valid: true, value: { id: string, name: string, attended: number, total: number, minPercent: number } } | { valid: false, errors: Record<string, string> }}
 */
export function validateSubjectInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      valid: false,
      errors: { form: 'Subject data must be a valid object.' },
    };
  }

  const errors = {};
  const rawName = typeof input.name === 'string' ? input.name.trim() : '';
  if (rawName.length === 0) {
    errors.name = 'Enter a subject name (for example, Data Structures).';
  } else if (rawName.length > 60) {
    errors.name = 'Subject name must be 60 characters or fewer.';
  }

  const total = parseStrictNumber(input.total);
  if (!Number.isInteger(total) || total < 0 || total > MAX_CLASSES) {
    errors.total = `Total classes must be a whole number from 0 to ${MAX_CLASSES}.`;
  }

  const attended = parseStrictNumber(input.attended);
  if (!Number.isInteger(attended) || attended < 0 || attended > MAX_CLASSES) {
    errors.attended = `Attended classes must be a whole number from 0 to ${MAX_CLASSES}.`;
  } else if (Number.isInteger(total) && total >= 0 && attended > total) {
    errors.attended = 'Attended classes cannot exceed total classes held.';
  }

  const rawMin = input.minPercent;
  const minPercent =
    rawMin === undefined || rawMin === null || (typeof rawMin === 'string' && rawMin.trim() === '')
      ? DEFAULT_MIN_ATTENDANCE
      : parseStrictNumber(rawMin);

  if (!Number.isFinite(minPercent) || minPercent < 1 || minPercent > 100) {
    errors.minPercent = 'Minimum attendance must be between 1% and 100%.';
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  const normalizedMin = Math.round(minPercent * 10) / 10;
  return {
    valid: true,
    value: {
      id: normalizeId(input.id, 'subj'),
      name: rawName,
      attended,
      total,
      minPercent: normalizedMin,
    },
  };
}

/**
 * Validates and normalizes a deadline task record.
 * @param {unknown} input
 * @returns {{ valid: true, value: { id: string, title: string, subject: string, dueDate: string, effortHours: number, completed: boolean } } | { valid: false, errors: Record<string, string> }}
 */
export function validateDeadlineInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return {
      valid: false,
      errors: { form: 'Deadline data must be a valid object.' },
    };
  }

  const errors = {};
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (title.length === 0) {
    errors.title = 'Enter a task title (for example, OS Lab Report).';
  } else if (title.length > 80) {
    errors.title = 'Task title must be 80 characters or fewer.';
  }

  const subject = typeof input.subject === 'string' ? input.subject.trim() : '';
  if (subject.length > 40) {
    errors.subject = 'Course tag must be 40 characters or fewer.';
  }

  const dueDate = typeof input.dueDate === 'string' ? input.dueDate.trim() : '';
  if (!isValidIsoDate(dueDate)) {
    errors.dueDate = 'Choose a valid calendar due date (YYYY-MM-DD).';
  }

  const effortHours = parseStrictNumber(input.effortHours);
  if (!Number.isFinite(effortHours) || effortHours <= 0 || effortHours > MAX_EFFORT_HOURS) {
    errors.effortHours = `Effort hours must be greater than 0 and at most ${MAX_EFFORT_HOURS}.`;
  }

  const completed = typeof input.completed === 'boolean' ? input.completed : false;

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    value: {
      id: normalizeId(input.id, 'task'),
      title,
      subject,
      dueDate,
      effortHours: Math.round(effortHours * 10) / 10,
      completed,
    },
  };
}

/**
 * Safely validates and recovers persisted localStorage state.
 * Rejects malformed values without throwing.
 * @param {unknown} rawInput
 * @returns {{ state: { version: 1, theme: 'light' | 'dark', subjects: Array<object>, deadlines: Array<object> }, recovered: boolean, warnings: string[] }}
 */
export function validateStoredState(rawInput) {
  const fallback = {
    version: 1,
    theme: 'light',
    subjects: [],
    deadlines: [],
  };
  const warnings = [];

  if (rawInput === null || rawInput === undefined || rawInput === '') {
    return { state: fallback, recovered: false, warnings };
  }

  let parsed = rawInput;
  if (typeof rawInput === 'string') {
    try {
      parsed = JSON.parse(rawInput);
    } catch {
      warnings.push('Saved data was unreadable and has been safely reset.');
      return { state: fallback, recovered: true, warnings };
    }
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    warnings.push('Saved data format was invalid and has been safely reset.');
    return { state: fallback, recovered: true, warnings };
  }

  const theme = parsed.theme === 'dark' ? 'dark' : 'light';
  if (parsed.theme !== undefined && parsed.theme !== 'light' && parsed.theme !== 'dark') {
    warnings.push('Invalid theme preference reset to light mode.');
  }

  const subjects = [];
  const seenSubjectIds = new Set();
  if (Array.isArray(parsed.subjects)) {
    for (const item of parsed.subjects.slice(0, MAX_SUBJECTS)) {
      const check = validateSubjectInput(item);
      if (check.valid && !seenSubjectIds.has(check.value.id)) {
        seenSubjectIds.add(check.value.id);
        subjects.push(check.value);
      } else {
        warnings.push('Skipped an invalid saved subject entry.');
      }
    }
  } else if (parsed.subjects !== undefined) {
    warnings.push('Saved subjects list was invalid and cleared.');
  }

  const deadlines = [];
  const seenDeadlineIds = new Set();
  if (Array.isArray(parsed.deadlines)) {
    for (const item of parsed.deadlines.slice(0, MAX_DEADLINES)) {
      const check = validateDeadlineInput(item);
      if (check.valid && !seenDeadlineIds.has(check.value.id)) {
        seenDeadlineIds.add(check.value.id);
        deadlines.push(check.value);
      } else {
        warnings.push('Skipped an invalid saved deadline entry.');
      }
    }
  } else if (parsed.deadlines !== undefined) {
    warnings.push('Saved deadlines list was invalid and cleared.');
  }

  return {
    state: {
      version: 1,
      theme,
      subjects,
      deadlines,
    },
    recovered: warnings.length > 0,
    warnings,
  };
}

/**
 * Pure attendance calculation for one subject.
 * Uses scaled integer math (x10 to support 0.1% minPercent increments) so
 * boundary comparisons are immune to IEEE-754 floating-point drift.
 * @param {object} subjectInput
 */
export function calculateAttendance(subjectInput) {
  const validation = validateSubjectInput(subjectInput);
  if (!validation.valid) {
    const firstMsg = Object.values(validation.errors)[0] || 'Invalid subject input.';
    throw new RangeError(firstMsg);
  }

  const { id, name, attended, total, minPercent } = validation.value;
  const minScaled = Math.round(minPercent * 10); // 75.0 -> 750, 100.0 -> 1000
  const maxScaled = 1000;

  if (total === 0) {
    return {
      id,
      name,
      attended,
      total,
      minPercent,
      currentPercent: 0,
      status: 'no-classes',
      statusLabel: 'No classes yet',
      canMiss: 0,
      classesNeeded: 0,
      recoverable: true,
      guidance: `No classes logged yet. Attend your first class to stay above ${minPercent}%.`,
    };
  }

  const exactPercent = (attended / total) * 100;
  const currentPercent = Math.round(exactPercent * 10) / 10;
  const meetsMinimum = attended * maxScaled >= minScaled * total;

  if (meetsMinimum) {
    let canMiss = Math.floor((attended * maxScaled) / minScaled - total);
    while (attended * maxScaled >= minScaled * (total + canMiss + 1)) {
      canMiss += 1;
    }
    while (canMiss > 0 && attended * maxScaled < minScaled * (total + canMiss)) {
      canMiss -= 1;
    }

    const status = canMiss === 0 ? 'borderline' : 'safe';
    const statusLabel = canMiss === 0 ? 'At threshold' : 'On track';
    const guidance =
      canMiss === 0
        ? `Right at ${minPercent}%. Missing the next class drops you below target.`
        : `You can miss ${canMiss} ${canMiss === 1 ? 'class' : 'classes'} and stay at or above ${minPercent}%.`;

    return {
      id,
      name,
      attended,
      total,
      minPercent,
      currentPercent,
      status,
      statusLabel,
      canMiss,
      classesNeeded: 0,
      recoverable: true,
      guidance,
    };
  }

  if (minScaled >= maxScaled) {
    return {
      id,
      name,
      attended,
      total,
      minPercent,
      currentPercent,
      status: 'at-risk',
      statusLabel: 'Unrecoverable',
      canMiss: 0,
      classesNeeded: null,
      recoverable: false,
      guidance: 'A 100% target cannot be mathematically recovered after an absence.',
    };
  }

  let classesNeeded = Math.ceil((minScaled * total - maxScaled * attended) / (maxScaled - minScaled));
  if (classesNeeded < 1) {
    classesNeeded = 1;
  }
  while (classesNeeded > 1 && maxScaled * (attended + classesNeeded - 1) >= minScaled * (total + classesNeeded - 1)) {
    classesNeeded -= 1;
  }
  while (maxScaled * (attended + classesNeeded) < minScaled * (total + classesNeeded)) {
    classesNeeded += 1;
  }

  return {
    id,
    name,
    attended,
    total,
    minPercent,
    currentPercent,
    status: 'at-risk',
    statusLabel: 'Below target',
    canMiss: 0,
    classesNeeded,
    recoverable: true,
    guidance: `Attend ${classesNeeded} consecutive ${classesNeeded === 1 ? 'class' : 'classes'} to reach ${minPercent}%.`,
  };
}

/**
 * Analyzes and sorts all subjects so highest-risk subjects appear first.
 * @param {Array<object>} subjects
 */
export function analyzeAllSubjects(subjects) {
  if (!Array.isArray(subjects)) {
    throw new TypeError('Subjects must be provided as an array.');
  }

  const statusOrder = {
    'at-risk': 0,
    borderline: 1,
    safe: 2,
    'no-classes': 3,
  };

  return subjects
    .map((subject) => calculateAttendance(subject))
    .sort((a, b) => {
      const rankDiff = statusOrder[a.status] - statusOrder[b.status];
      if (rankDiff !== 0) {
        return rankDiff;
      }
      if (a.status === 'at-risk') {
        const deficitA = a.minPercent - a.currentPercent;
        const deficitB = b.minPercent - b.currentPercent;
        if (deficitB !== deficitA) {
          return deficitB - deficitA;
        }
      }
      if (a.canMiss !== b.canMiss) {
        return a.canMiss - b.canMiss;
      }
      return a.name.localeCompare(b.name);
    });
}

/**
 * Ranks deadlines by urgency (overdue / days remaining) and effort hours.
 * @param {Array<object>} deadlines
 * @param {string} [todayDate]
 */
export function rankDeadlines(deadlines, todayDate = getLocalIsoDate()) {
  if (!Array.isArray(deadlines)) {
    throw new TypeError('Deadlines must be provided as an array.');
  }
  if (!isValidIsoDate(todayDate)) {
    throw new RangeError('Reference date must be a valid YYYY-MM-DD calendar date.');
  }

  const analyzed = deadlines.map((item) => {
    const check = validateDeadlineInput(item);
    if (!check.valid) {
      const firstMsg = Object.values(check.errors)[0] || 'Invalid deadline input.';
      throw new RangeError(firstMsg);
    }

    const task = check.value;
    const daysUntilDue = diffCalendarDays(todayDate, task.dueDate);
    const isOverdue = !task.completed && daysUntilDue < 0;
    const overdueDays = isOverdue ? Math.abs(daysUntilDue) : 0;

    let urgencyScore;
    if (daysUntilDue < 0) {
      urgencyScore = 100 + Math.min(30, Math.abs(daysUntilDue) * 5);
    } else if (daysUntilDue === 0) {
      urgencyScore = 90;
    } else {
      urgencyScore = Math.max(10, 85 - daysUntilDue * 8);
    }

    const effectiveDays = Math.max(0.5, daysUntilDue + 1);
    const hoursPerDay = task.effortHours / effectiveDays;
    const effortScore = Math.min(40, Math.round(task.effortHours * 2.5 + hoursPerDay * 4));
    const priorityScore = task.completed ? -1 : urgencyScore + effortScore;

    let urgencyLabel;
    if (task.completed) {
      urgencyLabel = 'Completed';
    } else if (isOverdue) {
      urgencyLabel = 'Overdue';
    } else if (daysUntilDue === 0) {
      urgencyLabel = 'Due today';
    } else if (daysUntilDue <= 2 || hoursPerDay >= 3) {
      urgencyLabel = 'Urgent';
    } else if (daysUntilDue <= 7) {
      urgencyLabel = 'Upcoming';
    } else {
      urgencyLabel = 'Planned';
    }

    let dueSummary;
    if (daysUntilDue < 0) {
      const lateDays = Math.abs(daysUntilDue);
      dueSummary = `Overdue by ${lateDays} ${lateDays === 1 ? 'day' : 'days'}`;
    } else if (daysUntilDue === 0) {
      dueSummary = 'Due today';
    } else if (daysUntilDue === 1) {
      dueSummary = 'Due tomorrow';
    } else {
      dueSummary = `Due in ${daysUntilDue} days`;
    }

    return {
      ...task,
      daysUntilDue,
      isOverdue,
      overdueDays,
      hoursPerDay: Math.round(hoursPerDay * 10) / 10,
      urgencyScore,
      effortScore,
      priorityScore,
      urgencyLabel,
      dueSummary,
    };
  });

  return analyzed.sort((a, b) => {
    if (a.completed !== b.completed) {
      return a.completed ? 1 : -1;
    }
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    if (a.dueDate !== b.dueDate) {
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (b.effortHours !== a.effortHours) {
      return b.effortHours - a.effortHours;
    }
    return a.title.localeCompare(b.title);
  });
}

/**
 * Combines attendance analysis and ranked deadlines into Today's Top 3 actions,
 * each with an explicit, data-backed reason.
 * @param {{ subjects: Array<object>, deadlines: Array<object>, todayDate?: string }} params
 */
export function buildTodaysPlan({ subjects = [], deadlines = [], todayDate = getLocalIsoDate() } = {}) {
  if (!Array.isArray(subjects) || !Array.isArray(deadlines)) {
    throw new TypeError('Both subjects and deadlines must be arrays.');
  }
  if (!isValidIsoDate(todayDate)) {
    throw new RangeError('Reference date must be a valid YYYY-MM-DD calendar date.');
  }

  const analyzedSubjects = analyzeAllSubjects(subjects);
  const rankedDeadlines = rankDeadlines(deadlines, todayDate);
  const activeDeadlines = rankedDeadlines.filter((d) => !d.completed);

  const candidates = [];

  for (const subj of analyzedSubjects) {
    if (subj.status === 'at-risk') {
      const deficit = Math.max(0, subj.minPercent - subj.currentPercent);
      const nextMissPercent = Math.round((subj.attended / (subj.total + 1)) * 1000) / 10;
      const recoveryBonus = subj.classesNeeded === null ? 25 : Math.min(18, subj.classesNeeded * 2);
      const score = Math.round(115 + Math.min(35, deficit * 1.5) + recoveryBonus);
      const reason =
        subj.classesNeeded === null
          ? `At ${subj.currentPercent}% against a ${subj.minPercent}% target. Adjust your target or review attendance policy.`
          : `You need ${subj.classesNeeded} consecutive ${subj.classesNeeded === 1 ? 'class' : 'classes'} to reach ${subj.minPercent}%. Missing the next drops you to ${nextMissPercent}%.`;

      candidates.push({
        id: `plan-att-${subj.id}`,
        sourceId: subj.id,
        type: 'attendance',
        title: `Attend ${subj.name}`,
        subjectLabel: subj.name,
        metricText: `${subj.currentPercent}% (${subj.attended}/${subj.total}) · Target ${subj.minPercent}%`,
        reason,
        urgencyTag: 'Critical',
        priorityScore: score,
      });
    } else if (subj.status === 'borderline') {
      const nextMissPercent = Math.round((subj.attended / (subj.total + 1)) * 1000) / 10;
      candidates.push({
        id: `plan-att-${subj.id}`,
        sourceId: subj.id,
        type: 'attendance',
        title: `Do not miss ${subj.name}`,
        subjectLabel: subj.name,
        metricText: `${subj.currentPercent}% (${subj.attended}/${subj.total}) · 0 skip buffer`,
        reason: `You have 0 buffer classes. One absence drops you to ${nextMissPercent}%, below your ${subj.minPercent}% minimum.`,
        urgencyTag: 'High',
        priorityScore: 90,
      });
    } else if (subj.status === 'safe' && subj.canMiss === 1) {
      candidates.push({
        id: `plan-att-${subj.id}`,
        sourceId: subj.id,
        type: 'attendance',
        title: `Protect buffer in ${subj.name}`,
        subjectLabel: subj.name,
        metricText: `${subj.currentPercent}% (${subj.attended}/${subj.total}) · 1 skip left`,
        reason: `Only 1 safe absence remains before dropping below ${subj.minPercent}%. Attending today preserves your safety margin.`,
        urgencyTag: 'Focus',
        priorityScore: 38,
      });
    }
  }

  for (const task of activeDeadlines) {
    let score;
    let urgencyTag;
    let reason;

    if (task.isOverdue) {
      score = Math.round(130 + Math.min(40, task.overdueDays * 8) + Math.min(20, task.effortHours * 2));
      urgencyTag = 'Critical';
      reason = `Overdue by ${task.overdueDays} ${task.overdueDays === 1 ? 'day' : 'days'} with ${task.effortHours}h of work — clearing this stops deadline spillover.`;
    } else if (task.daysUntilDue === 0) {
      score = Math.round(112 + Math.min(22, task.effortHours * 2.5));
      urgencyTag = 'Critical';
      reason = `Due today and requires ${task.effortHours}h of focused effort. Prioritize finishing before midnight.`;
    } else if (task.daysUntilDue <= 2) {
      score = Math.round(92 + Math.min(22, task.effortHours * 2) + (2 - task.daysUntilDue) * 6);
      urgencyTag = 'High';
      reason = `${task.dueSummary} with ${task.effortHours}h needed (${task.hoursPerDay}h/day pace). Starting today avoids a last-minute crunch.`;
    } else if (task.daysUntilDue <= 5 && task.effortHours >= 4) {
      score = Math.round(72 + Math.min(20, task.effortHours * 1.5));
      urgencyTag = 'High';
      reason = `Heavy ${task.effortHours}h workload ${task.dueSummary.toLowerCase()}. Break off a first block today to stay ahead.`;
    } else {
      score = Math.round(Math.max(25, 65 - task.daysUntilDue * 4 + Math.min(15, task.effortHours * 1.5)));
      urgencyTag = 'Focus';
      reason = `${task.dueSummary} (${task.effortHours}h estimated). Making early progress keeps your week balanced.`;
    }

    candidates.push({
      id: `plan-task-${task.id}`,
      sourceId: task.id,
      type: 'deadline',
      title: `Work on ${task.title}`,
      subjectLabel: task.subject || 'Coursework',
      metricText: `${task.dueSummary} · ${task.effortHours}h effort${task.subject ? ` · ${task.subject}` : ''}`,
      reason,
      urgencyTag,
      priorityScore: score,
    });
  }

  candidates.sort((a, b) => {
    if (b.priorityScore !== a.priorityScore) {
      return b.priorityScore - a.priorityScore;
    }
    if (a.type !== b.type) {
      return a.type === 'attendance' ? -1 : 1;
    }
    return a.title.localeCompare(b.title);
  });

  const actions = candidates.slice(0, 3);
  const atRiskCount = analyzedSubjects.filter((s) => s.status === 'at-risk').length;
  const borderlineCount = analyzedSubjects.filter((s) => s.status === 'borderline').length;
  const overdueCount = activeDeadlines.filter((d) => d.isOverdue).length;
  const pendingEffortHours =
    Math.round(activeDeadlines.reduce((sum, d) => sum + d.effortHours, 0) * 10) / 10;

  return {
    actions,
    analyzedSubjects,
    rankedDeadlines,
    summary: {
      totalSubjects: analyzedSubjects.length,
      atRiskCount,
      borderlineCount,
      overdueCount,
      pendingDeadlinesCount: activeDeadlines.length,
      pendingEffortHours,
      actionCount: actions.length,
    },
  };
}

/**
 * Generates realistic campus sample data anchored to todayDate so demos always
 * showcase overdue, due-soon, recovery, borderline, and safe states.
 * @param {string} [todayDate]
 */
export function getSampleDataset(todayDate = getLocalIsoDate()) {
  if (!isValidIsoDate(todayDate)) {
    throw new RangeError('Reference date must be a valid YYYY-MM-DD calendar date.');
  }

  return {
    subjects: [
      {
        id: 'sample-ds',
        name: 'Data Structures & Algorithms',
        attended: 14,
        total: 22,
        minPercent: 75,
      },
      {
        id: 'sample-os',
        name: 'Operating Systems',
        attended: 15,
        total: 20,
        minPercent: 75,
      },
      {
        id: 'sample-db',
        name: 'Database Systems',
        attended: 19,
        total: 22,
        minPercent: 75,
      },
      {
        id: 'sample-eth',
        name: 'Engineering Ethics',
        attended: 17,
        total: 20,
        minPercent: 80,
      },
    ],
    deadlines: [
      {
        id: 'sample-lab1',
        title: 'Submit Kernel Scheduler Lab',
        subject: 'Operating Systems',
        dueDate: addCalendarDays(todayDate, -1),
        effortHours: 2.5,
        completed: false,
      },
      {
        id: 'sample-proj',
        title: 'Graph Traversal Problem Set',
        subject: 'Data Structures',
        dueDate: addCalendarDays(todayDate, 1),
        effortHours: 4,
        completed: false,
      },
      {
        id: 'sample-erd',
        title: 'Normalize Campus Schema ERD',
        subject: 'Database Systems',
        dueDate: addCalendarDays(todayDate, 4),
        effortHours: 5,
        completed: false,
      },
      {
        id: 'sample-essay',
        title: 'Draft Privacy Case Brief',
        subject: 'Engineering Ethics',
        dueDate: addCalendarDays(todayDate, 8),
        effortHours: 2,
        completed: false,
      },
    ],
  };
}
