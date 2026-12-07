import { createContext, useContext, useEffect, useState } from 'react';
import * as authApi from './api/auth.js';
import { setAuthToken, setUnauthorizedHandler } from './api/request.js';

const AuthContext = createContext(null);
const STORAGE_KEY = 'session'; // holds ONLY { token, user }, never the password

// Reads the saved session and gives its token to the request helper right away,
// so the first request of a reloaded page already carries the Authorization header
function readSession() {
  let session = null;
  try {
    session = JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    session = null;
  }
  setAuthToken(session?.token ?? null);
  return session;
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(readSession);
  const [notice, setNotice] = useState(null); // e.g. "Your session has expired"

  function save(next) {
    setAuthToken(next?.token ?? null);
    setSession(next);
    try {
      if (next) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } else {
        localStorage.removeItem(STORAGE_KEY);
      }
    } catch {
      // storage may be unavailable: the session then lasts until the page is closed
    }
  }

  // Registered during render, so it exists before any child effect sends a request
  setUnauthorizedHandler(() => {
    setNotice('Your session has expired. Please log in again.');
    save(null); // ProtectedRoute now sends the user to the login page
  });

  // On start-up, ask the server whether the saved token still works (GET /api/me).
  // Valid: keep the server's current user. 401: the request helper logs out with a notice.
  useEffect(() => {
    const savedToken = session?.token;
    if (!savedToken) {
      return;
    }
    authApi
      .getMe()
      .then((me) => save({ token: savedToken, user: me }))
      .catch(() => {}); // a 401 is already handled by the unauthorized handler
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // only once, when the app starts

  async function login(email, password) {
    const { token, user } = await authApi.login(email, password);
    setNotice(null);
    save({ token, user });
  }

  async function register(email, password) {
    await authApi.register(email, password);
    await login(email, password); // log in right after a successful registration
  }

  function logout() {
    setNotice(null);
    save(null);
  }

  const value = {
    user: session?.user ?? null,
    token: session?.token ?? null,
    notice,
    login,
    register,
    logout,
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}