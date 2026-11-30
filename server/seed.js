// seed.js — empties both collections and inserts known sample data.
// Safe to run again and again: it always starts from empty collections.
import mongoose from 'mongoose';
import Author from './models/Author.js';
import Book from './models/Book.js';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/readinglist';

try {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
  await Promise.all([Author.init(), Book.init()]);

  // 1) empty both collections (books first, they point to authors)
  await Book.deleteMany({});
  await Author.deleteMany({});

  // 2) authors first: the books need their ids
  const authors = await Author.create([
    { name: 'J.R.R. Tolkien', born: 1892 },
    { name: 'Frank Herbert', born: 1920 },
    { name: 'Yuval Noah Harari', born: 1976 },
    { name: 'Stephen Hawking', born: 1942 },
    { name: 'J.K. Rowling', born: 1965 },
    { name: 'George Orwell', born: 1903 },
  ]);
  const [tolkien, herbert, harari, hawking, rowling, orwell] = authors;

  // 3) books, each referencing an author by its _id
  const books = await Book.create([
    { title: 'The Hobbit', author: tolkien._id, year: 1937, genre: 'fantasy', read: true, rating: 5, tags: ['classic', 'adventure'] },
    { title: 'The Fellowship of the Ring', author: tolkien._id, year: 1954, genre: 'fantasy', read: true, rating: 4, tags: ['classic', 'epic'] },
    { title: 'Dune', author: herbert._id, year: 1965, genre: 'fiction', read: true, rating: 4, tags: ['space', 'classic'] },
    { title: 'Sapiens', author: harari._id, year: 2011, genre: 'history', read: true },
    { title: 'Homo Deus', author: harari._id, year: 2015, genre: 'non-fiction' },
    { title: 'A Brief History of Time', author: hawking._id, year: 1988, genre: 'science', tags: ['physics'] },
    { title: "Harry Potter and the Philosopher's Stone", author: rowling._id, year: 1997, genre: 'fantasy', read: true, rating: 3 },
    { title: '1984', author: orwell._id, year: 1949, genre: 'fiction' },
    { title: 'Animal Farm', author: orwell._id, year: 1945, genre: 'fiction', read: true, rating: 5, tags: ['politics', 'short'] },
  ]);

  console.log(`Seeded ${authors.length} authors and ${books.length} books`);
} catch (err) {
  console.error('Seeding failed:', err.message);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect(); // otherwise the process would never end
}