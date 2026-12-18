# EduNest: start and demo steps

## Tonight
Just shut the laptop down normally. **Do not run `-Stop`**: shutting down keeps the WhatsApp login.

## Tomorrow, before the demo (10 minutes early)

1. Turn on the laptop and connect to the internet.
2. Open **Docker Desktop** and wait for "Engine running".
3. Open the `edunest` folder in VS Code, then **Terminal → New Terminal**, and run:
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\start-docker.ps1 -Chatwoot
   ```
   Wait for **"EduNest is running"**.
4. Open these 3 tabs:
   - App: http://localhost:8080 (`owner@demo.school` / `demo12345`)
   - Chatwoot: http://localhost:3001 (your email and password)
   - n8n: http://localhost:5678
5. **Check WhatsApp:** from your phone (owner), send "hi" to the school number. If the reply comes, everything works.
   - **No reply?** In Chatwoot, open the **"WhatsApp Integration"** conversation. If it says "Scan the QR code", the QR is there: scan it from the school phone (WhatsApp → Linked devices → Link a device).
   - Or open http://localhost:3000/dashboard (user `admin`, password = `WAHA_DASHBOARD_PASSWORD` in `.env`), open session `default` and scan the QR.

## The demo, in order

1. **The app** (http://localhost:8080, owner login): Dashboard → Students → Fees → Attendance → Exams → Reports.
2. **AI in the app:** open the ✨ AI chat and ask "Aaj kitni fee collect hui?" or "Top 5 defaulters kaun hain?"
3. **WhatsApp, owner:** from your phone, ask the school number "Aaj kaun absent hai?". The AI answers in 10–20 seconds.
4. **WhatsApp, parent:** from **0307 2219830** (Khalid Khan family), send:
   - "Mere bachon ki attendance kaisi hai?": the AI answers about only their 3 children.
   - "Khadija kal school nahi aayegi, chutti chahiye": this goes to **Chatwoot** with the `needs-human` label.
5. **Chatwoot:** open that conversation, type a reply, and it reaches the parent's WhatsApp.
6. **n8n** (http://localhost:5678 → Workflows): show the 3 workflows. Notifications and Scheduled jobs (Monday summary, fee reminders on the 12th) are on.

## If something goes wrong
- App not opening: wait 1 minute after the script finishes, then refresh.
- AI says "not available": the Gemini free limit for the day may be used up. Everything else still works.
- Laptop ran out of disk space (Docker errors): free some space on C:, then restart Docker Desktop.
