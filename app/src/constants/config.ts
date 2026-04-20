import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * API Configuration
 * 
 * Automatically detects the host IP for development using expo-constants.
 * This ensures the app can connect to the backend regardless of your local IP changes.
 */

// Extract the host IP from the debugger host (e.g., "192.168.1.15:8081" -> "192.168.1.15")
const debuggerHost = Constants.expoConfig?.hostUri;
const DEV_IP = debuggerHost ? debuggerHost.split(':')[0] : (Platform.OS === 'android' ? '10.0.2.2' : 'localhost');
const PORT = '5000';

const getBaseUrl = () => {
  if (__DEV__) {
    return `http://${DEV_IP}:${PORT}/api`;
  }
  return 'https://your-production-api.com/api';
};

const getSocketUrl = () => {
  if (__DEV__) {
    return `http://${DEV_IP}:${PORT}`;
  }
  return 'https://your-production-api.com';
};

export const API_URL = getBaseUrl();
export const SOCKET_URL = getSocketUrl();
