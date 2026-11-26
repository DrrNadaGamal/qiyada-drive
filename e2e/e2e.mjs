// Browser and API checks against a running Qiyada (local dev server or the live URL).
// Usage: node e2e/e2e.mjs http://localhost:3800   (needs Chrome at /usr/bin/google-chrome)
import puppeteer from 'puppeteer-core';
import * as L from '../public/logic.js';
const U = (process.argv[2] || 'http://localhost:3800').replace(/\/$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else fail++; console.log(c ? 'PASS' : 'FAIL', m); };
const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: 'new' });
const errs = [];
async function newPage(w = 1280, h = 900) {
  const p = await (await b.createBrowserContext()).newPage(); await p.setViewport({ width: w, height: h });
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errs.push(m.text()));
  p.on('dialog', (d) => d.accept());
  return p;
}
async function login(p, pin, lang = 'en') {
  await p.goto(U + '/?lang=' + lang, { waitUntil: 'networkidle0' });
  await p.evaluate(() => localStorage.clear()); await p.goto(U + '/?lang=' + lang, { waitUntil: 'networkidle0' });
  await p.type('#pin', pin); await p.keyboard.press('Enter'); await p.waitForSelector('.top .nav', { timeout: 15000 }); await sleep(400);
}
const go = async (p, r) => { await p.evaluate((r) => (location.hash = '#/' + r), r); await sleep(450); };
const body = async (p) => { for (let i = 0; i < 4; i++) { try { return await p.evaluate(() => document.body.innerText); } catch { await sleep(600); } } return ''; };
const bare = /undefined|NaN|\[object/;
async function api(token, method, bodyObj, raw) {
  const r = await fetch(U + '/api/data', { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) }, body: raw ?? (bodyObj ? JSON.stringify(bodyObj) : undefined) });
  let j = null; try { j = await r.json(); } catch {} return { status: r.status, j };
}
const tokenFor = async (pin) => (await api(null, 'POST', { op: { type: 'login', pin } })).j.token;
const T = { manager: await tokenFor('1111'), reception: await tokenFor('2222'), finance: await tokenFor('3333'), instructor: await tokenFor('4444'), examiner: await tokenFor('5555') };
const post = (role, op) => api(T[role], 'POST', { op });
const view = async (role) => (await api(T[role], 'GET')).j;
await post('manager', { type: 'reset' });
let n = 0; const key = () => 'e2e-' + Date.now().toString(36) + '-' + ++n;
const today = L.dayKey(Date.now());

// ---------- API security ----------
ok((await api(null, 'GET')).status === 401, 'no token: 401');
ok((await api('garbage', 'GET')).status === 401, 'garbage token: 401');
const tv = T.reception.split('.'); const forged = Buffer.from('u-mgr.' + (Date.now() + 1e7)).toString('base64url') + '.' + tv[1];
ok((await api(forged, 'GET')).status === 401, 'forged token for another user: 401');
ok((await api(null, 'POST', { op: { type: 'login', pin: '9999' } })).status === 401, 'wrong PIN: 401');
ok((await api(null, 'POST', { op: { type: 'login', pin: ['1111'] } })).status === 401, 'array PIN: 401');
ok((await api(null, 'POST', { op: { type: 'login', pin: 1111 } })).status === 401, 'numeric PIN: 401');
ok((await api(null, 'POST', { op: { type: 'login', pin: { $ne: 1 } } })).status === 401, 'object PIN: 401');
ok((await api(T.manager, 'POST', null, '{not json')).status === 400, 'malformed JSON: 400');
ok((await post('manager', { type: 'nope' })).status === 400, 'unknown action: 400');
ok((await post('manager', { type: 'constructor' })).status === 400, 'prototype name as action: 400');
ok((await post('manager', { type: '__proto__' })).status === 400, '__proto__ as action: 400');
ok((await post('manager', { type: 'toString' })).status === 400, 'toString as action: 400');
ok((await post('manager', { type: 'addStudent', name: 'x'.repeat(70000) })).status === 413, 'oversized body: 413');
ok((await api(T.manager, 'DELETE')).status === 405, 'DELETE: 405');
ok((await api(T.manager, 'PUT', { op: { type: 'reset' } })).status === 405, 'PUT: 405');
ok((await api(T.manager, 'PATCH', { op: { type: 'reset' } })).status === 405, 'PATCH: 405');
ok((await post('reception', { type: 'reset' })).status === 403, 'reception cannot reset: 403');
ok((await post('finance', { type: 'reset' })).status === 403, 'finance cannot reset: 403');
ok((await post('instructor', { type: 'reset' })).status === 403, 'instructor cannot reset: 403');
ok((await post('examiner', { type: 'reset' })).status === 403, 'examiner cannot reset: 403');
ok((await api(null, 'POST', { op: { type: 'reset' } })).status === 401, 'reset without token: 401');

