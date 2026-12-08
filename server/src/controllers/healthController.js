import { getDatabaseStatus } from '../config/database.js';
import { apiResponse } from '../utils/apiResponse.js';

export function getHealth(_req, res) {
  const database = getDatabaseStatus();
  const statusCode = database === 'connected' ? 200 : 503;

  return res.status(statusCode).json(apiResponse({
    success: statusCode === 200,
    message: statusCode === 200 ? 'Service is healthy.' : 'Database is unavailable.',
    data: {
      api: database === 'connected' ? 'healthy' : 'degraded',
      server: 'running',
      database,
      timestamp: new Date().toISOString()
    }
  }));
}
