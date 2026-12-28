const mongoose = require('mongoose');

const schema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 100 },
  body: { type: String, required: true, trim: true, maxlength: 500 },
  url: { type: String, maxlength: 2048 },
  requestId: { type: String, unique: true, sparse: true },
  pushState: { type: String, enum: ['sending', 'sent', 'disabled', 'failed'], required: true },
  lastAttempt: Date,
  sent: { type: Number, default: 0 },
  failed: { type: Number, default: 0 }
}, { timestamps: true });

module.exports = mongoose.model('Announcement', schema);