// ---------- permission lanes (API) ----------
const v0 = await view('manager');
ok(v0.enrollments.length === 24 && v0.enrollments.every((e) => e.studentName), 'manager view: 24 enrollments with names');
const newEnroll = () => ({ type: 'enroll', studentId: 'st1', packageId: 'pk1', key: key() });
ok((await post('finance', newEnroll())).status === 403, 'finance cannot enroll: 403');
ok((await post('instructor', newEnroll())).status === 403, 'instructor cannot enroll: 403');
ok((await post('examiner', newEnroll())).status === 403, 'examiner cannot enroll: 403');
ok((await post('instructor', { type: 'startTraining', enrollmentId: 'e17' })).status === 403, 'instructor cannot start training: 403');
ok((await post('reception', { type: 'logLesson', enrollmentId: 'e18', kind: 'theory', key: key() })).status === 403, 'reception cannot log lessons: 403');
ok((await post('finance', { type: 'logLesson', enrollmentId: 'e18', kind: 'theory', key: key() })).status === 403, 'finance cannot log lessons: 403');
ok((await post('instructor', { type: 'scheduleTest', enrollmentId: 'e19', date: L.addDays(today, 3) })).status === 403, 'instructor cannot schedule tests: 403');
ok((await post('reception', { type: 'recordTest', enrollmentId: 'e20', pass: true })).status === 403, 'reception cannot record tests: 403');
ok((await post('finance', { type: 'recordTest', enrollmentId: 'e20', pass: true })).status === 403, 'finance cannot record tests: 403');
ok((await post('instructor', { type: 'recordTest', enrollmentId: 'e20', pass: true })).status === 403, 'instructor cannot record tests: 403');
ok((await post('instructor', { type: 'issueLicense', enrollmentId: 'e23' })).status === 403, 'instructor cannot issue licenses: 403');
ok((await post('examiner', { type: 'issueLicense', enrollmentId: 'e23' })).status === 403, 'examiner cannot issue licenses: 403');
ok((await post('instructor', { type: 'addPayment', enrollmentId: 'e19', amount: 10, method: 'cash', key: key() })).status === 403, 'instructor cannot add payments: 403');
ok((await post('examiner', { type: 'addPayment', enrollmentId: 'e19', amount: 10, method: 'cash', key: key() })).status === 403, 'examiner cannot add payments: 403');
ok((await post('reception', { type: 'cancelEnrollment', enrollmentId: 'e18' })).status === 403, 'reception cannot cancel: 403');
ok((await post('finance', { type: 'cancelEnrollment', enrollmentId: 'e18' })).status === 403, 'finance cannot cancel: 403');
ok((await post('examiner', { type: 'cancelEnrollment', enrollmentId: 'e18' })).status === 403, 'examiner cannot cancel: 403');

// ---------- views: money and scope per role ----------
const vi = await view('instructor');
ok(vi.enrollments.length > 0 && vi.enrollments.every((e) => e.paid === 0 && e.balance === 0), 'instructor: paid and balance zeroed');
ok(vi.enrollments.some((e) => e.quote > 0), 'instructor: sees course fees');
ok(vi.payments.length === 0, 'instructor: no payments list');
ok(vi.reports.byMonth.every((m) => m.booked === 0 && m.collected === 0) && vi.reports.totals.outstanding === 0, 'instructor: money totals zeroed');
ok(!vi.insights.some((i) => i.kind === 'passed_unpaid' || i.kind === 'refund_owed'), 'instructor: no money insights');
ok(vi.audit.length === 0, 'instructor: no audit log');
const vx = await view('examiner');
ok(vx.enrollments.length > 0 && vx.enrollments.every((e) => ['test_ready', 'passed', 'practical'].includes(e.status)), 'examiner: only practical/test/passed');
ok(vx.enrollments.every((e) => e.quote === undefined), 'examiner: no fee fields at all');
ok(vx.students.length === 0 && vx.payments.length === 0, 'examiner: no students or payments');
ok(vx.reports.byMonth.length === 0 && vx.insights.every((i) => i.kind === 'test_pending'), 'examiner: counts-only reports, test insights only');
ok(vx.audit.length === 0, 'examiner: no audit log');
const vf = await view('finance');
ok(JSON.stringify(vf.enrollments).includes('"quote"'), 'finance: sees fees');
ok(vf.audit.length === 0, 'finance: no audit log');
ok(vf.payments.length > 0 && vf.payments.every((p) => p.code && p.studentName), 'finance: payments carry codes and student names');
ok((await view('manager')).audit.length > 0, 'manager: sees audit log');

