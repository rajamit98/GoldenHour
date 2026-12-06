# GoldenHour Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **PII Isolation (`/users/{userId}`)**: User profiles contain `email` (PII). Reads (`get`) and writes (`create`, `update`) are strictly restricted to the verified owner (`request.auth.uid == userId`). `list` and `delete` are permanently denied.
2. **Ownership & Verified Auth (`/trips/{tripId}`)**: Every ambulance trip belongs to a single verified user (`ownerId == request.auth.uid`). `ownerId`, `tripId`, and `createdAt` are immutable after creation.
3. **Secure List Queries**: `allow list` on `/trips` enforces `resource.data.ownerId == request.auth.uid` on the server rules side; blanket `isSignedIn()` reads are forbidden.
4. **Action-Based Updates & Terminal State Locking**: Updates to `/trips/{tripId}` are split into explicit actions (`updateTriageAndPreAlert`, `updateERReadiness`, `completeHandover`) with strict `affectedKeys().hasOnly(...)` allowlists. Once `status == 'handover_complete'`, no further updates are permitted.
5. **Master Gate Subcollection (`/trips/{tripId}/auditEvents/{eventId}`)**: Audit events require fetching the parent `/trips/{tripId}` document via `get()` and confirming `parent.data.ownerId == request.auth.uid`. Audit events are append-only (`update` and `delete` are denied).
6. **Temporal Integrity & Bounded Payloads**: `createdAt == request.time` on create, `updatedAt == request.time` on update. Every string has an explicit `.size()` bound, every array has a `.size() <= MAX` bound + element type check, and every ID matches `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)

1. **Unauthenticated Read/Write**: Reading `/trips/trip-a214` when `request.auth == null`.
2. **Unverified Email Write**: Creating `/trips/trip-a214` when `request.auth.token.email_verified == false`.
3. **PII Blanket Read**: User B attempting `get` on `/users/userA`.
4. **User Collection List Scraping**: Any user attempting `list` on `/users`.
5. **Shadow / Ghost Field Injection (Create)**: Creating `/trips/trip-a214` with an extra undeclared field `{ isAdmin: true }`.
6. **Identity Spoofing**: User A creating `/trips/trip-a214` with `ownerId: "userB"`.
7. **Immutable Field Tampering**: Updating `/trips/trip-a214` to change `ownerId` or `createdAt`.
8. **Client-Forged Timestamp**: Creating `/trips/trip-a214` with a past client timestamp instead of `request.time`.
9. **ID Poisoning**: Creating `/trips/../../etc/passwd` or a 200-char document ID failing `isValidId()`.
10. **Denial-of-Wallet Array Overflow**: Creating `/trips/trip-a214` with `injuries` containing 25 elements (`> 15`) or a 500-char string (`> 120`).
11. **Terminal State Bypass**: Updating vitals on a trip whose `existing().status == 'handover_complete'`.
12. **Orphaned / Cross-Owner Audit Event & Tampering**: User B creating an audit event under User A's trip, creating an audit event for a non-existent trip, or attempting to `update`/`delete` an existing audit event.
