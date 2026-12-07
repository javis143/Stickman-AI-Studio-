# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **Strict Ownership & Email Verification**: All data under `/users/{userId}` belongs strictly to the authenticated creator (`request.auth.uid == userId`) whose Google Sign-In email is verified (`request.auth.token.email_verified == true`).
2. **Master Gate Parent Integrity**: No subcollection record (`/private/profile`, `/shortsConfig/settings`, `/shorts/{videoId}`) may be created or updated unless the parent `/users/{userId}` anchor document exists and matches `uid == request.auth.uid`.
3. **PII Isolation**: User email is stored exclusively in `/users/{userId}/private/profile`, never in `/users/{userId}` or `/shorts/{videoId}`.
4. **No Binary Video Blobs in Firestore**: `/users/{userId}/shorts/{videoId}` stores only bounded script, scene metadata (max 8 scenes), QA results (max 15 checks), and probe numbers. MP4 files stay in IndexedDB (`javi_shorts_vault`).
5. **Duplicate & Terminal State Protection**:
   - Once a video reaches `status == 'approved'`, it is terminally locked against content overwrites or deletions in Firestore.
   - `ownerId`, `videoNumber`, and `createdAt` are immutable after creation.
   - `createdAt` and `updatedAt` are strictly validated against `request.time`.
6. **Zero Query Trust & No Deletes**: Blanket `list` on `/users` and `/private` is forbidden; `/shorts` and `/shortsConfig` enforce `resource.data.ownerId == request.auth.uid` on `list`. `delete` is disabled across all collections.

## 2. The "Dirty Dozen" Attack Payloads (Must Return `PERMISSION_DENIED`)
1. **Unauthenticated Read**: `get(/users/userA/shorts/v_01)` with `auth = null`.
2. **Cross-User Read**: `get(/users/userA/shorts/v_01)` signed in as `userB`.
3. **PII Cross-User Read**: `get(/users/userA/private/profile)` signed in as `userB`.
4. **Unverified Email Write**: `set(/users/userA, ...)` with `email_verified: false`.
5. **Identity Spoofing on Create**: `set(/users/userA/shorts/v_01, { ownerId: "userB", ... })` signed in as `userA`.
6. **Orphan Subcollection Create**: `set(/users/userA/shorts/v_01, ...)` before `/users/userA` exists.
7. **Shadow / Ghost Field Injection**: `set(/users/userA/shorts/v_01, { ..., isAdmin: true })`.
8. **Path ID Poisoning**: `set(/users/userA/shorts/../../admin, ...)` or >128-char invalid ID.
9. **Timestamp Forgery**: `set(/users/userA/shorts/v_01, { ..., createdAt: Timestamp("2020-01-01") })`.
10. **Terminal State Overwrite**: `update(/users/userA/shorts/v_01, { status: "failed" })` when existing `status == "approved"`.
11. **Value / Resource Exhaustion Poisoning**: `set(/users/userA/shorts/v_01, { ..., scenes: [ ...10 items... ] })` or 10KB `topic` string.
12. **Deletion / Mass Listing**: `delete(/users/userA/shorts/v_01)` or `list(/users)` as signed-in user.
