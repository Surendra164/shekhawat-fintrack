import app from './app.js';
import { disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { assertApplicationConfiguration, initializeApplication } from './config/initializeApplication.js';
import { safeErrorLog } from './utils/safeErrorLog.js';

try {
  assertApplicationConfiguration();
  await initializeApplication();
  app.listen(env.port, () => {
    console.log(`Shekhawat FinTrack API listening on port ${env.port}`);
  });
} catch (error) {
  console.error('Server startup failed.', safeErrorLog(error));
  await disconnectDatabase().catch(() => {});
  process.exitCode = 1;
}
