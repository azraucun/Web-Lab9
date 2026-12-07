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

Run against the seeded data (`npm run seed` and `npm run seed-admin`). Passwords and tokens are read from `server/.env` and from login responses by the test script, so they appear as `<alice token>` and similar placeholders in the commands.

* **Tampered token (11):** I took Alice's real token, decoded its payload, changed `"role":"user"` to `"role":"admin"`, encoded it again and kept the **original signature**. The signature no longer matches the payload, so `jwt.verify` throws a `JsonWebTokenError` (`invalid signature`) and the API answers `401`.
* **Expired token (12):** I signed a token with the server's own secret and `expiresIn: '1s'` (`jwt.sign({ role: 'user' }, JWT_SECRET, { algorithm: 'HS256', subject: aliceId, expiresIn: '1s' })`), waited two seconds and sent it: `jwt.verify` throws a `TokenExpiredError`, and the API answers the same generic `401`.
* Responses 7 and 8 (wrong password and unknown email) have the same status, the same `WWW-Authenticate: Bearer` header, the same message and even the same `ETag`, so the bodies are byte-for-byte identical.

### 1. Register -> 201 (no hash in the response)

```
$ curl -i -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' -d '{"email":"carol@example.com","password":"carol-password"}'
HTTP/1.1 201 Created
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 153
ETag: W/"99-KHOonCdBF1mh6agbSYkKXa+vLTM"
Date: Mon, 07 Dec 2026 15:57:55 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"email":"carol@example.com","role":"user","createdAt":"2026-12-07T15:57:55.543Z","updatedAt":"2026-12-07T15:57:55.543Z","id":"6b16d78347356f03f0b58358"}
```

### 2. Register with an extra "role":"admin" -> still a normal user

```
$ curl -i -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' -d '{"email":"mallory@example.com","password":"mallory-password","role":"admin"}'
HTTP/1.1 201 Created
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 155
ETag: W/"9b-nrE5ZN3CPyDeXxsiJi4N3y9RyTc"
Date: Mon, 07 Dec 2026 15:57:55 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"email":"mallory@example.com","role":"user","createdAt":"2026-12-07T15:57:55.792Z","updatedAt":"2026-12-07T15:57:55.792Z","id":"6b16d78347356f03f0b58359"}
```

### 3. Register a duplicate email -> 409 (unique index, code 11000)

```
$ curl -i -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' -d '{"email":"CAROL@example.com","password":"another-password"}'
HTTP/1.1 409 Conflict
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 55
ETag: W/"37-uvtSUE4YzkNk4uHdI8qU42HDwLI"
Date: Mon, 07 Dec 2026 15:57:56 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"A record with the same email already exists"}
```

### 4. Register with an invalid email -> 400

```
$ curl -i -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' -d '{"email":"not-an-email","password":"long-enough-password"}'
HTTP/1.1 400 Bad Request
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 62
ETag: W/"3e-2OTIjoYQB6wRJuxUEa6so7xokFw"
Date: Mon, 07 Dec 2026 15:57:56 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Validation failed","details":["email is not valid"]}
```

### 5. Register with a too-short password -> 400

```
$ curl -i -X POST http://localhost:3000/api/auth/register -H 'Content-Type: application/json' -d '{"email":"dave@example.com","password":"short"}'
HTTP/1.1 400 Bad Request
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 55
ETag: W/"37-F4gaYl4K25IGbZTA+r/nHostepc"
Date: Mon, 07 Dec 2026 15:57:56 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"password must be at least 8 characters long"}
```

### 6. Login -> 200 with token and user

```
$ curl -i -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"carol@example.com","password":"carol-password"}'
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 364
ETag: W/"16c-e/aTVzqh8+mzfXLqnLbwnuyEYfI"
Date: Mon, 07 Dec 2026 15:57:56 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"token":"eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoidXNlciIsImlhdCI6MTc5NjY1OTA3NiwiZXhwIjoxNzk2NjYyNjc2LCJzdWIiOiI2YjE2ZDc4MzQ3MzU2ZjAzZjBiNTgzNTgifQ.UQ-pl5Q3Dxmz-frau84-129s8c1vMUT8ZLaBnNIFyA8","user":{"email":"carol@example.com","role":"user","createdAt":"2026-12-07T15:57:55.543Z","updatedAt":"2026-12-07T15:57:55.543Z","id":"6b16d78347356f03f0b58358"}}
```

