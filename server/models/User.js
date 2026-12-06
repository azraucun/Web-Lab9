import mongoose from 'mongoose';
import { toJSONOptions } from './toJSON.js';

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: [true, 'email is required'],
      trim: true,
      lowercase: true, 
      match: [/^\S+@\S+\.\S+$/, 'email is not valid'],
      unique: true, 
    },
    passwordHash: {
      type: String,
      required: true,
      select: false, 
    },
    role: {
      type: String,
      enum: { values: ['user', 'admin'], message: 'role must be user or admin' },
      default: 'user',
    },
  },
  {
    timestamps: true,
    toJSON: toJSONOptions, 
  }
);

const User = mongoose.model('User', userSchema);
export default User;