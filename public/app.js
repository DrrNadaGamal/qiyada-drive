// Qiyada single-page app. Every action goes to /api/data; the server is the authority.
import * as L from './logic.js';
import { STR, SRV } from './i18n.js';

const LS = { get: (k, d) => { try { const v = localStorage.getItem('qy-' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set: (k, v) => localStorage.setItem('qy-' + k, JSON.stringify(v)), del: (k) => localStorage.removeItem('qy-' + k) };
const S = { lang: new URLSearchParams(location.search).get('lang') || LS.get('lang', 'en'), token: LS.get('token', null), me: LS.get('me', null), data: null, busy: false, modal: null, filter: 'active' };
const ar = () => S.lang === 'ar';
const t = (k) => (STR[S.lang] && STR[S.lang][k]) ?? STR.en[k] ?? k;
const srvErr = (m) => { const map = SRV[S.lang]; if (map && m) for (const [re, ar2] of map) { const x = m.match(re); if (x) return ar2.replace('$1', x[1] || ''); } return m || ''; };
const nf = (n, d = 0) => Number(n).toLocaleString(ar() ? 'ar-EG' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const egp = (n) => `${nf(n)} ${t('cur')}`;
const dF = (k) => k ? new Date(k + 'T12:00:00Z').toLocaleDateString(ar() ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short' }) : '';
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.querySelector(id);
const D = () => S.data;
const role = () => S.me?.role;
const nm = (o) => (ar() && o?.nameAr ? o.nameAr : o?.name) || '';

const NAV = {
  manager: ['dashboard', 'enrollments', 'students', 'payments', 'reports', 'audit'],
  reception: ['dashboard', 'enrollments', 'students', 'payments'],
  finance: ['dashboard', 'enrollments', 'payments', 'reports'],
  instructor: ['dashboard', 'enrollments'],
  examiner: ['dashboard', 'enrollments'],
};
const route = () => {
  const r = (location.hash.replace(/^#\//, '') || '').split('?')[0];
  if (!S.token || !S.me) return 'login';
  const allowed = NAV[role()] || [];
  return allowed.includes(r) ? r : allowed[0];
};
const isMoney = () => ['manager', 'reception', 'finance'].includes(role());
const canFront = () => ['manager', 'reception'].includes(role());
const canCoach = () => ['manager', 'instructor'].includes(role());
const canExam = () => ['manager', 'examiner'].includes(role());
const canPay = () => ['manager', 'reception', 'finance'].includes(role());

// ---------- api ----------
async function api(method, op) {
  let r;
  try { r = await fetch('/api/data', { method, headers: { 'content-type': 'application/json', ...(S.token ? { authorization: 'Bearer ' + S.token } : {}) }, body: op ? JSON.stringify({ op }) : undefined }); }
  catch { throw new Error('Network error'); }
  const j = await r.json().catch(() => null);
  if (r.status === 401 && !(op && op.type === 'login')) { logout(false); throw new Error(srvErr('Sign in again')); }
  if (!r.ok) { const e = new Error(srvErr(j?.error) || 'Server error'); e.status = r.status; throw e; }
  return j;
}
async function refresh() { S.data = await api('GET'); }
async function doOp(op, msg) {
  if (S.busy) return null;
  S.busy = true;
  try { const j = await api('POST', op); S.data = j; if (msg) toast(msg); return j.result || {}; }
  catch (e) { toast(e.message, true); return null; } finally { S.busy = false; }
}
function toast(msg, bad) {
  const el = $('#toast'); el.innerHTML = `<div class="${bad ? 'err' : ''}">${esc(msg)}</div>`;
  clearTimeout(toast._t); toast._t = setTimeout(() => (el.innerHTML = ''), 4500);
}
function logout(reload = true) {
  LS.del('token'); LS.del('me'); S.token = null; S.me = null; S.data = null; S.modal = null;
  if (reload) { location.hash = '#/'; render(); }
}

// ---------- small views ----------
const pill = (txt, cls = '') => `<span class="pill ${cls}">${esc(txt)}</span>`;
const sel = (id, list, cur, extra = '') => `<select id="${id}" ${extra}>${list.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(cur) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
const field = (id, label, inner) => `<div class="f"><label for="${id}">${esc(label)}</label>${inner}</div>`;
const inp = (id, label, v = '', attrs = '') => field(id, label, `<input id="${id}" value="${esc(v)}" ${attrs}>`);
const val = (id) => $(id)?.value?.trim() ?? '';
const num = (id) => (val(id) === '' ? NaN : Number(val(id)));
const tbl = (head, rows, empty) => `<div class="tw"><table><thead><tr>${head.map((h) => `<th${h[1] ? ' class="num"' : ''}>${esc(Array.isArray(h) ? h[0] : h)}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}" class="empty">${esc(empty || t('noRows'))}</td></tr>`}</tbody></table></div>`;
const modalBg = (inner, wide) => `<div class="modal-bg" data-act="bg"><div class="modal${wide ? ' wide' : ''}" role="dialog" aria-modal="true">${inner}</div></div>`;
const mhead = (title) => `<div class="mhead"><h3>${esc(title)}</h3><button class="btn sm ghost2" data-act="bg" aria-label="Close">✕</button></div>`;

const LOGO = `<svg viewBox="0 0 48 48" aria-hidden="true"><rect width="48" height="48" rx="12" fill="rgba(255,255,255,.12)"/><circle cx="24" cy="24" r="12" fill="none" stroke="#e8b04b" stroke-width="3"/><circle cx="24" cy="24" r="3.5" fill="#e8b04b"/><path d="M24 15.5v6M14.5 28.5l5-3M33.5 28.5l-5-3" stroke="#e8b04b" stroke-width="3" stroke-linecap="round"/></svg>`;
function shell(inner) {
  const tt = D().reports.totals;
  const nav = NAV[role()].map((r) => `<a href="#/${r}" class="${route() === r ? 'on' : ''}">${esc(t('nav.' + r))}${r === 'enrollments' && tt.testQueue ? ` <b class="dot">${tt.testQueue}</b>` : ''}</a>`).join('');
  return `<div class="top"><a class="brand" href="#/${NAV[role()][0]}">${LOGO}<span>Qiyada<small>${esc(t('app.tag'))}</small></span></a>
    <nav class="nav">${nav}</nav><div class="tools"><span class="pill">${esc(t('role.' + role()))} · ${esc(nm(S.me))}</span>
    <button class="btn ghost sm" data-act="lang">${ar() ? 'English' : 'العربية'}</button><button class="btn ghost sm" data-act="logout">${esc(t('signin.out'))}</button></div></div><main>${inner}</main>${modalHtml()}`;
}
function loginPage() {
  return `<main class="login"><div class="card login-card"><div class="brand big">${LOGO}<span>Qiyada<small>${esc(t('app.tag'))}</small></span></div>
    <h1>${esc(t('signin.title'))}</h1><p class="muted">${esc(t('signin.pick'))}</p>
    <div class="demo-users">${L.DEMO_USERS.map((u) => `<button class="btn" data-act="pin" data-pin="${u.pin}"><span>${esc(ar() ? u.labelAr : u.label)}</span><b>${u.pin}</b></button>`).join('')}</div>
    <div class="f"><label for="pin">${esc(t('signin.pin'))}</label><input id="pin" class="big" inputmode="numeric" autocomplete="off" maxlength="4" placeholder="••••"></div>
    <button class="btn pri big" data-act="login" style="width:100%">${esc(t('signin.go'))}</button>
    <div class="row" style="margin-top:.4rem"><button class="btn sm" data-act="lang">${ar() ? 'English' : 'العربية'}</button></div></div></main>`;
}

// ---------- insights ----------
function insightText(i) {
  if (i.kind === 'registered_stale' || i.kind === 'training_stale' || i.kind === 'passed_stale' || i.kind === 'license_expiring') return esc(i.code) + ' · ' + esc(i.name || '') + ': ' + t('ins.' + i.kind).replace('{n}', nf(i.days));
  if (i.kind === 'test_pending') return esc(i.code) + ' · ' + esc(i.name || '') + ': ' + t('ins.test_pending');
  if (i.kind === 'passed_unpaid' || i.kind === 'refund_owed') return esc(i.code) + ': ' + t('ins.' + i.kind).replace('{a}', egp(i.amount));
  return i.kind;
}
const INS_PILL = {
  registered_stale: ['nav.enrollments', 'warn'], training_stale: ['nav.enrollments', 'off'], test_pending: ['nav.enrollments', 'ice'],
  passed_unpaid: ['nav.payments', 'off'], passed_stale: ['nav.enrollments', 'off'], license_expiring: ['nav.enrollments', 'ice'], refund_owed: ['nav.payments', 'bad'],
};
const insPill = (k) => { const [label, cls] = INS_PILL[k] || ['nav.dashboard', '']; return pill(t(label), cls); };

// ---------- dashboard ----------
const kpi = (n, l, s = '', cls = '') => `<div class="card kpi ${cls}"><div class="n">${esc(n)}</div><div class="l">${esc(l)}</div>${s ? `<div class="s">${esc(s)}</div>` : ''}</div>`;
const STAGE_PILL = { registered: 'warn', theory: 'ice', practical: 'ice', test_ready: 'off', passed: 'on', licensed: '', cancelled: 'off' };
function pgDashboard() {
  const d = D(), tt = d.reports.totals;
  const board = d.enrollments.filter((e) => !['licensed', 'cancelled'].includes(e.status)).slice(0, 8);
  let kpis;
  if (role() === 'examiner') kpis = [kpi(nf(tt.testQueue || 0), t('k.testQueue'), '', tt.testQueue ? 'warn' : '')];
  else {
    kpis = [`${kpi(nf(tt.activeEnrollments), t('k.activeEnrollments'))}${kpi(nf(tt.inTheory), t('k.inTheory'))}${kpi(nf(tt.inPractical), t('k.inPractical'))}${kpi(nf(tt.testQueue), t('k.testQueue'), '', tt.testQueue ? 'warn' : '')}${kpi(nf(tt.passedCount), t('k.passedCount'))}${kpi(nf(tt.passedUnpaid), t('k.passedUnpaid'), '', tt.passedUnpaid ? 'warn' : '')}`];
    if (isMoney()) kpis.push(kpi(egp(tt.bookedThisMonth), t('k.booked')) + kpi(egp(tt.collectedThisMonth), t('k.collected')) + kpi(egp(tt.outstanding), t('k.outstanding'), '', tt.outstanding ? 'warn' : ''));
  }
  return `<div class="bar"><h1>${esc(t('nav.dashboard'))}</h1></div>
  <div class="grid kpis">${kpis.join('')}</div>
  <div class="grid two" style="margin-top:1rem">
  <section class="card"><h2>${esc(t('dash.active'))}</h2>${board.map((e) => `<div class="mrow"><div><b>${esc(e.code)}</b> <span class="small muted">${esc(e.studentName)} · ${esc(e.packageName)}</span></div><span class="small">${pill(t('st.' + e.status), STAGE_PILL[e.status])}</span></div>`).join('') || `<p class="empty">${esc(t('noRows'))}</p>`}</section>
  <section class="card"><h2>${esc(t('insights'))}</h2>${d.insights.length ? d.insights.map((i) => `<div class="att-row"><span>${insPill(i.kind)} ${insightText(i)}</span></div>`).join('') : `<p class="empty">${esc(t('none'))}</p>`}</section></div>`;
}

// ---------- enrollments ----------
function pkOf(e) { return (D().packages || []).find((p) => p.id === e.packageId) || { theoryLessons: 0, drivingLessons: 0 }; }
function lessonsText(e) {
  const pk = pkOf(e);
  const parts = [];
  if (pk.theoryLessons) parts.push(`${nf(e.theoryDone)}/${nf(pk.theoryLessons)} ${t('lk.theory')}`);
  parts.push(`${nf(e.drivingDone)}/${nf(pk.drivingLessons)} ${t('lk.practical')}`);
  return parts.join(' · ');
}
function pgEnrollments() {
  const d = D();
  const FILTERS = ['active', 'tests', 'licensed', 'cancelled', 'all'];
  let es = d.enrollments;
  if (S.filter === 'active') es = es.filter((x) => !['licensed', 'cancelled'].includes(x.status));
  else if (S.filter === 'tests') es = es.filter((x) => x.status === 'test_ready');
  else if (['licensed', 'cancelled'].includes(S.filter)) es = es.filter((x) => x.status === S.filter);
  es = es.slice(0, 50);
  const head = [[t('th.code')], [t('th.student')], [t('th.package')], [t('th.lessons')]];
  if (isMoney()) head.push([t('th.quote'), 1], [t('th.paid'), 1], [t('th.outstanding'), 1]);
  head.push([t('th.status')], [t('th.actions')]);
  const rows = es.map((e) => {
    let cells = `<td><b>${esc(e.code)}</b></td><td>${esc(e.studentName)}</td><td>${esc(e.packageName)}<br><span class="small muted">${esc(t('tr.' + e.transmission))}</span></td><td class="small">${esc(lessonsText(e))}</td>`;
    if (isMoney()) cells += `<td class="num">${egp(e.quote)}</td><td class="num">${egp(e.paid)}</td><td class="num">${e.balance ? `<b style="color:var(--bad)">${egp(e.balance)}</b>` : egp(0)}</td>`;
    let extra = '';
    if (e.status === 'test_ready' && e.testDate) extra = `<br><span class="small muted">${esc(t('th.testDate'))} ${esc(dF(e.testDate))}</span>`;
    if (e.status === 'licensed' && e.licenseExpiry) extra = `<br><span class="small muted">${esc(t('th.license'))} ${esc(dF(e.licenseExpiry))}</span>`;
    cells += `<td>${pill(t('st.' + e.status), STAGE_PILL[e.status])}${extra}</td>`;
    cells += `<td class="rowact">${enrollActions(e)}</td>`;
    return `<tr>${cells}</tr>`;
  });
  return `<div class="bar"><h1>${esc(t('nav.enrollments'))}</h1><div class="bar-act">${FILTERS.map((f) => `<button class="chip ${S.filter === f ? 'on' : ''}" data-act="tfilter" data-v="${f}">${esc(t('ev.f' + f.charAt(0).toUpperCase() + f.slice(1)))}</button>`).join('')}${canFront() ? `<button class="btn pri sm" data-act="enroll-new">${esc(t('ev.new'))}</button>` : ''}</div></div>
  ${tbl(head, rows)}`;
}
function enrollActions(e) {
  const b = (act, label, extra = '') => `<button class="btn sm ghost2" data-act="${act}" data-id="${e.id}" ${extra}>${esc(label)}</button>`;
  const out = [];
  if (['licensed', 'cancelled'].includes(e.status)) return '';
  const pk = pkOf(e);
  if (e.status === 'registered' && canFront()) out.push(b('e-start', t('act.start')));
  if (e.status === 'theory' && canCoach()) { out.push(b('e-lesson', t('act.logLesson'))); if (e.theoryDone >= pk.theoryLessons) out.push(b('e-finish', t('act.finishTheory'))); }
  if (e.status === 'practical') {
    if (canCoach()) out.push(b('e-lesson', t('act.logLesson')));
    if (canFront() && e.drivingDone >= pk.drivingLessons) out.push(b('e-schedule', t('act.scheduleTest')));
  }
  if (e.status === 'test_ready' && canExam()) { out.push(b('e-pass', t('act.pass'))); out.push(b('e-fail', t('act.fail'))); }
  if (e.status === 'passed' && canFront()) out.push(b('e-license', t('act.issueLicense')));
  if (canPay()) out.push(b('e-pay', t('act.pay')));
  if (role() === 'manager') out.push(b('e-cancel', t('act.cancel')));
  return out.join('');
}

// ---------- students ----------
function pgStudents() {
  const d = D();
  const rows = d.students.map((c) => `<tr><td><b>${esc(c.name)}</b></td><td>${esc(c.phone)}</td><td class="num">${nf(c.enrollments)}</td>${isMoney() ? `<td class="num">${egp(c.booked)}</td><td class="num">${egp(c.paid)}</td>` : ''}<td class="rowact">${canFront() ? `<button class="btn sm ghost2" data-act="st-edit" data-id="${c.id}">${esc(t('btn.edit'))}</button>` : ''}</td></tr>`);
  return `<div class="bar"><h1>${esc(t('nav.students'))}</h1>${canFront() ? `<div class="bar-act"><button class="btn pri sm" data-act="student-new">${esc(t('cl.newStudent'))}</button></div>` : ''}</div>
  ${tbl([[t('th.name')], [t('th.phone')], [t('th.enrollments'), 1], ...(isMoney() ? [[t('th.booked'), 1], [t('th.paid'), 1]] : []), ['']], rows)}`;
}

// ---------- payments ----------
const PAY_METHODS = ['card', 'cash', 'transfer'];
function pgPayments() {
  const d = D();
  const rows = d.payments.slice(0, 40).map((p) => `<tr><td>${esc(dF(p.date))}</td><td><b>${esc(p.code)}</b></td><td>${esc(p.studentName)}</td><td>${esc(t('pay.' + p.method))}</td><td class="num">${egp(p.amount)}</td></tr>`);
  const due = d.enrollments.filter((e) => !['licensed', 'cancelled'].includes(e.status)).sort((a, b) => b.balance - a.balance).slice(0, 12);
  const dueRows = due.map((e) => `<tr><td><b>${esc(e.code)}</b></td><td>${esc(e.studentName)}</td><td>${esc(e.packageName)}</td><td class="num">${e.balance > 0 ? `<b style="color:var(--bad)">${egp(e.balance)}</b>` : egp(0)}</td><td class="rowact">${e.balance > 0 && canPay() ? `<button class="btn sm ghost2" data-act="e-pay" data-id="${e.id}">${esc(t('act.pay'))}</button>` : ''}</td></tr>`);
  return `<div class="bar"><h1>${esc(t('nav.payments'))}</h1></div>
  <section class="card"><h2>${esc(t('pay.due'))}</h2>${tbl([[t('th.code')], [t('th.student')], [t('th.package')], [t('th.outstanding'), 1], ['']], dueRows)}</section>
  <section class="card" style="margin-top:1rem"><h2>${esc(t('pay.recent'))}</h2>${tbl([[t('th.date')], [t('th.code')], [t('th.student')], [t('th.method')], [t('th.amount'), 1]], rows)}</section>`;
}

// ---------- reports ----------
function bars(vals) { const mx = Math.max(1, ...vals); return vals.map((v) => `<span class="bar-v" title="${nf(v)}" style="height:${Math.max(2, Math.round((v / mx) * 60))}px"></span>`).join(''); }
function pgReports() {
  const r = D().reports;
  const mrows = r.byMonth.map((m) => `<tr><td>${esc(m.month)}</td><td class="num">${nf(m.enrollments)}</td>${isMoney() ? `<td class="num">${egp(m.booked)}</td><td class="num">${egp(m.collected)}</td>` : ''}</tr>`);
  const krows = r.perPackage.map((k) => `<tr><td><b>${esc(k.name)}</b></td><td class="num">${nf(k.enrollments)}</td>${isMoney() ? `<td class="num">${egp(k.booked)}</td><td class="num">${egp(k.collected)}</td>` : ''}</tr>`);
  return `<div class="bar"><h1>${esc(t('nav.reports'))}</h1></div>
  <div class="grid two">
    <div class="card"><div class="bar"><h2>${esc(t('rep.monthly'))}</h2><span class="muted">${esc(t('rep.booked'))}</span></div><div class="bars">${bars(r.byMonth.map((m) => (isMoney() ? m.booked : m.enrollments)))}</div>
    ${tbl([[t('th.month')], [t('th.enrollments'), 1], ...(isMoney() ? [[t('th.booked'), 1], [t('th.collected'), 1]] : [])], mrows)}</div>
    <div class="card"><div class="bar"><h2>${esc(t('rep.packages'))}</h2></div>${tbl([[t('th.package')], [t('th.enrollments'), 1], ...(isMoney() ? [[t('th.booked'), 1], [t('th.collected'), 1]] : [])], krows)}</div>
  </div>`;
}

// ---------- audit ----------
function pgAudit() {
  const rows = D().audit.slice(0, 60).map((a) => `<tr><td class="small">${esc(new Date(a.ts).toLocaleString(ar() ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}</td><td>${esc(a.name)}</td><td><b>${esc(a.action)}</b></td><td class="small">${esc(a.detail)}</td></tr>`);
  return `<div class="bar"><h1>${esc(t('nav.audit'))}</h1></div>${tbl([[t('th.time')], [t('th.user')], [t('th.action')], [t('th.detail')]], rows)}`;
}

// ---------- modals ----------
function openModal(name, extra = {}) { S.modal = { name, ...extra }; render(); }
function modalHtml() {
  if (!S.modal || !S.token) return '';
  const d = D(), m = S.modal;
  const submit = (act, label) => `<div class="row" style="margin-top:.6rem"><button class="btn pri" data-act="${act}">${esc(label)}</button></div>`;
  if (m.name === 'enroll') {
    const students = d.students.map((c) => [c.id, c.name]);
    const pkgs = d.packages.map((p) => [p.id, `${p.name} · ${nf(p.price)} ${t('cur')}`]);
    return modalBg(`${mhead(t('ev.new'))}${field('f-student', t('th.student'), sel('f-student', students, students[0]?.[0]))}${field('f-package', t('th.package'), sel('f-package', pkgs, pkgs[0]?.[0]))}${inp('f-notes', t('th.notes'), '')}${submit('enroll-save', t('btn.save'))}`);
  }
  if (m.name === 'student') {
    const c = m.id ? d.students.find((x) => x.id === m.id) : null;
    return modalBg(`${mhead(c ? t('btn.edit') : t('cl.newStudent'))}${inp('f-name', t('th.name'), c?.name || '')}${inp('f-phone', t('th.phone'), c?.phone || '')}${inp('f-notes', t('th.notes'), c?.notes || '')}${submit('student-save', t('btn.save'))}`);
  }
  if (m.name === 'lesson') {
    const e = d.enrollments.find((x) => x.id === m.id);
    if (!e) { S.modal = null; return ''; }
    const kind = e.status === 'theory' ? 'theory' : 'practical';
    const cars = (d.cars || []).filter((c) => c.transmission === e.transmission).map((c) => [c.id, `${c.model} · ${c.plate}`]);
    return modalBg(`${mhead(t('act.logLesson'))}<p class="small">${esc(e.code)} · ${esc(e.studentName)} · ${esc(t('lk.' + kind))}</p>${inp('f-date', t('th.date'), d.today, 'type="date"')}${kind === 'practical' ? field('f-car', t('th.car'), sel('f-car', cars, cars[0]?.[0])) : ''}${submit('lesson-save', t('btn.save'))}`);
  }
  if (m.name === 'schedule') {
    const e = d.enrollments.find((x) => x.id === m.id);
    if (!e) { S.modal = null; return ''; }
    return modalBg(`${mhead(t('act.scheduleTest'))}<p class="small">${esc(e.code)} · ${esc(e.studentName)} · ${esc(lessonsText(e))}</p>${inp('f-testdate', t('th.testDate'), '', 'type="date"')}${submit('sched-save', t('act.scheduleTest'))}`);
  }
  if (m.name === 'fail') {
    const e = d.enrollments.find((x) => x.id === m.id);
    if (!e) { S.modal = null; return ''; }
    return modalBg(`${mhead(t('act.fail'))}<p class="small">${esc(e.code)} · ${esc(e.studentName)}</p>${inp('f-note', t('th.notes'), '')}${submit('fail-save', t('act.fail'))}`);
  }
  if (m.name === 'pay') {
    const e = d.enrollments.find((x) => x.id === m.id);
    if (!e) { S.modal = null; return ''; }
    return modalBg(`${mhead(t('pay.record'))}<p class="small">${esc(e.code)} · ${esc(e.studentName)} · ${esc(t('th.outstanding'))} <b>${egp(e.balance)}</b></p>${inp('f-amount', t('th.amount'), Math.max(0, e.balance) || '', 'type="number" min="1"')}${field('f-method', t('th.method'), sel('f-method', PAY_METHODS.map((x) => [x, t('pay.' + x)]), 'card'))}${submit('pay-save', t('pay.record'))}`);
  }
  return '';
}

// ---------- render ----------
const PAGES = { dashboard: pgDashboard, enrollments: pgEnrollments, students: pgStudents, payments: pgPayments, reports: pgReports, audit: pgAudit };
function render() {
  document.documentElement.lang = S.lang;
  document.documentElement.dir = ar() ? 'rtl' : 'ltr';
  document.title = 'Qiyada';
  if (!S.token || !S.me) { $('#app').innerHTML = loginPage(); return; }
  if (!S.data) { $('#app').innerHTML = `<main class="login"><div class="card">${esc(t('loading'))}</div></main>`; return; }
  const r = route();
  const want = '#/' + r;
  if (location.hash !== want) history.replaceState(null, '', want);
  $('#app').innerHTML = shell((PAGES[r] || pgDashboard)());
}

// ---------- actions ----------
function confirmBox(msg) { return new Promise((res) => { const bg = document.createElement('div'); bg.className = 'modal-bg'; bg.innerHTML = `<div class="modal" role="alertdialog" aria-modal="true"><p style="margin-bottom:1rem">${esc(msg)}</p><div class="row"><button class="btn danger" data-x="y">${esc(t('btn.yes'))}</button><button class="btn ghost2" data-x="n">${esc(t('btn.no'))}</button></div></div>`; document.body.append(bg); bg.addEventListener('click', (ev) => { const x = ev.target.closest('[data-x]'); if (!x) return; bg.remove(); res(x.dataset.x === 'y'); }); }); }

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const A = {
    lang: () => { S.lang = ar() ? 'en' : 'ar'; LS.set('lang', S.lang); render(); },
    logout: () => logout(),
    bg: () => { if (!el.closest('.modal') || el === e.target || el.dataset.act === 'bg') { S.modal = null; render(); } },
    login: async () => {
      try { const r = await api('POST', { type: 'login', pin: val('#pin') }); S.token = r.token; S.me = r.me; LS.set('token', r.token); LS.set('me', r.me); await refresh(); toast(t('signin.welcome').replace('{name}', nm(r.me))); history.replaceState(null, '', '#/' + NAV[r.me.role][0]); render(); }
      catch (err) { toast(err.message, true); }
    },
    pin: () => { $('#pin').value = el.dataset.pin; $('#pin').focus(); },
    tfilter: () => { S.filter = el.dataset.v; render(); },
    'enroll-new': () => openModal('enroll'),
    'enroll-save': async () => {
      const body = { type: 'enroll', studentId: val('#f-student'), packageId: val('#f-package'), notes: val('#f-notes') || undefined };
      const r = await doOp(body, t('toast.saved')); if (r) { S.modal = null; render(); }
    },
    'e-start': async () => { const r = await doOp({ type: 'startTraining', enrollmentId: el.dataset.id }, t('toast.started')); if (r) render(); },
    'e-lesson': () => openModal('lesson', { id: el.dataset.id }),
    'lesson-save': async () => {
      const e = D().enrollments.find((x) => x.id === S.modal.id);
      const kind = e.status === 'theory' ? 'theory' : 'practical';
      const body = { type: 'logLesson', enrollmentId: S.modal.id, kind, date: val('#f-date') || undefined, carId: kind === 'practical' ? val('#f-car') : undefined };
      const r = await doOp(body, t('toast.lesson')); if (r) { S.modal = null; render(); }
    },
    'e-finish': async () => { const r = await doOp({ type: 'finishTheory', enrollmentId: el.dataset.id }, t('toast.saved')); if (r) render(); },
    'e-schedule': () => openModal('schedule', { id: el.dataset.id }),
    'sched-save': async () => {
      if (!val('#f-testdate')) return toast(t('toast.fill'), true);
      const r = await doOp({ type: 'scheduleTest', enrollmentId: S.modal.id, date: val('#f-testdate') }, t('toast.scheduled')); if (r) { S.modal = null; render(); }
    },
    'e-pass': async () => { const r = await doOp({ type: 'recordTest', enrollmentId: el.dataset.id, pass: true }, t('toast.recorded')); if (r) render(); },
    'e-fail': () => openModal('fail', { id: el.dataset.id }),
    'fail-save': async () => { const r = await doOp({ type: 'recordTest', enrollmentId: S.modal.id, pass: false, note: val('#f-note') || undefined }, t('toast.recorded')); if (r) { S.modal = null; render(); } },
    'e-license': async () => { const r = await doOp({ type: 'issueLicense', enrollmentId: el.dataset.id }, t('toast.licensed')); if (r) render(); },
    'e-cancel': async () => { if (await confirmBox(t('confirm.cancel'))) { const r = await doOp({ type: 'cancelEnrollment', enrollmentId: el.dataset.id }, t('toast.saved')); if (r) render(); } },
    'e-pay': () => openModal('pay', { id: el.dataset.id }),
    'pay-save': async () => { if (!(num('#f-amount') > 0)) return toast(t('toast.fill'), true); const r = await doOp({ type: 'addPayment', enrollmentId: S.modal.id, amount: num('#f-amount'), method: val('#f-method') }, t('toast.paid')); if (r) { S.modal = null; render(); } },
    'student-new': () => openModal('student'),
    'st-edit': () => openModal('student', { id: el.dataset.id }),
    'student-save': async () => {
      const body = S.modal.id ? { type: 'updateStudent', studentId: S.modal.id, name: val('#f-name'), phone: val('#f-phone'), notes: val('#f-notes') } : { type: 'addStudent', name: val('#f-name'), phone: val('#f-phone'), notes: val('#f-notes') };
      if (!body.name) return toast(t('toast.fill'), true);
      const r = await doOp(body, t('toast.saved')); if (r) { S.modal = null; render(); }
    },
  };
  if (A[act]) A[act]();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.modal) { S.modal = null; render(); }
  if (e.key === 'Enter' && $('#pin') && document.activeElement === $('#pin')) $('[data-act="login"]')?.click();
});
window.addEventListener('hashchange', () => { if (S.token) { S.modal = null; render(); } });

// ---------- boot ----------
(async () => {
  render();
  if (S.token) { try { await refresh(); } catch { /* login again */ } render(); }
})();
