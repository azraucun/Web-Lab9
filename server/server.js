import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import Book, { GENRES } from './models/Book.js';
import Author from './models/Author.js';

// --- Configuration ---
const app = express();
const PORT = process.env.PORT || 3000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/readinglist';

// --- Middleware (before the routes) ---
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});
app.use(
  cors({
    origin: CLIENT_ORIGIN, // only our client's exact origin, not "*"
    exposedHeaders: ['X-Total-Count', 'Location'], // let the browser read these headers
  })
);
app.use(express.json());

// --- Helpers ---

// ONE place that turns database errors into HTTP answers
function sendDbError(err, res) {
  if (err.name === 'ValidationError') {
    const details = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({ error: 'Validation failed', details });
  }
  if (err.name === 'CastError') {
    return res.status(400).json({ error: `Invalid value for ${err.path}` });
  }
  if (err.code === 11000) {
    const fields = Object.keys(err.keyValue ?? {}).join(' and ');
    return res.status(409).json({ error: `A record with the same ${fields} already exists` });
  }
  throw err; // unknown: Express 5 passes it to the error middleware -> 500
}

const isValidId = (value) => mongoose.isObjectIdOrHexString(value);

function isPlainObject(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// The id in a request body is ignored (also _id and the timestamps)
function withoutIds(body) {
  const { id, _id, createdAt, updatedAt, ...rest } = body;
  return rest;
}

// Escape regex special characters so user text is searched literally
function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Checks the query string of GET /api/books. Returns { error } or { filter, sort, limit, page }.
const SORT_FIELDS = ['title', 'year', 'rating', 'createdAt'];
const QUERY_NAMES = ['genre', 'read', 'author', 'tag', 'q', 'sort', 'order', 'limit', 'page'];

function parseListQuery(query) {
  for (const name of QUERY_NAMES) {
    if (Array.isArray(query[name])) {
      return { error: `${name} must not be repeated` };
    }
  }
  const { genre, read, author, tag, q, sort = 'createdAt', order = 'asc', limit = '10', page = '1' } = query;
  const filter = {};

  if (genre !== undefined) {
    if (!GENRES.includes(genre)) return { error: `genre must be one of: ${GENRES.join(', ')}` };
    filter.genre = genre;
  }
  if (read !== undefined) {
    if (read !== 'true' && read !== 'false') return { error: 'read must be true or false' };
    filter.read = read === 'true';
  }
  if (author !== undefined) {
    if (!isValidId(author)) return { error: 'author must be a valid author id' };
    filter.author = author;
  }
  if (tag !== undefined) {
    if (tag.trim() === '') return { error: 'tag must not be empty' };
    filter.tags = tag.trim().toLowerCase(); // matches books whose tags array contains it
  }
  if (q !== undefined && q.trim() !== '') {
    filter.title = new RegExp(escapeRegex(q.trim()), 'i');
  }
  if (!SORT_FIELDS.includes(sort)) return { error: `sort must be one of: ${SORT_FIELDS.join(', ')}` };
  if (order !== 'asc' && order !== 'desc') return { error: 'order must be asc or desc' };

  const limitNumber = Number(limit);
  if (!Number.isInteger(limitNumber) || limitNumber < 1 || limitNumber > 50) {
    return { error: 'limit must be an integer from 1 to 50' };
  }
  const pageNumber = Number(page);
  if (!Number.isInteger(pageNumber) || pageNumber < 1) {
    return { error: 'page must be a positive integer' };
  }

  const direction = order === 'desc' ? -1 : 1;
  return {
    filter,
    sort: { [sort]: direction, _id: direction }, // _id as tie-breaker keeps pages stable
    limit: limitNumber,
    page: pageNumber,
  };
}

// --- Book routes ---

// GET /api/books -> one page of books + total in X-Total-Count
app.get('/api/books', async (req, res) => {
  const parsed = parseListQuery(req.query);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }
  const { filter, sort, limit, page } = parsed;

  const [books, total] = await Promise.all([
    Book.find(filter).sort(sort).skip((page - 1) * limit).limit(limit).populate('author', 'name'),
    Book.countDocuments(filter),
  ]);

  res.set('X-Total-Count', String(total)).json(books);
});

// GET /api/books/:id -> one book with its author populated
app.get('/api/books/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'id must be a valid ObjectId (24 hex characters)' });
  }
  const book = await Book.findById(req.params.id).populate('author', 'name');
  if (!book) {
    return res.status(404).json({ error: `No book with id ${req.params.id}` });
  }
  res.json(book);
});

// >>> ADIM 8: POST, PUT and PATCH for books go here
// MongoDB does not check that a referenced author exists: we do it ourselves
async function authorExists(authorId) {
  return isValidId(authorId) && (await Author.exists({ _id: authorId })) !== null;
}
const AUTHOR_MISSING = 'author must be the id of an existing author';

// POST /api/books -> create a book (201 + Location)
app.post('/api/books', async (req, res) => {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  const data = withoutIds(req.body);
  if (data.author !== undefined && !(await authorExists(data.author))) {
    return res.status(400).json({ error: AUTHOR_MISSING });
  }

  try {
    const book = await Book.create(data); // schema validation + unique index
    await book.populate('author', 'name');
    res.status(201).location(`/api/books/${book.id}`).json(book);
  } catch (err) {
    sendDbError(err, res);
  }
});