### 7. Login with a wrong password -> 401

```
$ curl -i -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"carol@example.com","password":"wrong-password"}'
HTTP/1.1 401 Unauthorized
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 37
ETag: W/"25-3YG4LRpklFolV4uVOnUIRm2hZA0"
Date: Mon, 07 Dec 2026 15:57:56 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Invalid email or password"}
```

### 8. Login with an unknown email -> the same 401

```
$ curl -i -X POST http://localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"email":"nobody@example.com","password":"wrong-password"}'
HTTP/1.1 401 Unauthorized
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 37
ETag: W/"25-3YG4LRpklFolV4uVOnUIRm2hZA0"
Date: Mon, 07 Dec 2026 15:57:57 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Invalid email or password"}
```

### 9. GET /api/me with a token -> 200

```
$ curl -i http://localhost:3000/api/me -H 'Authorization: Bearer <alice token>'
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 153
ETag: W/"99-DjYjnxuMwmqMnn7broqrImpsc8s"
Date: Mon, 07 Dec 2026 15:57:57 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"email":"alice@example.com","role":"user","createdAt":"2026-12-07T15:57:44.609Z","updatedAt":"2026-12-07T15:57:44.609Z","id":"6b16d7781f9fb208aceabe42"}
```

### 10. GET /api/me without a token -> 401

```
$ curl -i http://localhost:3000/api/me
HTTP/1.1 401 Unauthorized
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 35
ETag: W/"23-5acMW0iwqotvKDNixkkFKwa08HY"
Date: Mon, 07 Dec 2026 15:57:57 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Authentication required"}
```

### 11. Tampered token (alice payload changed to "role":"admin", signature unchanged) -> 401

```
$ curl -i http://localhost:3000/api/me -H 'Authorization: Bearer <tampered token>'
decoded tampered payload: {"role":"admin","iat":1796659074,"exp":1796662674,"sub":"6b16d7781f9fb208aceabe42"}
HTTP/1.1 401 Unauthorized
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 35
ETag: W/"23-5acMW0iwqotvKDNixkkFKwa08HY"
Date: Mon, 07 Dec 2026 15:57:57 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Authentication required"}
```

### 12. Expired token (signed with expiresIn 1s, used 2 s later) -> 401

```
$ curl -i http://localhost:3000/api/me -H 'Authorization: Bearer <expired token>'
HTTP/1.1 401 Unauthorized
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
WWW-Authenticate: Bearer
Content-Type: application/json; charset=utf-8
Content-Length: 35
ETag: W/"23-5acMW0iwqotvKDNixkkFKwa08HY"
Date: Mon, 07 Dec 2026 15:57:59 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Authentication required"}
```

### 13. Bob asks for one of Alice's books -> 404

```
$ curl -i http://localhost:3000/api/books/<alice book id> -H 'Authorization: Bearer <bob token>'
HTTP/1.1 404 Not Found
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 26
ETag: W/"1a-9K7Ys+5Z9m3qczPTmMk82VGBL7g"
Date: Mon, 07 Dec 2026 15:57:59 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Book not found"}
```

### 14. Alice creates a book with Bob's id as owner in the body -> owner is Alice (6b16d7781f9fb208aceabe42)

```
$ curl -i -X POST http://localhost:3000/api/books -H 'Authorization: Bearer <alice token>' -H 'Content-Type: application/json' -d '{"title":"Children of Dune","author":"<herbert id>","year":1976,"owner":"6b16d7781f9fb208aceabe43"}'
HTTP/1.1 201 Created
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Location: /api/books/6b16d78747356f03f0b5835c
Content-Type: application/json; charset=utf-8
Content-Length: 304
ETag: W/"130-WLt9FuvVR4Sym4UsqhtVWFdrEmo"
Date: Mon, 07 Dec 2026 15:57:59 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"title":"Children of Dune","author":{"name":"Frank Herbert","id":"6b16d7781f9fb208aceabe46"},"owner":"6b16d7781f9fb208aceabe42","year":1976,"genre":"other","read":false,"rating":null,"tags":[],"createdAt":"2026-12-07T15:57:59.354Z","updatedAt":"2026-12-07T15:57:59.354Z","id":"6b16d78747356f03f0b5835c"}
```

### 15. A normal user deletes an author -> 403

