const express = require('express');
const router = express.Router();
const Ride = require('../models/Ride');
const User = require('../models/User');
const { protect } = require('../middleware/auth');

/**
 * @route   POST /api/rides/request
 * @desc    Rider creates a ride request and broadcasts to nearby drivers via socket
 * @access  Private (Rider only)
 */
router.post('/request', protect, async (req, res) => {
  if (req.user.role !== 'rider') {
    return res.status(403).json({ message: 'Only riders can request rides.' });
  }

  const { pickup, dropoff, offeredFare } = req.body;

  try {
    const ride = new Ride({ rider: req.user.id, pickup, dropoff, offeredFare });
    await ride.save();

    // Get the io instance attached to app and broadcast to nearby drivers
    const io = req.app.get('io');
    if (io) {
      console.log(`📡 Broadcasting new ride request: ${ride._id}`);
      io.emit('new_ride_request', {
        rideId: ride._id,
        pickup,
        dropoff,
        offeredFare,
        riderId: req.user.id,
      });
    }

    res.status(201).json({ message: 'Ride request created.', ride });
  } catch (err) {
    console.error('❌ Error creating ride request:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   GET /api/rides/available
 * @desc    Get all rides with 'requested' status (for drivers)
 * @access  Private (Driver only)
 */
router.get('/available', protect, async (req, res) => {
  if (req.user.role !== 'driver') {
    return res.status(403).json({ message: 'Only drivers can view available rides.' });
  }

  try {
    const rides = await Ride.find({ status: { $in: ['requested', 'negotiating'] } })
      .sort({ createdAt: -1 })
      .populate('rider', 'name phone profileImage');
    
    // Transform to match the frontend RideRequest interface if needed
    const formattedRides = rides.map(ride => ({
      rideId: ride._id,
      pickup: ride.pickup,
      dropoff: ride.dropoff,
      offeredFare: ride.offeredFare,
      riderId: ride.rider._id,
    }));

    res.json(formattedRides);
  } catch (err) {
    console.error('❌ Error fetching available rides:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   GET /api/rides
 * @desc    Get ride history for the logged-in user
 * @access  Private
 */
router.get('/', protect, async (req, res) => {
  try {
    const filter = req.user.role === 'rider'
      ? { rider: req.user.id }
      : { driver: req.user.id };

    const rides = await Ride.find(filter)
      .sort({ createdAt: -1 })
      .populate('rider', 'name phone')
      .populate('driver', 'name phone vehicle');

    res.json(rides);
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   GET /api/rides/active
 * @desc    Get the most recent active ride for the user (resumption)
 * @access  Private
 */
router.get('/active', protect, async (req, res) => {
  try {
    const filter = req.user.role === 'rider'
      ? { rider: req.user.id, status: { $nin: ['completed', 'cancelled'] } }
      : { driver: req.user.id, status: { $nin: ['completed', 'cancelled'] } };

    let ride;
    if (req.user.role === 'rider') {
      ride = await Ride.findOne(filter)
        .sort({ createdAt: -1 })
        .populate('driver', 'name phone vehicle')
        .populate('bids.driver', 'name phone vehicle');
    } else {
      ride = await Ride.findOne({ driver: req.user.id, status: { $in: ['accepted', 'in_progress'] } })
        .populate('rider', 'name phone');
      
      if (!ride) {
        ride = await Ride.findOne({ 'bids.driver': req.user.id, status: 'negotiating' })
          .sort({ createdAt: -1 })
          .populate('rider', 'name phone');
      }
    }

    res.json(ride || null);
  } catch (err) {
    console.error('❌ Error fetching active ride:', err);
    res.status(500).json({ message: 'Server error: ' + err.message, stack: err.stack });
  }
});

/**
 * @route   GET /api/rides/:id
 * @desc    Get details of a single ride
 * @access  Private
 */
router.get('/:id', protect, async (req, res) => {
  try {
    const ride = await Ride.findById(req.params.id)
      .populate('rider', 'name phone profileImage')
      .populate('driver', 'name phone profileImage vehicle')
      .populate('bids.driver', 'name phone profileImage vehicle');
    if (!ride) return res.status(404).json({ message: 'Ride not found.' });
    res.json(ride);
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   POST /api/rides/:id/bid
 * @desc    Driver sends a counter-offer (bid) on a ride
 * @access  Private (Driver only)
 */
router.post('/:id/bid', protect, async (req, res) => {
  if (req.user.role !== 'driver') {
    return res.status(403).json({ message: 'Only drivers can place bids.' });
  }

  const { fare } = req.body;

  try {
    const ride = await Ride.findById(req.params.id);
    if (!ride) return res.status(404).json({ message: 'Ride not found.' });
    if (ride.status !== 'requested' && ride.status !== 'negotiating') {
      return res.status(400).json({ message: 'Ride is not open for bidding.' });
    }

    ride.bids.push({ driver: req.user.id, fare });
    ride.status = 'negotiating';
    await ride.save();

    // Notify the rider of the new bid
    const io = req.app.get('io');
    if (io) {
      console.log(`📡 Emitting new_bid to rider ${ride.rider} and ride ${ride._id}`);
      
      const payload = {
        rideId: ride._id,
        driverId: req.user.id,
        fare,
      };
      
      io.to(String(ride.rider)).emit('new_bid', payload);
      // Double guarantee: broadcast to the ride room
      io.to(String(ride._id)).emit('new_bid', payload);
    }

    res.json({ message: 'Bid placed successfully.', ride });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   POST /api/rides/:id/accept-bid
 * @desc    Rider accepts a specific driver's bid
 * @access  Private (Rider only)
 */
router.post('/:id/accept-bid', protect, async (req, res) => {
  if (req.user.role !== 'rider') {
    return res.status(403).json({ message: 'Only riders can accept bids.' });
  }

  const { driverId } = req.body;

  try {
    const ride = await Ride.findById(req.params.id);
    if (!ride) return res.status(404).json({ message: 'Ride not found.' });

    const selectedBid = ride.bids.find(b => String(b.driver) === driverId && b.status === 'pending');
    if (!selectedBid) return res.status(404).json({ message: 'Bid not found.' });

    // Accept this bid and reject all others
    ride.bids.forEach(b => {
      b.status = String(b.driver) === driverId ? 'accepted' : 'rejected';
    });
    ride.driver = driverId;
    ride.finalFare = selectedBid.fare;
    ride.status = 'accepted';
    await ride.save();

    const io = req.app.get('io');
    if (io) {
      io.to(driverId).emit('bid_accepted', { rideId: ride._id });
    }

    res.json({ message: 'Bid accepted. Ride confirmed.', ride });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   PATCH /api/rides/:id/status
 * @desc    Update ride status (in_progress, completed, cancelled)
 * @access  Private
 */
router.patch('/:id/status', protect, async (req, res) => {
  const { status } = req.body;
  const allowed = ['in_progress', 'completed', 'cancelled'];
  if (!allowed.includes(status)) {
    return res.status(400).json({ message: `Invalid status. Allowed: ${allowed.join(', ')}` });
  }

  try {
    const ride = await Ride.findByIdAndUpdate(req.params.id, { status }, { new: true });
    if (!ride) return res.status(404).json({ message: 'Ride not found.' });

    const io = req.app.get('io');
    if (io) {
      io.emit('ride_status_update', { rideId: ride._id, status });
    }

    res.json({ message: 'Ride status updated.', ride });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});


module.exports = router;
