# Assignment 11 — Reading List with users, JWT and roles

The Reading List application is now **multi-user**. Users register and log in, the API recognises them with **JSON Web Tokens** sent in an `Authorization: Bearer` header, every user works only with **their own books**, and changing or deleting **authors** is reserved for **administrators**.

Stack: Node.js, **Express 5**, **Mongoose** (MongoDB 8 through Docker Compose), **bcrypt**, **jsonwebtoken**, React (Vite) with Context and **React Router**. All code uses ES modules. `bcrypt` installed without problems, so `bcryptjs` is not used.

Author: Azra Ucun

---

## How to install and run

### 1. Database

```bash
docker compose up -d          # MongoDB 8 on 127.0.0.1:27017, data in the named volume mongo-data
```

### 2. Server (port 3000)

```bash
cd server
npm install
cp .env.example .env          # then fill in the values (see the table)
npm run seed                  # empties users, authors and books; creates alice, bob, seed-admin, 6 authors, 10 books
npm run seed-admin            # creates (or replaces) the administrator from ADMIN_EMAIL / ADMIN_PASSWORD
npm run dev                   # node --watch --env-file=.env server.js
```

Generate a strong secret for `JWT_SECRET` with Node's `crypto` module:

```bash
node -e "console.log(crypto.randomBytes(32).toString('base64'))"
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port of the API |
| `CLIENT_ORIGIN` | `http://localhost:5173` | The only origin allowed by CORS |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/readinglist` | MongoDB connection string |
| `JWT_SECRET` | — (required) | Secret that signs the tokens; the server **refuses to start** if it is missing or shorter than 32 characters |
| `JWT_EXPIRES_IN` | `1h` | Lifetime of a token |
| `SEED_PASSWORD` | — | Password of the users created by `npm run seed` (never in the source code) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | — | The administrator created by `npm run seed-admin` |

`server/.env` is listed in `.gitignore` and never committed; `server/.env.example` documents every variable with placeholders. Administrators are created **only** by `npm run seed-admin` (or the seed): registration through the API always creates a `user`.

### 3. Client (port 5173)

```bash
cd client
npm install
cp .env.example .env          # VITE_API_URL=http://localhost:3000
npm run dev
```

Open http://localhost:5173 and log in, for example as `alice@example.com` (password: `SEED_PASSWORD`) or as the administrator.

---

## File organization

```
/Web-Lab9
 ├─ compose.yaml
 ├─ server/
 │   ├─ models/
 │   │   ├─ Book.js            owner (ref User), unique { owner, title, author } with collation
 │   │   ├─ Author.js
 │   │   ├─ User.js            lower-case unique email, passwordHash (select: false), role
 │   │   └─ toJSON.js          shared transform: _id -> id, removes __v and passwordHash
 │   ├─ middleware/
 │   │   ├─ auth.js            requireAuth, requireRole, signToken
 │   │   └─ common.js          requestLogger, validateId
 │   ├─ config.js              environment variables + JWT_SECRET check at start-up
 │   ├─ server.js              middleware order, public auth routes, protected routes, errors
 │   ├─ seed.js                npm run seed
 │   ├─ seed-admin.js          npm run seed-admin
 │   ├─ .env.example
 │   ├─ package.json
 │   └─ package-lock.json
 ├─ client/
 │   ├─ src/
 │   │   ├─ api/               request.js (Bearer header, 401 handler), auth.js, books.js, authors.js
 │   │   ├─ components/        BookForm, BookList, Filters, AuthorPanel, Pagination, StatsPanel, ErrorMessage
 │   │   ├─ pages/             LoginPage.jsx, BooksPage.jsx, AccountPage.jsx
 │   │   ├─ AuthContext.jsx    user, token, login, register, logout (session in localStorage)
 │   │   ├─ ProtectedRoute.jsx redirects to /login and remembers the page that was asked for
 │   │   ├─ App.jsx            routes
 │   │   └─ main.jsx           BrowserRouter + AuthProvider
 │   ├─ .env.example
 │   ├─ index.html
 │   └─ package.json
 ├─ .gitignore
 └─ README.md
```

---

## Middleware order (server.js)

| # | Middleware | Why here |
| --- | --- | --- |
| 1 | `requestLogger` | First, so it measures and logs **every** request (method, URL, status, duration) when the response finishes, including requests that are rejected later; it never logs a body or the `Authorization` header. |
| 2 | `cors({ origin, allowedHeaders, exposedHeaders })` | Before any authentication, so the browser's `OPTIONS` **preflight** (which never carries a token) is answered with the CORS headers instead of a 401. |
| 3 | `express.json()` | Before every route that reads `req.body`; malformed JSON becomes a `400` in the error handler. |
| 4 | Public routes: `POST /api/auth/register`, `POST /api/auth/login` | Registered **before** the protection lines, so they need no token. |
| 5 | `GET /api/me` with `requireAuth` on the route | The single protected route outside the prefixes. |
| 6 | `app.use('/api/books', requireAuth)`, `app.use('/api/stats', requireAuth)`, `app.use('/api/authors', requireAuth)` | Prefix protection: every route under these paths, including routes added later, needs a valid token. |
| 7 | Routes with `validateId` (and `requireRole('admin')` for `PATCH`/`DELETE /api/authors/:id`) | `validateId` answers `400` for a malformed id before the handler; `requireRole` runs after `requireAuth` because it reads `req.user`. |
| 8 | `app.use('/api', ...)` 404 fallback | After all routes, so it only catches unknown `/api` paths. |
| 9 | Error middleware `(err, req, res, next)` | Last: malformed JSON → `400`, anything else (for example a database error inside `requireAuth`) → `500` without details. |

### Who may do what

| Route | Rule | Failure |
| --- | --- | --- |
| `POST /api/auth/register`, `POST /api/auth/login` | Public | `400`, `409`, `401` (login) |
| `GET /api/me` | Authenticated | `401` |
| All `/api/books` routes | Authenticated and **owner only** (every query includes `owner: req.user._id`) | `401`, `404` for someone else's book |
| `GET /api/stats` | Authenticated, computed from the caller's books only | `401` |
| `GET /api/authors`, `GET /api/authors/:id`, `POST /api/authors` | Authenticated | `401` |
| `PATCH /api/authors/:id`, `DELETE /api/authors/:id` | Admin only | `401`, `403`; deleting an author who still has books (of any user) is `409` |

The owner of a book is always set by the server from the token; an `owner` in a request body is ignored on create and cannot be changed by `PUT` or `PATCH`.

---

## Testing evidence (`curl --include`)

<!-- STEP 17 -->

---

## Reasoning questions

<!-- STEP 18 -->