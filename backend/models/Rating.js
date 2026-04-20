const mongoose = require('mongoose');

const RatingSchema = new mongoose.Schema({
  ride: { type: mongoose.Schema.Types.ObjectId, ref: 'Ride', required: true },
  ratedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // who gave the rating
  ratedUser: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true }, // who received it
  rating: { type: Number, min: 1, max: 5, required: true },
  review: { type: String, maxlength: 500 },
}, { timestamps: true });

// Prevent a user from rating the same ride twice
RatingSchema.index({ ride: 1, ratedBy: 1 }, { unique: true });

module.exports = mongoose.model('Rating', RatingSchema);