// ---------- enrollment lifecycle over the API ----------
const nb = (await post('reception', newEnroll())).j.result;
ok(nb && nb.enrollmentId && nb.code === 'QY-0025', 'reception enrolls a student');
ok((await view('manager')).enrollments.find((e) => e.id === nb.enrollmentId).status === 'registered', 'new enrollment is registered');
ok((await post('reception', { type: 'enroll', studentId: 'st1', packageId: 'nope', key: key() })).status === 400, 'unknown package refused');
ok((await post('reception', { type: 'enroll', studentId: 'nope', packageId: 'pk1', key: key() })).status === 400, 'unknown student refused');
ok((await post('instructor', { type: 'logLesson', enrollmentId: nb.enrollmentId, kind: 'theory', key: key() })).status === 400, 'lesson refused before training starts');
ok((await post('reception', { type: 'scheduleTest', enrollmentId: nb.enrollmentId, date: L.addDays(today, 5) })).status === 400, 'test refused before practical');
await post('reception', { type: 'startTraining', enrollmentId: nb.enrollmentId });
ok((await view('manager')).enrollments.find((e) => e.id === nb.enrollmentId).status === 'theory', 'full course starts in theory');
ok((await post('instructor', { type: 'logLesson', enrollmentId: nb.enrollmentId, kind: 'practical', carId: 'car1', key: key() })).status === 400, 'driving lesson refused in theory stage');
ok((await post('instructor', { type: 'finishTheory', enrollmentId: nb.enrollmentId })).status === 400, 'theory cannot finish before lessons complete');
for (let i = 0; i < 4; i++) await post('instructor', { type: 'logLesson', enrollmentId: nb.enrollmentId, kind: 'theory', key: key() });
ok((await post('instructor', { type: 'logLesson', enrollmentId: nb.enrollmentId, kind: 'theory', date: L.addDays(today, 2), key: key() })).status === 400, 'future lesson refused');
await post('instructor', { type: 'finishTheory', enrollmentId: nb.enrollmentId });
ok((await view('manager')).enrollments.find((e) => e.id === nb.enrollmentId).status === 'practical', 'theory complete: practical');
ok((await post('instructor', { type: 'logLesson', enrollmentId: nb.enrollmentId, kind: 'practical', carId: 'car3', key: key() })).status === 400, 'automatic car refused for manual course');
ok((await post('reception', { type: 'scheduleTest', enrollmentId: nb.enrollmentId, date: L.addDays(today, 5) })).status === 400, 'test refused before driving lessons complete');
for (let i = 0; i < 12; i++) await post('instructor', { type: 'logLesson', enrollmentId: nb.enrollmentId, kind: 'practical', carId: 'car1', key: key() });
ok((await post('reception', { type: 'scheduleTest', enrollmentId: nb.enrollmentId, date: L.addDays(today, -1) })).status === 400, 'past test date refused');
ok((await post('reception', { type: 'scheduleTest', enrollmentId: nb.enrollmentId, date: L.addDays(today, 4) })).status === 200, 'reception schedules the road test');
ok((await post('reception', { type: 'issueLicense', enrollmentId: nb.enrollmentId })).status === 400, 'license refused before passing');
ok((await post('examiner', { type: 'recordTest', enrollmentId: nb.enrollmentId, pass: false, note: 'Lane discipline' })).status === 200, 'examiner fails the test');
ok((await view('manager')).enrollments.find((e) => e.id === nb.enrollmentId).status === 'practical', 'failed test returns to practical');
await post('reception', { type: 'scheduleTest', enrollmentId: nb.enrollmentId, date: L.addDays(today, 8) });
ok((await post('examiner', { type: 'recordTest', enrollmentId: nb.enrollmentId, pass: true })).status === 200, 'examiner passes the retest');
ok((await view('manager')).enrollments.find((e) => e.id === nb.enrollmentId).status === 'passed', 'passed after retest');
ok((await post('reception', { type: 'issueLicense', enrollmentId: nb.enrollmentId })).status === 400, 'license refused while balance open');
ok((await post('finance', { type: 'addPayment', enrollmentId: nb.enrollmentId, amount: 9999, method: 'card', key: key() })).status === 400, 'payment above balance refused');
ok((await post('finance', { type: 'addPayment', enrollmentId: nb.enrollmentId, amount: 10, method: 'cheque', key: key() })).status === 400, 'unknown method refused');
ok((await post('finance', { type: 'addPayment', enrollmentId: nb.enrollmentId, amount: 10, method: 'cash', date: L.addDays(today, 1), key: key() })).status === 400, 'future payment refused');
const payr = (await post('finance', { type: 'addPayment', enrollmentId: nb.enrollmentId, amount: 6000, method: 'card', key: key() })).j.result;
ok(payr && payr.balance === 0, 'full payment closes the balance');
ok((await post('reception', { type: 'issueLicense', enrollmentId: nb.enrollmentId })).status === 200, 'reception issues the license');
const lic = (await view('manager')).enrollments.find((e) => e.id === nb.enrollmentId);
ok(lic.status === 'licensed' && lic.licensedAt && lic.licenseExpiry, 'licensed with issue date and expiry');
ok((await post('instructor', { type: 'logLesson', enrollmentId: nb.enrollmentId, kind: 'practical', carId: 'car1', key: key() })).status === 400, 'licensed enrollment takes no lessons');
ok((await post('manager', { type: 'cancelEnrollment', enrollmentId: nb.enrollmentId })).status === 400, 'licensed enrollment cannot be cancelled');
// cancel flow with refund insight
const c1 = (await post('reception', newEnroll())).j.result;
await post('reception', { type: 'addPayment', enrollmentId: c1.enrollmentId, amount: 1500, method: 'cash', key: key() });
ok((await post('manager', { type: 'cancelEnrollment', enrollmentId: c1.enrollmentId })).status === 200, 'manager cancels a paid enrollment');
ok((await view('manager')).insights.some((i) => i.kind === 'refund_owed' && i.enrollmentId === c1.enrollmentId && i.amount === 1500), 'refund insight shows the paid amount');
ok((await post('reception', { type: 'addPayment', enrollmentId: c1.enrollmentId, amount: 10, method: 'cash', key: key() })).status === 400, 'cancelled enrollment takes no payments');
const idem = newEnroll(); idem.key = 'e2e-idem-fixed-key';
const i1 = await post('reception', idem); const i2 = await post('reception', idem);
ok(i1.status === 200 && i2.status === 200 && i2.j.result.duplicate === true, 'idempotency key replays as duplicate');
ok((await post('reception', { ...newEnroll(), key: 'abc' })).status === 400, 'short idempotency key: 400');

