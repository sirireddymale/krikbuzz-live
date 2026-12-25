import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['fan', 'admin'], default: 'fan' },
    favouriteTeam: { type: String, enum: [null, 'IND', 'AUS'], default: null },
  },
  { timestamps: true }
);

export const User = mongoose.model('User', userSchema);
