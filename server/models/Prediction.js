import mongoose from 'mongoose';

const predictionSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    loopNumber: { type: Number, required: true },
    userId: { type: String, required: true, index: true },
    userName: { type: String, required: true },
    innings: { type: Number, required: true, enum: [1, 2] },
    over: { type: Number, required: true, min: 1 },
    bucket: { type: String, required: true, enum: ['0-5', '6-10', '11+'] },
    scored: { type: Boolean, default: false },
    actualRuns: { type: Number, default: null },
    actualBucket: { type: String, default: null },
    points: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Prevent double predictions per fan per over, and keep match loops separate
predictionSchema.index(
  { matchId: 1, loopNumber: 1, userId: 1, innings: 1, over: 1 },
  { unique: true }
);

export const Prediction = mongoose.model('Prediction', predictionSchema);
