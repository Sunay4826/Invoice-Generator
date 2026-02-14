import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { loginUser, logoutUser, signupUser, me } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [token, setToken] = useState(localStorage.getItem('auth_token') || '');
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const run = async () => {
      if (!token) {
        setLoading(false);
        return;
      }
      try {
        const payload = await me(token);
        setUser(payload.user);
      } catch {
        localStorage.removeItem('auth_token');
        setToken('');
        setUser(null);
      } finally {
        setLoading(false);
      }
    };
    run();
  }, [token]);

  const login = async (email, password) => {
    const payload = await loginUser(email, password);
    localStorage.setItem('auth_token', payload.token);
    setToken(payload.token);
    setUser(payload.user);
  };

  const signup = async (name, email, password) => {
    const payload = await signupUser(name, email, password);
    localStorage.setItem('auth_token', payload.token);
    setToken(payload.token);
    setUser(payload.user);
  };

  const logout = async () => {
    if (token) {
      try {
        await logoutUser(token);
      } catch {
        // no-op
      }
    }
    localStorage.removeItem('auth_token');
    setToken('');
    setUser(null);
  };

  const value = useMemo(() => ({ token, user, loading, login, signup, logout }), [token, user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
