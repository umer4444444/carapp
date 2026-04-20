const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const cors = require('cors');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// Expose io to routes via app.set
app.set('io', io);

app.use(cors());
app.use(express.json());

// ────── Routes ──────
app.use('/api/auth', require('./routes/auth'));
app.use('/api/rides', require('./routes/rides'));
app.use('/api/users', require('./routes/users'));
app.use('/api/ratings', require('./routes/ratings'));
app.use('/api/admin', require('./routes/admin'));

app.get('/', (req, res) => res.send('🚗 CarPool API is running'));

// ────── Socket.IO Events ──────
io.on('connection', (socket) => {
  console.log('🔌 User connected:', socket.id);

  /**
   * Drivers join their own room (by userId) so riders can target them
   * emit: { userId: '...' }
   */
  socket.on('join', ({ userId }) => {
    socket.join(userId);
    console.log(`User ${userId} joined room`);
  });

  /**
   * Driver sends live location update
   * emit: { rideId, latitude, longitude }
   */
  socket.on('driver_location_update', (data) => {
    // Broadcast to the specific ride room
    io.to(data.rideId).emit('driver_location_update', data);
  });

  /**
   * Chat messages between rider and driver during an active ride
   * emit: { rideId, senderId, message }
   */
  socket.on('send_message', (data) => {
    io.to(data.rideId).emit('receive_message', data);
  });

  /**
   * Join a ride room (for live tracking and chat)
   * emit: { rideId }
   */
  socket.on('join_ride', ({ rideId }) => {
    socket.join(rideId);
    console.log(`Socket ${socket.id} joined ride room ${rideId}`);
  });

  socket.on('disconnect', () => {
    console.log('❌ User disconnected:', socket.id);
  });
});

// ────── Start Server ──────
const PORT = process.env.PORT || 5000;
const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/carpool_indrive_clone';

mongoose
  .connect(MONGO_URI)
  .then(() => {
    console.log('✅ MongoDB Connected');
    server.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));
  })
  .catch((err) => {
    console.error('MongoDB Connection Error:', err);
    process.exit(1);
  });
