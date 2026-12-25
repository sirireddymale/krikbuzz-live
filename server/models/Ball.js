import mongoose from 'mongoose';

const ballSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    seq: { type: Number, required: true },
    loopNumber: { type: Number, required: true, default: 1 },
    innings: { type: Number, required: true, enum: [1, 2] },
    over: { type: Number, required: true }, // 1-based over number
    ballInOver: { type: Number, required: true }, // 1..6 for legal balls
    legal: { type: Boolean, required: true, default: true },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    batter: { type: String, required: true },
    nonStriker: { type: String, default: null },
    creaseBatters: { type: [String], default: [] },
    bowler: { type: String, required: true },
    runs: { type: Number, required: true, default: 0 }, // total runs on this delivery
    batterRuns: { type: Number, required: true, default: 0 },
    extras: { type: Number, required: true, default: 0 },
    extraType: { type: String, enum: [null, 'wide', 'noball'], default: null },
    isWicket: { type: Boolean, required: true, default: false },
    wicketKind: { type: String, default: null },
    inningsEnded: { type: Boolean, default: false },
    matchEnded: { type: Boolean, default: false },
    eventKey: { type: String, required: true }, // stable key for caching commentary
    description: { type: String, required: true },
    commentary: { type: String, default: null },
    commentarySource: { type: String, enum: [null, 'ai', 'cache', 'template'], default: null },
    timestamp: { type: String, required: true },
  },
  { timestamps: false }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

export const Ball = mongoose.model('Ball', ballSchema);
