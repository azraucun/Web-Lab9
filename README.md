# Assignment 10 — Reading List with MongoDB

The Reading List application now stores its data in **MongoDB** (run locally with **Docker Compose**) through **Mongoose**.
Books reference **authors** (a second collection, resolved with `populate`) and carry embedded **tags**.
The React client (Vite) lists, filters, sorts, pages, adds, edits, rates and deletes books, and manages authors.

Author: Azra Ucun

> Database: I use the local **Docker Compose** MongoDB (not Atlas).

---

## How to install and run

### 1. Database (Docker)

```bash
docker compose up -d                                   # start MongoDB 8 in the background
docker compose ps                                      # STATUS should be "Up"
docker compose exec mongo mongosh readinglist          # open the shell inside the container
docker compose logs mongo                              # read the MongoDB logs
docker compose down                                    # stop (data is kept in the volume)
docker compose down -v                                 # stop AND delete the data volume
```

`compose.yaml` pins `mongo:8`, publishes the port to this computer only (`127.0.0.1:27017:27017`) and stores the data in the named volume `mongo-data`.

### 2. Server (port 3000)

```bash
cd server
npm install
cp .env.example .env     # then edit .env if needed
npm run seed             # empties both collections, inserts 6 authors and 9 books
npm run dev              # node --watch --env-file=.env server.js
# or: npm start          # node --env-file=.env server.js
```

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3000` | Port of the API |
| `CLIENT_ORIGIN` | `http://localhost:5173` | The only origin allowed by CORS |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/readinglist` | MongoDB connection string |

The server connects to MongoDB **before** it listens and waits for the indexes (`Model.init()`). If the database cannot be reached within 5 seconds (`serverSelectionTimeoutMS`), it prints a clear message and exits with code `1`.

### 3. Client (port 5173)

```bash
cd client
npm install
cp .env.example .env     # VITE_API_URL=http://localhost:3000
npm run dev
```

---

## File organization

```
/Web-Lab9
 ├─ compose.yaml               MongoDB 8 service with a named volume
 ├─ server/
 │   ├─ models/
 │   │   ├─ Book.js            schema, validators, tags, unique index with collation
 │   │   ├─ Author.js          schema, unique name
 │   │   └─ toJSON.js          the one shared toJSON transform (_id -> id, no __v)
 │   ├─ server.js              config, middleware, sendDbError helper, routes, error handling
 │   ├─ seed.js                npm run seed
 │   ├─ .env.example
 │   ├─ package.json
 │   └─ package-lock.json
 ├─ client/
 │   ├─ src/
 │   │   ├─ api/               request.js (shared helper), books.js, authors.js
 │   │   ├─ components/        BookForm, BookList, Filters, AuthorPanel, Pagination, StatsPanel, ErrorMessage
 │   │   ├─ App.jsx
 │   │   └─ main.jsx
 │   ├─ .env.example
 │   ├─ index.html
 │   └─ package.json
 ├─ .gitignore                 node_modules/, .env, dist/
 └─ README.md
```

`booksStore.js` and `validate.js` from assignment 9 were removed in their own commit: the rules now live in the Mongoose schemas and the routes.

---

## API overview

| Method and path | Success | Errors |
| --- | --- | --- |
| `GET /api/authors` | `200` (sorted by name) | — |
| `GET /api/authors/:id` | `200` | `400`, `404` |
| `POST /api/authors` | `201` + `Location` | `400`, `409` |
| `PATCH /api/authors/:id` | `200` | `400`, `404`, `409` |
| `DELETE /api/authors/:id` | `204` | `400`, `404`, `409` (author still has books) |
| `GET /api/books` | `200` + `X-Total-Count` | `400` |
| `GET /api/books/:id` | `200` (author populated) | `400`, `404` |
| `POST /api/books` | `201` + `Location` | `400`, `409` |
| `PUT /api/books/:id` | `200` | `400`, `404`, `409` |
| `PATCH /api/books/:id` | `200` | `400`, `404`, `409` |
| `DELETE /api/books/:id` | `204` | `400`, `404` |
| `GET /api/stats` | `200` | — |

Query options for `GET /api/books`: `genre`, `read`, `author`, `tag`, `q` (escaped before it becomes a case-insensitive regular expression on the title), `sort` (`title`, `year`, `rating`, `createdAt`; default `createdAt`), `order` (`asc`/`desc`), `limit` (1–50, default 10) and `page` (default 1). An invalid or repeated parameter is a `400`. The page and the count run at the same time with `Promise.all`, and the count is sent in `X-Total-Count` (exposed to the browser with the `exposedHeaders` option of `cors`).

