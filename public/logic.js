// Qiyada — shared business logic. Runs verbatim in the browser, the serverless API and the tests.
export const TZ = 'Africa/Cairo';
export const MAX_AMOUNT = 500000;
export const ROLES = ['manager', 'reception', 'finance', 'instructor', 'examiner'];
export const TRANSMISSIONS = ['manual', 'automatic'];
export const ENROLL_STAGES = ['registered', 'theory', 'practical', 'test_ready', 'passed', 'licensed'];
export const REGISTERED_STALE_DAYS = 5;
export const TRAINING_STALE_DAYS = 10;
export const PASSED_STALE_DAYS = 5;
export const LICENSE_SOON_DAYS = 30;
export const LICENSE_VALIDITY_DAYS = 365;
export const DEMO_USERS = [
  { id: 'u-mgr', pin: '1111', role: 'manager', name: 'Sherif Adly', nameAr: 'شريف عدلي', label: 'School manager', labelAr: 'مدير المدرسة' },
  { id: 'u-rec', pin: '2222', role: 'reception', name: 'Aya Samir', nameAr: 'آية سمير', label: 'Reception', labelAr: 'الاستقبال' },
  { id: 'u-finance', pin: '3333', role: 'finance', name: 'Mona Rizk', nameAr: 'منى رزق', label: 'Finance', labelAr: 'الحسابات' },
  { id: 'u-ins', pin: '4444', role: 'instructor', name: 'Mahmoud Gaber', nameAr: 'محمود جابر', label: 'Instructor', labelAr: 'مدرب' },
  { id: 'u-exam', pin: '5555', role: 'examiner', name: 'Eman Hosny', nameAr: 'إيمان حسني', label: 'Road-test examiner', labelAr: 'ممتحن اختبار الطريق' },
];
export class UserError extends Error {}
export class PermError extends Error {}

// ---------- dates ----------
const parse = (k) => Date.parse(k + 'T00:00:00Z');
export const dayKey = (ts) => new Date(ts).toLocaleDateString('en-CA', { timeZone: TZ });
export const addDays = (k, n) => new Date(parse(k) + n * 864e5).toISOString().slice(0, 10);
export const monthOf = (k) => k.slice(0, 7);
export const addMonths = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 864e5);
export const isKey = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));

// ---------- validation ----------
export const str = (v, min, max, label) => { if (typeof v !== 'string' || v.trim().length < min || v.length > max) throw new UserError(label + ' is not valid'); return v.trim(); };
export const optStr = (v, max, label) => (v === undefined || v === null || v === '' ? '' : str(v, 0, max, label));
export const intIn = (v, min, max, label) => { if (!Number.isInteger(v) || v < min || v > max) throw new UserError(label + ' is not valid'); return v; };
export const oneOf = (v, list, msg) => { if (!list.includes(v)) throw new UserError(msg); return v; };
export const need = (user, roles) => { if (!roles.includes(user.role)) throw new PermError('Not allowed'); };
export const find = (list, id, label) => { const x = list.find((y) => y.id === id); if (!x) throw new UserError(label + ' not found'); return x; };
export const txDate = (op, now) => { const k = op.date ? oneOf(isKey(op.date) ? op.date : null, [op.date], 'Date is not valid') : dayKey(now); if (k > dayKey(now)) throw new UserError('A payment cannot be dated in the future'); return k; };

// ---------- derived ----------
const nextId = (s, p) => `${p}${(s.counters[p] = (s.counters[p] || 0) + 1)}`;
export const enrollPaid = (s, e) => s.payments.filter((p) => p.enrollmentId === e.id).reduce((x, p) => x + p.amount, 0);
export const enrollBalance = (s, e) => (e.quote || 0) - enrollPaid(s, e);
export const isActive = (e) => !['licensed', 'cancelled'].includes(e.status);
export const theoryDone = (e) => e.lessons.filter((l) => l.kind === 'theory').length;
export const drivingDone = (e) => e.lessons.filter((l) => l.kind === 'practical').length;
export const getPackage = (s, id) => find(s.packages, id, 'Package');

