import { request } from './request.js';

export const getAuthors = async () => (await request('/api/authors')).data;
export const createAuthor = async (author) =>
  (await request('/api/authors', { method: 'POST', body: author })).data;
export const updateAuthor = async (id, changes) =>
  (await request(`/api/authors/${id}`, { method: 'PATCH', body: changes })).data;
export const deleteAuthor = async (id) => {
  await request(`/api/authors/${id}`, { method: 'DELETE' });
};