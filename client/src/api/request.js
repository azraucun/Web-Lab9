// One shared request helper for every API module. Components never call fetch.
const BASE_URL = import.meta.env.VITE_API_URL ?? '';

// The token of the current session; AuthContext sets it, even before the first request
let authToken = null;
export const setAuthToken = (token) => {
  authToken = token;
};

// Called when the API answers 401 although a token was sent (expired or invalid session)
let onUnauthorized = () => {};
export const setUnauthorizedHandler = (handler) => {
  onUnauthorized = handler;
};

// An Error that also carries the HTTP status and the server's "details" list
export class ApiError extends Error {
  constructor(message, status, details = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

// JSON header only when there is a body; Bearer header only when there is a token.
// Returns { data, headers } so callers can read headers such as X-Total-Count.
export async function request(path, { body, ...options } = {}) {
  const sentToken = authToken;
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(sentToken ? { Authorization: `Bearer ${sentToken}` } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  // A 401 for a token we sent means the session stopped working (a wrong password at
  // login is a 401 WITHOUT a token, so it is shown on the form instead)
  if (response.status === 401 && sentToken) {
    onUnauthorized();
  }

  if (response.status === 204) {
    return { data: null, headers: response.headers };
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(
      data?.error ?? `Request failed with status ${response.status}`,
      response.status,
      data?.details ?? []
    );
  }
  return { data, headers: response.headers };
}