import 'dotenv/config';
import cron from 'node-cron';
import { connectDB } from './config/db.js';
import { createApp } from './app.js';
import { School } from './models/index.js';
import { applyLateFees } from './services/fees.js';
import { retryFailed } from './services/whatsapp.js';

if (!process.env.JWT_SECRET) {
  console.error('JWT_SECRET is required (copy server/.env.example to server/.env)');
  process.exit(1);
}

await connectDB(process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/edunest');
const app = createApp();
const port = Number(process.env.PORT) || 5000;
app.listen(port, () => console.log(`EduNest API on http://localhost:${port}`));

// Built-in jobs. Heavier schedules (reminders, weekly summary) live in n8n so schools can edit them.
if (process.env.DISABLE_CRON !== 'true') {
  cron.schedule('0 6 * * *', async () => {
    for (const s of await School.find().lean()) await applyLateFees(s._id);
  });
  cron.schedule('*/15 * * * *', () => retryFailed().catch(() => {}));
}
