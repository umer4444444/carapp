# 🚗 CarPool — inDrive Clone

A full-stack ride-sharing app built with **React Native (Expo)** + **Node.js + Express + MongoDB + Socket.IO**.

---

## 📁 Project Structure

```
car pool/
├── backend/                # Node.js API server
│   ├── models/
│   │   ├── User.js         # MongoDB User schema
│   │   └── Ride.js         # MongoDB Ride + bids schema
│   ├── routes/
│   │   ├── auth.js         # POST /api/auth/register, /login
│   │   ├── rides.js        # Ride CRUD + bidding endpoints
│   │   └── users.js        # Profile & location update
│   ├── middleware/
│   │   └── auth.js         # JWT protection middleware
│   ├── server.js           # Main entry — Express + Socket.IO
│   └── .env                # Environment variables
│
└── app/                    # Expo React Native app
    ├── App.tsx             # Root with AuthProvider
    └── src/
        ├── context/
        │   └── AuthContext.tsx     # Global auth state (JWT + AsyncStorage)
        ├── navigation/
        │   └── AppNavigator.tsx    # Role-based routing
        └── screens/
            ├── LoginScreen.tsx     # Sign in
            ├── RegisterScreen.tsx  # Sign up (Rider / Driver)
            ├── RiderDashboard.tsx  # Map + ride request + bidding UI
            └── DriverDashboard.tsx # Map + live requests + bid as driver
```

---

## ⚙️ Prerequisites

- **Node.js** v18+
- **MongoDB** (local install or [MongoDB Atlas](https://mongodb.com/atlas))
- **Expo Go** app on your phone (for testing) OR Android emulator

---

## 🚀 Getting Started

### 1. Start MongoDB

```bash
mongod
```
Or update `MONGO_URI` in `backend/.env` with your Atlas connection string.

---

### 2. Start the Backend

```bash
cd backend
npm run dev     # Uses nodemon for auto-reload
```

Server starts on **http://localhost:5000**

---

### 3. Start the Expo App

```bash
cd app
npx expo start
```

- Scan the QR code with **Expo Go** on your phone
- Or press `a` for Android emulator / `w` for browser

> ⚠️ **Important:** In `app/src/context/AuthContext.tsx` and the dashboard screens, update `http://localhost:5000` to your machine's local IP (e.g. `http://192.168.1.5:5000`) if running on a physical device.

---

## 🔌 API Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | `/api/auth/register` | ❌ | Register rider or driver |
| POST | `/api/auth/login` | ❌ | Login & get JWT |
| GET | `/api/users/me` | ✅ | Get own profile |
| PATCH | `/api/users/me` | ✅ | Update profile |
| PATCH | `/api/users/location` | ✅ | Update driver GPS location |
| POST | `/api/rides/request` | ✅ Rider | Create ride request |
| GET | `/api/rides` | ✅ | Get ride history |
| GET | `/api/rides/:id` | ✅ | Get ride details |
| POST | `/api/rides/:id/bid` | ✅ Driver | Place a fare bid |
| POST | `/api/rides/:id/accept-bid` | ✅ Rider | Accept a driver's bid |
| PATCH | `/api/rides/:id/status` | ✅ | Update ride status |

---

## ⚡ Socket.IO Events

| Event | Direction | Payload |
|-------|-----------|---------|
| `join` | Client → Server | `{ userId }` |
| `join_ride` | Client → Server | `{ rideId }` |
| `new_ride_request` | Server → All drivers | Ride details |
| `new_bid` | Server → Rider | `{ rideId, driverId, fare }` |
| `bid_accepted` | Server → Driver | `{ rideId }` |
| `ride_status_update` | Server → All | `{ rideId, status }` |
| `driver_location_update` | Client ↔ Server | `{ rideId, latitude, longitude }` |
| `send_message` | Client → Server | `{ rideId, senderId, message }` |
| `receive_message` | Server → Client | `{ rideId, senderId, message }` |

---

## 🗄️ Database Schema

### User
| Field | Type | Notes |
|-------|------|-------|
| name | String | |
| phone | String | Unique |
| email | String | Unique |
| passwordHash | String | bcrypt |
| role | Enum | `rider` or `driver` |
| vehicle | Object | Driver only |
| isVerified | Boolean | |
| currentLocation | GeoJSON Point | 2dsphere index |

### Ride
| Field | Type | Notes |
|-------|------|-------|
| rider | ObjectId | Ref: User |
| driver | ObjectId | Ref: User (set after accept) |
| pickup | Object | address + coordinates |
| dropoff | Object | address + coordinates |
| status | Enum | requested → negotiating → accepted → in_progress → completed |
| offeredFare | Number | Rider's initial price |
| finalFare | Number | Agreed price |
| bids | Array | `[{ driver, fare, status }]` |
