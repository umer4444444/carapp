const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema({
  name: { type: String, required: true },
  phone: { type: String, required: true, unique: true },
  email: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ['rider', 'driver'], required: true },
  profileImage: { type: String },
  // Driver specific fields
  vehicle: {
    make: { type: String },
    model: { type: String },
    licensePlate: { type: String },
  },
  isVerified: { type: Boolean, default: false },
  currentLocation: {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], default: [0, 0] }, // [longitude, latitude]
  },
}, { timestamps: true });

UserSchema.index({ currentLocation: '2dsphere' });

module.exports = mongoose.model('User', UserSchema);
