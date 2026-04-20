import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, Alert, ActivityIndicator, Platform, KeyboardAvoidingView,
} from 'react-native';
import { useAuth } from '../context/AuthContext';

export default function RegisterScreen({ navigation }: any) {
  const { register } = useAuth();
  const [role, setRole] = useState<'rider' | 'driver'>('rider');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [vehicleMake, setVehicleMake] = useState('');
  const [vehicleModel, setVehicleModel] = useState('');
  const [licensePlate, setLicensePlate] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!name || !phone || !email || !password) {
      Alert.alert('Validation', 'All fields are required.');
      return;
    }
    setLoading(true);
    try {
      await register({
        name, phone, email, password, role,
        vehicle: role === 'driver'
          ? { make: vehicleMake, model: vehicleModel, licensePlate }
          : undefined,
      });
    } catch (err: any) {
      Alert.alert('Registration Failed', err?.response?.data?.message || 'Something went wrong.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={{ flex: 1, backgroundColor: '#0F172A' }}
    >
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Text style={styles.heading}>Create Account</Text>

        {/* Role Toggle */}
        <View style={styles.roleRow}>
          {(['rider', 'driver'] as const).map(r => (
            <TouchableOpacity
              key={r}
              style={[styles.roleBtn, role === r && styles.roleBtnActive]}
              onPress={() => setRole(r)}
            >
              <Text style={[styles.roleBtnText, role === r && styles.roleBtnTextActive]}>
                {r === 'rider' ? '🧑 Rider' : '🚗 Driver'}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TextInput style={styles.input} placeholder="Full Name" placeholderTextColor="#64748B" value={name} onChangeText={setName} />
        <TextInput style={styles.input} placeholder="Phone Number" placeholderTextColor="#64748B" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
        <TextInput style={styles.input} placeholder="Email Address" placeholderTextColor="#64748B" value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
        <TextInput style={styles.input} placeholder="Password" placeholderTextColor="#64748B" value={password} onChangeText={setPassword} secureTextEntry />

        {/* Driver-only fields */}
        {role === 'driver' && (
          <View style={styles.driverSection}>
            <Text style={styles.sectionLabel}>Vehicle Details</Text>
            <TextInput style={styles.input} placeholder="Car Make (e.g. Toyota)" placeholderTextColor="#64748B" value={vehicleMake} onChangeText={setVehicleMake} />
            <TextInput style={styles.input} placeholder="Car Model (e.g. Corolla)" placeholderTextColor="#64748B" value={vehicleModel} onChangeText={setVehicleModel} />
            <TextInput style={styles.input} placeholder="License Plate" placeholderTextColor="#64748B" value={licensePlate} onChangeText={setLicensePlate} />
          </View>
        )}

        <TouchableOpacity style={styles.btn} onPress={handleRegister} disabled={loading}>
          {loading
            ? <ActivityIndicator color="#fff" />
            : <Text style={styles.btnText}>Register</Text>}
        </TouchableOpacity>

        <TouchableOpacity onPress={() => navigation.navigate('Login')}>
          <Text style={styles.link}>
            Already have an account? <Text style={styles.linkHighlight}>Sign In</Text>
          </Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 24, paddingTop: 60 },
  heading: { fontSize: 28, fontWeight: '800', color: '#F1F5F9', marginBottom: 24 },
  roleRow: { flexDirection: 'row', marginBottom: 20, backgroundColor: '#1E293B', borderRadius: 12, padding: 4 },
  roleBtn: { flex: 1, paddingVertical: 10, alignItems: 'center', borderRadius: 10 },
  roleBtnActive: { backgroundColor: '#6C63FF' },
  roleBtnText: { color: '#94A3B8', fontWeight: '600', fontSize: 15 },
  roleBtnTextActive: { color: '#fff' },
  input: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: '#F1F5F9',
    fontSize: 15,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#334155',
  },
  driverSection: { marginTop: 4, marginBottom: 8 },
  sectionLabel: { color: '#6C63FF', fontWeight: '700', fontSize: 14, marginBottom: 10 },
  btn: {
    backgroundColor: '#6C63FF',
    borderRadius: 12,
    paddingVertical: 15,
    alignItems: 'center',
    marginBottom: 16,
    marginTop: 8,
  },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  link: { textAlign: 'center', color: '#94A3B8', fontSize: 14 },
  linkHighlight: { color: '#6C63FF', fontWeight: '700' },
});
