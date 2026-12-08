import { onAuthStateChanged, type User } from "firebase/auth";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  auth,
  isFirestoreOfflineError,
  signInWithGoogle,
  signOutUser,
} from "../lib/firebase";
import { ensureUserAccountDocs } from "../services/shortsFirestore";

interface FirebaseContextValue {
  user: User | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  user: null,
  authReady: false,
  authBusy: false,
  authError: null,
  signIn: async () => {},
  signOut: async () => {},
  clearAuthError: () => {},
});

export function FirebaseProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const signInInFlightRef = useRef(false);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser && nextUser.emailVerified) {
        try {
          await ensureUserAccountDocs(nextUser);
        } catch (err) {
          if (isFirestoreOfflineError(err)) {
            console.warn(
              "Firestore unreachable during auth restore; skipping initial user doc check."
            );
          } else {
            console.error("Failed to ensure user account docs:", err);
          }
        }
      }
    });
    return () => unsub();
  }, []);

  const signIn = useCallback(async () => {
    if (signInInFlightRef.current) return;
    signInInFlightRef.current = true;
    setAuthError(null);
    setAuthBusy(true);
    try {
      const cred = await signInWithGoogle();
      if (cred.user && cred.user.emailVerified) {
        await ensureUserAccountDocs(cred.user);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Google Sign-In failed.";
      if (msg.includes("popup-closed-by-user")) {
        setAuthError("Sign-in window closed before completing authentication.");
      } else if (
        msg.includes("cancelled-popup-request") ||
        msg.includes("Pending promise was never set")
      ) {
        setAuthError(
          "Google Sign-In popup was interrupted. Open the studio directly in a Chrome tab and tap Sign in with Google again."
        );
      } else if (msg.includes("popup-blocked")) {
        setAuthError(
          "Your browser blocked the Google Sign-In popup. Allow popups or open the app in a direct Chrome tab."
        );
      } else if (
        msg.includes("web-storage-unsupported") ||
        msg.includes("unauthorized-domain")
      ) {
        setAuthError(
          "This embedded preview blocked third-party sign-in storage. Open the app directly in a Chrome tab to sign in with Google, or keep using the local Video Vault."
        );
      } else {
        setAuthError(msg);
      }
    } finally {
      signInInFlightRef.current = false;
      setAuthBusy(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      await signOutUser();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Sign-out failed.");
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <FirebaseContext.Provider
      value={{
        user,
        authReady,
        authBusy,
        authError,
        signIn,
        signOut,
        clearAuthError,
      }}
    >
      {children}
    </FirebaseContext.Provider>
  );
}

export function useFirebaseAuth() {
  return useContext(FirebaseContext);
}
