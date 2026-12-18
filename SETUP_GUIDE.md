# EduNest: complete setup and run guide

This guide takes you from the zip file to a running school system, then adds WhatsApp (WAHA), n8n automations, Chatwoot and the Claude AI. Do the parts in order. Parts 1–3 are enough to use the whole app; Parts 4–7 are optional add-ons.

| Part | What you get | Needed? |
|---|---|---|
| 1. Install tools | Node.js, MongoDB, VS Code | Yes |
| 2. Run the app | Full ERP on http://localhost:5173 with demo data | Yes |
| 3. Use the app | Logins, roles, where everything is | Yes |
| 4. Turn on AI | Owner/parent assistant, AI remarks, reminders, circulars | Optional |
| 5. WhatsApp + n8n (Docker) | Real WhatsApp alerts and the WhatsApp AI assistant | Optional |
| 6. Chatwoot | Human agents take over complaints and leave requests | Optional |
| 7. Going live on a server | Domain, HTTPS, backups | When ready |

---

## Part 1: Install the tools (one time)

1. **Node.js 20 or newer**: download the LTS version from https://nodejs.org and install with the default options.
   Check in a new terminal: `node -v` should print `v20` or higher.
2. **MongoDB Community Server**: download from https://www.mongodb.com/try/download/community.
   During install keep **"Install MongoDB as a Service"** ticked. It then runs in the background on port `27017` every time Windows starts.
   Optional: also install **MongoDB Compass** (offered in the installer) to look at the database.
3. **VS Code**: https://code.visualstudio.com.
4. **Docker Desktop** (only for Part 5 and 6): https://www.docker.com/products/docker-desktop. Not needed for Parts 2–4.

---

## Part 2: Run the app

1. Unzip `edunest.zip` somewhere simple, for example `C:\Projects\edunest`.
2. In VS Code: **File → Open Folder** → choose the `edunest` folder (the one that contains `package.json`, `server` and `client`).
3. Open a terminal: **Terminal → New Terminal**.
4. Run these commands one at a time:

```powershell
npm run setup
```
Installs all packages (takes 1–3 minutes) and creates `server/.env` with fresh secret keys. Run once.

```powershell
npm run seed
```
Fills the database with a demo school: 140 students, 70 families, 12 staff, 3 months of fees, attendance and exams. Run once. Running it again wipes and recreates the demo data.

```powershell
npm run dev
```
Starts both the API (port 5000) and the website (port 5173). Leave this terminal open. Press `Ctrl + C` to stop.

5. Open **http://localhost:5173** in your browser.

Next time you only need `npm run dev`.

### Useful commands

| Command | What it does |
|---|---|
| `npm run dev` | Start API + website together |
| `npm run seed` | Reset the demo data |
| `npm run build` | Build the website for production into `client/dist` |
| `npm --prefix server run dev` | Start only the API |
| `npm --prefix client run dev` | Start only the website |

Health check: http://localhost:5000/api/health should show `{"ok":true,...}`.

---

## Part 3: Use the app

### Demo logins (password for all: `demo12345`)

On the login page you can simply click a demo account button, then **Sign in**.

| Role | Login | What they can do |
|---|---|---|
| Owner | `owner@demo.school` | Everything, including the AI assistant |
| Principal | `principal@demo.school` | Academics, students, staff, reports |
| Accountant | `accounts@demo.school` | Fees, accounts, expenses, payroll |
| Teacher | `teacher@demo.school` | Attendance, marks and diary for their own sections only |
| Parent | CNIC `3310001000000` | Parent portal for their own children only |

### Pages

| Address | What it is |
|---|---|
| http://localhost:5173/ | Public website (landing page, pricing, demo chat) |
| http://localhost:5173/login | Staff and parent sign in |
| http://localhost:5173/register | Create a brand-new school (empty, with classes, roles and accounts set up) |
| http://localhost:5173/app | Staff app |
| http://localhost:5173/parent | Parent portal |
| http://localhost:5173/apply/&lt;school-slug&gt; | Public online admission form. Your school's exact link is shown in **Settings** |

### Where to find each module (staff app sidebar)

- **Overview:** Dashboard, AI Assistant, Tasks
- **Students:** Students (profiles, QR ID cards, certificates, promote, import), Families, Admissions, Classes & sections
- **Academics:** Attendance (register, QR scanner, reports), Exams & results (marks, report cards, AI remarks), Diary & homework
- **Finance:** Fees & challans (counter, challans, defaulters, payment screenshots, daily collection, funds), Accounts & ledger (trial balance, P&L, balance sheet), Expenses
- **Staff:** Staff & HR, Staff attendance, Payroll
- **Communication:** Circulars, Parent helpdesk, WhatsApp log
- **Admin:** Reports (CSV export), Audit log, Settings (school details, campuses, sessions, roles & permissions, users, parent logins)

