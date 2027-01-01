import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/lib/supabase";
import type { User } from "@supabase/supabase-js";
import { fetchProfile, upsertProfile } from "@/features/auth/api";
import { getAuthRedirectUrl, getResetRedirectUrl } from "@/lib/appUrl";
import { isDesktop, getDesktopApi } from "@/lib/desktop";
import { isNative, onNativeDeepLink } from "@/lib/native";
import type { Profile } from "@/types";

interface AuthContextValue {
  user: User | null;
  profile: Profile | null;
  loading: boolean;
  sessionReady: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string, fullName: string) => Promise<{ needsConfirmation: boolean }>;
  signInWithMagicLink: (email: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updatePassword: (newPassword: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [profileReadyFor, setProfileReadyFor] = useState<string | null>(null);
  const userId = user?.id;
  const email = user?.email ?? "";
  const fullName = typeof user?.user_metadata.full_name === "string"
    ? user.user_metadata.full_name
    : "";
  const currentUserId = useRef(userId);
  currentUserId.current = userId;
  const navigate = useNavigate();

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
  }, []);

  const signUp = useCallback(
    async (email: string, password: string, fullName: string) => {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName },
        },
      });
      if (error) throw error;

      return { needsConfirmation: !data.session };
    },
    [],
  );

  const signInWithMagicLink = useCallback(async (email: string) => {
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo: getAuthRedirectUrl(),
      },
    });
    if (error) throw error;
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: getResetRedirectUrl(),
    });
    if (error) throw error;
  }, []);

  const updatePassword = useCallback(async (newPassword: string) => {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });
    if (error) throw error;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!userId) return;
    const nextProfile = await fetchProfile(userId);
    if (currentUserId.current === userId) setProfile(nextProfile);
  }, [userId]);

  const signOut = useCallback(async () => {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  }, []);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      // Supabase can hold its auth lock while dispatching this callback.
      // Profile and workspace requests must happen outside the callback.
      const nextUser = session?.user ?? null;
      setUser(nextUser);
      if (!nextUser) {
        setProfile(null);
        setProfileReadyFor(null);
      }
      setSessionReady(true);
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;

    async function loadProfile(id: string) {
      try {
        const existing = await fetchProfile(id);
        if (cancelled) return;
        const nextProfile = existing ?? await upsertProfile(id, { email, full_name: fullName });
        if (!cancelled) setProfile(nextProfile);
      } catch (err) {
        if (!cancelled) console.error("[AuthProvider] Profile load failed:", err);
      } finally {
        if (!cancelled) setProfileReadyFor(id);
      }
    }

    void loadProfile(userId);
    return () => { cancelled = true; };
  }, [userId, email, fullName]);

  // Desktop: completa el flujo de auth cuando el wrapper recibe un deep link
  // `pritio://auth...` (magic link o recuperación de contraseña).
  // Nativo (Capacitor): igual pero vía el custom scheme `pritio://` de la app.
  useEffect(() => {
    if (!isDesktop() && !isNative()) return;

    const handleAuthUrl = async (url: string) => {
      try {
        const parsed = new URL(url);
        const code = parsed.searchParams.get("code");
        if (!code) return;

        const { error } = await supabase.auth.exchangeCodeForSession(code);
        if (error) {
          console.error(
            "[AuthProvider] Error al canjear el código de sesión:",
            error,
          );
          return;
        }

        if (parsed.searchParams.get("type") === "recovery") {
          navigate("/reset-password", { replace: true });
        }
      } catch (err) {
        console.error("[AuthProvider] Error al procesar deep link de auth:", err);
      }
    };

    if (isNative()) {
      return onNativeDeepLink(handleAuthUrl);
    }
    return getDesktopApi().onAuthCallback(handleAuthUrl);
  }, [navigate]);

  const value: AuthContextValue = {
    user,
    profile: userId && profile?.id === userId ? profile : null,
    loading: !sessionReady || Boolean(userId && profileReadyFor !== userId),
    sessionReady,
    signIn,
    signUp,
    signInWithMagicLink,
    resetPassword,
    updatePassword,
    signOut,
    refreshProfile,
  };

  return (
    <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
