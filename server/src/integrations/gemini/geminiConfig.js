import { env } from '../../config/env.js';

export const GEMINI_DEFAULT_MODEL = 'gemini-3.5-flash-lite';
export const GEMINI_MAX_OUTPUT_TOKENS = env.geminiMaxOutputTokens;
export const GEMINI_MAX_PROMPT_CHARACTERS = env.geminiMaxPromptCharacters;

export function getGeminiConfig() {
  return {
    apiKey: env.geminiApiKey,
    // Server environment configuration wins; this default is for unconfigured environments.
    model: env.geminiModel || GEMINI_DEFAULT_MODEL,
    maxOutputTokens: env.geminiMaxOutputTokens || GEMINI_MAX_OUTPUT_TOKENS,
    maxPromptCharacters: env.geminiMaxPromptCharacters || GEMINI_MAX_PROMPT_CHARACTERS
  };
}
