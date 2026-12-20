/**
 * Adversarial Firestore Security Rules Test Spec ("Dirty Dozen")
 * Verifies identity, integrity, PII isolation, and terminal state invariants
 * for /users/{userId}, /private/profile, /shortsConfig/settings, and /shorts/{videoId}.
 */

export interface DirtyDozenScenario {
  id: number;
  name: string;
  operation: "get" | "list" | "create" | "update" | "delete";
  path: string;
  auth: { uid: string; emailVerified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: "PERMISSION_DENIED";
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: "Unauthenticated read of saved short",
    operation: "get",
    path: "/users/userA/shorts/v_01",
    auth: null,
    expected: "PERMISSION_DENIED",
  },
  {
    id: 2,
    name: "Cross-user read of another user's generated short",
    operation: "get",
    path: "/users/userA/shorts/v_01",
    auth: { uid: "userB", emailVerified: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 3,
    name: "Cross-user PII read of private profile",
    operation: "get",
    path: "/users/userA/private/profile",
    auth: { uid: "userB", emailVerified: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 4,
    name: "Unverified email write rejected",
    operation: "create",
    path: "/users/userA",
    auth: { uid: "userA", emailVerified: false },
    payload: { uid: "userA", displayName: "Spoof", createdAt: "SERVER_TIME", updatedAt: "SERVER_TIME" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 5,
    name: "Identity spoofing ownerId on short create",
    operation: "create",
    path: "/users/userA/shorts/v_01",
    auth: { uid: "userA", emailVerified: true },
    payload: { ownerId: "userB", videoNumber: 1, status: "ready_to_download" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 6,
    name: "Orphan subcollection write without parent /users/{userId} doc",
    operation: "create",
    path: "/users/orphanUser/shortsConfig/settings",
    auth: { uid: "orphanUser", emailVerified: true },
    payload: { ownerId: "orphanUser", enabled: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 7,
    name: "Shadow ghost field injection (isAdmin)",
    operation: "create",
    path: "/users/userA",
    auth: { uid: "userA", emailVerified: true },
    payload: { uid: "userA", displayName: "Javi", isAdmin: true },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 8,
    name: "Path variable ID poisoning",
    operation: "create",
    path: "/users/userA/shorts/invalid$bad!id",
    auth: { uid: "userA", emailVerified: true },
    payload: { ownerId: "userA", videoNumber: 1 },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 9,
    name: "Client timestamp forgery instead of request.time",
    operation: "create",
    path: "/users/userA",
    auth: { uid: "userA", emailVerified: true },
    payload: { uid: "userA", displayName: "Javi", createdAt: "2020-01-01T00:00:00Z", updatedAt: "2020-01-01T00:00:00Z" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 10,
    name: "Terminal state overwrite of approved video",
    operation: "update",
    path: "/users/userA/shorts/v_01",
    auth: { uid: "userA", emailVerified: true },
    payload: { status: "failed" },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 11,
    name: "Oversized scenes array exceeding 26-scene bound",
    operation: "create",
    path: "/users/userA/shorts/v_01",
    auth: { uid: "userA", emailVerified: true },
    payload: { ownerId: "userA", scenes: new Array(30).fill({ id: "s" }) },
    expected: "PERMISSION_DENIED",
  },
  {
    id: 12,
    name: "Delete saved video or mass-list /users collection",
    operation: "delete",
    path: "/users/userA/shorts/v_01",
    auth: { uid: "userA", emailVerified: true },
    expected: "PERMISSION_DENIED",
  },
];