// ---------- browser: login and role lanes ----------
const p = await newPage();
await p.goto(U + '/', { waitUntil: 'networkidle0' });
ok((await body(p)).includes('1111'), 'sign-in lists demo roles with PINs');
ok((await p.$('#pin')) !== null, 'PIN input present');
await login(p, '1111');
let tx = await body(p);
ok(/manager|مدير/i.test(tx), 'manager lands on dashboard');
ok(!bare.test(tx), 'dashboard: no undefined/NaN');
await go(p, 'enrollments'); tx = await body(p);
ok(tx.includes('QY-'), 'enrollments show codes');
ok(!bare.test(tx), 'enrollments: no undefined/NaN');
await go(p, 'students'); tx = await body(p);
ok(!bare.test(tx), 'students: no undefined/NaN');
await go(p, 'payments'); tx = await body(p);
ok(/EGP|ج/.test(tx), 'payments page shows money');
await go(p, 'reports'); tx = await body(p);
ok(/2026|٢٠٢٦/.test(tx), 'reports show months');
await go(p, 'audit'); tx = await body(p);
ok(/enroll|addPayment|reset/.test(tx), 'audit log records actions');

// reception enrolls a student through the UI
await go(p, 'enrollments');
await p.evaluate(() => [...document.querySelectorAll('[data-act]')].find((x) => x.dataset.act === 'enroll-new').click());
await sleep(400);
ok((await p.$('.modal')) !== null, 'enroll modal opens');
await p.select('#f-package', 'pk3');
await p.evaluate(() => document.querySelector('.modal [data-act="enroll-save"]').click());
await sleep(700);
tx = await body(p);
ok(tx.includes('QY-'), 'enrollment saved and listed');
ok(!bare.test(tx), 'enrollment saved without artifacts');

