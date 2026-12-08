import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_MIN_ATTENDANCE,
  addCalendarDays,
  analyzeAllSubjects,
  buildTodaysPlan,
  calculateAttendance,
  diffCalendarDays,
  getSampleDataset,
  isValidIsoDate,
  rankDeadlines,
  validateDeadlineInput,
  validateStoredState,
  validateSubjectInput,
} from './logic.js';

describe('Date utilities', () => {
  it('validates real calendar dates and rejects impossible ones', () => {
    assert.equal(isValidIsoDate('2026-12-08'), true);
    assert.equal(isValidIsoDate('2024-02-29'), true);
    assert.equal(isValidIsoDate('2026-02-29'), false);
    assert.equal(isValidIsoDate('2026-04-31'), false);
    assert.equal(isValidIsoDate('12/08/2026'), false);
    assert.equal(isValidIsoDate(''), false);
  });

  it('computes signed calendar day differences and offsets accurately', () => {
    assert.equal(diffCalendarDays('2026-12-08', '2026-12-08'), 0);
    assert.equal(diffCalendarDays('2026-12-08', '2026-12-10'), 2);
    assert.equal(diffCalendarDays('2026-12-08', '2026-12-06'), -2);
    assert.equal(addCalendarDays('2026-12-30', 3), '2027-01-02');
    assert.throws(() => diffCalendarDays('bad-date', '2026-12-08'), RangeError);
  });
});

describe('Input validation', () => {
  it('defaults minPercent to 75 when omitted or empty', () => {
    const res = validateSubjectInput({ name: 'Algorithms', attended: '15', total: '20', minPercent: '' });
    assert.equal(res.valid, true);
    assert.equal(res.value.minPercent, DEFAULT_MIN_ATTENDANCE);
    assert.equal(res.value.attended, 15);
    assert.equal(res.value.total, 20);
  });

  it('rejects invalid subject inputs with clear field errors', () => {
    const emptyName = validateSubjectInput({ name: '   ', attended: 5, total: 10 });
    assert.equal(emptyName.valid, false);
    assert.ok(emptyName.errors.name);

    const overAttended = validateSubjectInput({ name: 'Physics', attended: 12, total: 10 });
    assert.equal(overAttended.valid, false);
    assert.match(overAttended.errors.attended, /cannot exceed/i);

    const fractionalClasses = validateSubjectInput({ name: 'Physics', attended: 5.5, total: 10 });
    assert.equal(fractionalClasses.valid, false);
    assert.ok(fractionalClasses.errors.attended);

    const badMin = validateSubjectInput({ name: 'Physics', attended: 5, total: 10, minPercent: 105 });
    assert.equal(badMin.valid, false);
    assert.ok(badMin.errors.minPercent);

    const nonObject = validateSubjectInput(null);
    assert.equal(nonObject.valid, false);
    assert.ok(nonObject.errors.form);
  });

  it('rejects invalid deadline inputs with clear field errors', () => {
    const badDate = validateDeadlineInput({
      title: 'Lab 2',
      dueDate: '2026-02-30',
      effortHours: 2,
    });
    assert.equal(badDate.valid, false);
    assert.ok(badDate.errors.dueDate);

    const zeroEffort = validateDeadlineInput({
      title: 'Lab 2',
      dueDate: '2026-12-10',
      effortHours: 0,
    });
    assert.equal(zeroEffort.valid, false);
    assert.ok(zeroEffort.errors.effortHours);

    const missingTitle = validateDeadlineInput({
      title: '',
      dueDate: '2026-12-10',
      effortHours: 3,
    });
    assert.equal(missingTitle.valid, false);
    assert.ok(missingTitle.errors.title);
  });
});

describe('calculateAttendance', () => {
  it('computes safe buffer classes when above minimum', () => {
    const result = calculateAttendance({
      id: 'db',
      name: 'Database Systems',
      attended: 18,
      total: 20,
      minPercent: 75,
    });
    assert.equal(result.currentPercent, 90);
    assert.equal(result.status, 'safe');
    assert.equal(result.canMiss, 4);
    assert.equal(result.classesNeeded, 0);
  });

  it('handles exact threshold (0 classes can be missed)', () => {
    const result = calculateAttendance({
      id: 'os',
      name: 'Operating Systems',
      attended: 15,
      total: 20,
      minPercent: 75,
    });
    assert.equal(result.currentPercent, 75);
    assert.equal(result.status, 'borderline');
    assert.equal(result.canMiss, 0);
    assert.equal(result.classesNeeded, 0);
  });

  it('computes exact consecutive classes needed to recover', () => {
    const result = calculateAttendance({
      id: 'ds',
      name: 'Data Structures',
      attended: 12,
      total: 20,
      minPercent: 75,
    });
    assert.equal(result.currentPercent, 60);
    assert.equal(result.status, 'at-risk');
    assert.equal(result.canMiss, 0);
    assert.equal(result.classesNeeded, 12);
    assert.equal(result.recoverable, true);
  });

  it('handles zero total classes edge case', () => {
    const result = calculateAttendance({
      id: 'new',
      name: 'Linear Algebra',
      attended: 0,
      total: 0,
      minPercent: 75,
    });
    assert.equal(result.status, 'no-classes');
    assert.equal(result.currentPercent, 0);
    assert.equal(result.canMiss, 0);
    assert.equal(result.classesNeeded, 0);
  });

  it('flags 100% target as unrecoverable after an absence', () => {
    const result = calculateAttendance({
      id: 'strict',
      name: 'Clinical Lab',
      attended: 9,
      total: 10,
      minPercent: 100,
    });
    assert.equal(result.status, 'at-risk');
    assert.equal(result.recoverable, false);
    assert.equal(result.classesNeeded, null);
  });

  it('avoids floating-point drift on repeating decimals', () => {
    const result = calculateAttendance({
      id: 'fp',
      name: 'Discrete Math',
      attended: 3,
      total: 4,
      minPercent: 75,
    });
    assert.equal(result.status, 'borderline');
    assert.equal(result.canMiss, 0);
    assert.equal(result.classesNeeded, 0);
  });

  it('throws RangeError on invalid input', () => {
    assert.throws(
      () => calculateAttendance({ name: 'Bad', attended: 10, total: 5, minPercent: 75 }),
      RangeError
    );
  });
});

