const User = require('./models/User');
const Ride = require('./models/Ride');
const mongoose = require('mongoose');

async function run() {
  await mongoose.connect('mongodb://localhost:27017/carpool_indrive_clone');
  const user = await User.findOne({role: 'driver'});
  if (!user) return console.log("no user");

  try {
    const jwt = require('jsonwebtoken');
    require('dotenv').config();
    const token = jwt.sign(
      { id: user._id.toString(), role: user.role },
      process.env.JWT_SECRET || 'secret123',
      { expiresIn: '30d' }
    );
    
    console.log("Token:", token.slice(0, 15));

    const res = await fetch('http://localhost:5000/api/rides/active', {
      headers: { Authorization: `Bearer ${token}` }
    });
    
    const text = await res.text();
    console.log("HTTP STATUS:", res.status);
    console.log("RESPONSE:", text);
  } catch(e) {
    console.error("HTTP ERROR:", e);
  }
  process.exit(0);
}
run();

