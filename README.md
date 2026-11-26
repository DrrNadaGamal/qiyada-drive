# Qiyada (قيادة)

Operations for an Egyptian driving school: student records, enrollments that move from registration through theory lessons, driving lessons, the road test and license issuance, a training car fleet split by transmission, payments against each enrollment's balance, monthly money reports per package, and an audit log. Bilingual (English / Arabic, RTL), five PIN-based roles for the demo.

**Live demo:** https://qiyada-drive.vercel.app

Product direction, scope and delivery: Nada Gamal

## The demo school

One shared demo school: ten students, twenty-four enrollments across a year of history and the current week (licensed graduates, one registration that never started, a student mid-theory, one mid-driving, two waiting on their road test, two who passed but never collected their license, one passed with a balance still open, and one cancellation that still owes a refund) and twelve months of payments. Four training cars, two manual and two automatic. The data is deterministic: a fresh instance always starts from the same seed.

## Roles

Sign in with a PIN (public on the sign-in screen, this is a demo):

| PIN | Role | Can do |
| --- | --- | --- |
| 1111 | School manager | Everything: students, enrollments, lessons, tests, licenses, cancellations, payments, reports and the audit log |
| 2222 | Reception | Students, enrollments, starts training, schedules tests, issues licenses, takes payments. No lesson logging, no test results, no cancellations, no audit |
| 3333 | Finance | Payments and reports. No enrollments page, no students page, no audit |
| 4444 | Instructor | Logs theory and driving lessons, finishes theory. Sees course fees but never payments, balances or money totals |
| 5555 | Examiner | Only the test queue: scheduled tests to pass or fail. No fees, no payments, no students, fully money-blind |

## How work flows

A student enrolls in a package; full courses start in theory, refresher courses skip straight to driving. Lessons are logged per kind against the package's plan — a driving lesson needs a car whose transmission matches the course, and no lesson can be dated in the future. Finishing theory moves the student to driving; completing the driving plan lets reception schedule the road test (never in the past). The examiner records the result: a fail returns the student to driving lessons, a pass makes them test-passed. Reception issues the license only once the balance is zero, and every license carries an expiry one year out. Cancelling is manager-only and flags any refund owed on the dashboard. The instructor never sees a payment or a balance anywhere, including reports; the examiner sees no money at all, not even fees.

## Reports

Twelve rolling months of enrollments, booked value and collections, plus per-package totals, and the school's money position: booked this month, collected this month and total outstanding. The manager, reception and finance see money; the instructor's reports are zeroed; the examiner sees only the size of their queue.

## Honest limits

- No database. State lives in the memory of the running server instance and is rebuilt from the seed about every 6 hours or on restart. Two browser tabs share the same school by design.
- PINs are demo-grade. They are public on the sign-in screen; tokens are signed with an environment secret, but this is not production auth.
- One school per deployment. There is no multi-tenancy, no instructor scheduling with time slots, no SMS notifications and no online payments.
- The road test is a single pass/fail event per attempt; there is no theory exam flow, no medical checks and no traffic-office paperwork tracking.

## Stack

Vanilla JS single-page app (`public/`), one serverless function (`api/data.js`) holding the shared state, business rules in `public/logic.js` shared verbatim by the browser, the server and the tests. No build step. Deployed on Vercel as a static site plus one function.

## Development

```
npm install
npm run dev        # local server on :3800 with the same API handler
npm test           # unit tests for logic and i18n
node e2e/e2e.mjs http://localhost:3800    # full browser + API suite (needs Chrome)
node e2e/shots.mjs http://localhost:3800  # screenshots into docs/
```

The e2e suite (124 checks) covers API security (forged tokens, prototype names as actions, oversized bodies, method handling), every role's permission lane, the full enrollment lifecycle (theory before driving, driving before the test, the fail-and-retake loop, the issue-while-unpaid guard, payments, cancellations and refund flags), idempotency keys, the instructor and examiner never seeing money, XSS stored as text, Arabic RTL, 390px layouts and zero page errors. It runs to completion against the live URL before every release.

## Environment

`QIYADA_SECRET` — signing secret for session tokens (set in the Vercel project).