// reception lane
const pa = await newPage(); await login(pa, '2222');
ok(!/Audit|التدقيق/.test(await pa.evaluate(() => document.querySelector('.nav').innerText)), 'reception nav has no audit');
ok(!/Reports|التقارير/.test(await pa.evaluate(() => document.querySelector('.nav').innerText)), 'reception nav has no reports');
tx = await body(pa);
ok(/EGP|ج/.test(tx), 'reception sees money on dashboard');

// finance lane
const pf = await newPage(); await login(pf, '3333');
await go(pf, 'payments'); tx = await body(pf);
ok(/Cash|Card|Transfer|نقد|بطاقة|تحويل/.test(tx), 'finance sees payment methods');
await pf.evaluate(() => [...document.querySelectorAll('[data-act]')].find((x) => x.dataset.act === 'e-pay').click());
await sleep(400);
ok((await pf.$('#f-method')) !== null, 'payment modal has a method select');
await pf.select('#f-method', 'transfer');
await pf.evaluate(() => document.querySelector('.modal [data-act="pay-save"]').click());
await sleep(700);
ok(!bare.test(await body(pf)), 'payment saved without artifacts');
await go(pf, 'students'); await sleep(300);
ok(!(await pf.evaluate(() => location.hash)).includes('students'), 'finance redirected away from students');

// instructor lane
const pd = await newPage(); await login(pd, '4444');
tx = await body(pd);
ok(!/EGP|ج\.م/.test(tx), 'instructor dashboard has no money');
await go(pd, 'enrollments'); tx = await body(pd);
ok(tx.includes('QY-'), 'instructor sees enrollments');
ok(!/EGP|ج\.م/.test(tx), 'instructor enrollments have no money');
await go(pd, 'payments'); await sleep(300);
ok(!(await pd.evaluate(() => location.hash)).includes('payments'), 'instructor redirected away from payments');

// examiner lane
const pl = await newPage(); await login(pl, '5555');
tx = await body(pl);
ok(!/EGP|ج\.م/.test(tx), 'examiner dashboard has no money');
await go(pl, 'enrollments'); tx = await body(pl);
ok(tx.includes('QY-'), 'examiner sees the test queue');
ok(!/EGP|ج\.م/.test(tx), 'examiner enrollments have no money');
ok(await pl.evaluate(() => [...document.querySelectorAll('.pill')].every((x) => !/Licensed|رخصة صادرة/.test(x.innerText))), 'examiner sees no licensed enrollments');
await go(pl, 'payments'); await sleep(300);
ok(!(await pl.evaluate(() => location.hash)).includes('payments'), 'examiner redirected away from payments');

// XSS hygiene
await post('manager', { type: 'addStudent', name: '<img src=x onerror=alert(1)> Hacker', phone: '0100', key: key() });
const px = await newPage(); await login(px, '1111'); await go(px, 'students');
const xtx = await px.evaluate(() => document.body.innerHTML);
ok(!xtx.includes('<img src=x onerror'), 'student name is escaped in the DOM');

// Arabic RTL
const pr = await newPage(); await login(pr, '1111', 'ar');
ok((await pr.evaluate(() => document.documentElement.dir)) === 'rtl', 'arabic renders RTL');
ok((await body(pr)).includes('الاشتراكات'), 'arabic nav translated');
await go(pr, 'enrollments');
ok(!bare.test(await body(pr)), 'arabic enrollments: no undefined/NaN');

// mobile width
const pm = await newPage(390, 844); await login(pm, '1111');
ok((await pm.evaluate(() => document.documentElement.scrollWidth)) <= 390 + 2, 'no horizontal scroll at 390px');
await go(pm, 'reports');
ok((await pm.evaluate(() => document.documentElement.scrollWidth)) <= 390 + 2, 'reports fit 390px');

ok(errs.length === 0, 'zero page errors' + (errs.length ? ': ' + errs.slice(0, 3).join(' | ') : ''));

await post('manager', { type: 'reset' });
console.log(`\n${pass} passed, ${fail} failed`);
await b.close();
process.exit(fail ? 1 : 0);