**Books without a rating when sorting by `rating`:** they appear **first** with `order=asc` and **last** with `order=desc`. MongoDB orders `null` lower than every number, and I did not change that order, so unrated books simply follow MongoDB's normal sort order.

**Error translation:** every route uses one helper, `sendDbError(err, res)`: `ValidationError` → `400` with `details` (one message per failing field), `CastError` → `400`, duplicate key `11000` → `409`, anything else is re-thrown so Express 5 sends it to the four-parameter error middleware (`500` with `{ "error": "Something went wrong" }`). Malformed JSON → `400`, unknown `/api` paths → `404` with `{ "error": "Not found" }`.

---

## Testing evidence (`curl --include`)

Run against the seeded data (6 authors, 9 books). `<Tolkien id>`, `<book id>` and `<Silmarillion id>` were filled in by the test script.

### 1. GET /api/stats (before the change)

```
$ curl -i http://localhost:3000/api/stats
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 127
ETag: W/"7f-n0X3DHxiTbEfDQCXA3VxS+9480Q"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"total":9,"read":6,"unread":3,"averageRating":4.2,"byGenre":{"fantasy":3,"fiction":3,"history":1,"non-fiction":1,"science":1}}
```

### 2. GET /api/books?genre=fantasy&sort=year&limit=2 (two query parameters + X-Total-Count)

```
$ curl -i "http://localhost:3000/api/books?genre=fantasy&sort=year&limit=2"
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
X-Total-Count: 3
Content-Type: application/json; charset=utf-8
Content-Length: 580
ETag: W/"244-MLklyw2nwRIW5tPy8bp1LWlAhhs"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

[{"title":"The Hobbit","author":{"name":"J.R.R. Tolkien","id":"6b0da64c2d89c8b69da58d7c"},"year":1937,"genre":"fantasy","read":true,"rating":5,"tags":["classic","adventure"],"createdAt":"2026-11-30T16:37:32.982Z","updatedAt":"2026-11-30T16:37:32.982Z","id":"6b0da64c2d89c8b69da58d82"},{"title":"The Fellowship of the Ring","author":{"name":"J.R.R. Tolkien","id":"6b0da64c2d89c8b69da58d7c"},"year":1954,"genre":"fantasy","read":true,"rating":4,"tags":["classic","epic"],"createdAt":"2026-11-30T16:37:32.982Z","updatedAt":"2026-11-30T16:37:32.982Z","id":"6b0da64c2d89c8b69da58d83"}]
```

### 3. GET /api/books/:id (author populated)

```
$ curl -i http://localhost:3000/api/books/<book id>
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 294
ETag: W/"126-UlLv4vFIlA/PMLWQB4h8HdRkhTs"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"title":"The Fellowship of the Ring","author":{"name":"J.R.R. Tolkien","id":"6b0da64c2d89c8b69da58d7c"},"year":1954,"genre":"fantasy","read":true,"rating":4,"tags":["classic","epic"],"createdAt":"2026-11-30T16:37:32.982Z","updatedAt":"2026-11-30T16:37:32.982Z","id":"6b0da64c2d89c8b69da58d83"}
```

### 4. POST /api/books -> 201 + Location

```
$ curl -i -X POST http://localhost:3000/api/books -H "Content-Type: application/json" -d '{"title":"The Silmarillion","author":"<Tolkien id>","year":1977,"genre":"fantasy","tags":["Myth","Legends"]}'
HTTP/1.1 201 Created
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Location: /api/books/6b0dab684388aa67a19caaa2
Content-Type: application/json; charset=utf-8
Content-Length: 288
ETag: W/"120-m4ilYgRiq8CkIUqNJm2U7xzQHPg"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"title":"The Silmarillion","author":{"name":"J.R.R. Tolkien","id":"6b0da64c2d89c8b69da58d7c"},"year":1977,"genre":"fantasy","read":false,"rating":null,"tags":["myth","legends"],"createdAt":"2026-11-30T16:59:20.872Z","updatedAt":"2026-11-30T16:59:20.872Z","id":"6b0dab684388aa67a19caaa2"}
```

### 5. GET /api/stats (after the change)

```
$ curl -i http://localhost:3000/api/stats
HTTP/1.1 200 OK
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 128
ETag: W/"80-fkz9A2kNdfRdfwvGiiXxCESBPPg"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"total":10,"read":6,"unread":4,"averageRating":4.2,"byGenre":{"fantasy":4,"fiction":3,"history":1,"non-fiction":1,"science":1}}
```

