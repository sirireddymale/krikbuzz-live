import mongoose from 'mongoose';

const matchSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, unique: true, trim: true },
    title: { type: String, required: true },
    teamA: { type: String, required: true },
    teamB: { type: String, required: true },
    oversPerInnings: { type: Number, default: 20 },
    status: { type: String, enum: ['upcoming', 'live', 'completed'], default: 'live' },
    currentInnings: { type: Number, default: 1 },
  },
  { timestamps: true }
);

export const Match = mongoose.model('Match', matchSchema);
