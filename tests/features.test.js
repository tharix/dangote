const test = require('node:test');
const assert = require('node:assert/strict');
const {
  parseLoadScheduleCsv, scoreAssessment, selectReviewQueue,
  encodeProjectBundle, decodeProjectBundle
} = require('../core.js');

test('parses a headed load schedule CSV', () => {
  const result = parseLoadScheduleCsv('Circuit,Load (kW),Qty,Power factor,Diversity,Phase\nLighting,1.2,2,0.95,0.8,Phase B\nMotor,4,1,0.82,0.7,C\n');
  assert.deepEqual(result.errors, []);
  assert.equal(result.rows.length, 2);
  assert.deepEqual(result.rows[0], { name: 'Lighting', load: 1.2, quantity: 2, pf: 0.95, diversity: 0.8, phase: 'phase-b' });
  assert.equal(result.rows[1].phase, 'phase-c');
});

test('parses semicolon CSV without a header and defaults missing factors', () => {
  const result = parseLoadScheduleCsv('Sockets;3;1;;;A\nPump;2.5;2;;;');
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].pf, 0.9);
  assert.equal(result.rows[0].diversity, 0.8);
  assert.equal(result.rows[1].quantity, 2);
});

test('reports rows with an invalid load instead of importing them', () => {
  const result = parseLoadScheduleCsv('Circuit,Load (kW)\nBroken,abc\nOK,1.5\n');
  assert.equal(result.rows.length, 1);
  assert.equal(result.rows[0].name, 'OK');
  assert.equal(result.errors.length, 1);
});

test('handles quoted fields and empty input', () => {
  const result = parseLoadScheduleCsv('Circuit,Load (kW),Qty\n"Lab, phase 1",2,1\n');
  assert.equal(result.rows[0].name, 'Lab, phase 1');
  assert.deepEqual(parseLoadScheduleCsv('  '), { rows: [], errors: ['The CSV file is empty.'] });
});

test('caps imports at 200 rows', () => {
  const lines = ['Circuit,Load (kW)'];
  for (let index = 0; index < 205; index++) lines.push(`C${index},1`);
  const result = parseLoadScheduleCsv(lines.join('\n'));
  assert.equal(result.rows.length, 200);
  assert.match(result.errors[0], /200/);
});

test('scores assessment answers including unanswered questions', () => {
  const questions = [{ answer: 1 }, { answer: 0 }, { answer: 2 }];
  const result = scoreAssessment(questions, [1, null, 1]);
  assert.equal(result.correct, 1);
  assert.equal(result.total, 3);
  assert.equal(result.percent, 33);
  assert.deepEqual(result.perQuestion, [true, false, false]);
  assert.equal(scoreAssessment([], []).percent, 0);
});

test('selects due review items: new first, then stale completions', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  const day = 86400000;
  const iso = ms => new Date(now - ms).toISOString();
  const items = [
    { key: 'a', title: 'Fresh', completed: true, attempts: 1, completedAt: iso(1 * day), reviewedAt: '' },
    { key: 'b', title: 'Stale', completed: true, attempts: 1, completedAt: iso(9 * day), reviewedAt: '' },
    { key: 'c', title: 'Reviewed', completed: true, attempts: 1, completedAt: iso(30 * day), reviewedAt: iso(1 * day) },
    { key: 'd', title: 'Started', completed: false, attempts: 2, completedAt: iso(20 * day), reviewedAt: '' },
    { key: 'e', title: 'New', completed: false, attempts: 0, completedAt: '', reviewedAt: '' },
    { key: 'f', title: 'Boundary', completed: true, attempts: 1, completedAt: iso(7 * day), reviewedAt: '' }
  ];
  const due = selectReviewQueue(items, now);
  assert.deepEqual(due.map(item => item.key), ['e', 'd', 'b', 'f']);
  assert.equal(due[0].reason, 'Not started');
  assert.equal(due[1].reason, 'In progress');
  assert.equal(due[2].reason, 'Due for review');
  assert.equal(due[2].ageDays, 9);
});

test('round-trips a project bundle through URL-safe encoding', () => {
  const project = { name: 'Lab project Ω', rows: [{ description: 'Cable', category: 'Cabling', quantity: 2, unit: 'Roll', price: 1500 }], circuit: { version: 2, components: [], connections: [] } };
  const encoded = encodeProjectBundle(project);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  assert.deepEqual(decodeProjectBundle(encoded), project);
});

test('rejects malformed project bundles', () => {
  assert.throws(() => decodeProjectBundle(''));
  assert.throws(() => decodeProjectBundle(encodeProjectBundle({ name: 'x' })));
  assert.throws(() => decodeProjectBundle('!!!not-base64-json!!!'));
});

// ---- Completion certificates ----

