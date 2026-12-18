# EduNest: school ERP with an AI assistant (MERN + Claude + WAHA + n8n + Chatwoot)

A cloud school management system for K-12 private schools: fees and family ledgers, attendance with QR cards,
exams and report cards, double-entry accounts, payroll, a parent portal, WhatsApp alerts, and a read-only
AI assistant for owners and parents on the web and on WhatsApp.

```
client/        React 18 + Vite: marketing site, staff app (/app), parent portal (/parent), admission form (/apply/:slug)
server/        Express + Mongoose API, RBAC, ledger, AI services
integrations/  n8n workflows (import into n8n)
docker-compose.yml   MongoDB, API, web (nginx), WAHA, n8n, Chatwoot (profile)
```

> **New here? Read [SETUP_GUIDE.md](SETUP_GUIDE.md)** for every step: install, run, demo logins, AI, WhatsApp/n8n/Chatwoot, going live and troubleshooting.

## Run in VS Code (easiest)

You need **Node.js 20+** and **MongoDB** (MongoDB Community Server, running on the default port 27017).

1. Unzip, then in VS Code use **File → Open Folder** and pick the `edunest` folder.
2. Open a terminal (**Terminal → New Terminal**) and run, one at a time:

```powershell
npm run setup
```
```powershell
npm run seed
```
```powershell
npm run dev
```

3. Open http://localhost:5173. Demo password for every account: `demo12345` (owner@demo.school, or click a demo account on the login page).

`npm run setup` installs everything and creates `server/.env`. To enable AI, put your key in `ANTHROPIC_API_KEY` in `server/.env` and restart `npm run dev`.

## Quick start (manual, two terminals)

Prerequisites: Node 20+, MongoDB running on `127.0.0.1:27017`.

```powershell
cd server; copy .env.example .env; npm install; npm run seed; npm run dev
```

```powershell
cd client; npm install; npm run dev
```

Open http://localhost:5173. Every demo login uses the password `demo12345`.

| Role | Login |
|---|---|
| Owner (all permissions, AI) | owner@demo.school |
| Principal | principal@demo.school |
| Accountant | accounts@demo.school |
| Teacher (own sections only) | teacher@demo.school |
| Parent | CNIC `3310001000000` |

AI features need `ANTHROPIC_API_KEY` in `server/.env`. Everything else runs without it.

## Docker, one click (full stack with WhatsApp, n8n, Chatwoot)

Start Docker Desktop, open the `edunest` folder in VS Code, and in the terminal run:

```powershell
powershell -ExecutionPolicy Bypass -File .\start-docker.ps1
```

Add `-Chatwoot` to include Chatwoot, `-Stop` to stop everything. The script creates `.env` with random secrets,
builds and starts the containers, loads the demo school on the first run, and prints every URL, password and key.

## Docker (manual)

```powershell
copy .env.example .env   # fill in the secrets
docker compose up -d --build
docker compose exec api node src/seed.js   # optional demo data
```

* App: http://localhost:8080
* WAHA dashboard: http://localhost:3000/dashboard. Start the `default` session and scan the QR with the **school's own WhatsApp number**.
* n8n: http://localhost:5678. Import the three files from `integrations/n8n/` (they are also mounted at `/workflows`), then activate them.
* Chatwoot (optional): `docker compose --profile chatwoot up -d`, then open http://localhost:3001.

## Modules

| Area | What's included |
|---|---|
| Students & families | Admissions, sibling families under one guardian CNIC, per-child discounts (permission-gated, audited), QR ID cards, character/leaving certificates, bulk promotion and graduation, CSV/Excel import, online admission form with inquiry pipeline |
| Fees | Monthly family challans (bank / school / parent copies), bill consumer number, funds with class-specific rates, two-click counter cash, oldest-month-first allocation, A4 and 80 mm thermal receipts, WhatsApp receipts, parent payment-screenshot upload with approval, late fees, void with ledger reversal, defaulters with risk score, daily collection / cash counter close |
| Accounts | Double-entry ledger auto-posted from fees, expenses and payroll. Chart of accounts, journal, general ledger / cash book, trial balance, P&L, balance sheet |
| Attendance | Tap register (P/A/L/Leave), QR scanning via USB scanner or phone/laptop camera (BarcodeDetector), "close day" auto-absent, instant WhatsApp absence alerts, reports, staff attendance |
| Exams | Exams per class with subject max marks, marks entry with teacher section restriction, edits after entry audited, auto grades/positions from school grade bands, broadsheet, printable report cards, publish with optional WhatsApp result summary, subject heatmap report |
| Staff & payroll | Staff profiles and documents, ID cards, experience letter, payroll with absence and loan deductions, salary slips, loans |
| Communication | Diary/homework with "seen" receipts, circulars (app / WhatsApp / SMS channel, English + Urdu), parent–teacher helpdesk (teacher numbers hidden), tasks with deadlines, WhatsApp outbox log |
| Security | 80 granular permissions across 23 modules, custom roles, teacher section scoping, family isolation for parents, hash-chained tamper-evident audit log with a verify check, "sign out everywhere", rate limits, Helmet |
| Reports | Dashboard with 12-month trend, ~11 named reports with CSV export |

## AI features (Claude, `claude-opus-5-5` by default)

