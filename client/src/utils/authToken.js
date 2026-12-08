const TOKEN_KEY = 'shekhawat-fintrack.access-token';
let inMemoryToken = null;

export function getAccessToken() {
  if (typeof window === 'undefined') return inMemoryToken;
  try {
    return window.sessionStorage.getItem(TOKEN_KEY) || inMemoryToken;
  } catch {
    return inMemoryToken;
  }
}

export function setAccessToken(token) {
  inMemoryToken = token;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Keep the token in memory for this tab if browser storage is unavailable.
  }
}

export function clearAccessToken() {
  inMemoryToken = null;
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // The in-memory token is still cleared when browser storage is unavailable.
  }
}