class FakeStorage {
  constructor() { this.store = new Map(); }
  getItem(key) { return this.store.has(key) ? this.store.get(key) : null; }
  setItem(key, value) { this.store.set(key, String(value)); }
  removeItem(key) { this.store.delete(key); }
}

const fakeStorage = new FakeStorage();
globalThis.localStorage = fakeStorage;
globalThis.moduleRenderers = {};
globalThis.t = key => key;
globalThis.escapeHtml = s => s;
globalThis.showToast = () => {};

globalThis.getLessonProgress = () => ({});
globalThis.guidedLessons = [];
globalThis.getFaultDrillProgress = () => ({});
globalThis.faultDrills = [];
globalThis.getPlcChallengeProgress = () => ({});
globalThis.plcChallenges = [];
globalThis.getPlcTroubleshootingProgress = () => ({});
globalThis.plcTroubleshootingCases = [];
globalThis.getTroubleshootingProgress = () => ({});
globalThis.troubleshootingScenarios = [];
globalThis.getStationDiagnosticsProgress = () => ({});
globalThis.stationDiagnosticScenarios = [];
globalThis.getElectronicsDiagnosticsProgress = () => ({});
globalThis.electronicsDiagnosticScenarios = [];
globalThis.getAssessmentHistory = () => [];
globalThis.getProfile = () => ({ name: 'Engr. Ahmed', studentId: 'S123' });

require('../js/56-certificates.js');
const { certificateGrade, collectCertificateMilestones, issueCertificate, getCertificates } = globalThis.DangoteAcademyCertificates;

test('certificateGrade maps scores to grades', () => {
  assert.equal(certificateGrade(95), 'cer.distinction');
  assert.equal(certificateGrade(90), 'cer.distinction');
  assert.equal(certificateGrade(85), 'cer.merit');
  assert.equal(certificateGrade(80), 'cer.merit');
  assert.equal(certificateGrade(70), 'cer.pass');
  assert.equal(certificateGrade(60), 'cer.pass');
  assert.equal(certificateGrade(50), null);
  assert.equal(certificateGrade(undefined), null);
});

test('collectCertificateMilestones returns only completed milestones', () => {
  globalThis.getLessonProgress = () => ({ 'lesson-1': { completed: true, completedAt: '2026-12-01T10:00:00Z' } });
  globalThis.guidedLessons = [{ id: 'lesson-1', title: 'Cable sizing' }, { id: 'lesson-2', title: 'Protection' }];
  globalThis.getFaultDrillProgress = () => ({ 'drill-1': { completed: true, completedAt: '2026-12-02T10:00:00Z' } });
  globalThis.faultDrills = [{ id: 'drill-1', title: 'Open lamp' }];
  globalThis.getPlcChallengeProgress = () => ({});
  globalThis.plcChallenges = [];
  globalThis.getPlcTroubleshootingProgress = () => ({});
  globalThis.plcTroubleshootingCases = [];
  globalThis.getTroubleshootingProgress = () => ({});
  globalThis.troubleshootingScenarios = [];
  globalThis.getStationDiagnosticsProgress = () => ({});
  globalThis.stationDiagnosticScenarios = [];
  globalThis.getElectronicsDiagnosticsProgress = () => ({});
  globalThis.electronicsDiagnosticScenarios = [];
  globalThis.getAssessmentHistory = () => [
    { at: '2026-12-03T10:00:00Z', percent: 90 },
    { at: '2026-12-04T10:00:00Z', percent: 50 }
  ];

  const milestones = collectCertificateMilestones();
  assert.equal(milestones.length, 3);
  assert.deepEqual(milestones.map(m => m.id), ['assessment:0', 'drill:drill-1', 'lesson:lesson-1']);
  assert.deepEqual(milestones[0], { id: 'assessment:0', title: 'Knowledge assessment', type: 'Assessment', score: 90, date: '2026-12-03T10:00:00Z', issued: true });
  assert.equal(milestones[2].type, 'Lesson');
  assert.equal(milestones[2].issued, true);
});

test('issueCertificate and getCertificates round trip', () => {
  globalThis.getAssessmentHistory = () => [{ at: '2026-12-05T10:00:00Z', percent: 95 }];
  const milestones = collectCertificateMilestones();
  fakeStorage.store.delete('dangote-academy-certificates');
  const certificate = issueCertificate(milestones[0]);
  const stored = getCertificates();
  assert.equal(stored.length, 1);
  assert.deepEqual(stored[0].milestoneId, 'assessment:0');
  assert.equal(stored[0].title, 'Knowledge assessment');
  assert.equal(stored[0].studentName, 'Engr. Ahmed');
  assert.equal(stored[0].studentId, 'S123');
  assert.equal(stored[0].grade, 'cer.distinction');
  assert.deepEqual(stored[0], certificate);
  assert.deepEqual(issueCertificate(milestones[0]), stored[0]); // re-issue returns existing
});

