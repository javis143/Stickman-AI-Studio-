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
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);

export const db = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

function createAuthInstance(): Auth {
  try {
    return initializeAuth(app, {
      persistence: [
        indexedDBLocalPersistence,
        browserLocalPersistence,
        browserSessionPersistence,
      ],
      popupRedirectResolver: browserPopupRedirectResolver,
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
  console.error("Firestore Error: ", JSON.stringify(errInfo));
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
      console.error("Please check your Firebase configuration.");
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

  const run = (async () => {
    let assertionCaught = false;
    onUnhandledRejection = (ev: PromiseRejectionEvent) => {
      if (isPopupAssertionRace(ev.reason)) {
        assertionCaught = true;
        ev.preventDefault();
      }
    };
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    try {
      const cred = await signInWithPopup(
        auth,
        googleProvider,
        browserPopupRedirectResolver
      );
      return cred;
    } catch (err) {
      if (assertionCaught || isPopupAssertionRace(err)) {
        throw new Error(
          "Google Sign-In popup was interrupted by browser storage or iframe restrictions. Open the studio directly in a Chrome tab and tap Sign in with Google again."
        );
      }
      throw err;
    } finally {
      if (onUnhandledRejection) {
        window.removeEventListener("unhandledrejection", onUnhandledRejection);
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
