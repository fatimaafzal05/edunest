// Creates server/.env for local use (no WAHA / n8n running) if it does not exist yet.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const target = 'server/.env';
if (existsSync(target)) {
  console.log('server/.env already exists, leaving it alone.');
} else {
  const env = readFileSync('server/.env.example', 'utf8')
    .replace(/^JWT_SECRET=.*$/m, `JWT_SECRET=${randomBytes(32).toString('hex')}`)
    .replace(/^INTEGRATION_API_KEY=.*$/m, `INTEGRATION_API_KEY=${randomBytes(16).toString('hex')}`)
    .replace(/^WAHA_URL=.*$/m, 'WAHA_URL=')
    .replace(/^N8N_NOTIFY_WEBHOOK=.*$/m, 'N8N_NOTIFY_WEBHOOK=');
  writeFileSync(target, env);
  console.log('Created server/.env. Add ANTHROPIC_API_KEY there to turn on the AI features.');
}
console.log('\nNext: make sure MongoDB is running, then run "npm run seed" once and "npm run dev".');
