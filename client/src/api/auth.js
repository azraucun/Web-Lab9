import { request } from './request.js';

export const login = async (email, password) =>
  (await request('/api/auth/login', { method: 'POST', body: { email, password } })).data;

export const register = async (email, password) =>
  (await request('/api/auth/register', { method: 'POST', body: { email, password } })).data;

export const getMe = async () => (await request('/api/me')).data;