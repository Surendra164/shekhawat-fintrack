import { env } from './env.js';
import { connectDatabase } from './database.js';
import User from '../models/User.js';
import Expense from '../models/Expense.js';
import BillImageCleanup from '../models/BillImageCleanup.js';
import OrganizationSettings from '../models/OrganizationSettings.js';
import Notification from '../models/Notification.js';

const models = [User, Expense, BillImageCleanup, OrganizationSettings, Notification];

export function assertApplicationConfiguration() {
  if (!env.jwtSecret || Buffer.byteLength(env.jwtSecret, 'utf8') < 32) {
    throw new Error('JWT_SECRET must be configured with at least 32 UTF-8 bytes.');
  }
}

export function createApplicationInitializer({ connect, modelsToInitialize }) {
  let initializationPromise;

  return function initialize() {
    if (initializationPromise) {
      // Initialization is warm, but still verify the connection is available
      // before allowing this invocation to continue.
      return initializationPromise.then(() => connect());
    }

    const pendingInitialization = (async () => {
      await connect();
      for (const model of modelsToInitialize) {
        try {
          await model.init();
        } catch (error) {
          // Mongoose caches a rejected Model.init() promise. Clear it so a transient
          // database/index failure can be retried on a later serverless invocation.
          model.$init = null;
          model.$caught = false;
          throw error;
        }
      }
    })().catch((error) => {
      if (initializationPromise === pendingInitialization) initializationPromise = undefined;
      throw error;
    });

    initializationPromise = pendingInitialization;
    return pendingInitialization;
  };
}

export const initializeApplication = createApplicationInitializer({
  connect: connectDatabase,
  modelsToInitialize: models
});

export function createInitializationMiddleware({ initialize, assertConfiguration = () => {} }) {
  return (_req, _res, next) => {
    try {
      assertConfiguration();
    } catch (error) {
      return next(error);
    }
    return initialize().then(() => next(), next);
  };
}
