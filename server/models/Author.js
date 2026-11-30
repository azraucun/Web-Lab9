import mongoose from 'mongoose';
import { toJSONOptions } from './toJSON.js';

const authorSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'name is required'],
      trim: true,
      minLength: [1, 'name must be 1 to 100 characters'],
      maxLength: [100, 'name must be 1 to 100 characters'],
      unique: true, // an INDEX, not a validator: duplicates fail with code 11000
    },
    born: {
      type: Number,
      min: [1000, 'born must be between 1000 and the current year'],
      validate: {
        validator: (value) =>
          value == null || (Number.isInteger(value) && value <= new Date().getFullYear()),
        message: 'born must be an integer between 1000 and the current year',
      },
    },
  },
  {
    timestamps: true,       // createdAt and updatedAt
    toJSON: toJSONOptions,  // id instead of _id, no __v
  }
);

const Author = mongoose.model('Author', authorSchema);
export default Author;