const once = (s, op, fn) => {
  if (op.key !== undefined && (typeof op.key !== 'string' || op.key.length < 4 || op.key.length > 64)) throw new UserError('Bad request');
  if (op.key && s.keys.includes(op.key)) return { duplicate: true };
  const r = fn(); if (op.key) { s.keys.push(op.key); if (s.keys.length > 600) s.keys.shift(); } return r;
};
const audit = (s, user, now, action, detail) => { s.audit.unshift({ ts: now, userId: user.id, name: user.name, action, detail: String(detail).slice(0, 200) }); if (s.audit.length > 400) s.audit.length = 400; };
const getStudent = (s, id) => find(s.students, id, 'Student');
const getEnroll = (s, id) => find(s.enrollments, id, 'Enrollment');

// ---------- operations ----------
export const OP_ROLES = {
  addStudent: ['manager', 'reception'], updateStudent: ['manager', 'reception'],
  enroll: ['manager', 'reception'],
  startTraining: ['manager', 'reception'],
  logLesson: ['manager', 'instructor'], finishTheory: ['manager', 'instructor'],
  scheduleTest: ['manager', 'reception'],
  recordTest: ['manager', 'examiner'],
  issueLicense: ['manager', 'reception'],
  cancelEnrollment: ['manager'],
  addPayment: ['manager', 'reception', 'finance'],
};

