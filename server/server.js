import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import Book, { GENRES } from './models/Book.js';
import Author from './models/Author.js';
import { PORT, CLIENT_ORIGIN, MONGODB_URI } from './config.js';
import { requestLogger, validateId } from './middleware/common.js';
import bcrypt from 'bcrypt';
import User from './models/User.js';
import { requireAuth, requireRole, signToken } from './middleware/auth.js';

const app = express();

// --- Middleware (order matters, see README) ---
app.use(requestLogger); // first: it sees every request, also the ones that fail later
app.use(
  cors({
    origin: CLIENT_ORIGIN, // only our client's exact origin, not "*"
    allowedHeaders: ['Content-Type', 'Authorization'],
    exposedHeaders: ['X-Total-Count', 'Location'],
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

// Fields a client may never set in a body: ids, timestamps and the owner
function withoutIds(body) {
  const { id, _id, createdAt, updatedAt, owner, ...rest } = body;
  return rest;
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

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
    filter.tags = tag.trim().toLowerCase();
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
  return { filter, sort: { [sort]: direction, _id: direction }, limit: limitNumber, page: pageNumber };
}

async function authorExists(authorId) {
  return isValidId(authorId) && (await Author.exists({ _id: authorId })) !== null;
}
const AUTHOR_MISSING = 'author must be the id of an existing author';

// --- Auth routes (PUBLIC: registered before any requireAuth line) ---

const BCRYPT_COST = 12;
// Used when the email is unknown, so a login takes the same time either way
const DUMMY_HASH = await bcrypt.hash('not-a-real-password-just-for-timing', BCRYPT_COST);

// POST /api/auth/register -> 201 with the user (never the hash)
app.post('/api/auth/register', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'email and password are required and must be strings' });
  }
  if (password.length < 8) {
    return res.status(400).json({ error: 'password must be at least 8 characters long' });
  }
  if (Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ error: 'password must be at most 72 bytes long' }); // bcrypt's limit
  }

  try {
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
    // Only the fields we expect: a "role" (or anything else) in the body is ignored
    const user = await User.create({ email, passwordHash });
    res.status(201).json(user);
  } catch (err) {
    sendDbError(err, res); // duplicate email -> 409 (index 11000), invalid email -> 400
  }
});

// POST /api/auth/login -> 200 with { token, user }
app.post('/api/auth/login', async (req, res) => {
  const { email, password } = req.body ?? {};
  if (typeof email !== 'string' || typeof password !== 'string') {
    return res.status(400).json({ error: 'email and password are required and must be strings' });
  }

  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+passwordHash');
  // Always run bcrypt.compare, against a dummy hash when the email is unknown
  const passwordMatches = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);

  if (!user || !passwordMatches) {
    // SAME status, message and header for an unknown email and a wrong password
    return res
      .status(401)
      .set('WWW-Authenticate', 'Bearer')
      .json({ error: 'Invalid email or password' });
  }

  res.json({ token: signToken(user), user });
});

// GET /api/me -> the user the token belongs to
app.get('/api/me', requireAuth, (req, res) => {
  res.json(req.user);
});


app.use('/api/books', requireAuth);
app.use('/api/stats', requireAuth);
app.use('/api/authors', requireAuth);

// --- Book routes ---

// --- Book routes: EVERY query includes the owner ---

app.get('/api/books', async (req, res) => {
  const parsed = parseListQuery(req.query);
  if (parsed.error) {
    return res.status(400).json({ error: parsed.error });
  }
  const { filter, sort, limit, page } = parsed;
  const ownFilter = { ...filter, owner: req.user._id }; // only the caller's books

  const [books, total] = await Promise.all([
    Book.find(ownFilter).sort(sort).skip((page - 1) * limit).limit(limit).populate('author', 'name'),
    Book.countDocuments(ownFilter),
  ]);
  res.set('X-Total-Count', String(total)).json(books);
});

app.get('/api/books/:id', validateId, async (req, res) => {
  const book = await Book.findOne({ _id: req.params.id, owner: req.user._id }).populate('author', 'name');
  if (!book) {
    return res.status(404).json({ error: 'Book not found' }); // missing OR someone else's: same answer
  }
  res.json(book);
});

app.post('/api/books', async (req, res) => {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  const data = withoutIds(req.body); // drops any owner sent by the client
  if (data.author !== undefined && !(await authorExists(data.author))) {
    return res.status(400).json({ error: AUTHOR_MISSING });
  }
  try {
    const book = await Book.create({ ...data, owner: req.user._id }); // owner from the TOKEN
    await book.populate('author', 'name');
    res.status(201).location(`/api/books/${book.id}`).json(book);
  } catch (err) {
    sendDbError(err, res);
  }
});

app.put('/api/books/:id', validateId, async (req, res) => {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  const data = withoutIds(req.body); // the owner can never be changed
  if (data.author !== undefined && !(await authorExists(data.author))) {
    return res.status(400).json({ error: AUTHOR_MISSING });
  }
  try {
    const book = await Book.findOne({ _id: req.params.id, owner: req.user._id });
    if (!book) {
      return res.status(404).json({ error: 'Book not found' });
    }
    book.set({
      title: data.title,
      author: data.author,
      year: data.year,
      genre: data.genre ?? 'other',
      read: data.read ?? false,
      rating: data.rating ?? null,
      tags: data.tags ?? [],
    });
    await book.save();
    await book.populate('author', 'name');
    res.json(book);
  } catch (err) {
    sendDbError(err, res);
  }
});

