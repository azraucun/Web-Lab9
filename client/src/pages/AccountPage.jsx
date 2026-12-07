import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { getMe } from '../api/auth.js';
import { useAuth } from '../AuthContext.jsx';
import ErrorMessage from '../components/ErrorMessage.jsx';

// Shows what the SERVER says about the token: GET /api/me
export default function AccountPage() {
  const { logout } = useAuth();
  const [me, setMe] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getMe().then(setMe).catch(setError); // a 401 here logs out through the request helper
  }, []);

  return (
    <main className="app">
      <header className="session-bar">
        <Link to="/">Back to my books</Link>
        <button type="button" onClick={logout}>Log out</button>
      </header>
      <h1>My account</h1>
      <section>
        <ErrorMessage error={error} />
        {!me && !error && <p>Loading...</p>}
        {me && (
          <dl className="account">
            <dt>Email</dt>
            <dd>{me.email}</dd>
            <dt>Role</dt>
            <dd>{me.role}</dd>
            <dt>Member since</dt>
            <dd>{new Date(me.createdAt).toLocaleDateString()}</dd>
          </dl>
        )}
      </section>
    </main>
  );
}