export const OPS = {
  addStudent(s, op, { user, now }) {
    need(user, OP_ROLES.addStudent);
    return once(s, op, () => {
      const c = { id: nextId(s, 'st'), name: str(op.name, 3, 80, 'Name'), phone: optStr(op.phone, 30, 'Phone'), notes: optStr(op.notes, 200, 'Notes'), createdAt: now };
      s.students.push(c); audit(s, user, now, 'addStudent', `${c.id} ${c.name}`); return { studentId: c.id };
    });
  },
  updateStudent(s, op, { user, now }) {
    need(user, OP_ROLES.updateStudent);
    const c = getStudent(s, op.studentId);
    Object.assign(c, { name: str(op.name, 3, 80, 'Name'), phone: optStr(op.phone, 30, 'Phone'), notes: optStr(op.notes, 200, 'Notes') });
    audit(s, user, now, 'updateStudent', c.id); return {};
  },
  enroll(s, op, { user, now }) {
    need(user, OP_ROLES.enroll);
    return once(s, op, () => {
      const c = getStudent(s, op.studentId);
      const pk = getPackage(s, op.packageId);
      const e = { id: nextId(s, 'e'), code: `QY-${String(++s.counters.enrollNo).padStart(4, '0')}`, studentId: c.id, packageId: pk.id, packageName: pk.name, transmission: pk.transmission, quote: pk.price, lessons: [], testDate: null, testAttempts: 0, licensedAt: null, licenseExpiry: null, status: 'registered', stageAt: now, notes: optStr(op.notes, 200, 'Notes'), by: user.id, createdAt: now };
      s.enrollments.push(e); audit(s, user, now, 'enroll', `${e.code} ${pk.name}`); return { enrollmentId: e.id, code: e.code };
    });
  },
  startTraining(s, op, { user, now }) {
    need(user, OP_ROLES.startTraining);
    const e = getEnroll(s, op.enrollmentId);
    if (e.status !== 'registered') throw new UserError('Only a registered student can start training');
    const pk = getPackage(s, e.packageId);
    e.status = pk.theoryLessons > 0 ? 'theory' : 'practical'; e.stageAt = now;
    audit(s, user, now, 'startTraining', `${e.code} → ${e.status}`); return {};
  },
  logLesson(s, op, { user, now }) {
    need(user, OP_ROLES.logLesson);
    const e = getEnroll(s, op.enrollmentId);
    const kind = oneOf(op.kind, ['theory', 'practical'], 'Unknown lesson kind');
    const stageOk = (e.status === 'theory' && kind === 'theory') || (e.status === 'practical' && kind === 'practical');
    if (!stageOk) throw new UserError('This lesson kind does not match the training stage');
    return once(s, op, () => {
      const date = op.date ? oneOf(isKey(op.date) ? op.date : null, [op.date], 'Date is not valid') : dayKey(now);
      if (date > dayKey(now)) throw new UserError('A lesson cannot be dated in the future');
      let carId = '';
      if (kind === 'practical') {
        const car = find(s.cars, op.carId, 'Car');
        if (car.transmission !== e.transmission) throw new UserError('This car does not match the course transmission');
        carId = car.id;
      }
      const l = { id: nextId(s, 'ls'), kind, date, instructorId: user.role === 'instructor' ? user.id : optStr(op.instructorId, 20, 'Instructor') || 'u-ins', carId };
      e.lessons.push(l); audit(s, user, now, 'logLesson', `${e.code} ${kind} #${e.lessons.length}`); return { lessonId: l.id };
    });
  },
  finishTheory(s, op, { user, now }) {
    need(user, OP_ROLES.finishTheory);
    const e = getEnroll(s, op.enrollmentId);
    if (e.status !== 'theory') throw new UserError('Only a student in theory can move to practical');
    const pk = getPackage(s, e.packageId);
    if (theoryDone(e) < pk.theoryLessons) throw new UserError('Theory lessons are not complete yet');
    e.status = 'practical'; e.stageAt = now;
    audit(s, user, now, 'finishTheory', `${e.code} → practical`); return {};
  },
  scheduleTest(s, op, { user, now }) {
    need(user, OP_ROLES.scheduleTest);
    const e = getEnroll(s, op.enrollmentId);
    if (e.status !== 'practical') throw new UserError('Only a student in practical training can be scheduled for a test');
    const pk = getPackage(s, e.packageId);
    if (drivingDone(e) < pk.drivingLessons) throw new UserError('Driving lessons are not complete yet');
    const date = oneOf(isKey(op.date) ? op.date : null, [op.date], 'Date is not valid');
    if (date < dayKey(now)) throw new UserError('A road test cannot be scheduled in the past');
    e.testDate = date; e.status = 'test_ready'; e.stageAt = now;
    audit(s, user, now, 'scheduleTest', `${e.code} test on ${date}`); return {};
  },
  recordTest(s, op, { user, now }) {
    need(user, OP_ROLES.recordTest);
    const e = getEnroll(s, op.enrollmentId);
    if (e.status !== 'test_ready') throw new UserError('Only a scheduled road test can be recorded');
    const pass = op.pass === true;
    e.testNote = optStr(op.note, 200, 'Note');
    e.testAttempts += 1;
    e.status = pass ? 'passed' : 'practical'; e.stageAt = now;
    if (!pass) e.testDate = null;
    audit(s, user, now, 'recordTest', `${e.code} ${pass ? 'passed' : 'failed, back to practical'}`); return {};
  },
  issueLicense(s, op, { user, now }) {
    need(user, OP_ROLES.issueLicense);
    const e = getEnroll(s, op.enrollmentId);
    if (e.status !== 'passed') throw new UserError('Only a passed student can be issued a license');
    if (enrollBalance(s, e) > 0) throw new UserError('This enrollment still has a balance');
    e.status = 'licensed'; e.stageAt = now; e.licensedAt = now;
    e.licenseExpiry = addDays(dayKey(now), LICENSE_VALIDITY_DAYS);
    audit(s, user, now, 'issueLicense', `${e.code} license until ${e.licenseExpiry}`); return {};
  },
  cancelEnrollment(s, op, { user, now }) {
    need(user, OP_ROLES.cancelEnrollment);
    const e = getEnroll(s, op.enrollmentId);
    if (e.status === 'licensed') throw new UserError('A licensed enrollment cannot be cancelled');
    if (e.status === 'cancelled') throw new UserError('This enrollment is already cancelled');
    e.status = 'cancelled'; e.stageAt = now;
    audit(s, user, now, 'cancelEnrollment', `${e.code}${enrollPaid(s, e) > 0 ? ' refund owed' : ''}`); return {};
  },
  addPayment(s, op, { user, now }) {
    need(user, OP_ROLES.addPayment);
    const e = getEnroll(s, op.enrollmentId);
    if (!isActive(e)) throw new UserError('This enrollment is no longer active');
    return once(s, op, () => {
      const amt = intIn(op.amount, 1, MAX_AMOUNT, 'Amount');
      if (amt > enrollBalance(s, e)) throw new UserError('The payment is more than the balance');
      const p = { id: nextId(s, 'pay'), enrollmentId: e.id, method: oneOf(op.method, ['cash', 'card', 'transfer'], 'Unknown method'), amount: amt, date: txDate(op, now), by: user.id, ts: now };
      s.payments.push(p); audit(s, user, now, 'addPayment', `${e.code} ${amt}`); return { paymentId: p.id, balance: enrollBalance(s, e) };
    });
  },
};

