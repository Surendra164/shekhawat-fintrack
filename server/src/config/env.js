import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

dotenv.config({ path: fileURLToPath(new URL('../../.env', import.meta.url)) });

function boundedInteger(value, fallback, minimum, maximum) {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return fallback;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= minimum && parsed <= maximum ? parsed : fallback;
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGODB_URI,
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  adminSetupSecret: process.env.ADMIN_SETUP_SECRET?.trim(),
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY?.trim(),
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET?.trim(),
  geminiApiKey: process.env.GEMINI_API_KEY?.trim(),
  geminiModel: process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite',
  geminiMaxOutputTokens: boundedInteger(process.env.GEMINI_MAX_OUTPUT_TOKENS, 1024, 1, 8192),
  geminiMaxPromptCharacters: boundedInteger(process.env.GEMINI_MAX_PROMPT_CHARACTERS, 30_000, 1_000, 100_000)
};
