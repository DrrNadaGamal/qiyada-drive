import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../public/logic.js';

const NOW = Date.UTC(2026, 10, 26, 12); // noon UTC, Nov 26 2026
const fresh = () => L.seed(NOW);
const u = (s, role) => s.users.find((x) => x.role === role);
const run = (s, role, op) => L.applyOp(s, op, { user: u(s, role), now: NOW });
const viewFor = (s, role) => L.view(s, u(s, role), NOW);
const k = () => 'testkey' + Math.random().toString(36).slice(2, 8);

test('seed is internally consistent', () => {
  const s = fresh();
  assert.equal(s.students.length, 10);
  assert.equal(s.enrollments.length, 24);
  for (const e of s.enrollments) {
    assert.ok(s.students.some((c) => c.id === e.studentId), e.id + ' student');
    assert.ok(s.packages.some((p) => p.id === e.packageId), e.id + ' package');
    assert.ok(e.quote > 0, e.id + ' quote');
  }
  for (const e of s.enrollments) {
    const paid = s.payments.filter((p) => p.enrollmentId === e.id).reduce((a, p) => a + p.amount, 0);
    assert.ok(paid <= e.quote, e.id + ' overpaid');
  }
  const v = viewFor(s, 'manager');
  assert.ok(v.reports.byMonth.every((m) => m.enrollments + m.booked + m.collected > 0), 'empty month');
  assert.equal(v.reports.byMonth.length, 12);
  const kinds = new Set(v.insights.map((i) => i.kind));
  for (const kk of ['registered_stale', 'training_stale', 'test_pending', 'passed_unpaid', 'passed_stale', 'license_expiring', 'refund_owed']) assert.ok(kinds.has(kk), kk);
});

test('idempotency key replays as duplicate', () => {
  const s = fresh();
  const op = { type: 'enroll', key: k(), studentId: 'st1', packageId: 'pk1' };
  const a = run(s, 'reception', op);
  const n = s.enrollments.length;
  const b = run(s, 'reception', op);
  assert.equal(s.enrollments.length, n);
  assert.equal(b.duplicate, true);
  assert.ok(a.enrollmentId);
  assert.throws(() => run(s, 'reception', { type: 'enroll', key: 'abc', studentId: 'st1', packageId: 'pk1' }), /Bad request/);
});

