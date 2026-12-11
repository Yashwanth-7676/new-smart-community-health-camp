"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { readBrowserCookie, setAccessToken } from "@/services/api-client";
import {
  demoLoginRequest,
  fetchMeRequest,
  loginRequest,
  logoutRequest,
  refreshSessionRequest,
} from "@/services/auth.service";
import type { AuthUser, DemoRole } from "@/types/auth";

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  login: (email: string, password: string, rememberMe: boolean) => Promise<AuthUser>;
  demoLogin: (role: DemoRole) => Promise<AuthUser>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<AuthUser | null>;
  setAuthenticatedUser: (user: AuthUser) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    try {
      const hasCsrf = Boolean(readBrowserCookie("schcms_csrf"));
      if (!hasCsrf) {
        setAccessToken(null);
        setUser(null);
        return null;
      }
      const refreshed = await refreshSessionRequest();
      setUser(refreshed.user);
      return refreshed.user;
    } catch {
      setAccessToken(null);
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    let active = true;
    const hydrate = async () => {
      try {
        const hasCsrf = Boolean(readBrowserCookie("schcms_csrf"));
        if (!hasCsrf) {
          if (active) setLoading(false);
          return;
        }
        const refreshed = await refreshSessionRequest();
        if (active) setUser(refreshed.user);
      } catch {
        try {
          const me = await fetchMeRequest();
          if (active) setUser(me);
        } catch {
          setAccessToken(null);
          if (active) setUser(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void hydrate();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string, rememberMe: boolean): Promise<AuthUser> => {
      const res = await loginRequest(email, password, rememberMe);
      setUser(res.user);
      return res.user;
    },
    []
  );

  const demoLogin = useCallback(async (role: DemoRole): Promise<AuthUser> => {
    const res = await demoLoginRequest(role);
    setUser(res.user);
    return res.user;
  }, []);

  const logout = useCallback(async () => {
    await logoutRequest();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        demoLogin,
        logout,
        refreshUser,
        setAuthenticatedUser: setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside AuthProvider");
  }
  return ctx;
}
