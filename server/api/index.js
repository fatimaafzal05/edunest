import 'dotenv/config';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';

let app;
let connectionPromise;

async function getApp() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is required');
  }
  if (!process.env.JWT_SECRET) {
    throw new Error('JWT_SECRET is required');
  }
  if (mongoose.connection.readyState === 0) {
    connectionPromise ||= mongoose.connect(process.env.MONGO_URI, {
      serverSelectionTimeoutMS: 15000,
    });
  }
  await connectionPromise;
  app ||= createApp();
  return app;
}

export default async function handler(req, res) {
  const expressApp = await getApp();
  return expressApp(req, res);
}