### 6. POST duplicate book (other letter case) -> 409

```
$ curl -i -X POST http://localhost:3000/api/books -H "Content-Type: application/json" -d '{"title":"the silmarillion","author":"<Tolkien id>","year":1977}'
HTTP/1.1 409 Conflict
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 66
ETag: W/"42-XJI8DVAmXbrVIX2kGTh36Cwo1iY"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"A record with the same title and author already exists"}
```

### 7. POST invalid body -> 400 with details

```
$ curl -i -X POST http://localhost:3000/api/books -H "Content-Type: application/json" -d '{"author":"<Tolkien id>","year":3000,"genre":"poetry"}'
HTTP/1.1 400 Bad Request
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 200
ETag: W/"c8-F42ExJ013APWA0Lni8x8nRCriLE"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Validation failed","details":["title is required","year must be an integer between 1000 and the current year","genre must be one of: fiction, non-fiction, science, history, fantasy, other"]}
```

### 8. POST rating for a book that is not read -> 400

```
$ curl -i -X POST http://localhost:3000/api/books -H "Content-Type: application/json" -d '{"title":"Unread Book","author":"<Tolkien id>","year":2000,"read":false,"rating":4}'
HTTP/1.1 400 Bad Request
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 84
ETag: W/"54-RtLFNsYU7OR5GYvq+rBzhJIgbqs"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Validation failed","details":["rating is only allowed when read is true"]}
```

### 9. GET malformed id -> 400

```
$ curl -i http://localhost:3000/api/books/abc
HTTP/1.1 400 Bad Request
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 59
ETag: W/"3b-I1MZNhPfuetZVL1cY5cs1Qj7uIY"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"id must be a valid ObjectId (24 hex characters)"}
```

### 10. GET well-formed id that does not exist -> 404

```
$ curl -i http://localhost:3000/api/books/6b0d00000000000000000000
HTTP/1.1 404 Not Found
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 52
ETag: W/"34-oAzUffstUjss41uMzynAClWh2SE"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"No book with id 6b0d00000000000000000000"}
```

### 11. POST book with an author id that does not exist -> 400

```
$ curl -i -X POST http://localhost:3000/api/books -H "Content-Type: application/json" -d '{"title":"Ghost Book","author":"6b0d00000000000000000000","year":2000}'
HTTP/1.1 400 Bad Request
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 55
ETag: W/"37-yWsbHReosiObF/5viKM7NA7QlCU"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"author must be the id of an existing author"}
```

### 12. DELETE an author who still has books -> 409

```
$ curl -i -X DELETE http://localhost:3000/api/authors/<Tolkien id>
HTTP/1.1 409 Conflict
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 94
ETag: W/"5e-O2lT8pz0yrgRJc9CyU8CvMLu2Mo"
Date: Mon, 30 Nov 2026 16:59:20 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"Cannot delete J.R.R. Tolkien: they still have 3 book(s). Delete those books first."}
```

### 13. DELETE /api/books/:id -> 204

```
$ curl -i -X DELETE http://localhost:3000/api/books/<Silmarillion id>
HTTP/1.1 204 No Content
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Date: Mon, 30 Nov 2026 16:59:21 GMT
Connection: keep-alive
Keep-Alive: timeout=5
```

### 14. DELETE the same book again -> 404

```
$ curl -i -X DELETE http://localhost:3000/api/books/<Silmarillion id>
HTTP/1.1 404 Not Found
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 52
ETag: W/"34-My8z/te+X0Ue9q2Le+AixMuyRus"
Date: Mon, 30 Nov 2026 16:59:21 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"No book with id 6b0dab684388aa67a19caaa2"}
```

### 15. GET /api/books?genre=fantasy&genre=history (repeated parameter) -> 400

```
$ curl -i "http://localhost:3000/api/books?genre=fantasy&genre=history"
HTTP/1.1 400 Bad Request
X-Powered-By: Express
Access-Control-Allow-Origin: http://localhost:5173
Vary: Origin
Access-Control-Expose-Headers: X-Total-Count,Location
Content-Type: application/json; charset=utf-8
Content-Length: 38
ETag: W/"26-lxepMkDRVvPlaLI1MymRjo2aMRU"
Date: Mon, 30 Nov 2026 16:59:21 GMT
Connection: keep-alive
Keep-Alive: timeout=5

{"error":"genre must not be repeated"}
```

