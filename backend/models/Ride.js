const mongoose = require('mongoose');

const RideSchema = new mongoose.Schema({
  rider: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // Filled when a driver accepts
  pickup: {
    address: { type: String, required: true },
    coordinates: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true }, // [longitude, latitude]
    }
  },
  dropoff: {
    address: { type: String, required: true },
    coordinates: {
      type: { type: String, enum: ['Point'], default: 'Point' },
      coordinates: { type: [Number], required: true }, // [longitude, latitude]
    }
  },
  status: {
    type: String,
    enum: ['requested', 'negotiating', 'accepted', 'in_progress', 'completed', 'cancelled'],
    default: 'requested'
  },
  offeredFare: { type: Number, required: true }, // Initial fare offered by rider
  finalFare: { type: Number }, // Final agreed fare
  bids: [{
    driver: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    fare: { type: Number },
    status: { type: String, enum: ['pending', 'accepted', 'rejected'], default: 'pending' },
  }],
}, { timestamps: true });

RideSchema.index({ 'pickup.coordinates': '2dsphere' });

module.exports = mongoose.model('Ride', RideSchema);
