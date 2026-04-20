const express = require('express');
const router = express.Router();
const User = require('../models/User');
const Ride = require('../models/Ride');
const Rating = require('../models/Rating');
const { protect } = require('../middleware/auth');

/**
 * Admin-only middleware
 */
const adminOnly = (req, res, next) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Admin access only.' });
  }
  next();
};

/**
 * @route   GET /api/admin/stats
 * @desc    Dashboard analytics summary
 */
router.get('/stats', protect, adminOnly, async (req, res) => {
  try {
    const [totalUsers, totalRiders, totalDrivers, totalRides, completedRides, cancelledRides] = await Promise.all([
      User.countDocuments(),
      User.countDocuments({ role: 'rider' }),
      User.countDocuments({ role: 'driver' }),
      Ride.countDocuments(),
      Ride.countDocuments({ status: 'completed' }),
      Ride.countDocuments({ status: 'cancelled' }),
    ]);

    const revenue = await Ride.aggregate([
      { $match: { status: 'completed' } },
      { $group: { _id: null, total: { $sum: '$finalFare' } } },
    ]);

    res.json({
      totalUsers,
      totalRiders,
      totalDrivers,
      totalRides,
      completedRides,
      cancelledRides,
      totalRevenue: revenue[0]?.total ?? 0,
    });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   GET /api/admin/users
 * @desc    List all users with pagination
 */
router.get('/users', protect, adminOnly, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  try {
    const users = await User.find()
      .select('-passwordHash')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    const total = await User.countDocuments();
    res.json({ users, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   DELETE /api/admin/users/:id
 * @desc    Remove a user
 */
router.delete('/users/:id', protect, adminOnly, async (req, res) => {
  try {
    await User.findByIdAndDelete(req.params.id);
    res.json({ message: 'User removed.' });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   GET /api/admin/rides
 * @desc    List all rides with pagination
 */
router.get('/rides', protect, adminOnly, async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 20;
  try {
    const rides = await Ride.find()
      .populate('rider', 'name phone email')
      .populate('driver', 'name phone email vehicle')
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit);
    const total = await Ride.countDocuments();
    res.json({ rides, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

/**
 * @route   PATCH /api/admin/drivers/:id/verify
 * @desc    Verify a driver account
 */
router.patch('/drivers/:id/verify', protect, adminOnly, async (req, res) => {
  try {
    const user = await User.findByIdAndUpdate(
      req.params.id,
      { isVerified: true },
      { new: true }
    ).select('-passwordHash');
    if (!user) return res.status(404).json({ message: 'Driver not found.' });
    res.json({ message: 'Driver verified.', user });
  } catch (err) {
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
