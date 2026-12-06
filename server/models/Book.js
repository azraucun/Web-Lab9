import mongoose from 'mongoose';
import { toJSONOptions } from './toJSON.js';

export const GENRES = ['fiction', 'non-fiction', 'science', 'history', 'fantasy', 'other'];

const bookSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, 'title is required'],
      trim: true,
      minLength: [1, 'title must be 1 to 100 characters'],
      maxLength: [100, 'title must be 1 to 100 characters'],
    },
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Author', // a REFERENCE to a document in the authors collection
      required: [true, 'author is required'],
    },
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User', // every book belongs to one user; set by the SERVER, never by the client
      required: [true, 'owner is required'],
    },
    year: {
      type: Number,
      required: [true, 'year is required'],
      min: [1000, 'year must be between 1000 and the current year'],
      validate: {
        validator: (value) => Number.isInteger(value) && value <= new Date().getFullYear(),
        message: 'year must be an integer between 1000 and the current year',
      },
    },
    genre: {
      type: String,
      enum: { values: GENRES, message: `genre must be one of: ${GENRES.join(', ')}` },
      default: 'other',
    },
    read: {
      type: Boolean,
      default: false,
    },
    rating: {
      type: Number,
      default: null,
      validate: [
        {
          validator: (value) => value === null || (Number.isInteger(value) && value >= 1 && value <= 5),
          message: 'rating must be an integer from 1 to 5, or null',
        },
        {
          // a regular function, so that "this" is the document and we can look at "read"
          validator: function (value) {
            return value === null || this.read === true;
          },
          message: 'rating is only allowed when read is true',
        },
      ],
    },
    tags: {
      // EMBEDDED array: the tags live inside the book document
      type: [
        {
          type: String,
          trim: true,
          lowercase: true,
          minLength: [1, 'each tag must be 1 to 20 characters'],
          maxLength: [20, 'each tag must be 1 to 20 characters'],
        },
      ],
      validate: {
        validator: (tags) => tags.length <= 5,
        message: 'a book can have at most 5 tags',
      },
    },
  },
  {
    timestamps: true,
    toJSON: toJSONOptions,
  }
);

bookSchema.index(
  { owner: 1, title: 1, author: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } }
);

const Book = mongoose.model('Book', bookSchema);
export default Book;