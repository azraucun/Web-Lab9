// One shared request helper for every API module. Components never call fetch.
const BASE_URL = import.meta.env.VITE_API_URL ?? '';

// An Error that also carries the HTTP status and the server's "details" list
export class ApiError extends Error {
  constructor(message, status, details = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

// JSON header only when there is a body; checks response.ok; handles 204.
// Returns { data, headers } so callers can read headers such as X-Total-Count.
export async function request(path, { body, ...options } = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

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