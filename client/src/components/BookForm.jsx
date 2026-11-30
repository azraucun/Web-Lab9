import { useState } from 'react';
import ErrorMessage from './ErrorMessage.jsx';

export const GENRES = ['fiction', 'non-fiction', 'science', 'history', 'fantasy', 'other'];

function toFormState(book) {
  if (!book) {
    return { title: '', author: '', year: '', genre: 'other', read: false, rating: '', tags: '' };
  }
  return {
    title: book.title,
    author: book.author?.id ?? '',
    year: String(book.year),
    genre: book.genre,
    read: book.read,
    rating: book.rating ?? '',
    tags: (book.tags ?? []).join(', '),
  };
}

export default function BookForm({ initialBook, authors, onSave, onCancel }) {
  const [form, setForm] = useState(() => toFormState(initialBook));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  function update(field, value) {
    setForm((previous) => ({ ...previous, [field]: value })); // new object
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave({
        title: form.title,
        author: form.author,
        year: Number(form.year),
        genre: form.genre,
        read: form.read,
        rating: form.rating === '' ? null : Number(form.rating),
        // "classic, Space" -> ["classic", "Space"] (the server lower-cases them)
        tags: form.tags
          .split(',')
          .map((tag) => tag.trim())
          .filter((tag) => tag !== ''),
      });
      if (!initialBook) {
        setForm(toFormState(null));
      }
    } catch (err) {
      setError(err); // the server's message AND details
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="book-form" onSubmit={handleSubmit}>
      <input placeholder="Title" value={form.title} onChange={(e) => update('title', e.target.value)} />
      <select value={form.author} onChange={(e) => update('author', e.target.value)}>
        <option value="">Choose an author</option>
        {authors.map((author) => (
          <option key={author.id} value={author.id}>{author.name}</option>
        ))}
      </select>
      <input type="number" placeholder="Year" value={form.year} onChange={(e) => update('year', e.target.value)} />
      <select value={form.genre} onChange={(e) => update('genre', e.target.value)}>
        {GENRES.map((genre) => (
          <option key={genre} value={genre}>{genre}</option>
        ))}
      </select>
      <label>
        <input type="checkbox" checked={form.read} onChange={(e) => update('read', e.target.checked)} /> Read
      </label>
      <select value={form.rating} onChange={(e) => update('rating', e.target.value)}>
        <option value="">No rating</option>
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>{n}</option>
        ))}
      </select>
      <input placeholder="Tags, comma-separated" value={form.tags} onChange={(e) => update('tags', e.target.value)} />
      <button type="submit" disabled={busy}>{busy ? 'Saving...' : initialBook ? 'Save changes' : 'Add book'}</button>
      {initialBook && <button type="button" onClick={onCancel}>Cancel</button>}
      <ErrorMessage error={error} />
    </form>
  );
}