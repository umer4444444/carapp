const express = require('express');
const router = express.Router();
const User = require('../models/User');
const { protect } = require('../middleware/auth');

/**
 * @route   GET /api/users/me
 * @desc    Get the logged-in user's profile
 * @access  Private
 */
router.get('/me', protect, async (req, res) => {
  try {
    const user = await User.findById(req.user.id).select('-passwordHash');
    if (!user) return res.status(404).json({ message: 'User not found.' });
    res.json(user);
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   PATCH /api/users/me
 * @desc    Update the logged-in user's profile (name, phone, profileImage, vehicle)
 * @access  Private
 */
router.patch('/me', protect, async (req, res) => {
  const { name, phone, profileImage, vehicle } = req.body;

  try {
    const user = await User.findByIdAndUpdate(
      req.user.id,
      { name, phone, profileImage, vehicle },
      { new: true, runValidators: true }
    ).select('-passwordHash');

    res.json(user);
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   PATCH /api/users/location
 * @desc    Driver updates their current location (used for real-time tracking)
 * @access  Private (Driver only)
 */
router.patch('/location', protect, async (req, res) => {
  const { longitude, latitude } = req.body;

  try {
    await User.findByIdAndUpdate(req.user.id, {
      currentLocation: {
        type: 'Point',
        coordinates: [longitude, latitude],
      },
    });
    res.json({ message: 'Location updated.' });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   GET /api/users/nearby-drivers
 * @desc    Fetch drivers within a specific radius (default 5km)
 * @access  Private (Rider only)
 */
router.get('/nearby-drivers', protect, async (req, res) => {
  const { longitude, latitude, radius = 5000 } = req.query;

  if (!longitude || !latitude) {
    return res.status(400).json({ message: 'Longitude and latitude are required.' });
  }

  try {
    const drivers = await User.find({
      role: 'driver',
      currentLocation: {
        $near: {
          $geometry: { type: 'Point', coordinates: [parseFloat(longitude), parseFloat(latitude)] },
          $maxDistance: parseInt(radius),
        },
      },
    }).select('name vehicle currentLocation');

    res.json(drivers);
  } catch (err) {
    console.error('❌ Error fetching nearby drivers:', err);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