app.patch('/api/books/:id', validateId, async (req, res) => {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  const data = withoutIds(req.body); // the owner can never be changed
  if (data.author !== undefined && !(await authorExists(data.author))) {
    return res.status(400).json({ error: AUTHOR_MISSING });
  }
  try {
    const book = await Book.findOne({ _id: req.params.id, owner: req.user._id });
    if (!book) {
      return res.status(404).json({ error: 'Book not found' });
    }
    book.set(data);
    await book.save();
    await book.populate('author', 'name');
    res.json(book);
  } catch (err) {
    sendDbError(err, res);
  }
});

app.delete('/api/books/:id', validateId, async (req, res) => {
  const book = await Book.findOneAndDelete({ _id: req.params.id, owner: req.user._id });
  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }
  res.status(204).end();
});

// GET /api/stats -> computed only from the CALLER's books
app.get('/api/stats', async (req, res) => {
  const mine = { $match: { owner: req.user._id } };
  const [summaryRows, genreRows] = await Promise.all([
    Book.aggregate([
      mine,
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          read: { $sum: { $cond: ['$read', 1, 0] } },
          averageRating: { $avg: '$rating' },
        },
      },
    ]),
    Book.aggregate([mine, { $group: { _id: '$genre', count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
  ]);
  const summary = summaryRows[0] ?? { total: 0, read: 0, averageRating: null };
  const byGenre = Object.fromEntries(genreRows.map((row) => [row._id, row.count]));
  res.json({
    total: summary.total,
    read: summary.read,
    unread: summary.total - summary.read,
    averageRating: summary.averageRating === null ? null : Math.round(summary.averageRating * 10) / 10,
    byGenre,
  });
});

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

app.get('/api/books/:id', validateId, async (req, res) => {
  const book = await Book.findById(req.params.id).populate('author', 'name');
  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }
  res.json(book);
});

app.post('/api/books', async (req, res) => {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  const data = withoutIds(req.body);
  if (data.author !== undefined && !(await authorExists(data.author))) {
    return res.status(400).json({ error: AUTHOR_MISSING });
  }
  try {
    const book = await Book.create(data);
    await book.populate('author', 'name');
    res.status(201).location(`/api/books/${book.id}`).json(book);
  } catch (err) {
    sendDbError(err, res);
  }
});

app.put('/api/books/:id', validateId, async (req, res) => {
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
      return res.status(404).json({ error: 'Book not found' });
    }
    book.set({
      title: data.title,
      author: data.author,
      year: data.year,
      genre: data.genre ?? 'other',
      read: data.read ?? false,
      rating: data.rating ?? null,
      tags: data.tags ?? [],
    });
    await book.save();
    await book.populate('author', 'name');
    res.json(book);
  } catch (err) {
    sendDbError(err, res);
  }
});

app.patch('/api/books/:id', validateId, async (req, res) => {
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
      return res.status(404).json({ error: 'Book not found' });
    }
    book.set(data);
    await book.save();
    await book.populate('author', 'name');
    res.json(book);
  } catch (err) {
    sendDbError(err, res);
  }
});

app.delete('/api/books/:id', validateId, async (req, res) => {
  const book = await Book.findByIdAndDelete(req.params.id);
  if (!book) {
    return res.status(404).json({ error: 'Book not found' });
  }
  res.status(204).end();
});

app.get('/api/stats', async (req, res) => {
  const [summaryRows, genreRows] = await Promise.all([
    Book.aggregate([
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          read: { $sum: { $cond: ['$read', 1, 0] } },
          averageRating: { $avg: '$rating' },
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
    averageRating: summary.averageRating === null ? null : Math.round(summary.averageRating * 10) / 10,
    byGenre,
  });
});

// --- Author routes ---



app.get('/api/authors', async (req, res) => {
  const authors = await Author.find().sort({ name: 1 });
  res.json(authors);
});

app.get('/api/authors/:id', validateId, async (req, res) => {
  const author = await Author.findById(req.params.id);
  if (!author) {
    return res.status(404).json({ error: 'Author not found' });
  }
  res.json(author);
});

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

app.patch('/api/authors/:id', validateId, async (req, res) => {
  if (!isPlainObject(req.body)) {
    return res.status(400).json({ error: 'Request body must be a JSON object' });
  }
  try {
    const author = await Author.findById(req.params.id);
    if (!author) {
      return res.status(404).json({ error: 'Author not found' });
    }
    author.set(withoutIds(req.body));
    await author.save();
    res.json(author);
  } catch (err) {
    sendDbError(err, res);
  }
});

app.delete('/api/authors/:id', validateId, async (req, res) => {
  const author = await Author.findById(req.params.id);
  if (!author) {
    return res.status(404).json({ error: 'Author not found' });
  }
  const bookCount = await Book.countDocuments({ author: author._id }); // books of ANY user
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
  await Promise.all([Author.init(), Book.init()]);
  console.log('Indexes are ready');
} catch (err) {
  console.error(`Cannot connect to MongoDB at ${MONGODB_URI}: ${err.message}`);
  process.exit(1);
}

app.listen(PORT, () => {
  console.log(`API running at http://localhost:${PORT}`);
  console.log(`CORS allowed origin: ${CLIENT_ORIGIN}`);
});