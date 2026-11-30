import { useState } from 'react';
import ErrorMessage from './ErrorMessage.jsx';

export default function AuthorPanel({ authors, onAdd, onDelete }) {
  const [name, setName] = useState('');
  const [born, setBorn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onAdd(born === '' ? { name } : { name, born: Number(born) });
      setName('');
      setBorn('');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(author) {
    setError(null);
    try {
      await onDelete(author);
    } catch (err) {
      setError(err); // e.g. 409: the author still has books
    }
  }

  return (
    <section>
      <h2>Authors</h2>
      <form className="book-form" onSubmit={handleSubmit}>
        <input placeholder="Author name" value={name} onChange={(e) => setName(e.target.value)} />
        <input type="number" placeholder="Born (optional)" value={born} onChange={(e) => setBorn(e.target.value)} />
        <button type="submit" disabled={busy}>{busy ? 'Saving...' : 'Add author'}</button>
      </form>
      <ErrorMessage error={error} />
      <ul className="author-list">
        {authors.map((author) => (
          <li key={author.id}>
            {author.name}
            {author.born ? ` (${author.born})` : ''}{' '}
            <button onClick={() => handleDelete(author)}>Delete</button>
          </li>
        ))}
      </ul>
    </section>
  );
}