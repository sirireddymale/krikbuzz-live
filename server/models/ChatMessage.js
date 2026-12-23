import mongoose from 'mongoose';

const chatMessageSchema = new mongoose.Schema(
  {
    matchId: { type: String, required: true, index: true },
    userId: { type: String, required: true },
    userName: { type: String, required: true },
    text: { type: String, required: true, maxlength: 300 },
    timestamp: { type: String, required: true },
  },
  { timestamps: false }
);

chatMessageSchema.index({ matchId: 1, timestamp: -1 });

export const ChatMessage = mongoose.model('ChatMessage', chatMessageSchema);
