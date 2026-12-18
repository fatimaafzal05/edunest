import { createContext, useContext, useEffect, useState } from 'react';
import { get, post, setToken, getToken } from './api.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());

  useEffect(() => {
    if (!getToken()) return;
    get('/auth/me').then(setUser).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  const login = async (login, password) => {
    const { token, user: u } = await post('/auth/login', { login, password });
    setToken(token);
    setUser(u);
    return u;
  };
  const register = async (data) => {
    const { token, user: u } = await post('/auth/register', data);
    setToken(token);
    setUser(u);
    return u;
  };
  const logout = () => { setToken(null); setUser(null); };
  const logoutAll = async () => { await post('/auth/logout-all'); logout(); };
  const can = (perm) => !!user && (user.permissions?.includes('*') || user.permissions?.includes(perm));

  return <AuthCtx.Provider value={{ user, loading, login, register, logout, logoutAll, can }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