export function applyOp(s, op, ctx) {
  const fn = typeof (op && op.type) === 'string' && Object.prototype.hasOwnProperty.call(OPS, op.type) ? OPS[op.type] : null;
  if (!fn) throw new UserError('Unknown action');
  return fn(s, op, ctx);
}

export function monthReport(s, m) {
  const booked = s.enrollments.filter((e) => e.status !== 'cancelled' && monthOf(dayKey(e.createdAt)) === m).reduce((x, e) => x + e.quote, 0);
  const count = s.enrollments.filter((e) => e.status !== 'cancelled' && monthOf(dayKey(e.createdAt)) === m).length;
  const collected = s.payments.filter((p) => monthOf(p.date) === m).reduce((x, p) => x + p.amount, 0);
  return { month: m, enrollments: count, booked, collected };
}

// ---------- view ----------
export function view(s, user, now) {
  const today = dayKey(now), m0 = monthOf(today);
  const money = ['manager', 'reception', 'finance'].includes(user.role);
  const isIns = user.role === 'instructor';
  const isExam = user.role === 'examiner';
  const sOf = (id) => s.students.find((c) => c.id === id);
  const enrollments = s.enrollments.map((e) => {
    const base = { ...e, studentName: sOf(e.studentId)?.name || '', theoryDone: theoryDone(e), drivingDone: drivingDone(e) };
    delete base.notes;
    if (isExam) { const { quote, ...rest } = base; return { ...rest, paid: 0, balance: 0 }; }
    if (isIns) return { ...base, paid: 0, balance: 0 };
    return { ...base, paid: enrollPaid(s, e), balance: enrollBalance(s, e) };
  }).sort((a, b) => b.createdAt - a.createdAt);
  const students = s.students.map((c) => {
    const ce = s.enrollments.filter((e) => e.studentId === c.id && e.status !== 'cancelled');
    const base = { ...c, enrollments: ce.length };
    if (money) { base.booked = ce.reduce((x, e) => x + e.quote, 0); base.paid = ce.reduce((x, e) => x + enrollPaid(s, e), 0); }
    return base;
  });
  const byMonth = []; for (let i = 11; i >= 0; i--) byMonth.push(monthReport(s, addMonths(m0, -i)));
  const active = s.enrollments.filter((e) => isActive(e));
  const openBalances = money ? active.reduce((x, e) => x + enrollBalance(s, e), 0) : 0;
  const totals = {
    activeEnrollments: active.length,
    inTheory: active.filter((e) => e.status === 'theory').length,
    inPractical: active.filter((e) => e.status === 'practical').length,
    testQueue: active.filter((e) => e.status === 'test_ready').length,
    passedCount: active.filter((e) => e.status === 'passed').length,
    passedUnpaid: money ? active.filter((e) => e.status === 'passed' && enrollBalance(s, e) > 0).length : 0,
    bookedThisMonth: byMonth[11].booked,
    collectedThisMonth: byMonth[11].collected,
    outstanding: openBalances,
  };
  const insights = [];
  for (const e of s.enrollments) {
    const code = e.code, name = sOf(e.studentId)?.name || '';
    if (isActive(e)) {
      const stageDays = daysBetween(dayKey(e.stageAt), today);
      if (e.status === 'registered' && stageDays >= REGISTERED_STALE_DAYS) insights.push({ kind: 'registered_stale', enrollmentId: e.id, code, name, days: stageDays });
      if (['theory', 'practical'].includes(e.status) && stageDays >= TRAINING_STALE_DAYS) insights.push({ kind: 'training_stale', enrollmentId: e.id, code, name, days: stageDays });
      if (e.status === 'test_ready' && e.testDate && e.testDate <= today) insights.push({ kind: 'test_pending', enrollmentId: e.id, code, name, n: 1 });
      if (e.status === 'passed') {
        if (money && enrollBalance(s, e) > 0) insights.push({ kind: 'passed_unpaid', enrollmentId: e.id, code, amount: enrollBalance(s, e) });
        if (stageDays >= PASSED_STALE_DAYS) insights.push({ kind: 'passed_stale', enrollmentId: e.id, code, name, days: stageDays });
      }
    } else if (e.status === 'licensed' && e.licenseExpiry) {
      const left = daysBetween(today, e.licenseExpiry);
      if (left >= 0 && left <= LICENSE_SOON_DAYS) insights.push({ kind: 'license_expiring', enrollmentId: e.id, code, name, days: left });
    } else if (e.status === 'cancelled' && money && enrollPaid(s, e) > 0) insights.push({ kind: 'refund_owed', enrollmentId: e.id, code, amount: enrollPaid(s, e) });
  }
  const perPackage = s.packages.map((pk) => {
    const pe = s.enrollments.filter((e) => e.packageId === pk.id && e.status !== 'cancelled');
    const base = { packageId: pk.id, name: pk.name, enrollments: pe.length };
    if (money) { base.booked = pe.reduce((x, e) => x + e.quote, 0); base.collected = pe.reduce((x, e) => x + enrollPaid(s, e), 0); }
    return base;
  });
  const out = {
    me: { id: user.id, name: user.name, nameAr: user.nameAr, role: user.role }, today, now,
    students, enrollments, packages: s.packages, cars: s.cars,
    reports: { byMonth, totals, perPackage },
    insights,
    audit: user.role === 'manager' ? s.audit.slice(0, 120) : [],
  };
  if (money) out.payments = s.payments.slice(-200).reverse().map((p) => { const e = getEnroll(s, p.enrollmentId); return { ...p, code: e.code, studentName: sOf(e.studentId)?.name || '' }; });
  else out.payments = [];
  if (isIns) {
    out.enrollments = enrollments.filter((e) => isActive(e) || daysBetween(dayKey(e.stageAt), today) <= 14);
    out.payments = [];
    out.reports.byMonth = out.reports.byMonth.map((r) => ({ month: r.month, enrollments: r.enrollments, booked: 0, collected: 0 }));
    out.reports.totals = { ...out.reports.totals, passedUnpaid: 0, bookedThisMonth: 0, collectedThisMonth: 0, outstanding: 0 };
    out.insights = out.insights.filter((i) => !['passed_unpaid', 'refund_owed'].includes(i.kind));
  }
  if (isExam) {
    out.enrollments = enrollments.filter((e) => ['test_ready', 'passed', 'practical'].includes(e.status));
    out.students = [];
    out.payments = [];
    out.reports = { byMonth: [], totals: { testQueue: out.enrollments.filter((e) => e.status === 'test_ready').length }, perPackage: [] };
    out.insights = out.insights.filter((i) => i.kind === 'test_pending');
  }
  return out;
}