### A typical first month with a real school

1. **Register** your school at `/register`.
2. **Settings:** school details, grade bands, fee due day, late fee, absence alerts.
3. **Classes & sections:** check the classes created for you, add sections.
4. **Fees & challans → Funds:** set monthly fee per class.
5. **Students → Import:** upload your CSV/Excel of students (families are grouped by guardian CNIC), or add them one by one.
6. **Staff & HR:** add staff; **Settings → Users** to give staff logins and roles.
7. **Fees & challans → Challans → Generate** for the month, print or share.
8. **Settings → Parent logins** to create parent accounts (they sign in with the guardian CNIC).

---

## Part 4: Turn on the AI (Claude)

Without a key everything works except the AI features (buttons show that AI is off).

1. Get an API key from https://console.anthropic.com (**API Keys → Create key**). API usage is billed by Anthropic.
2. Open `server/.env` in VS Code and paste the key:
   ```
   ANTHROPIC_API_KEY=sk-ant-...
   ```
3. Stop `npm run dev` (`Ctrl + C`) and start it again.
4. Sign in as the owner and open **AI Assistant**. Try: `Aaj kitni fees collect hui?`

What uses the AI:

| Feature | Where |
|---|---|
| Owner assistant (English, Urdu, Roman Urdu) | AI Assistant page, and WhatsApp (Part 5) |
| Parent assistant (own children only) | Parent portal → Ask AI, and WhatsApp |
| Report-card remarks | Exams & results → Results → AI remarks |
| Fee reminders | Fees & challans → Defaulters → AI reminders |
| Circular drafting (English + Urdu) | Circulars → AI draft |
| Weekly owner summary | n8n, every Monday (Part 5) |
| Message triage (leave / complaint / urgent → human) | WhatsApp and Chatwoot (Parts 5–6) |

The assistant is **read-only**: it can look things up but cannot change data. The model is set by `AI_MODEL` in `server/.env` (default `claude-opus-5-5`). Schools can turn off the parent assistant in **Settings**.

---

## Part 5: WhatsApp (WAHA) + n8n with Docker

`npm run dev` does **not** start WhatsApp. Without it, messages are saved and shown under **Communication → WhatsApp log** with status `logged`. To send real messages, run the full stack with Docker.

> Use a **separate WhatsApp number for the school**, not a personal one. WAHA connects through WhatsApp Web, which is not an official WhatsApp Business API, so sending lots of messages to people who have not saved the number can get it blocked.

### 5.1 Start everything

1. Install and open **Docker Desktop** (wait until it says "Engine running").
2. Stop `npm run dev` if it is running (Docker uses its own copy).
3. In the `edunest` folder, create the Docker settings file:
   ```powershell
   copy .env.example .env
   ```
4. Open the new `.env` (in the `edunest` folder, not `server/.env`) and fill in:

   | Setting | What to put |
   |---|---|
   | `JWT_SECRET` | Any long random text (64+ characters) |
   | `INTEGRATION_API_KEY` | Any long random text. n8n and Chatwoot use it to talk to the API |
   | `ANTHROPIC_API_KEY` | Your Claude key (optional) |
   | `WAHA_API_KEY` | Any random text |
   | `WAHA_DASHBOARD_PASSWORD` | A password for the WAHA dashboard |
   | `CHATWOOT_*` | Only for Part 6 |

   Tip for random text: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

5. Start the stack:
   ```powershell
   docker compose up -d --build
   ```
6. Load the demo data (optional, first time only):
   ```powershell
   docker compose exec api node src/seed.js
   ```

| Service | Address |
|---|---|
| EduNest app | http://localhost:8080 |
| WAHA dashboard | http://localhost:3000/dashboard (user `admin`, your `WAHA_DASHBOARD_PASSWORD`) |
| n8n | http://localhost:5678 |

### 5.2 Connect WhatsApp (WAHA)

1. Open http://localhost:3000/dashboard and sign in.
2. Start the session named **`default`**.
3. A QR code appears. On the school phone: **WhatsApp → Settings → Linked devices → Link a device**, scan it.
4. Status should change to **WORKING**.

### 5.3 Set up n8n

1. Open http://localhost:5678 and create the n8n owner account (local, first time only).
2. **Workflows → Import from file**, and import each of these from the `integrations/n8n` folder:
   - `1-notify-whatsapp.json`: sends every outgoing message through WAHA and tells EduNest whether it was sent.
   - `2-whatsapp-ai-assistant.json`: receives WhatsApp messages and sends back the AI's reply.
   - `3-scheduled-jobs.json`: Monday 08:00 owner summary; 12th of the month 10:00 AI fee reminders (Pakistan time).
