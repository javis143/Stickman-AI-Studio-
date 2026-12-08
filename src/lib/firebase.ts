import { getApp, getApps, initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserLocalPersistence,
  browserPopupRedirectResolver,
  browserSessionPersistence,
  getAuth,
  indexedDBLocalPersistence,
  initializeAuth,
  signInWithPopup,
  signOut,
  type Auth,
  type UserCredential,
} from "firebase/auth";
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId || undefined;
  try {
    return initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      databaseId
    );
  } catch {
    return databaseId ? getFirestore(app, databaseId) : getFirestore(app);
  }
}

export const db = createFirestoreInstance();

function createAuthInstance(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
    });
  } catch {
    return getAuth(app);
  }
}

export const auth = createAuthInstance();
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestoreOfflineError(error: unknown): boolean {
  const msg =
    error instanceof Error
      ? error.message
      : typeof error === "string"
      ? error
      : String(error || "");
  const lower = msg.toLowerCase();
  return (
    lower.includes("the client is offline") ||
    lower.includes("could not reach cloud firestore") ||
    lower.includes("backend didn't respond") ||
    lower.includes("unavailable") ||
    lower.includes("network-request-failed")
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  if (isFirestoreOfflineError(error)) {
    console.warn("Firestore offline/unreachable: ", JSON.stringify(errInfo));
  } else {
    console.error("Firestore Error: ", JSON.stringify(errInfo));
  }
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes("the client is offline")
    ) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        console.warn("Firestore connection check skipped while device is offline.");
      } else {
        console.warn(
          "Cloud Firestore backend was unreachable during startup check; running with local server & Video Vault persistence."
        );
      }
    }
  }
}

void testConnection();

let activeSignInPromise: Promise<UserCredential> | null = null;

function isPopupAssertionRace(reason: unknown): boolean {
  const msg =
    reason instanceof Error
      ? reason.message
      : typeof reason === "string"
      ? reason
      : "";
  return msg.includes("Pending promise was never set");
}

export async function signInWithGoogle(): Promise<UserCredential> {
  if (activeSignInPromise) {
    return activeSignInPromise;
  }

  let onUnhandledRejection: ((ev: PromiseRejectionEvent) => void) | null = null;
  let onCrossOriginScriptError: ((ev: ErrorEvent) => void) | null = null;

  const run = (async () => {
    let assertionCaught = false;
    let scriptErrorCaught = false;

    onUnhandledRejection = (ev: PromiseRejectionEvent) => {
      if (isPopupAssertionRace(ev.reason)) {
        assertionCaught = true;
        ev.preventDefault();
      }
    };
    onCrossOriginScriptError = (ev: ErrorEvent) => {
      if (
        ev.message === "Script error." &&
        !ev.filename &&
        ev.lineno === 0 &&
        ev.colno === 0
      ) {
        scriptErrorCaught = true;
        ev.preventDefault();
        ev.stopImmediatePropagation();
      }
    };
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    window.addEventListener("error", onCrossOriginScriptError, true);

    try {
      const cred = await signInWithPopup(
        auth,
        googleProvider,
        browserPopupRedirectResolver
      );
      return cred;
    } catch (err) {
      if (assertionCaught || scriptErrorCaught || isPopupAssertionRace(err)) {
        throw new Error(
          "Google Sign-In popup was interrupted by browser storage or iframe restrictions. Open the studio directly in a Chrome tab and tap Sign in with Google again."
        );
      }
      throw err;
    } finally {
      if (onUnhandledRejection) {
        window.removeEventListener("unhandledrejection", onUnhandledRejection);
      }
      if (onCrossOriginScriptError) {
        window.removeEventListener("error", onCrossOriginScriptError, true);
      }
      activeSignInPromise = null;
    }
  })();

  activeSignInPromise = run;
  return run;
}

export async function signOutUser() {
  return signOut(auth);
}