---

## `mongosh` evidence (inside the container)

```bash
docker compose exec mongo mongosh readinglist
```

### `db.books.findOne()`

```
readinglist> db.books.findOne()
{
  _id: ObjectId('6b0da64c2d89c8b69da58d82'),
  title: 'The Hobbit',
  author: ObjectId('6b0da64c2d89c8b69da58d7c'),
  year: 1937,
  genre: 'fantasy',
  read: true,
  rating: 5,
  tags: [
    'classic',
    'adventure'
  ],
  createdAt: ISODate('2026-11-30T16:37:32.982Z'),
  updatedAt: ISODate('2026-11-30T16:37:32.982Z'),
  __v: 0
}
```

The `author` field of the **book** document is only an `ObjectId` that points to a document in the `authors` collection: the author's name is **not** copied into the book. The `tags` are an embedded array of strings inside the book itself. `createdAt` / `updatedAt` come from `timestamps`, and `__v` is Mongoose's internal version key (the `toJSON` transform removes it, and `_id` becomes `id`, before anything reaches the client).

### `db.authors.findOne()`

```
readinglist> db.authors.findOne()
{
  _id: ObjectId('6b0da64c2d89c8b69da58d7d'),
  name: 'Frank Herbert',
  born: 1920,
  createdAt: ISODate('2026-11-30T16:37:32.977Z'),
  updatedAt: ISODate('2026-11-30T16:37:32.977Z'),
  __v: 0
}
```

An author is a separate document in its own collection, with its own `_id`. This `_id` is the value that books store in their `author` field.

### `db.books.getIndexes()`

```
readinglist> db.books.getIndexes()
[
  {
    v: 2,
    key: {
      _id: 1
    },
    name: '_id_'
  },
  {
    v: 2,
    key: {
      title: 1,
      author: 1
    },
    name: 'title_1_author_1',
    unique: true,
    collation: {
      locale: 'en',
      caseLevel: false,
      caseFirst: 'off',
      strength: 2,
      numericOrdering: false,
      alternate: 'non-ignorable',
      maxVariable: 'punct',
      normalization: false,
      backwards: false,
      version: '57.1'
    }
  }
]
```

Besides the default `_id_` index there is `title_1_author_1` with `unique: true`. Its collation has `strength: 2`, which compares strings without looking at upper/lower case, so `Dune` and `dune` by the same author are the same key and the second insert fails with error `11000` (turned into a `409`).

---

## Reasoning questions

### 1. Persistence
After restarting the server, `GET /api/stats` still returned `total: 9`, because the books are stored in MongoDB and not in the server's memory. After `docker compose down` and `docker compose up -d` the total was still 9: `down` removed the container, but not the named volume. After `docker compose down -v` and `up -d` the total was `0` (with `averageRating: null` and an empty `byGenre`), because `-v` also deleted the volume (`Volume web-lab9_mongo-data Removed`). The part of `compose.yaml` that explains this is `volumes: - mongo-data:/data/db`: MongoDB writes its files to `/data/db`, and that folder lives in the named volume `mongo-data`, which survives the removal of the container.

### 2. `unique`
Creating the same book twice (`Test Book`, then `test book` for the same author) failed with a **`MongoServerError`** with code **`11000`** (duplicate key), not with a `ValidationError`. `unique` is not a validator: it creates a unique **index**, and it is MongoDB that rejects the second write when it tries to insert the same key, so Mongoose cannot report it while validating the document. My helper `sendDbError` checks `err.code === 11000` and answers `409` with `{ "error": "A record with the same title and author already exists" }` (evidence 6).

### 3. Update validators
In a scratch script I changed the year of `The Hobbit` with `findByIdAndUpdate`. With **no options** the update succeeded and the book was saved with `year: 3000`, an invalid value, because validators are **off** by default for update queries. With `runValidators: true` the same kind of update failed with `ValidationError: year must be an integer between 1000 and the current year` (afterwards I set the year back to 1937). Even with `runValidators`, a custom validator runs against the update query and not against the document, so `this.read` is not available and the rating rule could not work when only `rating` or only `read` is sent. That is why `PATCH` and `PUT` use find → change → `save()`: `save()` validates the **whole** document, with every rule.

