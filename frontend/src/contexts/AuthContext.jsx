import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { signOutUser, subscribeAuth } from "../services/authService";
import { ensureUserProfile } from "../services/userService";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [profileError, setProfileError] = useState(null);
  const [loading, setLoading] = useState(true);
  const authGeneration = useRef(0);

  useEffect(() => {
    let active = true;
    const unsubscribe = subscribeAuth(async (firebaseUser) => {
      const generation = ++authGeneration.current;
      setLoading(true);
      setUser(firebaseUser);
      setProfile(null);
      setProfileError(null);
      try {
        const result = firebaseUser ? await ensureUserProfile(firebaseUser.uid, firebaseUser.email ?? "") : null;
        if (active && generation === authGeneration.current) setProfile(result);
      } catch {
        if (active && generation === authGeneration.current) setProfileError("ユーザー情報を読み込めませんでした。接続を確認してください。");
      } finally {
        if (active && generation === authGeneration.current) setLoading(false);
      }
    });
    return () => {
      active = false;
      authGeneration.current += 1;
      unsubscribe();
    };
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!user) return null;
    const generation = authGeneration.current;
    const result = await ensureUserProfile(user.uid, user.email ?? "");
    if (generation === authGeneration.current) {
      setProfile(result);
      setProfileError(null);
    }
    return result;
  }, [user]);

  const logout = useCallback(() => signOutUser(), []);
  const value = useMemo(() => ({ user, profile, profileError, loading, logout, refreshProfile }),
    [user, profile, profileError, loading, logout, refreshProfile]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