3. Open each workflow and switch it to **Active** (top right).

The workflows read the API address and keys from Docker settings automatically, so you do not need to type them.

### 5.4 Test it

1. In EduNest, open **Settings** and set **Owner WhatsApp** to your own WhatsApp number (format `03xx xxxxxxx` is fine).
2. From that phone, send the school's WhatsApp number: `Aaj kitni fees collect hui?` (needs the Claude key). You should get a reply.
3. Mark a student absent in **Attendance** (with absence alerts on in Settings): the guardian's number gets a message.
4. Check **Communication → WhatsApp log**: messages show `queued`, then `sent` (or `failed` with the reason).

Who gets what reply on WhatsApp:
- **Owner's number** → owner AI assistant (whole school).
- **A registered guardian's number** → message is sorted: leave requests, complaints and urgent messages go to the **Parent helpdesk** (or Chatwoot); normal questions get the parent AI (own children only).
- **Unknown number** → polite "this number is not registered" reply.

### 5.5 Docker commands you will need

| Command | What it does |
|---|---|
| `docker compose ps` | See what is running |
| `docker compose logs -f api` | Watch the API log (also `waha`, `n8n`) |
| `docker compose restart api` | Restart after changing `.env` |
| `docker compose up -d --build` | Rebuild after changing code |
| `docker compose down` | Stop everything (data is kept) |
| `docker compose down -v` | Stop and **delete all data** (database, WhatsApp session, n8n) |

---

## Part 6: Chatwoot (human agents)

Chatwoot gives your office staff a shared inbox. The EduNest bot answers routine questions; complaints, leave requests and urgent messages are handed to a human with the label `needs-human` and a private note explaining why.

1. Generate a secret for Chatwoot and put it in `.env` as `CHATWOOT_SECRET_KEY_BASE`:
   ```powershell
   node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
   ```
   Also set `CHATWOOT_DB_PASSWORD`.
2. Start Chatwoot (first start takes a few minutes while it prepares its database):
   ```powershell
   docker compose --profile chatwoot up -d
   ```
3. Open http://localhost:3001 and create the admin account.
4. **Connect WhatsApp to Chatwoot:** in the WAHA dashboard, use WAHA's Chatwoot integration (Apps → Chatwoot) to link the `default` session to a Chatwoot inbox. (When WhatsApp goes through Chatwoot, you do not need the n8n "WhatsApp AI assistant" workflow active, otherwise both would reply.)
5. **Create the bot:** in Chatwoot go to **Settings → Bots → Add bot**:
   - Webhook URL: `http://api:5000/api/integrations/chatwoot/bot?key=<your INTEGRATION_API_KEY>`
   - Save, then copy the bot's **access token**.
