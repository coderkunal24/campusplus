# CampusPulse

**Hackathon:** Build Smarter Ecosystems  
**Vertical:** Campus

---

## Problem

Students routinely track class attendance in one place (mental math, spreadsheets, or college portals) and coursework deadlines in another (notes apps, calendars, or LMS lists). Because those two signals are disconnected, students often notice trouble too late—missing a borderline lecture the same week a heavy lab becomes overdue, or burning study hours on low-urgency work while a mandatory attendance threshold slips out of reach.

## Audience and Persona

- **Primary Audience:** Undergraduate, graduate, and diploma students managing strict institutional attendance minimums alongside overlapping labs, problem sets, and exams.
- **Persona — Maya, 2nd-Year Computer Science Student:** Maya has an 8:30 AM Operating Systems lecture sitting right at 75% attendance and four assignments across three courses. She opens CampusPulse between classes on her phone for 30 seconds to get a clear, honest answer to one question: *"What are the three most important things I must do today?"*

## Solution

**CampusPulse** is a single-screen, zero-backend daily triage dashboard that combines attendance recovery math and deadline urgency into **Today's Plan**: your top 3 highest-impact actions, each paired with a concrete numerical reason.

## Approach and Logic

All calculations live in pure, unit-tested functions inside `logic.js` (zero DOM or storage side effects):

1. **Attendance Planner (`calculateAttendance`)**
   - Uses scaled integer arithmetic (`×10` to support `0.1%` minimum targets) so boundary comparisons never suffer from IEEE-754 floating-point drift.
   - **Above or at minimum:** Computes the maximum integer buffer classes `canMiss` such that `attended / (total + k) >= minPercent / 100`. At `canMiss === 0`, the subject is flagged as **At threshold**.
   - **Below minimum:** Computes the minimum consecutive classes `classesNeeded` such that `(attended + m) / (total + m) >= minPercent / 100`. Flags `100%` targets with an absence as mathematically unrecoverable.
   - **Zero classes held (`total === 0`):** Handled cleanly as `No classes yet`.

2. **Deadline Planner (`rankDeadlines`)**
   - Uses strict `YYYY-MM-DD` UTC calendar day math (`diffCalendarDays`) to avoid timezone and daylight-saving off-by-one bugs.
   - Ranks incomplete tasks above completed ones using a composite score combining **urgency** (overdue penalty, due today, days remaining) and **effort pressure** (total `effortHours` and required `hoursPerDay` pace).

3. **Today's Plan (`buildTodaysPlan`)**
   - Projects at-risk subjects, zero-buffer borderline subjects, tight 1-skip maintenance subjects, and active deadlines onto a unified priority scale.
   - Outputs the **top 3 actions**, each with an explicit, data-backed reason (for example, exact consecutive classes needed to recover, or overdue days and hours remaining).

## Tech Stack

- **Plain HTML5** (`index.html`) with strict `Content-Security-Policy` meta header
- **Plain CSS3** (`styles.css`) with CSS custom properties for light/dark themes, responsive mobile-first cards, and `prefers-reduced-motion` support
- **Vanilla JavaScript ES Modules** (`app.js`, `logic.js`) with zero external libraries, zero CDNs, and zero build step
- **Node.js Built-in Test Runner** (`node --test logic.test.js`) for pure logic verification
- **Browser `localStorage`** for private, client-only persistence

## How It Works

1. **Try Instantly:** Click **Load sample data** to populate realistic courses and date-relative deadlines.
2. **Track Attendance:** Add each subject with attended classes, total classes held, and minimum required percentage (defaults to `75%`). Use `+1 Attended` or `+1 Missed` directly on cards to update counts in one tap.
3. **Track Deadlines:** Add tasks with a due date (`YYYY-MM-DD`), estimated effort hours, and optional course tag. Filter by **All**, **Active**, or **Done**.
4. **Act on Today's Plan:** Review the top 3 prioritized actions at the top of the dashboard and check off tasks or log attendance directly from the action cards.
5. **Delete Data Anytime:** Click **Delete my data** and confirm in the inline banner to wipe all saved subjects and deadlines from `localStorage`.

## Run Locally

Because CampusPulse uses standard ES modules with no build step, serve the root directory over HTTP (required for `<script type="module">` and strict CSP):

```bash
# Option 1: Using Node.js (starts static server on port 3000)
npm run dev

# Option 2: Using Python 3
python3 -m http.server 3000
```

Then open `http://localhost:3000` in your browser.

### Run Unit Tests & Syntax Checks

Requires Node.js 20+:

```bash
npm test
npm run lint
```

## Assumptions

- Attendance requirements are evaluated cumulatively (`attended / total >= minPercent / 100`) per subject.
- Deadlines are tracked at calendar-day granularity (`YYYY-MM-DD`) in the user's local date.
- Users operate on a single browser/device where `localStorage` is enabled.

## Limitations

- No cloud sync, user accounts, or multi-device backup (by design for privacy and zero-backend GitHub Pages hosting).
- Clearing browser site data deletes stored subjects and deadlines.
- Does not yet import schedules automatically from university LMS/ERP portals.

## Live Link

- **Preview Deployment:** [CampusPulse Live App](https://ais-pre-hce2d5sfvzjgowuussfydo-614753863465.asia-northeast1.run.app)
- **GitHub Pages:** Push the root files (`index.html`, `styles.css`, `app.js`, `logic.js`) to your repository and enable **Settings → Pages → Deploy from branch (`main` / root)**.
