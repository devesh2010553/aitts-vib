const mongoose = require('mongoose');

// The PDF stays in Cloudinary. Both placements share the same record.
const schema = new mongoose.Schema({
  title: { type: String, required: true, trim: true, maxlength: 140 },
  placement: { type: String, enum: ['cbse', 'resources', 'both'], required: true },
  pinned: { type: Boolean, default: false },
  published: { type: Boolean, default: true },
  url: { type: String, required: true, unique: true },
  publicId: String,
  bytes: Number
}, { timestamps: true });
schema.index({ published: 1, pinned: -1, createdAt: -1 });
module.exports = mongoose.model('StudyDocument', schema);
