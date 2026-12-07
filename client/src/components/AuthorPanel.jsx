import { useState } from 'react';
import ErrorMessage from './ErrorMessage.jsx';

export default function AuthorPanel({ authors, isAdmin, onAdd, onUpdate, onDelete }) {
  const [name, setName] = useState('');
  const [born, setBorn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editName, setEditName] = useState('');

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

  function startEdit(author) {
    setEditingId(author.id);
    setEditName(author.name);
    setError(null);
  }

  async function saveEdit(author) {
    setError(null);
    try {
      await onUpdate(author, { name: editName });
      setEditingId(null);
    } catch (err) {
      setError(err); // e.g. 403 if a non-admin request is sent anyway, 409 for a duplicate name
    }
  }

  async function handleDelete(author) {
    setError(null);
    try {
      await onDelete(author);
    } catch (err) {
      setError(err); // 403 for a non-admin, 409 while the author still has books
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
            {editingId === author.id ? (
              <>
                <input value={editName} onChange={(e) => setEditName(e.target.value)} />{' '}
                <button type="button" onClick={() => saveEdit(author)}>Save</button>{' '}
                <button type="button" onClick={() => setEditingId(null)}>Cancel</button>
              </>
            ) : (
              <>
                {author.name}
                {author.born ? ` (${author.born})` : ''}
                {/* Only an administrator sees these buttons: this mirrors the server's rule */}
                {isAdmin && (
                  <>
                    {' '}
                    <button type="button" onClick={() => startEdit(author)}>Edit</button>{' '}
                    <button type="button" onClick={() => handleDelete(author)}>Delete</button>
                  </>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}