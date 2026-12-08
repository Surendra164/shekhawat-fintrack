import { httpError } from '../../utils/httpError.js';
import { getGeminiConfig } from './geminiConfig.js';

let client;
let clientPromise;

export async function getGeminiClient() {
  const { apiKey } = getGeminiConfig();
  if (!apiKey) {
    throw httpError(503, 'Gemini is not configured. Set GEMINI_API_KEY on the server.');
  }

  // Keep one client for the process without retaining a second plaintext API key.
  if (!client) {
    if (!clientPromise) {
      const pending = import('@google/genai').then(({ GoogleGenAI }) => {
        const nextClient = new GoogleGenAI({ apiKey });
        client = nextClient;
        return nextClient;
      });
      clientPromise = pending;
    }
    const pending = clientPromise;
    try {
      return await pending;
    } finally {
      if (clientPromise === pending) clientPromise = undefined;
    }
  }
  return client;
}
