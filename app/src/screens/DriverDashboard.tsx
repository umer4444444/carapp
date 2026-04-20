import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  Alert, TextInput, Modal, ActivityIndicator, RefreshControl,
} from 'react-native';
import MapView, { Marker, Polyline } from 'react-native-maps';
import * as Location from 'expo-location';
import axios from 'axios';
import io from 'socket.io-client';
import { useAuth } from '../context/AuthContext';
import { API_URL, SOCKET_URL } from '../constants/config';

interface RideRequest {
  rideId: string;
  pickup: { address: string };
  dropoff: { address: string };
  offeredFare: number;
  riderId: string;
}

export default function DriverDashboard() {
  const { user, token, logout } = useAuth();
  const [location, setLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [rideRequests, setRideRequests] = useState<RideRequest[]>([]);
  const [selectedRide, setSelectedRide] = useState<RideRequest | null>(null);
  const [bidFare, setBidFare] = useState('');
  const [showBidModal, setShowBidModal] = useState(false);
  const [activeRideId, setActiveRideId] = useState<string | null>(null);
  const [rideStatus, setRideStatus] = useState<string | null>(null);
  const [chatMessages, setChatMessages] = useState<{ senderId: string; message: string }[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [rideCoords, setRideCoords] = useState<{ pickup: any; dropoff: any } | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const socketRef = useRef<any>(null);
  const locationInterval = useRef<any>(null);
  const mapRef = useRef<MapView>(null);

  // Get and continuously broadcast driver location
  useEffect(() => {
    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') return;
      const loc = await Location.getCurrentPositionAsync({});
      const coords = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      setLocation(coords);

      // Update location on backend every 5s
      locationInterval.current = setInterval(async () => {
        const newLoc = await Location.getCurrentPositionAsync({});
        setLocation({ latitude: newLoc.coords.latitude, longitude: newLoc.coords.longitude });
        // Update in DB
        await axios.patch(
          `${API_URL}/users/location`,
          { longitude: newLoc.coords.longitude, latitude: newLoc.coords.latitude },
          { headers: { Authorization: `Bearer ${token}` } }
        ).catch(() => {});
        // Broadcast via socket if in active ride
        if (activeRideId) {
          socketRef.current?.emit('driver_location_update', {
            rideId: activeRideId,
            latitude: newLoc.coords.latitude,
            longitude: newLoc.coords.longitude,
          });
        }
      }, 5000);
    })();
    return () => { if (locationInterval.current) clearInterval(locationInterval.current); };
  }, [activeRideId]);

  // Check for active ride on mount
  useEffect(() => {
    if (!token || !user) return;
    const checkActiveRide = async () => {
      try {
        const res = await axios.get(`${API_URL}/rides/active`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.data) {
          setActiveRideId(res.data._id);
          setRideStatus(res.data.status);
          // If we had a socket, we'd join the room, but the socket effect will handle it on next cycle
          console.log('🔄 Restored active ride session:', res.data._id);
        }
      } catch (err) {
        console.error('❌ Error checking for active ride:', err);
      }
    };
    checkActiveRide();
  }, [user]);

  // Fetch initial available rides
  const fetchAvailableRides = async (isRefreshing = false) => {
    if (isRefreshing) setRefreshing(true);
    try {
      console.log('📡 Fetching available rides...');
      const res = await axios.get(`${API_URL}/rides/available`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setRideRequests(res.data);
      console.log(`✅ Loaded ${res.data.length} available rides.`);
    } catch (err) {
      console.error('❌ Error fetching available rides:', err);
    } finally {
      if (isRefreshing) setRefreshing(false);
    }
  };

  const onRefresh = () => fetchAvailableRides(true);

  // Socket.IO & Initial Fetch
  useEffect(() => {
    if (!token || !user) return;

    console.log(`🔌 Connecting to socket: ${SOCKET_URL}`);
    const socket = io(SOCKET_URL, { transports: ['websocket'] });
    socketRef.current = socket;

    socket.on('connect', () => {
      console.log('✅ Socket connected successfully!');
      socket.emit('join', { userId: user?.id });
      if (activeRideId) {
        socket.emit('join_ride', { rideId: activeRideId });
      }
    });

    socket.on('connect_error', (err) => {
      console.error('❌ Socket connection error:', err.message);
    });

    fetchAvailableRides();

    // Listen for new ride requests
    socket.on('new_ride_request', (data: RideRequest) => {
      console.log('🔔 New ride request received:', data.rideId);
      setRideRequests(prev => {
        if (prev.some(r => r.rideId === data.rideId)) return prev;
        return [data, ...prev];
      });
    });

    // Rider accepted our bid
    socket.on('bid_accepted', (data: { rideId: string }) => {
      setActiveRideId(data.rideId);
      setRideStatus('accepted');
      setRideRequests([]);
      socket.emit('join_ride', { rideId: data.rideId });
      Alert.alert('🎉 Bid Accepted!', 'Your bid was accepted. Head to pickup!');
    });

    socket.on('ride_status_update', (data: { rideId: string; status: string }) => {
      if (data.rideId === activeRideId) {
        setRideStatus(data.status);
        if (data.status === 'cancelled') {
          setActiveRideId(null);
          setRideCoords(null);
          Alert.alert('Ride Cancelled', 'The rider has cancelled the ride.');
        }
      }
    });

    socket.on('receive_message', (msg: any) => {
      setChatMessages(prev => [...prev, msg]);
    });

    return () => { socket.disconnect(); };
  }, [activeRideId, user, token]);

  // Fetch ride details for mapping
  useEffect(() => {
    if (activeRideId) {
      const fetchRide = async () => {
        try {
          const res = await axios.get(`${API_URL}/rides/${activeRideId}`, {
            headers: { Authorization: `Bearer ${token}` }
          });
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
      fetchRide();
    } else {
      setRideCoords(null);
    }
  }, [activeRideId]);

  // Auto-zoom map
  useEffect(() => {
    if (rideCoords && mapRef.current) {
      const coords = [rideCoords.pickup, rideCoords.dropoff];
      if (location) coords.push(location);
      mapRef.current.fitToCoordinates(coords, {
        edgePadding: { top: 70, right: 70, bottom: 70, left: 70 },
        animated: true,
      });
    }
  }, [rideCoords, location]);

  const openBidModal = (ride: RideRequest) => {
    setSelectedRide(ride);
    setBidFare(String(ride.offeredFare));
    setShowBidModal(true);
  };

  const placeBid = async () => {
    if (!bidFare || !selectedRide) return;
    setSubmitting(true);
    try {
      await axios.post(
        `${API_URL}/rides/${selectedRide.rideId}/bid`,
        { fare: parseFloat(bidFare) },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setShowBidModal(false);
      Alert.alert('✅ Bid Placed', 'Waiting for rider to accept...');
    } catch (err: any) {
      Alert.alert('Error', err?.response?.data?.message || 'Could not place bid.');
    } finally {
      setSubmitting(false);
    }
  };

  const updateRideStatus = async (status: string) => {
    if (!activeRideId) return;
    try {
      await axios.patch(
        `${API_URL}/rides/${activeRideId}/status`,
        { status },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setRideStatus(status);
      if (status === 'completed') {
        setActiveRideId(null);
        setRideCoords(null);
        Alert.alert('🏁 Ride Completed', 'Great job!');
      } else if (status === 'cancelled') {
        setActiveRideId(null);
        setRideCoords(null);
        Alert.alert('Ride Cancelled', 'You cancelled the ride.');
      }
    } catch { Alert.alert('Error', 'Could not update ride status.'); }
  };

  const sendMessage = () => {
    if (!chatInput.trim() || !activeRideId) return;
    socketRef.current?.emit('send_message', { rideId: activeRideId, senderId: user?.id, message: chatInput });
    setChatMessages(prev => [...prev, { senderId: user?.id ?? '', message: chatInput }]);
    setChatInput('');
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
        {location && <Marker coordinate={location} title="You (Driver)" pinColor="#10B981" zIndex={10} />}
        
        {rideCoords && (
          <>
            <Marker coordinate={rideCoords.pickup} title="Pickup" pinColor="#10B981" />
            <Marker coordinate={rideCoords.dropoff} title="Dropoff" pinColor="#EF4444" />
            <Polyline
              coordinates={[location || rideCoords.pickup, rideCoords.pickup, rideCoords.dropoff]}
              strokeWidth={4}
              strokeColor="#6C63FF"
              lineDashPattern={[5, 5]}
            />
          </>
        )}
      </MapView>

      {/* PANEL */}
      <View style={styles.panel}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Hi, {user?.name?.split(' ')[0]} 🚗</Text>
            <Text style={styles.roleTag}>Driver</Text>
          </View>
          <TouchableOpacity onPress={logout}>
            <Text style={styles.logoutText}>Logout</Text>
          </TouchableOpacity>
        </View>

        {/* Active Ride Controls */}
        {activeRideId && (
          <View style={styles.activeRideCard}>
            <Text style={styles.activeRideTitle}>🟢 Active Ride</Text>
            <Text style={styles.activeRideStatus}>Status: {rideStatus?.replace('_', ' ').toUpperCase()}</Text>
            <View style={styles.rideActions}>
              {rideStatus === 'accepted' && (
                <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#3B82F6' }]}
                  onPress={() => updateRideStatus('in_progress')}>
                  <Text style={styles.actionBtnText}>Start Ride</Text>
                </TouchableOpacity>
              )}
              {rideStatus === 'in_progress' && (
                <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#10B981' }]}
                  onPress={() => updateRideStatus('completed')}>
                  <Text style={styles.actionBtnText}>Complete Ride</Text>
                </TouchableOpacity>
              )}
              {rideStatus !== 'completed' && rideStatus !== 'cancelled' && (
                <TouchableOpacity style={[styles.actionBtn, { backgroundColor: '#EF4444' }]}
                  onPress={() => updateRideStatus('cancelled')}>
                  <Text style={styles.actionBtnText}>Cancel</Text>
                </TouchableOpacity>
              )}
            </View>
            {/* Mini Chat */}
            <Text style={[styles.sectionTitle, { marginTop: 8 }]}>💬 Chat</Text>
            <View style={styles.chatBox}>
              {chatMessages.map((m, i) => (
                <Text key={i} style={[styles.chatMsg, m.senderId === user?.id && styles.chatMsgOwn]}>
                  {m.message}
                </Text>
              ))}
            </View>
            <View style={styles.chatInputRow}>
              <TextInput
                style={styles.chatInput}
                value={chatInput}
                onChangeText={setChatInput}
                placeholder="Message rider..."
                placeholderTextColor="#64748B"
              />
              <TouchableOpacity style={styles.sendBtn} onPress={sendMessage}>
                <Text style={styles.sendBtnText}>Send</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {/* Available Ride Requests */}
        {!activeRideId && (
          <>
            <Text style={styles.sectionTitle}>
              📡 Live Requests {rideRequests.length > 0 ? `(${rideRequests.length})` : ''}
            </Text>
            <FlatList
              data={rideRequests}
              keyExtractor={item => item.rideId}
              style={{ maxHeight: 260 }}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#6C63FF" />
              }
              ListEmptyComponent={
                <View style={styles.emptyState}>
                  <Text style={styles.emptyText}>No rides nearby. Waiting for requests...</Text>
                  <ActivityIndicator color="#6C63FF" style={{ marginTop: 10 }} />
                </View>
              }
              renderItem={({ item }) => (
                <View style={styles.rideCard}>
                  <View style={styles.rideCardRoute}>
                    <Text style={styles.rideFrom}>📍 {item.pickup.address}</Text>
                    <Text style={styles.rideTo}>🎯 {item.dropoff.address}</Text>
                  </View>
                  <View style={styles.rideCardRight}>
                    <Text style={styles.rideOfferedFare}>Rs. {item.offeredFare}</Text>
                    <TouchableOpacity style={styles.bidBtn} onPress={() => openBidModal(item)}>
                      <Text style={styles.bidBtnText}>Bid</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            />
          </>
        )}
      </View>

      {/* BID MODAL */}
      <Modal visible={showBidModal} transparent animationType="slide">
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Place Your Bid</Text>
            {selectedRide && (
              <>
                <Text style={styles.modalSubtext}>📍 {selectedRide.pickup.address}</Text>
                <Text style={styles.modalSubtext}>🎯 {selectedRide.dropoff.address}</Text>
                <Text style={styles.modalOffered}>Rider's offer: Rs. {selectedRide.offeredFare}</Text>
              </>
            )}
            <TextInput
              style={styles.bidInput}
              value={bidFare}
              onChangeText={setBidFare}
              keyboardType="numeric"
              placeholder="Your bid (Rs.)"
              placeholderTextColor="#64748B"
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#1E293B', flex: 1 }]}
                onPress={() => setShowBidModal(false)}>
                <Text style={{ color: '#94A3B8', fontWeight: '600' }}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, { backgroundColor: '#6C63FF', flex: 1 }]}
                onPress={placeBid} disabled={submitting}>
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '700' }}>Submit</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#0F172A' },
  map: { flex: 1 },
  panel: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: '#0F172A', borderTopLeftRadius: 24, borderTopRightRadius: 24,
    maxHeight: '60%', paddingHorizontal: 20, paddingTop: 16, paddingBottom: 24,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  greeting: { color: '#F1F5F9', fontSize: 18, fontWeight: '700' },
  roleTag: { color: '#10B981', fontSize: 13, fontWeight: '600', marginTop: 2 },
  logoutText: { color: '#EF4444', fontWeight: '600', fontSize: 14 },
  sectionTitle: { color: '#F1F5F9', fontWeight: '700', fontSize: 15, marginBottom: 10 },
  emptyState: { alignItems: 'center', paddingVertical: 20 },
  emptyText: { color: '#64748B', fontSize: 14 },
  rideCard: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    backgroundColor: '#1E293B', borderRadius: 12, padding: 14, marginBottom: 10,
  },
  rideCardRoute: { flex: 1 },
  rideFrom: { color: '#F1F5F9', fontWeight: '600', fontSize: 13 },
  rideTo: { color: '#94A3B8', fontSize: 13, marginTop: 4 },
  rideCardRight: { alignItems: 'flex-end' },
  rideOfferedFare: { color: '#10B981', fontWeight: '800', fontSize: 17, marginBottom: 6 },
  bidBtn: { backgroundColor: '#6C63FF', borderRadius: 8, paddingHorizontal: 14, paddingVertical: 6 },
  bidBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  activeRideCard: {
    backgroundColor: '#1E293B', borderRadius: 16, padding: 14, marginBottom: 10,
  },
  activeRideTitle: { color: '#10B981', fontWeight: '800', fontSize: 16, marginBottom: 4 },
  activeRideStatus: { color: '#94A3B8', fontSize: 14, marginBottom: 10 },
  rideActions: { flexDirection: 'row', gap: 10 },
  actionBtn: { borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  actionBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  chatBox: {
    backgroundColor: '#0F172A', borderRadius: 10, padding: 10,
    minHeight: 60, maxHeight: 100, marginBottom: 8,
  },
  chatMsg: { color: '#94A3B8', fontSize: 13, marginBottom: 4 },
  chatMsgOwn: { color: '#A78BFA', textAlign: 'right' },
  chatInputRow: { flexDirection: 'row', gap: 8 },
  chatInput: {
    flex: 1, backgroundColor: '#0F172A', borderRadius: 10,
    paddingHorizontal: 12, color: '#F1F5F9', fontSize: 14,
    borderWidth: 1, borderColor: '#334155',
  },
  sendBtn: { backgroundColor: '#6C63FF', borderRadius: 10, paddingHorizontal: 14, justifyContent: 'center' },
  sendBtnText: { color: '#fff', fontWeight: '700' },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.75)', justifyContent: 'flex-end' },
  modalCard: { backgroundColor: '#1E293B', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 24 },
  modalTitle: { color: '#F1F5F9', fontWeight: '800', fontSize: 20, marginBottom: 14 },
  modalSubtext: { color: '#94A3B8', fontSize: 14, marginBottom: 6 },
  modalOffered: { color: '#10B981', fontWeight: '700', fontSize: 16, marginVertical: 12 },
  bidInput: {
    backgroundColor: '#0F172A', borderRadius: 12, paddingHorizontal: 16,
    paddingVertical: 14, color: '#F1F5F9', fontSize: 16, marginBottom: 16,
    borderWidth: 1, borderColor: '#334155',
  },
  modalBtn: { borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
});

// Import Polyline (assuming it's already imported or needs to be added to react-native-maps imports)
// Checked DriverDashboard.tsx: it only imports Marker from react-native-maps. 
// I need to update the imports.
