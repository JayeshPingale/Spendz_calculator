import React, { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../api';
import type { ThemeMode, User } from '../types';

interface AuthContextValue {
  user: User | null;
  dbMode: 'neon' | 'sqlite';
  loading: boolean;
  theme: ThemeMode;
  setTheme: (mode: ThemeMode) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [dbMode, setDbMode] = useState<'neon' | 'sqlite'>('sqlite');
  const [loading, setLoading] = useState(true);
  const [theme, setThemeState] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem('sc_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('sc_theme', theme);
  }, [theme]);

  useEffect(() => {
    api
      .me()
      .then((res) => {
        setUser(res.user);
        setDbMode(res.db_mode);
        if (!localStorage.getItem('sc_theme') && res.theme) {
          setThemeState(res.theme);
        }
      })
      .catch(() => {
        setUser(null);
      })
      .finally(() => setLoading(false));
  }, []);

  const setTheme = async (mode: ThemeMode) => {
    setThemeState(mode);
    document.documentElement.setAttribute('data-theme', mode);
    localStorage.setItem('sc_theme', mode);
    if (user) {
      api.updateSettings({ theme: mode }).catch(() => {});
    }
  };

  const login = async (email: string, password: string) => {
    const res = await api.login(email, password);
    localStorage.setItem('sc_token', res.token);
    setUser(res.user);
    setDbMode(res.db_mode as 'neon' | 'sqlite');
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore
    }
    localStorage.removeItem('sc_token');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, dbMode, loading, theme, setTheme, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