test('full lifecycle: enroll, training, test, license', () => {
  const s = fresh();
  const r = run(s, 'reception', { type: 'enroll', key: k(), studentId: 'st1', packageId: 'pk4' });
  const eid = r.enrollmentId;
  const en = () => s.enrollments.find((e) => e.id === eid);
  assert.equal(en().code, 'QY-0025');
  assert.equal(en().status, 'registered');
  // instructor cannot enroll, reception cannot log lessons
  assert.throws(() => run(s, 'instructor', { type: 'enroll', key: k(), studentId: 'st1', packageId: 'pk1' }), /Not allowed/);
  assert.throws(() => run(s, 'reception', { type: 'logLesson', key: k(), enrollmentId: eid, kind: 'practical', carId: 'car3' }), /Not allowed/);
  // refresher package has no theory: start goes straight to practical
  run(s, 'reception', { type: 'startTraining', enrollmentId: eid });
  assert.equal(en().status, 'practical');
  // theory lesson does not match the stage; wrong-transmission car refused
  assert.throws(() => run(s, 'instructor', { type: 'logLesson', key: k(), enrollmentId: eid, kind: 'theory' }), /does not match/);
  assert.throws(() => run(s, 'instructor', { type: 'logLesson', key: k(), enrollmentId: eid, kind: 'practical', carId: 'car1' }), /transmission/);
  assert.throws(() => run(s, 'instructor', { type: 'logLesson', key: k(), enrollmentId: eid, kind: 'practical', carId: 'car3', date: '2027-01-01' }), /future/);
  for (let i = 0; i < 4; i++) run(s, 'instructor', { type: 'logLesson', key: k(), enrollmentId: eid, kind: 'practical', carId: 'car3' });
  assert.equal(en().lessons.length, 4);
  // cannot schedule before lessons complete; examiner cannot schedule
  const r2 = run(s, 'reception', { type: 'enroll', key: k(), studentId: 'st2', packageId: 'pk3' });
  run(s, 'reception', { type: 'startTraining', enrollmentId: r2.enrollmentId });
  assert.throws(() => run(s, 'reception', { type: 'scheduleTest', enrollmentId: r2.enrollmentId, date: '2026-11-30' }), /not complete/);
  assert.throws(() => run(s, 'examiner', { type: 'scheduleTest', enrollmentId: eid, date: '2026-11-30' }), /Not allowed/);
  assert.throws(() => run(s, 'reception', { type: 'scheduleTest', enrollmentId: eid, date: '2026-11-20' }), /past/);
  run(s, 'reception', { type: 'scheduleTest', enrollmentId: eid, date: '2026-11-30' });
  assert.equal(en().status, 'test_ready');
  assert.equal(en().testDate, '2026-11-30');
  // instructor cannot record a result; fail returns to practical
  assert.throws(() => run(s, 'instructor', { type: 'recordTest', enrollmentId: eid, pass: true }), /Not allowed/);
  run(s, 'examiner', { type: 'recordTest', enrollmentId: eid, pass: false, note: 'Parking' });
  assert.equal(en().status, 'practical');
  assert.equal(en().testAttempts, 1);
  assert.equal(en().testDate, null);
  // driving lessons already complete: reschedule and pass
  run(s, 'reception', { type: 'scheduleTest', enrollmentId: eid, date: '2026-12-05' });
  run(s, 'examiner', { type: 'recordTest', enrollmentId: eid, pass: true });
  assert.equal(en().status, 'passed');
  // license blocked while balance open
  assert.throws(() => run(s, 'reception', { type: 'issueLicense', enrollmentId: eid }), /balance/);
  run(s, 'finance', { type: 'addPayment', key: k(), enrollmentId: eid, amount: 2200, method: 'card' });
  run(s, 'reception', { type: 'issueLicense', enrollmentId: eid });
  assert.equal(en().status, 'licensed');
  assert.ok(en().licensedAt && en().licenseExpiry);
});

test('payment rules: overpay, future date, roles, inactive enrollments', () => {
  const s = fresh();
  assert.throws(() => run(s, 'finance', { type: 'addPayment', key: k(), enrollmentId: 'e19', amount: 99999, method: 'card' }), /more than the balance/);
  assert.throws(() => run(s, 'finance', { type: 'addPayment', key: k(), enrollmentId: 'e19', amount: 10, method: 'card', date: '2027-01-01' }), /future/);
  assert.throws(() => run(s, 'instructor', { type: 'addPayment', key: k(), enrollmentId: 'e19', amount: 10, method: 'cash' }), /Not allowed/);
  assert.throws(() => run(s, 'examiner', { type: 'addPayment', key: k(), enrollmentId: 'e19', amount: 10, method: 'cash' }), /Not allowed/);
  assert.throws(() => run(s, 'finance', { type: 'addPayment', key: k(), enrollmentId: 'e24', amount: 10, method: 'card' }), /no longer active/);
  const r = run(s, 'reception', { type: 'addPayment', key: k(), enrollmentId: 'e17', amount: 100, method: 'transfer' });
  assert.ok(r.paymentId);
  assert.ok(typeof r.balance === 'number');
});

test('cancel flags a refund; licensed enrollments cannot cancel', () => {
  const s = fresh();
  assert.throws(() => run(s, 'reception', { type: 'cancelEnrollment', enrollmentId: 'e18' }), /Not allowed/);
  run(s, 'manager', { type: 'cancelEnrollment', enrollmentId: 'e18' });
  assert.equal(s.enrollments.find((e) => e.id === 'e18').status, 'cancelled');
  assert.throws(() => run(s, 'manager', { type: 'cancelEnrollment', enrollmentId: 'e18' }), /already cancelled/);
  assert.throws(() => run(s, 'manager', { type: 'cancelEnrollment', enrollmentId: 'eh0' }), /licensed/);
  const ri = viewFor(s, 'manager').insights.find((i) => i.kind === 'refund_owed' && i.enrollmentId === 'e24');
  assert.equal(ri.amount, 1650);
});

