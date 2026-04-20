const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

/**
 * Helper to generate a JWT token for a user.
 */
const generateToken = (user) => {
  return jwt.sign(
    { id: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '30d' }
  );
};

/**
 * @route   POST /api/auth/register
 * @desc    Register a new rider or driver
 * @access  Public
 */
router.post('/register', async (req, res) => {
  const { name, phone, email, password, role, vehicle } = req.body;

  // Basic validation
  if (!name || !phone || !email || !password || !role) {
    return res.status(400).json({ message: 'All required fields must be provided.' });
  }

  if (role === 'driver' && (!vehicle || !vehicle.make || !vehicle.model || !vehicle.licensePlate)) {
    return res.status(400).json({ message: 'Drivers must provide vehicle details.' });
  }

  try {
    // Check if email already exists
    const existingEmail = await User.findOne({ email });
    if (existingEmail) {
      return res.status(400).json({ message: 'Email address is already in use.' });
    }

    // Check if phone already exists
    const existingPhone = await User.findOne({ phone });
    if (existingPhone) {
      return res.status(400).json({ message: 'Phone number is already in use.' });
    }

    // Hash password
    const salt = await bcrypt.genSalt(10);
    const passwordHash = await bcrypt.hash(password, salt);

    // Build user object
    const newUser = new User({
      name,
      phone,
      email,
      passwordHash,
      role,
      vehicle: role === 'driver' ? vehicle : undefined,
    });

    await newUser.save();

    const token = generateToken(newUser);
    res.status(201).json({ 
      token, 
      user: { id: newUser._id, name, email, role } 
    });
  } catch (err) {
    console.error('Registration Error:', err);
    res.status(500).json({ message: 'An internal server error occurred during registration.' });
  }
});

/**
 * @route   POST /api/auth/login
 * @desc    Login user and return JWT
 * @access  Public
 */
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  try {
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ message: 'Invalid credentials.' });

    const isMatch = await bcrypt.compare(password, user.passwordHash);
    if (!isMatch) return res.status(400).json({ message: 'Invalid credentials.' });

    const token = generateToken(user);
    res.json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ message: 'Server error during login.' });
  }
});

module.exports = router;
