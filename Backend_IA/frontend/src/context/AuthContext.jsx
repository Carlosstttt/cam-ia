import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  apiRequest,
  clearAuthSession,
  getStoredToken,
  getStoredUser,
  setAuthSession,
} from "../api/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [loading, setLoading] = useState(() => Boolean(getStoredToken()));

  const logout = useCallback(async () => {
    try {
      if (getStoredToken()) {
        await apiRequest("/api/auth/logout", { method: "POST", retry: false });
      }
    } catch {
      // ignore logout network errors
    } finally {
      clearAuthSession();
      setUser(null);
    }
  }, []);

  useEffect(() => {
    const handleUnauthorized = () => {
      setUser(null);
    };
    window.addEventListener("sv:unauthorized", handleUnauthorized);

    if (getStoredToken()) {
      apiRequest("/api/auth/me")
        .then((me) => {
          setUser(me);
          setAuthSession({ user: me });
        })
        .catch(() => {
          clearAuthSession();
          setUser(null);
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }

    return () => window.removeEventListener("sv:unauthorized", handleUnauthorized);
  }, []);

  const login = async (email, password) => {
    const data = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { email, password },
    });
    setAuthSession(data);
    setUser(data.user);
    return data.user;
  };

  const refreshProfile = async () => {
    const me = await apiRequest("/api/auth/me");
    setUser(me);
    setAuthSession({ user: me });
    return me;
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, refreshProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth debe usarse dentro de AuthProvider");
  return ctx;
}
