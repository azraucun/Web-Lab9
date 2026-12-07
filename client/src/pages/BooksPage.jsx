import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import * as booksApi from '../api/books.js';
import * as authorsApi from '../api/authors.js';
import { useAuth } from '../AuthContext.jsx';
import BookForm from '../components/BookForm.jsx';
import Filters from '../components/Filters.jsx';
import BookList from '../components/BookList.jsx';
import StatsPanel from '../components/StatsPanel.jsx';
import AuthorPanel from '../components/AuthorPanel.jsx';
import Pagination from '../components/Pagination.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';

const PAGE_SIZE = 5;
const INITIAL_FILTERS = { q: '', genre: '', read: '', author: '', sort: '', order: 'asc' };

export default function BooksPage() {
  const { user, logout } = useAuth();
  const isAdmin = user.role === 'admin'; // only mirrors the server's rule

  const [books, setBooks] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [authors, setAuthors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [stats, setStats] = useState(null);
  const [editing, setEditing] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  // A new page from the server whenever filters or page change; stale requests are aborted
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    booksApi
      .getBooks({ ...filters, page, limit: PAGE_SIZE }, controller.signal)
      .then(({ books: pageBooks, total: count }) => {
        setBooks(pageBooks);
        setTotal(count);
      })
      .catch((err) => {
        if (err.name !== 'AbortError') {
          setError(err);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [filters, page, reloadKey]);

  // Never stay on an empty page (e.g. after deleting its last book): go back one page
  useEffect(() => {
    if (!loading && !error && books.length === 0 && page > 1) {
      setPage((previous) => previous - 1);
    }
  }, [loading, error, books.length, page]);

  function refreshStats() {
    booksApi.getStats().then(setStats).catch(() => setStats(null));
  }

  useEffect(() => {
    refreshStats();
    authorsApi.getAuthors().then(setAuthors).catch(setActionError);
  }, []);

  function handleFiltersChange(nextFilters) {
    setFilters(nextFilters);
    setPage(1);
  }

  function replaceInList(updated) {
    setBooks((previous) => previous.map((b) => (b.id === updated.id ? updated : b)));
  }

  // The screen changes only AFTER the server confirms
  async function handleSave(book) {
    if (editing) {
      replaceInList(await booksApi.replaceBook(editing.id, book)); // PUT
      setEditing(null);
    } else {
      await booksApi.createBook(book); // POST
      setReloadKey((key) => key + 1);
    }
    refreshStats();
  }

  async function runAction(action) {
    setActionError(null);
    try {
      await action();
      refreshStats();
    } catch (err) {
      setActionError(err);
    }
  }

  const handleToggleRead = (book) =>
    runAction(async () => {
      const changes = book.read ? { read: false, rating: null } : { read: true };
      replaceInList(await booksApi.updateBook(book.id, changes)); // PATCH
    });

  const handleRate = (book, rating) =>
    runAction(async () => {
      replaceInList(await booksApi.updateBook(book.id, { rating })); // PATCH
    });

  const handleDelete = (book) =>
    runAction(async () => {
      await booksApi.deleteBook(book.id);
      setBooks((previous) => previous.filter((b) => b.id !== book.id));
      if (editing?.id === book.id) {
        setEditing(null);
      }
      setReloadKey((key) => key + 1);
    });

  async function handleAddAuthor(data) {
    const created = await authorsApi.createAuthor(data);
    setAuthors((previous) => [...previous, created].sort((a, b) => a.name.localeCompare(b.name)));
  }

  // Admin only on the server: a non-admin request is answered with 403, shown by AuthorPanel
  async function handleUpdateAuthor(author, changes) {
    const updated = await authorsApi.updateAuthor(author.id, changes);
    setAuthors((previous) =>
      previous.map((a) => (a.id === updated.id ? updated : a)).sort((a, b) => a.name.localeCompare(b.name))
    );
    setReloadKey((key) => key + 1); // books show the author's new name
  }

  async function handleDeleteAuthor(author) {
    await authorsApi.deleteAuthor(author.id); // 403 or 409 are thrown and shown by AuthorPanel
    setAuthors((previous) => previous.filter((a) => a.id !== author.id));
    if (filters.author === author.id) {
      handleFiltersChange({ ...filters, author: '' });
    }
  }

  let content;
  if (loading) {
    content = <p>Loading books...</p>;
  } else if (error) {
    content = <p className="error">Could not load books: {error.message}</p>;
  } else if (books.length === 0) {
    content = <p>No books found.</p>;
  } else {
    content = (
      <BookList books={books} onEdit={setEditing} onToggleRead={handleToggleRead} onRate={handleRate} onDelete={handleDelete} />
    );
  }

  return (
    <main className="app">
      <header className="session-bar">
        <span>
          Signed in as <strong>{user.email}</strong> ({user.role})
        </span>
        <span>
          <Link to="/account">My account</Link>{' '}
          <button type="button" onClick={logout}>Log out</button>
        </span>
      </header>

      <h1>Reading List</h1>
      <StatsPanel stats={stats} />

      <AuthorPanel
        authors={authors}
        isAdmin={isAdmin}
        onAdd={handleAddAuthor}
        onUpdate={handleUpdateAuthor}
        onDelete={handleDeleteAuthor}
      />

      <section>
        <h2>{editing ? `Edit "${editing.title}"` : 'Add a book'}</h2>
        <BookForm
          key={editing?.id ?? 'new'}
          initialBook={editing}
          authors={authors}
          onSave={handleSave}
          onCancel={() => setEditing(null)}
        />
      </section>

      <section>
        <h2>My books ({total})</h2>
        <Filters filters={filters} authors={authors} onChange={handleFiltersChange} />
        <ErrorMessage error={actionError} />
        {content}
        <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      </section>
    </main>
  );
}