import { request } from './request.js';

// Builds the query string safely and reads the total from X-Total-Count
export async function getBooks(filters, signal) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== '' && value !== undefined && value !== null) {
      params.set(key, String(value));
    }
  });
  const query = params.toString();
  const { data, headers } = await request(`/api/books${query ? `?${query}` : ''}`, { signal });
  return { books: data, total: Number(headers.get('X-Total-Count') ?? 0) };
}

export const getStats = async () => (await request('/api/stats')).data;
export const createBook = async (book) =>
  (await request('/api/books', { method: 'POST', body: book })).data;
export const replaceBook = async (id, book) =>
  (await request(`/api/books/${id}`, { method: 'PUT', body: book })).data;
export const updateBook = async (id, changes) =>
  (await request(`/api/books/${id}`, { method: 'PATCH', body: changes })).data;
export const deleteBook = async (id) => {
  await request(`/api/books/${id}`, { method: 'DELETE' });
};