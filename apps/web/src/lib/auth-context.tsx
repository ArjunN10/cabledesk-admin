'use client';

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { apiClient, tokenManager } from './api-client';
import { UserRole } from '@cabledesk/shared';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone?: string;
  status: string;
  permissions?: string[];
}

interface AuthContextType {
  user: AuthUser | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<{ requires2FA?: boolean; tempToken?: string }>;
  verify2FA: (tempToken: string, code: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();

  const refreshUser = useCallback(async () => {
    try {
      const res = await apiClient<{ user: AuthUser }>('/api/v1/auth/me');
      if (res.data?.user) {
        setUser(res.data.user);
      } else {
        setUser(null);
      }
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  // Proactively refresh tokens every 10 minutes (before 15m access token expiry) while user is active
  useEffect(() => {
    if (!user) return;
    const interval = setInterval(() => {
      void refreshUser();
    }, 10 * 60 * 1000); // 10 minutes
    return () => clearInterval(interval);
  }, [user, refreshUser]);

  // On tab visibility change or focus, silently verify and refresh session
  useEffect(() => {
    if (!user) return;
    const handleFocus = () => {
      if (document.visibilityState === 'visible') {
        void refreshUser();
      }
    };
    window.addEventListener('visibilitychange', handleFocus);
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('visibilitychange', handleFocus);
      window.removeEventListener('focus', handleFocus);
    };
  }, [user, refreshUser]);

  // Handle global session expiration event
  useEffect(() => {
    const handleSessionExpired = () => {
      tokenManager.clearTokens();
      setUser(null);
      router.push('/auth/login');
    };
    window.addEventListener('cabledesk:session_expired', handleSessionExpired);
    return () => window.removeEventListener('cabledesk:session_expired', handleSessionExpired);
  }, [router]);

  const login = async (email: string, password: string) => {
    const res = await apiClient<{
      user?: AuthUser;
      requires2FA?: boolean;
      tempToken?: string;
      accessToken?: string;
      refreshToken?: string;
    }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    if (res.data.requires2FA && res.data.tempToken) {
      return { requires2FA: true, tempToken: res.data.tempToken };
    }

    if (res.data.accessToken) {
      tokenManager.setTokens(res.data.accessToken, res.data.refreshToken);
    }

    if (res.data.user) {
      setUser(res.data.user);
      if (res.data.user.role === UserRole.COLLECTION_AGENT) {
        router.push('/agent');
      } else {
        router.push('/');
      }
    }

    return {};
  };

  const verify2FA = async (tempToken: string, code: string) => {
    const res = await apiClient<{ user: AuthUser; accessToken: string; refreshToken?: string }>('/api/v1/auth/2fa/verify', {
      method: 'POST',
      body: JSON.stringify({ tempToken, token: code }),
    });

    if (res.data.accessToken) {
      tokenManager.setTokens(res.data.accessToken, res.data.refreshToken);
    }

    if (res.data.user) {
      setUser(res.data.user);
      if (res.data.user.role === UserRole.COLLECTION_AGENT) {
        router.push('/agent');
      } else {
        router.push('/');
      }
    }
  };

  const logout = async () => {
    try {
      await apiClient('/api/v1/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    } finally {
      tokenManager.clearTokens();
      setUser(null);
      router.push('/auth/login');
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isLoading,
        login,
        verify2FA,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