### 4. Not found vs invalid
A **malformed** id, such as `abc`, cannot be an ObjectId at all, while a **well-formed** id such as `6b0d00000000000000000000` has the right format (24 hex characters) but no document has it. Given a malformed id, Mongoose cannot cast it and throws a `CastError`; given a well-formed id that matches nothing, `findById` simply resolves to `null`, which is not an error. My API checks the id with `mongoose.isObjectIdOrHexString` first and answers `400` for a malformed id, and answers `404` when the query returns `null` (evidence 9 and 10).

### 5. Embedding vs referencing
Tags are embedded because they are a few short strings that belong only to their book, have no data of their own and are always shown together with the book, so one read returns everything. An author is referenced because one author is shared by many books and has their own fields (`name`, `born`): storing the author once means a change, such as fixing a name, happens in one place instead of in every book. If tags got their own data, for example a description and a colour shared by all books, or a page that lists and renames tags, I would move them into a `Tag` collection and reference them.

### 6. Integrity and `populate`
I commented out the book-count check and deleted George Orwell: the server answered `204`, although he still had two books. When I then requested `Animal Farm`, the book was still there but its author was `"author": null`: the book still stores Orwell's ObjectId, `populate` looked for it in `authors`, found nothing and put `null` in its place. MongoDB does not protect references like a foreign key does, so the check in my code (`409` while the author has books) is what keeps the data consistent; I put the check back afterwards and re-seeded.
For a list of ten books, `populate` is not a join: Mongoose sends **two** queries, one to `books` for the ten books and then one to `authors` with `{ _id: { $in: [...] } }` for all their (distinct) author ids, and it stitches the names into the books in JavaScript.

### 7. Secrets and configuration
The real connection string is in `server/.env`, which is listed in `.gitignore` and never committed. `server/.env.example` (committed) only documents the variable with a local placeholder value, and `server.js` and `seed.js` contain only the local default `mongodb://127.0.0.1:27017/readinglist`, which has no password. A classmate copies `.env.example` to `.env` and changes `MONGODB_URI` there, and a hosted database such as Atlas is used by setting `MONGODB_URI` in the environment of the server; the scripts load it with `--env-file=.env`, so no code has to change.

---

## Self-study notes

- **Case-insensitive title uniqueness:** a unique index on `{ title: 1, author: 1 }` with the collation `{ locale: 'en', strength: 2 }`. Strength 2 compares letters and accents but not upper/lower case. I tested it by creating `The Silmarillion` and then `the silmarillion` for the same author: the second insert fails with `11000` and the API answers `409` (evidence 6). `getIndexes()` shows the collation on the index.
- **Statistics with the aggregation pipeline:** `GET /api/stats` uses two `$group` stages (one group for totals, read count and `$avg` of the rating; one group per genre) instead of loading every book into JavaScript. The database sends back only a few numbers, `$avg` skips `null` ratings by itself, and the values are computed on every request.
- **`isValidObjectId` vs `isObjectIdOrHexString`:** `isValidObjectId` returns `true` for anything Mongoose could cast to an ObjectId, including any 12-character string, so `"aaaaaaaaaaaa"` would pass. `isObjectIdOrHexString` only accepts real ObjectIds and 24-character hex strings, so I use it to answer `400` for malformed ids before querying.
- **Logging the queries:** `mongoose.set('debug', true)` prints every query Mongoose sends. With `populate`, a list of books produces one query on `books` and one more on `authors` (`{ _id: { $in: [...] } }`), so `populate` is two queries, not a join.
- **`lean()`:** returns plain JavaScript objects instead of Mongoose documents. They are faster, but they have no `save()` and the `toJSON` transform is not applied, so `_id` and `__v` would reach the client. I do not use `lean()` for API responses.
- **`docker compose logs mongo`:** this is how I found out why MongoDB stopped right after starting (see Challenges).

---

## Challenges

- **MongoDB 8 did not start in Docker.** The container exited with code 1. `docker compose logs mongo` said that Linux kernels 6.19.0 to 7.0.13 have a known incompatibility with this MongoDB version. `docker run --rm alpine uname -r` showed the kernel of Docker Desktop's virtual machine; after updating Docker Desktop it became `7.0.14-linuxkit` and MongoDB started.
- **Missing `export default`.** The first test of `Book.js` failed with "does not provide an export named 'default'" because the file was not saved completely.
- **`Cannot find module seed.js` and Safari "cannot connect".** The file was not created yet, and later the Vite dev server was simply not running. I learned to check which of the three programs (MongoDB, API, Vite) is running in which terminal.
- **Exposing `X-Total-Count`.** A cross-origin response only shows a few headers to JavaScript, so the paging needed `exposedHeaders` in the `cors` options.