import React, { createContext, useState, useContext, useEffect, ReactNode } from 'react';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BACKEND_URL = process.env.EXPO_PUBLIC_BACKEND_URL || '';
const AUTH_URL = 'https://auth.emergentagent.com';

interface User {
  user_id: string;
  email: string;
  name: string;
  picture?: string;
  subscription_status: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // Check for existing session on mount
  useEffect(() => {
    checkExistingSession();
  }, []);

  const checkExistingSession = async () => {
    try {
      const sessionToken = await AsyncStorage.getItem('session_token');
      if (sessionToken) {
        // Verify session with backend
        const response = await fetch(`${BACKEND_URL}/api/auth/me`, {
          headers: {
            'Authorization': `Bearer ${sessionToken}`,
          },
        });

        if (response.ok) {
          const userData = await response.json();
          setUser(userData);
        } else {
          // Session expired, clear it
          await AsyncStorage.removeItem('session_token');
        }
      }
    } catch (error) {
      console.error('Error checking session:', error);
    } finally {
      setLoading(false);
    }
  };

  const login = async () => {
    try {
      setLoading(true);

      // Create redirect URL based on platform
      const redirectUrl = Platform.OS === 'web'
        ? typeof window !== 'undefined' ? window.location.origin + '/' : `${BACKEND_URL}/`
        : Linking.createURL('/');

      const authFullUrl = `${AUTH_URL}/?redirect=${encodeURIComponent(redirectUrl)}`;

      let result;
      if (Platform.OS === 'web') {
        // For web, redirect directly
        window.location.href = authFullUrl;
        return;
      } else {
        // For mobile, use WebBrowser
        result = await WebBrowser.openAuthSessionAsync(authFullUrl, redirectUrl);
      }

      // Handle the redirect
      if (result && result.type === 'success' && result.url) {
        await handleAuthRedirect(result.url);
      }
    } catch (error) {
      console.error('Login error:', error);
      setLoading(false);
    }
  };

  const handleAuthRedirect = async (url: string) => {
    try {
      // Extract session_id from URL (support both hash and query)
      let sessionId = null;

      // Try hash first
      if (url.includes('#session_id=')) {
        sessionId = url.split('#session_id=')[1].split('&')[0];
      }
      // Try query parameter
      else if (url.includes('?session_id=')) {
        sessionId = url.split('?session_id=')[1].split('&')[0];
      }

      if (!sessionId) {
        console.error('No session_id found in redirect URL');
        setLoading(false);
        return;
      }

      // Exchange session_id for session_token
      const response = await fetch(`${BACKEND_URL}/api/auth/session`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ session_id: sessionId }),
      });

      if (!response.ok) {
        throw new Error('Failed to exchange session_id');
      }

      const data = await response.json();

      // Store session token
      await AsyncStorage.setItem('session_token', data.session_token);

      // Set user data
      setUser({
        user_id: data.id,
        email: data.email,
        name: data.name,
        picture: data.picture,
        subscription_status: 'free',
      });

      // Refresh user data to get full profile
      await refreshUser();
    } catch (error) {
      console.error('Error handling auth redirect:', error);
    } finally {
      setLoading(false);
    }
  };

  const refreshUser = async () => {
    try {
      const sessionToken = await AsyncStorage.getItem('session_token');
      if (!sessionToken) return;

      const response = await fetch(`${BACKEND_URL}/api/auth/me`, {
        headers: {
          'Authorization': `Bearer ${sessionToken}`,
        },
      });

      if (response.ok) {
        const userData = await response.json();
        setUser(userData);
      }
    } catch (error) {
      console.error('Error refreshing user:', error);
    }
  };

  const logout = async () => {
    try {
      const sessionToken = await AsyncStorage.getItem('session_token');
      if (sessionToken) {
        await fetch(`${BACKEND_URL}/api/auth/logout`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${sessionToken}`,
          },
        });
      }
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      await AsyncStorage.removeItem('session_token');
      setUser(null);
    }
  };

  // Handle deep links (for mobile auth callback)
  useEffect(() => {
    const handleUrl = async (event: { url: string }) => {
      if (event.url.includes('session_id=')) {
        await handleAuthRedirect(event.url);
      }
    };

    // Check initial URL (cold start)
    Linking.getInitialURL().then(url => {
      if (url && url.includes('session_id=')) {
        handleAuthRedirect(url);
      }
    });

    // Listen for URL changes (hot link)
    const subscription = Linking.addEventListener('url', handleUrl);

    return () => {
      subscription.remove();
    };
  }, []);

  // Handle web auth redirect
  useEffect(() => {
    if (Platform.OS === 'web') {
      const hash = window.location.hash;
      const search = window.location.search;

      if (hash.includes('session_id=') || search.includes('session_id=')) {
        const url = window.location.href;
        handleAuthRedirect(url).then(() => {
          // Clean URL
          window.history.replaceState({}, document.title, '/');
        });
      }
    }
  }, []);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};