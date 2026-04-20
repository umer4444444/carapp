import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  Alert, ScrollView, Modal, FlatList, ActivityIndicator,
} from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import * as Location from 'expo-location';
import axios from 'axios';
import io from 'socket.io-client';
import { useAuth } from '../context/AuthContext';
import { API_URL, SOCKET_URL } from '../constants/config';

interface Bid {
  driver: { _id: string; name: string; phone: string; vehicle?: { make: string; model: string; licensePlate: string } };
  fare: number;
  status: string;
}

export default function RiderDashboard() {
  const { user, token, logout } = useAuth();
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [pickup, setPickup] = useState('');
  const [dropoff, setDropoff] = useState('');
  const [offeredFare, setOfferedFare] = useState('');
  const [currentRideId, setCurrentRideId] = useState<string | null>(null);
  const [bids, setBids] = useState<Bid[]>([]);
  const [rideStatus, setRideStatus] = useState<string | null>(null);
  const [showBidsModal, setShowBidsModal] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [chatMessages, setChatMessages] = useState<{ senderId: string; message: string }[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [nearbyDrivers, setNearbyDrivers] = useState<any[]>([]);
  const [rideCoords, setRideCoords] = useState<{ pickup: any; dropoff: any } | null>(null);
  const [driverLocation, setDriverLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const socketRef = useRef<any>(null);
  const mapRef = useRef<MapView>(null);
  const currentRideIdRef = useRef<string | null>(null);

  // Sync ref with state
  useEffect(() => {
    currentRideIdRef.current = currentRideId;
  }, [currentRideId]);

  // Get user location and check for active ride
  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') { Alert.alert('Permission denied', 'Location is required.'); return; }
      const loc = await Location.getCurrentPositionAsync({});
      const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      setLocation(coords);
      
      // Initial nearby fetch
      fetchNearby(coords.longitude, coords.latitude);

      // Check for active ride
      try {
        const res = await axios.get(`${API_URL}/rides/active`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.data) {
          setCurrentRideId(res.data._id);
          setRideStatus(res.data.status);
          fetchRideDetails(res.data._id);
          
          // Join the room immediately if socket is connected
          if (socketRef.current) {
            socketRef.current.emit('join_ride', { rideId: res.data._id });
          }
          // If there are bids, show the modal
          if (res.data.status === 'negotiating' && res.data.bids.length > 0) {
            setShowBidsModal(true);
          }
        }
      } catch (err) {
        console.error('Error fetching active ride:', err);
      }
    })();
  }, []);

  // Periodically fetch nearby drivers
  useEffect(() => {
    if (!location || currentRideId) return;
    const interval = setInterval(() => {
      fetchNearby(location.longitude, location.latitude);
    }, 10000); // every 10s
    return () => clearInterval(interval);
  }, [location, currentRideId]);

  const fetchNearby = async (lng: number, lat: number) => {
    try {
      const res = await axios.get(`${API_URL}/users/nearby-drivers`, {
        params: { longitude: lng, latitude: lat, radius: 5000 },
        headers: { Authorization: `Bearer ${token}` },
      });
      setNearbyDrivers(res.data);
    } catch { /* ignore */ }
  };

  // Connect Socket.IO
  useEffect(() => {
    if (!token || !user) return;

    const socket = io(SOCKET_URL, { transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('✅ Rider Socket connected!', socket.id);
      socket.emit('join', { userId: user?.id });
      
      // If we have an active ride on mount, join its room
      if (currentRideIdRef.current) {
        socket.emit('join_ride', { rideId: currentRideIdRef.current });
      }
    });

    socket.on('new_bid', (data: { rideId: string; driverId: string; fare: number }) => {
      console.log('🔔 New bid received via socket!', data);
      if (data.rideId === currentRideIdRef.current) {
        // Refresh ride details to get full bid info
        fetchRideDetails(data.rideId);
        setShowBidsModal(true);
      }
    });

    socket.on('ride_status_update', (data: { rideId: string; status: string }) => {
      if (data.rideId === currentRideIdRef.current) {
        setRideStatus(data.status);
        if (data.status === 'cancelled') {
          setCurrentRideId(null);
          setBids([]);
          setRideCoords(null);
          Alert.alert('Ride Cancelled', 'The driver has cancelled the ride.');
        } else if (data.status === 'completed') {
          setCurrentRideId(null);
          setBids([]);
          setRideCoords(null);
          Alert.alert('Ride Completed', 'You successfully arrived!');
        }
      }
    });

    socket.on('receive_message', (msg: any) => {
      setChatMessages(prev => [...prev, msg]);
    });

    socket.on('driver_location_update', (data: { latitude: number; longitude: number }) => {
      setDriverLocation({ latitude: data.latitude, longitude: data.longitude });
    });

    return () => { socket.disconnect(); };
  }, [user]); // Only dependent on user to avoid disconnect/reconnect on every ride stage

  // Fit map to markers when ride status changes
  useEffect(() => {
    if (rideCoords && mapRef.current) {
      const coords = [
        { latitude: rideCoords.pickup.latitude, longitude: rideCoords.pickup.longitude },
        { latitude: rideCoords.dropoff.latitude, longitude: rideCoords.dropoff.longitude }
      ];
      if (driverLocation) coords.push(driverLocation);
      mapRef.current.fitToCoordinates(coords, {
        edgePadding: { top: 50, right: 50, bottom: 50, left: 50 },
        animated: true,
      });
    }
  }, [rideCoords, driverLocation]);

  const fetchRideDetails = async (rideId: string) => {
    try {
      const res = await axios.get(`${API_URL}/rides/${rideId}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setBids(res.data.bids.filter((b: Bid) => b.status === 'pending'));
      setRideStatus(res.data.status);
      setRideCoords({
        pickup: { 
          latitude: res.data.pickup.coordinates.coordinates[1], 
          longitude: res.data.pickup.coordinates.coordinates[0] 
        },
        dropoff: { 
          latitude: res.data.dropoff.coordinates.coordinates[1], 
          longitude: res.data.dropoff.coordinates.coordinates[0] 
        },
      });
    } catch { /* ignore */ }
  };

  const requestRide = async () => {
    if (!pickup || !dropoff || !offeredFare) {
      Alert.alert('Validation', 'Please fill in all fields.');
      return;
    }
    setRequesting(true);
    try {
      const res = await axios.post(
        `${API_URL}/rides/request`,
        {
          pickup: {
            address: pickup,
            coordinates: { type: 'Point', coordinates: [location?.longitude ?? 0, location?.latitude ?? 0] },
          },
          dropoff: {
            address: dropoff,
            coordinates: { type: 'Point', coordinates: [0, 0] }, // In production, geocode the dropoff
          },
          offeredFare: parseFloat(offeredFare),
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setCurrentRideId(res.data.ride._id);
      setRideStatus('requested');
      // Join ride room for live chat/tracking
      socketRef.current?.emit('join_ride', { rideId: res.data.ride._id });
      Alert.alert('✅ Ride Requested!', 'Waiting for drivers to bid...');
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not request ride.');
    } finally {
      setRequesting(false);
    }
  };

  const acceptBid = async (driverId: string) => {
    try {
      await axios.post(
        `${API_URL}/rides/${currentRideId}/accept-bid`,
        { driverId },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setShowBidsModal(false);
      setRideStatus('accepted');
      Alert.alert('🎉 Ride Confirmed!', 'Your driver is on the way.');
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not accept bid.');
    }
  };

  const cancelRide = async () => {
    if (!currentRideId) return;
    try {
      await axios.patch(
        `${API_URL}/rides/${currentRideId}/status`,
        { status: 'cancelled' },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setCurrentRideId(null);
      setRideStatus(null);
      setBids([]);
      setRideCoords(null);
      Alert.alert('Ride Cancelled', 'Your ride has been cancelled.');
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not cancel ride.');
    }
  };

  const sendMessage = () => {
    if (!chatInput.trim() || !currentRideId) return;
    socketRef.current?.emit('send_message', { rideId: currentRideId, senderId: user?.id, message: chatInput });
    setChatMessages(prev => [...prev, { senderId: user?.id ?? '', message: chatInput }]);
    setChatInput('');
  };

  const statusColor = (s: string | null) => {
    switch (s) {
      case 'requested': return '#F59E0B';
      case 'negotiating': return '#8B5CF6';
      case 'accepted': return '#10B981';
      case 'in_progress': return '#3B82F6';
      case 'completed': return '#6EE7B7';
      default: return '#64748B';
    }
  };

  return (
    <View style={styles.container}>
      {/* MAP */}
      <MapView
        ref={mapRef}
        style={styles.map}
        region={location ? { ...location, latitudeDelta: 0.02, longitudeDelta: 0.02 } : undefined}
        showsUserLocation
        showsMyLocationButton
      >
        {location && (
          <Marker coordinate={location} title="You" pinColor="#6C63FF" zIndex={10} />
        )}

        {/* Nearby Drivers */}
        {!currentRideId && nearbyDrivers.map(d => (
          <Marker
            key={d._id}
            coordinate={{
              latitude: d.currentLocation.coordinates[1],
              longitude: d.currentLocation.coordinates[0]
            }}
            title={d.name}
            description={d.vehicle ? `${d.vehicle.make} ${d.vehicle.model}` : 'Driver'}
          >
            <View style={styles.driverMarker}>
              <Text style={{ fontSize: 20 }}>🚗</Text>
            </View>
          </Marker>
        ))}

        {/* Ride Markers & Polyline */}
        {rideCoords && (
          <>
            <Marker coordinate={rideCoords.pickup} title="Pickup" pinColor="#10B981" />
            <Marker coordinate={rideCoords.dropoff} title="Dropoff" pinColor="#EF4444" />
            <Polyline
              coordinates={[rideCoords.pickup, rideCoords.dropoff]}
              strokeWidth={4}
              strokeColor="#6C63FF"
              lineDashPattern={[5, 5]}
            />
          </>
        )}

        {/* Active Driver Tracking */}
        {driverLocation && (rideStatus === 'accepted' || rideStatus === 'in_progress') && (
          <Marker coordinate={driverLocation} title="Driver" zIndex={20}>
            <View style={styles.driverMarkerActive}>
              <Text style={{ fontSize: 24 }}>🚖</Text>
            </View>
          </Marker>
        )}
      </MapView>

      {/* BOTTOM SHEET */}
      <ScrollView style={styles.sheet} keyboardShouldPersistTaps="handled">
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.greeting}>Hi, {user?.name?.split(' ')[0]} 👋</Text>
          <TouchableOpacity onPress={logout}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>

        {/* Status badge */}
        {rideStatus && (
          <View style={[styles.statusBadge, { borderColor: statusColor(rideStatus) }]}>
            <View style={[styles.statusDot, { backgroundColor: statusColor(rideStatus) }]} />
            <Text style={[styles.statusText, { color: statusColor(rideStatus) }]}>
              {rideStatus.replace('_', ' ').toUpperCase()}
            </Text>
            {rideStatus === 'negotiating' && (
              <TouchableOpacity onPress={() => setShowBidsModal(true)} style={styles.viewBidsBtn}>
                <Text style={styles.viewBidsBtnText}>View Bids ({bids.length})</Text>
              </TouchableOpacity>
            )}
            {rideStatus !== 'completed' && rideStatus !== 'cancelled' && (
              <TouchableOpacity onPress={cancelRide} style={[styles.viewBidsBtn, { backgroundColor: '#EF4444', marginLeft: 10 }]}>
                <Text style={styles.viewBidsBtnText}>Cancel</Text>
              </TouchableOpacity>
            )}
          </View>
        )}

        {/* Ride Form — only show if no active ride */}
        {!currentRideId && (
          <>
            <Text style={styles.sectionTitle}>Book a Ride</Text>
            <View style={styles.inputRow}>
              <Text style={styles.inputIcon}>📍</Text>
              <TextInput
                style={styles.input}
                placeholder="Pickup Location"
                placeholderTextColor="#64748B"
                value={pickup}
                onChangeText={setPickup}
              />
            </View>
            <View style={styles.inputRow}>
              <Text style={styles.inputIcon}>🎯</Text>
              <TextInput
                style={styles.input}
                placeholder="Destination"
                placeholderTextColor="#64748B"
                value={dropoff}
                onChangeText={setDropoff}
              />
            </View>
            <View style={styles.inputRow}>
              <Text style={styles.inputIcon}>💵</Text>
              <TextInput
                style={styles.input}
                placeholder="Your Offered Fare (Rs.)"
                placeholderTextColor="#64748B"
                value={offeredFare}
                onChangeText={setOfferedFare}
                keyboardType="numeric"
              />
            </View>
            <TouchableOpacity style={styles.btn} onPress={requestRide} disabled={requesting}>
              {requesting
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.btnText}>🚖 Request Ride</Text>}
            </TouchableOpacity>
          </>
        )}

        {/* In-ride chat */}
        {(rideStatus === 'accepted' || rideStatus === 'in_progress') && (
          <View style={styles.chatSection}>
            <Text style={styles.sectionTitle}>💬 Chat with Driver</Text>
            <View style={styles.chatBox}>
              {chatMessages.map((m, i) => (
                <Text
                  key={i}
                  style={[styles.chatMsg, m.senderId === user?.id && styles.chatMsgOwn]}
                >
                  {m.message}
                </Text>
              ))}
            </View>
            <View style={styles.chatInputRow}>
              <TextInput
                style={styles.chatInput}
                value={chatInput}
                onChangeText={setChatInput}
                placeholder="Type a message..."
                placeholderTextColor="#64748B"
              />
              <TouchableOpacity style={styles.sendBtn} onPress={sendMessage}>
                <Text style={styles.sendBtnText}>Send</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
      </ScrollView>

      {/* BIDS MODAL */}
      <Modal visible={showBidsModal} animationType="slide" transparent>
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>🏷️ Driver Offers</Text>
            <FlatList
              data={bids}
              keyExtractor={(_, i) => String(i)}
              renderItem={({ item }) => (
                <View style={styles.bidCard}>
                  <View>
                    <Text style={styles.bidDriver}>{item.driver?.name ?? 'Driver'}</Text>
                    <Text style={styles.bidVehicle}>
                      {item.driver?.vehicle
                        ? `${item.driver.vehicle.make} ${item.driver.vehicle.model}`
                        : 'Vehicle not listed'}
                    </Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.bidFare}>Rs. {item.fare}</Text>
                    <TouchableOpacity
                      style={styles.acceptBtn}
                      onPress={() => acceptBid(item.driver._id)}
                    >
                      <Text style={styles.acceptBtnText}>Accept</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
              ListEmptyComponent={
                <Text style={{ color: '#64748B', textAlign: 'center', padding: 20 }}>
                  No bids yet. Waiting for drivers...
                </Text>
              }
            />
            <TouchableOpacity onPress={() => setShowBidsModal(false)} style={styles.closeBtn}>
              <Text style={styles.closeBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A' },
  map: { flex: 1 },
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: '#0F172A', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    maxHeight: '60%', paddingHorizontal: 20, paddingTop: 16,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 },
  greeting: { color: '#F1F5F9', fontSize: 18, fontWeight: '700' },
  logoutText: { color: '#EF4444', fontSize: 14, fontWeight: '600' },
  statusBadge: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1,
    borderRadius: 20, paddingHorizontal: 12, paddingVertical: 6, marginBottom: 14,
  },
  statusDot: { width: 8, height: 8, borderRadius: 4, marginRight: 6 },
  statusText: { fontWeight: '700', fontSize: 13, flex: 1 },
  viewBidsBtn: { backgroundColor: '#6C63FF', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4 },
  viewBidsBtnText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  sectionTitle: { color: '#F1F5F9', fontWeight: '700', fontSize: 16, marginBottom: 12 },
  inputRow: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: '#1E293B', borderRadius: 12, marginBottom: 12,
    borderWidth: 1, borderColor: '#334155',
  },
  inputIcon: { fontSize: 18, paddingHorizontal: 12 },
  input: { flex: 1, color: '#F1F5F9', paddingVertical: 14, paddingRight: 12, fontSize: 14 },
  btn: {
    backgroundColor: '#6C63FF', borderRadius: 12,
    paddingVertical: 15, alignItems: 'center', marginBottom: 20,
  },
  btnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  chatSection: { marginTop: 8 },
  chatBox: {
    backgroundColor: '#1E293B', borderRadius: 12, padding: 12,
    minHeight: 80, maxHeight: 140, marginBottom: 10,
  },
  chatMsg: { color: '#94A3B8', fontSize: 13, marginBottom: 6 },
  chatMsgOwn: { color: '#A78BFA', textAlign: 'right' },
  chatInputRow: { flexDirection: 'row', gap: 8 },
  chatInput: {
    flex: 1, backgroundColor: '#1E293B', borderRadius: 10, paddingHorizontal: 12,
    color: '#F1F5F9', fontSize: 14, borderWidth: 1, borderColor: '#334155',
  },
  sendBtn: { backgroundColor: '#6C63FF', borderRadius: 10, paddingHorizontal: 16, justifyContent: 'center' },
  sendBtnText: { color: '#fff', fontWeight: '700' },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#1E293B', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalTitle: { color: '#F1F5F9', fontSize: 20, fontWeight: '800', marginBottom: 16 },
  bidCard: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: '#0F172A', borderRadius: 12, padding: 14, marginBottom: 10,
  },
  bidDriver: { color: '#F1F5F9', fontWeight: '700', fontSize: 15 },
  bidVehicle: { color: '#94A3B8', fontSize: 13, marginTop: 2 },
  bidFare: { color: '#10B981', fontWeight: '800', fontSize: 18, marginBottom: 6 },
  acceptBtn: { backgroundColor: '#10B981', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6 },
  acceptBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  closeBtn: { marginTop: 10, alignItems: 'center', paddingVertical: 12 },
  closeBtnText: { color: '#64748B', fontWeight: '600', fontSize: 15 },
  driverMarker: {
    backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: 20,
    padding: 4, borderWidth: 1, borderColor: '#6C63FF',
  },
  driverMarkerActive: {
    backgroundColor: '#fff', borderRadius: 25,
    padding: 6, borderWidth: 2, borderColor: '#10B981',
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25, shadowRadius: 3.84, elevation: 5,
  },
});