// PUT /api/books/:id -> replace with a complete body (find -> change -> save)
app.put('/api/books/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'id must be a valid ObjectId (24 hex characters)' });
  }
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  const data = withoutIds(req.body);
  if (data.author !== undefined && !(await authorExists(data.author))) {
    return res.status(400).json({ error: AUTHOR_MISSING });
  }

  try {
    const book = await Book.findById(req.params.id);
    if (!book) {
      return res.status(404).json({ error: `No book with id ${req.params.id}` });
    }
    // Complete body: optional fields that were omitted go back to their defaults
    book.set({
      title: data.title,
      author: data.author,
      year: data.year,
      genre: data.genre ?? 'other',
      read: data.read ?? false,
      rating: data.rating ?? null,
      tags: data.tags ?? [],
    });
    await book.save(); // validates the WHOLE document
    await book.populate('author', 'name');
    res.json(book);
  } catch (err) {
    sendDbError(err, res);
  }
});

// PATCH /api/books/:id -> change only the fields sent (find -> change -> save)
app.patch('/api/books/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'id must be a valid ObjectId (24 hex characters)' });
  }
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  const data = withoutIds(req.body);
  if (data.author !== undefined && !(await authorExists(data.author))) {
    return res.status(400).json({ error: AUTHOR_MISSING });
  }

  try {
    const book = await Book.findById(req.params.id);
    if (!book) {
      return res.status(404).json({ error: `No book with id ${req.params.id}` });
    }
    book.set(data);    // only the fields that were sent; unknown fields are ignored (strict mode)
    await book.save(); // validates the WHOLE document, so the rating rule still works
    await book.populate('author', 'name');
    res.json(book);
  } catch (err) {
    sendDbError(err, res);
  }
});

// >>> ADIM 9: DELETE for books and GET /api/stats go here

// DELETE /api/books/:id -> 204 with no body
app.delete('/api/books/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'id must be a valid ObjectId (24 hex characters)' });
  }
  const book = await Book.findByIdAndDelete(req.params.id);
  if (!book) {
    return res.status(404).json({ error: `No book with id ${req.params.id}` });
  }
  res.status(204).end();
});

// GET /api/stats -> computed by the database on every request ($group)
app.get('/api/stats', async (req, res) => {
  const [summaryRows, genreRows] = await Promise.all([
    Book.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          read: { $sum: { $cond: ['$read', 1, 0] } },
          averageRating: { $avg: '$rating' }, // $avg skips null ratings
        },
      },
    ]),
    Book.aggregate([{ $group: { _id: '$genre', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);

  const summary = summaryRows[0] ?? { total: 0, read: 0, averageRating: null };
  const byGenre = Object.fromEntries(genreRows.map((row) => [row._id, row.count]));

  res.json({
    total: summary.total,
    read: summary.read,
    unread: summary.total - summary.read,
    averageRating:
      summary.averageRating === null ? null : Math.round(summary.averageRating * 10) / 10,
    byGenre,
  });
});

// >>> ADIM 10: author routes go here

// --- Author routes ---

// GET /api/authors -> all authors, sorted by name
app.get('/api/authors', async (req, res) => {
  const authors = await Author.find().sort({ name: 1 });
  res.json(authors);
});

// GET /api/authors/:id -> one author
app.get('/api/authors/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'id must be a valid ObjectId (24 hex characters)' });
  }
  const author = await Author.findById(req.params.id);
  if (!author) {
    return res.status(404).json({ error: `No author with id ${req.params.id}` });
  }
  res.json(author);
});

// POST /api/authors -> create an author (201 + Location); same name -> 409 from the unique index
app.post('/api/authors', async (req, res) => {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  try {
    const author = await Author.create(withoutIds(req.body));
    res.status(201).location(`/api/authors/${author.id}`).json(author);
  } catch (err) {
    sendDbError(err, res);
  }
});

// PATCH /api/authors/:id -> change only the fields sent (find -> change -> save)
app.patch('/api/authors/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'id must be a valid ObjectId (24 hex characters)' });
  }
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  try {
    const author = await Author.findById(req.params.id);
    if (!author) {
      return res.status(404).json({ error: `No author with id ${req.params.id}` });
    }
    author.set(withoutIds(req.body));
    await author.save();
    res.json(author);
  } catch (err) {
    sendDbError(err, res);
  }
});

// DELETE /api/authors/:id -> 204, but 409 while the author still has books

app.delete('/api/authors/:id', async (req, res) => {
  if (!isValidId(req.params.id)) {
    return res.status(400).json({ error: 'id must be a valid ObjectId (24 hex characters)' });
  }
  const author = await Author.findById(req.params.id);
  if (!author) {
    return res.status(404).json({ error: `No author with id ${req.params.id}` });
  }

  // MongoDB will not protect the references for us: we check ourselves
  const bookCount = await Book.countDocuments({ author: author._id });
  if (bookCount > 0) {
    return res.status(409).json({
      error: `Cannot delete ${author.name}: they still have ${bookCount} book(s). Delete those books first.`,
    });
  }

  await author.deleteOne();
  res.status(204).end();
});
// --- 404 for any unknown /api path (after all routes) ---
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// --- Error-handling middleware (4 parameters, last) ---
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'Request body is not valid JSON' });
  }
  console.error(err);
  res.status(500).json({ error: 'Something went wrong' });
});

// --- Start: connect to MongoDB FIRST, then listen ---
try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  console.log(`Connected to MongoDB at ${MONGODB_URI}`);
  await Promise.all([Author.init(), Book.init()]); // indexes are ready before we listen
  console.log('Indexes are ready');
} catch (err) {
  console.error(`Cannot connect to MongoDB at ${MONGODB_URI}: ${err.message}`);
  process.exit(1);
}

app.listen(PORT, () => {
  console.log(`API running at http://localhost:${PORT}`);
  console.log(`CORS allowed origin: ${CLIENT_ORIGIN}`);
});