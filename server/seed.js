// seed.js — empties users, authors and books, then inserts known sample data.
// Safe to run again and again. Passwords come from SEED_PASSWORD, never from the code.
import mongoose from 'mongoose';
import bcrypt from 'bcrypt';
import Author from './models/Author.js';
import Book from './models/Book.js';
import User from './models/User.js';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/readinglist';
const SEED_PASSWORD = process.env.SEED_PASSWORD;

if (!SEED_PASSWORD || SEED_PASSWORD.length < 8) {
  console.error('SEED_PASSWORD must be set in server/.env and be at least 8 characters long');
  process.exit(1);
}

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });

  // 1) empty all three collections, then make the indexes match the schemas
  await Promise.all([Book.deleteMany({}), Author.deleteMany({}), User.deleteMany({})]);
  await Promise.all([User.syncIndexes(), Author.syncIndexes(), Book.syncIndexes()]);

  // 2) users: two normal users and one administrator, all with the SEED_PASSWORD
  const passwordHash = await bcrypt.hash(SEED_PASSWORD, 12);
  const [alice, bob] = await User.create([
    { email: 'alice@example.com', passwordHash },
    { email: 'bob@example.com', passwordHash },
    { email: 'seed-admin@example.com', passwordHash, role: 'admin' },
  ]);

  // 3) authors (shared by everyone)
  const [tolkien, herbert, harari, hawking, rowling, orwell] = await Author.create([
    { name: 'J.R.R. Tolkien', born: 1892 },
    { name: 'Frank Herbert', born: 1920 },
    { name: 'Yuval Noah Harari', born: 1976 },
    { name: 'Stephen Hawking', born: 1942 },
    { name: 'J.K. Rowling', born: 1965 },
    { name: 'George Orwell', born: 1903 },
  ]);

  // 4) books, spread between alice and bob ("Dune" is owned by both: unique per owner)
  const books = await Book.create([
    { owner: alice._id, title: 'The Hobbit', author: tolkien._id, year: 1937, genre: 'fantasy', read: true, rating: 5, tags: ['classic', 'adventure'] },
    { owner: alice._id, title: 'The Fellowship of the Ring', author: tolkien._id, year: 1954, genre: 'fantasy', read: true, rating: 4, tags: ['classic', 'epic'] },
    { owner: alice._id, title: 'Dune', author: herbert._id, year: 1965, genre: 'fiction', read: true, rating: 4, tags: ['space'] },
    { owner: alice._id, title: 'Sapiens', author: harari._id, year: 2011, genre: 'history', read: true },
    { owner: alice._id, title: 'Animal Farm', author: orwell._id, year: 1945, genre: 'fiction' },
    { owner: bob._id, title: 'Dune', author: herbert._id, year: 1965, genre: 'fiction' },
    { owner: bob._id, title: 'Homo Deus', author: harari._id, year: 2015, genre: 'non-fiction', read: true, rating: 3 },
    { owner: bob._id, title: 'A Brief History of Time', author: hawking._id, year: 1988, genre: 'science', tags: ['physics'] },
    { owner: bob._id, title: "Harry Potter and the Philosopher's Stone", author: rowling._id, year: 1997, genre: 'fantasy', read: true, rating: 5 },
    { owner: bob._id, title: '1984', author: orwell._id, year: 1949, genre: 'fiction' },
  ]);

  console.log(`Seeded 3 users (alice, bob, seed-admin), 6 authors and ${books.length} books`);
} catch (err) {
  console.error('Seeding failed:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}