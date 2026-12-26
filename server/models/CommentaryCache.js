import mongoose from 'mongoose';

// Dedicated collection so validated AI commentary survives restarts and ball pruning (>10,000 balls).
const commentaryCacheSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    eventKey: { type: String, required: true, unique: true },
    commentary: { type: String, required: true },
    source: { type: String, enum: ['ai'], default: 'ai' },
  },
  { timestamps: true }
);

export const CommentaryCache = mongoose.model('CommentaryCache', commentaryCacheSchema);