describe('rankDeadlines', () => {
  const today = '2026-12-08';

  it('flags overdue tasks first and ranks by urgency and effort', () => {
    const ranked = rankDeadlines(
      [
        { id: 't1', title: 'Reading Reflection', dueDate: '2026-12-12', effortHours: 1, completed: false },
        { id: 't2', title: 'Compiler Pass', dueDate: '2026-12-07', effortHours: 3, completed: false },
        { id: 't3', title: 'Capstone Draft', dueDate: '2026-12-09', effortHours: 6, completed: false },
        { id: 't4', title: 'Light Quiz', dueDate: '2026-12-09', effortHours: 0.5, completed: false },
        { id: 't5', title: 'Finished Lab', dueDate: '2026-12-06', effortHours: 2, completed: true },
      ],
      today
    );

    assert.equal(ranked[0].id, 't2');
    assert.equal(ranked[0].isOverdue, true);
    assert.equal(ranked[0].urgencyLabel, 'Overdue');
    assert.equal(ranked[1].id, 't3');
    assert.equal(ranked[2].id, 't4');
    assert.equal(ranked[4].id, 't5');
    assert.equal(ranked[4].isOverdue, false);
    assert.equal(ranked[4].urgencyLabel, 'Completed');
  });

  it('throws on invalid reference date or non-array input', () => {
    assert.throws(() => rankDeadlines('not-array', today), TypeError);
    assert.throws(() => rankDeadlines([], '2026-99-99'), RangeError);
  });
});

describe('buildTodaysPlan', () => {
  const today = '2026-12-08';

  it('combines attendance recovery and deadlines into top 3 actions with reasons', () => {
    const sample = getSampleDataset(today);
    const plan = buildTodaysPlan({
      subjects: sample.subjects,
      deadlines: sample.deadlines,
      todayDate: today,
    });

    assert.equal(plan.actions.length, 3);
    assert.ok(plan.actions.every((a) => typeof a.reason === 'string' && a.reason.length > 15));
    assert.equal(plan.summary.atRiskCount, 1);
    assert.equal(plan.summary.borderlineCount, 1);
    assert.equal(plan.summary.overdueCount, 1);

    const types = new Set(plan.actions.map((a) => a.type));
    assert.equal(types.has('attendance'), true);
    assert.equal(types.has('deadline'), true);
  });

  it('returns empty actions cleanly when no subjects or deadlines exist', () => {
    const plan = buildTodaysPlan({ subjects: [], deadlines: [], todayDate: today });
    assert.equal(plan.actions.length, 0);
    assert.equal(plan.summary.actionCount, 0);
    assert.equal(plan.summary.pendingEffortHours, 0);
  });

  it('excludes completed deadlines from Today’s Plan', () => {
    const plan = buildTodaysPlan({
      subjects: [],
      deadlines: [
        { id: 'done', title: 'Done Task', dueDate: '2026-12-07', effortHours: 5, completed: true },
      ],
      todayDate: today,
    });
    assert.equal(plan.actions.length, 0);
  });

  it('analyzeAllSubjects orders at-risk before borderline and safe', () => {
    const sorted = analyzeAllSubjects([
      { id: 's1', name: 'Safe', attended: 19, total: 20, minPercent: 75 },
      { id: 's2', name: 'Risk', attended: 10, total: 20, minPercent: 75 },
      { id: 's3', name: 'Edge', attended: 15, total: 20, minPercent: 75 },
    ]);
    assert.deepEqual(
      sorted.map((s) => s.id),
      ['s2', 's3', 's1']
    );
  });
});

describe('validateStoredState', () => {
  it('recovers cleanly from corrupted JSON without throwing', () => {
    const res = validateStoredState('{broken json');
    assert.equal(res.recovered, true);
    assert.deepEqual(res.state, {
      version: 1,
      theme: 'light',
      subjects: [],
      deadlines: [],
    });
    assert.ok(res.warnings.length > 0);
  });

  it('filters malformed records while keeping valid ones', () => {
    const payload = JSON.stringify({
      theme: 'dark',
      subjects: [
        { id: 'ok1', name: 'Math', attended: 8, total: 10, minPercent: 75 },
        { id: 'bad1', name: 'Broken', attended: 15, total: 10, minPercent: 75 },
      ],
      deadlines: [
        { id: 'd1', title: 'HW 1', dueDate: '2026-12-10', effortHours: 2, completed: false },
        { id: 'd2', title: '', dueDate: 'bad', effortHours: -1 },
      ],
    });
    const res = validateStoredState(payload);
    assert.equal(res.recovered, true);
    assert.equal(res.state.theme, 'dark');
    assert.equal(res.state.subjects.length, 1);
    assert.equal(res.state.deadlines.length, 1);
  });
});
