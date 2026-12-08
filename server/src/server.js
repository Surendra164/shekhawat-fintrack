import app from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import User from './models/User.js';
import BillImageCleanup from './models/BillImageCleanup.js';
import OrganizationSettings from './models/OrganizationSettings.js';
import Notification from './models/Notification.js';
import { safeErrorLog } from './utils/safeErrorLog.js';

try {
  if (!env.jwtSecret || Buffer.byteLength(env.jwtSecret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 UTF-8 bytes.');
  }
  await connectDatabase();
  await User.init();
  await BillImageCleanup.init();
  await OrganizationSettings.init();
  await Notification.init();
  app.listen(env.port, () => {
    console.log(`Shekhawat FinTrack API listening on port ${env.port}`);
  });
} catch (error) {
  console.error('Server startup failed.', safeErrorLog(error));
  await disconnectDatabase().catch(() => {});
  process.exitCode = 1;
}
