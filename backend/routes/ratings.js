const express = require('express');
const router = express.Router();
const Rating = require('../models/Rating');
const Ride = require('../models/Ride');
const { protect } = require('../middleware/auth');

/**
 * @route   POST /api/ratings
 * @desc    Submit a rating after a completed ride
 * @access  Private
 */
router.post('/', protect, async (req, res) => {
  const { rideId, ratedUserId, rating, review } = req.body;

  try {
    const ride = await Ride.findById(rideId);
    if (!ride) return res.status(404).json({ message: 'Ride not found.' });
    if (ride.status !== 'completed') {
      return res.status(400).json({ message: 'Can only rate after a completed ride.' });
    }

    // Ensure the requester was part of the ride
    const isRider = String(ride.rider) === req.user.id;
    const isDriver = String(ride.driver) === req.user.id;
    if (!isRider && !isDriver) {
      return res.status(403).json({ message: 'You were not part of this ride.' });
    }

    const newRating = new Rating({
      ride: rideId,
      ratedBy: req.user.id,
      ratedUser: ratedUserId,
      rating,
      review,
    });

    await newRating.save();
    res.status(201).json({ message: 'Rating submitted.', rating: newRating });
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ message: 'You already rated this ride.' });
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   GET /api/ratings/user/:userId
 * @desc    Get all ratings for a specific user (avg + list)
 * @access  Public
 */
router.get('/user/:userId', async (req, res) => {
  try {
    const ratings = await Rating.find({ ratedUser: req.params.userId })
      .populate('ratedBy', 'name profileImage')
      .sort({ createdAt: -1 });

    const avg = ratings.length
      ? (ratings.reduce((sum, r) => sum + r.rating, 0) / ratings.length).toFixed(1)
      : null;

    res.json({ averageRating: avg, totalRatings: ratings.length, ratings });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