6. Put the token in `.env` as `CHATWOOT_BOT_TOKEN`, and check `CHATWOOT_ACCOUNT_ID` (the number in Chatwoot's address bar after `/accounts/`, usually `1`).
7. In the inbox settings, choose this bot under **Bot configuration**.
8. Restart the API:
   ```powershell
   docker compose restart api
   ```

---

## Part 7: Going live on a server

1. Rent a VPS (2 vCPU / 4 GB RAM is enough to start; 8 GB if you also run Chatwoot) with Ubuntu, and install Docker.
2. Copy the project there, create `.env` with **new** strong secrets, and set `PUBLIC_URL` to your domain, e.g. `https://app.yourschool.pk`.
3. Point your domain to the server and put HTTPS in front of port `8080` (Caddy or Nginx with Let's Encrypt). Do the same for Chatwoot if used.
4. `docker compose up -d --build`, then **do not** run the seed on a real school (it creates demo data).
5. Close ports `3000`, `5678` and `3001` to the public internet, or protect them behind HTTPS and strong passwords: they are admin tools.
6. **Back up MongoDB daily**, for example:
   ```bash
   docker compose exec mongo mongodump --archive --gzip > backup-$(date +%F).gz
   ```
   Keep copies off the server.

---

## Settings reference: `server/.env` (for `npm run dev`)

| Setting | Meaning |
|---|---|
| `PORT` | API port (default 5000) |
| `MONGO_URI` | Database address (default `mongodb://127.0.0.1:27017/edunest`) |
| `JWT_SECRET` | Secret for login tokens. Changing it signs everyone out |
| `CLIENT_URL` | Website address allowed to call the API |
| `ANTHROPIC_API_KEY` | Claude key; empty = AI off |
| `AI_MODEL` | Claude model (default `claude-opus-5-5`) |
| `INTEGRATION_API_KEY` | Shared key for n8n / Chatwoot / WAHA calls (header `X-Integration-Key` or `?key=`) |
| `WAHA_URL`, `WAHA_SESSION`, `WAHA_API_KEY` | WhatsApp server. Empty `WAHA_URL` = do not send |
| `N8N_NOTIFY_WEBHOOK` | If set, outgoing messages go to n8n first (recommended with Docker) |
| `CHATWOOT_URL`, `CHATWOOT_ACCOUNT_ID`, `CHATWOOT_BOT_TOKEN` | Chatwoot connection |
| `DISABLE_CRON=true` | Turn off the built-in daily late-fee job and 15-minute retry of failed messages |

Message delivery order: if `N8N_NOTIFY_WEBHOOK` is set → n8n delivers; else if `WAHA_URL` is set → the API sends directly through WAHA; else → saved as `logged` only.

## Integration endpoints (for n8n / Chatwoot / custom tools)

All need the integration key (`X-Integration-Key` header or `?key=`).

| Endpoint | Used for |
|---|---|
| `POST /api/integrations/whatsapp/inbound` | Incoming WhatsApp message → returns `{reply, chatId}` (`?send=1` makes the API send the reply itself) |
| `POST /api/integrations/chatwoot/bot` | Chatwoot Agent Bot webhook |
| `POST /api/integrations/n8n/weekly-summary` | Owner weekly summary |
| `POST /api/integrations/n8n/fee-reminders` | Fee reminders `{ai, lang, minAmount}` |
| `POST /api/integrations/n8n/late-fees` | Apply late fees |
| `POST /api/integrations/n8n/retry-failed` | Retry failed WhatsApp messages |
| `POST /api/integrations/outbox/:id/status` | n8n reports sent / failed |

---

## Project structure

```
edunest/
├─ package.json          one-command scripts (setup, seed, dev, build)
├─ SETUP_GUIDE.md        this file
├─ README.md             overview, modules, AI and integration design
├─ docker-compose.yml    MongoDB, API, web, WAHA, n8n, Chatwoot
├─ .env.example          settings for Docker
├─ scripts/make-env.mjs  creates server/.env during setup
├─ integrations/n8n/     3 n8n workflows to import
├─ server/               Express + MongoDB API
│  └─ src/
│     ├─ config/         permissions & roles, database connection
│     ├─ models/         database models (students, fees, exams, accounts…)
│     ├─ routes/         API endpoints per module
│     ├─ services/       ledger, fees, WhatsApp, Chatwoot, ai/ (Claude)
│     ├─ middleware/     login checks and permissions
│     ├─ seed.js         demo data
│     └─ index.js        server start + scheduled jobs
└─ client/               React website (Vite)
   └─ src/
      ├─ pages/          one file per module page + Landing, Auth
      ├─ parent/         parent portal
      ├─ components/     layout, tables, forms, chart
      ├─ styles.css      app design
      └─ landing.css     public website design
```

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `npm` or `node` is not recognized | Install Node.js, then close and reopen VS Code |
| `npm run seed` or the API says `ECONNREFUSED 127.0.0.1:27017` | MongoDB is not running. Open **Services** in Windows, start **MongoDB Server**. Or reinstall MongoDB with "Install as a Service" ticked |
| Website shows "proxy error" / login fails right after `npm run dev` | The API is still starting; wait a few seconds and refresh. Check the green `[api]` lines in the terminal for errors |
| `EADDRINUSE: address already in use :::5000` (or 5173) | Another copy is running. Close other terminals, or run `npx kill-port 5000 5173` |
| PowerShell says running scripts is disabled | Run once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`, or use the **Command Prompt** terminal in VS Code |
| Login says wrong password for demo accounts | Run `npm run seed` again |
| AI says it is not configured | Put `ANTHROPIC_API_KEY` in `server/.env` and restart `npm run dev` |
| WhatsApp messages stay `logged` | Normal without Docker. Use Part 5 |
| WhatsApp messages `failed` | WAHA session is not **WORKING** (rescan QR), or wrong `WAHA_API_KEY`. See `docker compose logs -f waha n8n` |
| No reply on WhatsApp | n8n workflow 2 not active, number not registered as owner/guardian, or no Claude key |
| Camera QR scanner not working | Use Chrome or Edge, allow camera; or use a USB barcode scanner (works in any browser) |

## Limitations to know

- **Bank / wallet auto-payment** (1-Bill style) needs a contract with a payment aggregator. The bill reference number is already printed on challans; the aggregator's callback would plug into `applyPayment()` in `server/src/services/fees.js`.
- **SMS** needs an SMS gateway connected in the n8n notify workflow.
- **Mobile apps:** the parent portal is a mobile-friendly website; it can be wrapped as an Android/iOS app later.
- WAHA, n8n and Chatwoot were tested with simulated messages; expect small adjustments on the first real run.