```
$ curl -i -X DELETE http://localhost:3000/api/authors/<tolkien id> -H 'Authorization: Bearer <alice token>'
HTTP/1.1 403 Forbidden
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 45
ETag: W/"2d-NMqQvBMMe/rnqGFpWv9p/MrVT3k"
Date: Mon, 07 Dec 2026 15:57:59 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Only an administrator may do this"}
```

### 16. The administrator deletes an author who still has books -> 409 (allowed, but the books protect it)

```
$ curl -i -X DELETE http://localhost:3000/api/authors/<tolkien id> -H 'Authorization: Bearer <admin token>'
HTTP/1.1 409 Conflict
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 94
ETag: W/"5e-gz8GX5O4XHLXRRB+JtYgYZ3EgR4"
Date: Mon, 07 Dec 2026 15:57:59 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Cannot delete J.R.R. Tolkien: they still have 2 book(s). Delete those books first."}
```

### 17. The administrator deletes an author without books -> 204

```
$ curl -i -X DELETE http://localhost:3000/api/authors/<temporary author id> -H 'Authorization: Bearer <admin token>'
HTTP/1.1 204 No Content
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Date: Mon, 07 Dec 2026 15:57:59 GMT
Connection: keep-alive
Keep-Alive: timeout=5
```

### 18. GET /api/stats for Alice

```
$ curl -i http://localhost:3000/api/stats -H 'Authorization: Bearer <alice token>'
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 109
ETag: W/"6d-nwTpZW9zEOx8Vhri0tKi3wwRG3M"
Date: Mon, 07 Dec 2026 15:57:59 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"total":6,"read":4,"unread":2,"averageRating":4.3,"byGenre":{"fantasy":2,"fiction":2,"history":1,"other":1}}
```

### 19. GET /api/stats for Bob

```
$ curl -i http://localhost:3000/api/stats -H 'Authorization: Bearer <bob token>'
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 113
ETag: W/"71-bFz2w3vt9U4GyKNe9IE7Tcw1+7o"
Date: Mon, 07 Dec 2026 15:57:59 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"total":5,"read":2,"unread":3,"averageRating":4,"byGenre":{"fantasy":1,"fiction":2,"non-fiction":1,"science":1}}
```

---

## `mongosh` evidence (inside the container)

```bash
docker compose exec mongo mongosh readinglist
```

### `db.users.findOne({ email: "alice@example.com" })`

```
{
  _id: ObjectId('6b16d7781f9fb208aceabe42'),
  email: 'alice@example.com',
  passwordHash: '$2b$12$Qhw1Qn31LjzjlhgP2NVFdeie89nbgS7OWCrPQeVgA4.5NFCWAWVga',
  role: 'user',
  createdAt: ISODate('2026-12-07T15:57:44.609Z'),
  updatedAt: ISODate('2026-12-07T15:57:44.609Z'),
  __v: 0
}
```

**What is stored:** the lower-case email, the role, the timestamps and a **bcrypt hash** (`$2b$` = bcrypt version, `12` = cost factor, then 22 characters of salt and 31 characters of hash, 60 characters in total). **What is not stored:** the password itself: there is no `password` field anywhere. The hash never leaves the server: the field has `select: false`, and the shared `toJSON` transform deletes it from every response (compare with responses 1, 2, 6 and 9 above, which contain no hash).

### `db.books.findOne()`

```
{
  _id: ObjectId('6b16d7781f9fb208aceabe4b'),
  title: 'The Hobbit',
  author: ObjectId('6b16d7781f9fb208aceabe45'),
  owner: ObjectId('6b16d7781f9fb208aceabe42'),
  year: 1937,
  genre: 'fantasy',
  read: true,
  rating: 5,
  tags: [
    'classic',
    'adventure'
  ],
  createdAt: ISODate('2026-12-07T15:57:44.619Z'),
  updatedAt: ISODate('2026-12-07T15:57:44.619Z'),
  __v: 0
}
```

Both relationships are stored as **ObjectId references**: `author` points to a document in `authors` (the API replaces it with `{ name, id }` through `populate`), and `owner` points to the user in `users` who owns the book (here Alice, `...be42`, the same id as in the user document above). The owner is set by the server from the token and every book query filters on it.

## Preflight (`OPTIONS`) in the Network tab

<!-- PREFLIGHT -->


---

## Reasoning questions

<!-- STEP 18 -->