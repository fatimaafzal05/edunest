import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { auth } from './middleware/auth.js';
import authRoutes from './routes/auth.js';
import schoolRoutes from './routes/school.js';
import studentRoutes from './routes/students.js';
import academicRoutes from './routes/academics.js';
import feeRoutes from './routes/fees.js';
import hrRoutes from './routes/hr.js';
import accountRoutes from './routes/accounts.js';
import commsRoutes from './routes/comms.js';
import reportRoutes from './routes/reports.js';
import aiRoutes from './routes/ai.js';
import parentRoutes from './routes/parent.js';
import integrationRoutes, { publicRouter } from './routes/integrations.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  app.use(cors({ origin: (process.env.CLIENT_URL || '*').split(','), credentials: true }));
  app.use(express.json({ limit: '4mb' }));
  if (process.env.NODE_ENV !== 'test') app.use(morgan('dev'));

  app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));
  app.use('/api/auth', authRoutes);
  app.use('/api/public', publicRouter);
  app.use('/api/integrations', integrationRoutes); // own auth (integration key / JWT)

  app.use('/api', auth);
  app.use('/api/school', schoolRoutes);
  app.use('/api', studentRoutes);
  app.use('/api', academicRoutes);
  app.use('/api/fees', feeRoutes);
  app.use('/api/hr', hrRoutes);
  app.use('/api/accounts', accountRoutes);
  app.use('/api', commsRoutes);
  app.use('/api', reportRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/parent', parentRoutes);

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // One-service deploy (e.g. Render free plan): serve the built React app from client/dist when it exists.
  // In Docker the web container (nginx) serves it instead, so this does nothing there.
  const clientDist = process.env.CLIENT_DIST || fileURLToPath(new URL('../../client/dist', import.meta.url));
  if (fs.existsSync(path.join(clientDist, 'index.html'))) {
    app.use(express.static(clientDist, { index: false, maxAge: '1h' }));
    app.use((req, res, next) => (req.method === 'GET' ? res.sendFile(path.join(clientDist, 'index.html')) : next()));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    let status = err.status || 500;
    let message = err.message || 'Server error';
    if (err.name === 'ValidationError' || err.name === 'CastError') status = 400;
    if (err.code === 11000) { status = 409; message = 'Duplicate record'; }
    if (err.constructor?.name?.endsWith('APIError') || err.status === 529) { status = 502; message = 'The AI service is unavailable right now. Please try again.'; }
    if (status >= 500) console.error(err);
    res.status(status).json({ error: message });
  });
  return app;
}