// ---------- deterministic seed ----------
function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function seed(now) {
  const rand = mulberry32(20261125);
  const today = dayKey(now);
  const users = DEMO_USERS.map((u) => ({ ...u }));
  const students = [
    ['Amr Khalil', '01005551101'], ['Salma Nader', '01005551102'], ['Hossam Fathy', '01005551103'],
    ['Nour Adel', '01005551104'], ['Tamer Hussein', '01005551105'], ['Rana Magdy', '01005551106'],
    ['Kareem Samy', '01005551107'], ['Dalia Osman', '01005551108'], ['Mostafa Emam', '01005551109'],
    ['Heba Ramadan', '01005551110'],
  ].map(([name, phone], i) => ({ id: `st${i + 1}`, name, phone, notes: '', createdAt: now - 400 * 864e5 }));
  const packages = [
    { id: 'pk1', name: 'Full course · manual', transmission: 'manual', theoryLessons: 4, drivingLessons: 12, price: 6000 },
    { id: 'pk2', name: 'Full course · automatic', transmission: 'automatic', theoryLessons: 4, drivingLessons: 10, price: 5500 },
    { id: 'pk3', name: 'Refresher · manual', transmission: 'manual', theoryLessons: 0, drivingLessons: 5, price: 2500 },
    { id: 'pk4', name: 'Refresher · automatic', transmission: 'automatic', theoryLessons: 0, drivingLessons: 4, price: 2200 },
  ];
  const cars = [
    { id: 'car1', plate: 'ق ي د 4821', model: 'Hyundai Elantra', transmission: 'manual' },
    { id: 'car2', plate: 'ق ي د 7305', model: 'Kia Cerato', transmission: 'manual' },
    { id: 'car3', plate: 'ق ي د 2918', model: 'Toyota Corolla', transmission: 'automatic' },
    { id: 'car4', plate: 'ق ي د 6640', model: 'Nissan Sunny', transmission: 'automatic' },
  ];
  const s = { v: 1, users, students, packages, cars, enrollments: [], payments: [], counters: { enrollNo: 0, e: 100, st: 10, ls: 0 }, keys: [], audit: [] };
  const mkPays = (e, total, startAgo, endAgo) => {
    if (total <= 0) return;
    const n2 = total > 4000 ? 3 : total > 1500 ? 2 : 1;
    let left = total;
    for (let i = 0; i < n2; i++) {
      const amt = i === n2 - 1 ? left : Math.round((total / n2) / 10) * 10;
      left -= amt;
      const ago = Math.round(startAgo + (endAgo - startAgo) * (i / Math.max(1, n2 - 1)) * (0.7 + rand() * 0.3));
      s.payments.push({ id: nextId(s, 'pay'), enrollmentId: e.id, method: ['cash', 'card', 'transfer'][Math.floor(rand() * 3)], amount: amt, date: addDays(today, -Math.max(0, ago)), by: 'u-finance', ts: now - ago * 864e5 });
    }
  };
  const mkLessons = (e, pk, upto, agoStart, agoEnd) => {
    let di = 0;
    const nTh = Math.min(upto.theory || 0, pk.theoryLessons), nDr = Math.min(upto.driving || 0, pk.drivingLessons);
    for (let i = 0; i < nTh; i++) { const ago = Math.max(0, Math.round(agoStart + (agoEnd - agoStart) * (di / Math.max(1, nTh + nDr)))); e.lessons.push({ id: nextId(s, 'ls'), kind: 'theory', date: addDays(today, -ago), instructorId: 'u-ins', carId: '' }); di++; }
    for (let i = 0; i < nDr; i++) { const ago = Math.max(0, Math.round(agoStart + (agoEnd - agoStart) * (di / Math.max(1, nTh + nDr)))); const car = cars.find((c) => c.transmission === e.transmission); e.lessons.push({ id: nextId(s, 'ls'), kind: 'practical', date: addDays(today, -ago), instructorId: 'u-ins', carId: car.id }); di++; }
  };
  const mkEnr = (id, ci, pkId, createdAgo, opts = {}) => {
    const { stage = 'licensed', paidPct = 1, licensedAgo = null, testDate = null, lessons = null } = opts;
    const pk = packages.find((p) => p.id === pkId);
    const created = now - createdAgo * 864e5;
    const e = { id, code: `QY-${String(++s.counters.enrollNo).padStart(4, '0')}`, studentId: students[ci].id, packageId: pk.id, packageName: pk.name, transmission: pk.transmission, quote: pk.price, lessons: [], testDate: null, testAttempts: 0, licensedAt: null, licenseExpiry: null, status: stage, stageAt: now - Math.max(0, createdAgo - 2) * 864e5, notes: '', by: 'u-rec', createdAt: created };
    const done = lessons || (stage === 'registered' ? { theory: 0, driving: 0 } : { theory: pk.theoryLessons, driving: pk.drivingLessons });
    mkLessons(e, pk, done, createdAgo - 1, Math.max(0, (licensedAgo ?? 2)));
    if (stage === 'test_ready') { e.testDate = testDate || addDays(today, 2); }
    if (stage === 'licensed') {
      const la = licensedAgo !== null ? licensedAgo : Math.max(0, createdAgo - 30);
      e.licensedAt = now - la * 864e5; e.licenseExpiry = addDays(dayKey(e.licensedAt), LICENSE_VALIDITY_DAYS); e.testAttempts = 1;
    }
    if (stage === 'passed') e.testAttempts = 1;
    s.enrollments.push(e);
    mkPays(e, Math.round(e.quote * paidPct), createdAgo, Math.max(0, licensedAgo ?? 0));
    return e;
  };
  // a year of licensed graduates, spread so every month books and collects
  const hist = [
    ['pk1', 345, 0, 340], ['pk2', 318, 1, 312], ['pk1', 289, 2, 283], ['pk3', 261, 3, 256],
    ['pk2', 244, 4, 238], ['pk1', 217, 5, 211], ['pk4', 202, 6, 197], ['pk1', 176, 7, 170],
    ['pk2', 161, 8, 155], ['pk3', 133, 9, 128], ['pk1', 117, 0, 111], ['pk2', 96, 1, 90],
    ['pk4', 74, 2, 69], ['pk1', 59, 3, 53], ['pk3', 39, 4, 33], ['pk2', 26, 5, 20],
  ];
  hist.forEach(([pkId, cAgo, ci, lAgo], i) => mkEnr(`eh${i}`, ci, pkId, cAgo, { licensedAgo: lAgo }));
  // live board
  mkEnr('e17', 6, 'pk1', 8, { stage: 'registered', paidPct: 0.3 });
  mkEnr('e18', 7, 'pk2', 13, { stage: 'theory', lessons: { theory: 2, driving: 0 }, paidPct: 0.5 });
  mkEnr('e19', 8, 'pk1', 15, { stage: 'practical', lessons: { theory: 4, driving: 6 }, paidPct: 0.7 });
  mkEnr('e20', 0, 'pk3', 9, { stage: 'test_ready', testDate: addDays(today, -1), paidPct: 1 });
  mkEnr('e21', 1, 'pk2', 12, { stage: 'test_ready', testDate: addDays(today, 3), paidPct: 1 });
  mkEnr('e22', 2, 'pk1', 20, { stage: 'passed', paidPct: 0.6 });
  mkEnr('e23', 3, 'pk4', 25, { stage: 'passed', paidPct: 1 });
  mkEnr('e24', 4, 'pk2', 8, { stage: 'cancelled', lessons: { theory: 1, driving: 0 }, paidPct: 0.3 });
  audit(s, users[0], now, 'seed', 'Qiyada demo school loaded');
  return s;
}
