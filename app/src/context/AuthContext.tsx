import React, { createContext, useContext, useState, useEffect } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { API_URL } from '../constants/config';

interface User {
  id: string;
  name: string;
  email: string;
  role: 'rider' | 'driver';
}

interface AuthContextType {
  user: User | null;
  token: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: RegisterData) => Promise<void>;
  logout: () => void;
}

interface RegisterData {
  name: string;
  phone: string;
  email: string;
  password: string;
  role: 'rider' | 'driver';
  vehicle?: { make: string; model: string; licensePlate: string };
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  // Load token from storage on app start
  useEffect(() => {
    const loadToken = async () => {
      const saved = await AsyncStorage.getItem('token');
      const savedUser = await AsyncStorage.getItem('user');
      if (saved && savedUser) {
        setToken(saved);
        setUser(JSON.parse(savedUser));
      }
      setLoading(false);
    };
    loadToken();
  }, []);

  const login = async (email: string, password: string) => {
    try {
      const res = await axios.post(`${API_URL}/auth/login`, { email, password });
      const { token: t, user: u } = res.data;
      setToken(t);
      setUser(u);
      await AsyncStorage.setItem('token', t);
      await AsyncStorage.setItem('user', JSON.stringify(u));
    } catch (err: any) {
      console.error('Login error:', err.response?.data || err.message);
      throw err;
    }
  };

  const register = async (data: RegisterData) => {
    try {
      const res = await axios.post(`${API_URL}/auth/register`, data);
      const { token: t, user: u } = res.data;
      setToken(t);
      setUser(u);
      await AsyncStorage.setItem('token', t);
      await AsyncStorage.setItem('user', JSON.stringify(u));
    } catch (err: any) {
      console.error('Registration error:', err.response?.data || err.message);
      throw err;
    }
  };

  const logout = async () => {
    setToken(null);
    setUser(null);
    await AsyncStorage.removeItem('token');
    await AsyncStorage.removeItem('user');
  };

  return (
    <AuthContext.Provider value={{ user, token, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
};