test('stage discipline: no skipping through the pipeline', () => {
  const s = fresh();
  const r = run(s, 'reception', { type: 'enroll', key: k(), studentId: 'st3', packageId: 'pk1' });
  const eid = r.enrollmentId;
  assert.throws(() => run(s, 'instructor', { type: 'logLesson', key: k(), enrollmentId: eid, kind: 'theory' }), /does not match/);
  assert.throws(() => run(s, 'reception', { type: 'scheduleTest', enrollmentId: eid, date: '2026-12-01' }), /practical/);
  assert.throws(() => run(s, 'examiner', { type: 'recordTest', enrollmentId: eid, pass: true }), /scheduled/);
  assert.throws(() => run(s, 'reception', { type: 'issueLicense', enrollmentId: eid }), /passed/);
  assert.throws(() => run(s, 'instructor', { type: 'finishTheory', enrollmentId: eid }), /theory/);
});

test('views: instructor sees fees not payments, examiner sees no money, audit manager-only', () => {
  const s = fresh();
  const iv = viewFor(s, 'instructor');
  assert.ok(iv.enrollments.length > 0);
  for (const e of iv.enrollments) { assert.ok(e.paid === 0 && e.balance === 0, 'instructor paid/balance zeroed'); }
  assert.ok(iv.enrollments.some((e) => e.quote > 0), 'instructor sees fees');
  assert.equal(iv.payments.length, 0);
  assert.ok(iv.reports.byMonth.every((m) => m.booked === 0 && m.collected === 0));
  assert.ok(!iv.insights.some((i) => i.kind === 'passed_unpaid' || i.kind === 'refund_owed'));
  const xv = viewFor(s, 'examiner');
  assert.ok(xv.enrollments.length > 0);
  for (const e of xv.enrollments) { assert.ok(!('quote' in e) && e.paid === 0, 'examiner money'); assert.ok(['test_ready', 'passed', 'practical'].includes(e.status), 'examiner scope'); }
  assert.equal(xv.students.length, 0);
  assert.equal(xv.payments.length, 0);
  assert.equal(xv.reports.byMonth.length, 0);
  assert.ok(xv.insights.every((i) => i.kind === 'test_pending'));
  for (const c of viewFor(s, 'instructor').students) assert.ok(!('booked' in c) && !('paid' in c), 'instructor student money');
  const mv = viewFor(s, 'manager');
  assert.ok(mv.audit.length > 0);
  assert.equal(viewFor(s, 'finance').audit.length, 0);
  assert.ok(viewFor(s, 'reception').payments.length > 0);
});

test('students are editable within roles', () => {
  const s = fresh();
  const c = run(s, 'reception', { type: 'addStudent', key: k(), name: 'New Student', phone: '01000000000' });
  assert.ok(c.studentId);
  run(s, 'manager', { type: 'updateStudent', studentId: c.studentId, name: 'New Student', phone: '01111111111', notes: 'VIP' });
  assert.equal(s.students.find((x) => x.id === c.studentId).phone, '01111111111');
  assert.throws(() => run(s, 'examiner', { type: 'addStudent', key: k(), name: 'Nope' }), /Not allowed/);
  assert.throws(() => run(s, 'finance', { type: 'updateStudent', studentId: c.studentId, name: 'Nope' }), /Not allowed/);
});

test('audit trail records ops', () => {
  const s = fresh();
  const before = s.audit.length;
  run(s, 'reception', { type: 'addPayment', key: k(), enrollmentId: 'e19', amount: 50, method: 'cash' });
  assert.ok(s.audit.length > before);
  assert.equal(s.audit[0].action, 'addPayment');
});