All AI calls go through `server/src/services/ai/`. The assistant is **strictly read-only**: it can only call the
lookup tools in `tools.js` (24 for owners, 8 family-scoped ones for parents). It never writes to the database.

1. **Owner AI assistant**: web chat and WhatsApp. English, Urdu script and Roman Urdu. Answers questions such as fees collected, defaulters, absentees, toppers, P&L, payroll, admissions and month-on-month comparisons from live data.
2. **Parent AI assistant**: same engine, limited to the parent's own children (attendance, results, fees, diary, notices). The school can turn it off in Settings.
3. **AI report-card remarks**: a personalised remark per student from marks and attendance (Exams → Results → ✨ AI remarks), editable before printing.
4. **AI fee reminders**: personalised per family (amount, months, how late) in Roman Urdu, Urdu or English, sent through WhatsApp.
5. **AI circular drafting**: bullet points in, polished English + Urdu circular out.
6. **Weekly owner summary**: every Monday n8n asks the API for a WhatsApp-ready summary covering fees, attendance, admissions, expenses and a watch list, then sends it to the owner.
7. **Message triage**: inbound parent WhatsApp messages are classified. Leave requests, complaints and urgent messages go to the human helpdesk or a Chatwoot agent; everything else gets an AI answer.

Requests use the beta endpoint with server-side refusal fallback (`fallbacks: "default"`) and `effort: "low"` for chat-speed answers.
**Free alternative: Google Gemini.** Leave `ANTHROPIC_API_KEY` empty and set `GEMINI_API_KEY` (free key from https://aistudio.google.com/apikey; model via `GEMINI_MODEL`, default `gemini-flash-lite-latest`, falling back to `gemini-flash-latest` when it is overloaded). All AI features then run on Gemini through its OpenAI-compatible endpoint (`server/src/services/ai/gemini.js`). If both keys are set Claude is used; `AI_PROVIDER=gemini|anthropic` forces one. Note: on Google's free tier your prompts (which include school data) may be used to improve Google's models.

For local development you can run `ant auth login` instead of setting `ANTHROPIC_API_KEY`, but then set `AI_ENABLED=true` so the server knows AI is available.

## How WhatsApp, n8n and Chatwoot fit together

```
                ┌──────────── outbound ────────────┐
EduNest API ──▶ n8n "Deliver notifications" ──▶ WAHA ──▶ parent / owner WhatsApp
   ▲                (throttle, report status back)
   │
   │ inbound (default mode)
WAHA webhook ──▶ n8n "WhatsApp AI assistant" ──▶ /api/integrations/whatsapp/inbound
                                                 ├─ owner number  → owner AI
                                                 ├─ family number → triage → parent AI  or  helpdesk thread
                                                 └─ unknown       → polite "not registered" reply
                 n8n sends the reply back through WAHA

Chatwoot mode (optional): connect WhatsApp to a Chatwoot inbox (WAHA's Chatwoot app), create an Agent Bot whose
URL is  https://<api>/api/integrations/chatwoot/bot?key=<INTEGRATION_API_KEY>  and attach it to the inbox.
The bot answers routine questions and hands complaints / leave / urgent conversations to human agents
(status → open, label "needs-human", private note with the triage result).

n8n "Scheduled jobs": Monday 08:00 weekly owner summary · 12th of the month AI fee reminders.
The API itself runs daily late fees and retries failed WhatsApp messages every 15 minutes.
```

Without n8n, set `WAHA_URL` and leave `N8N_NOTIFY_WEBHOOK` empty: the API sends through WAHA directly.
With neither set, messages are stored in the outbox as `logged` and visible under Communication → WhatsApp log.

### Integration endpoints (header `X-Integration-Key`, or `?key=`)

| Endpoint | Used by |
|---|---|
| `POST /api/integrations/whatsapp/inbound` | WAHA / n8n. Raw WAHA `message` event or `{phone, text}`. Returns `{reply, chatId}`; add `?send=1` to have the API reply itself |
| `POST /api/integrations/chatwoot/bot` | Chatwoot Agent Bot webhook |
| `POST /api/integrations/n8n/weekly-summary` | n8n schedule (`{returnOnly:true}` returns texts without sending) |
| `POST /api/integrations/n8n/fee-reminders` | n8n schedule (`{ai, lang, minAmount, returnOnly}`) |
| `POST /api/integrations/n8n/late-fees`, `/n8n/retry-failed` | optional schedules |
| `POST /api/integrations/outbox/:id/status` | n8n delivery result |
| `POST /api/public/admission/:slug` | public admission form |

## Not included / needs a third party

* **Real bank / wallet bill payment** (1-Bill style auto-marking) needs a contract with a payment aggregator. The consumer number is generated and printed. Plug the aggregator's callback into `applyPayment()` in `server/src/services/fees.js`.
* **SMS** is a channel in the outbox; connect an SMS gateway or an Android SIM-gateway app in the n8n notify workflow (branch on `channel`).
* **Native iOS/Android apps**: the parent portal is a responsive web app. Wrap it with Capacitor if you need store apps.
* Camera QR scanning needs a browser with `BarcodeDetector` (Chrome on Android, desktop Chrome/Edge). USB scanners work everywhere.
