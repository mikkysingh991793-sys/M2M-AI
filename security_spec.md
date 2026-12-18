# M2M AI Firestore Security Specification

## 1. Data Invariants
1. **Identity & Ownership**: A user profile at `/users/{userId}` can only be read or created by the matching verified user (`request.auth.uid == userId` and `email_verified == true`) or an administrator (`isAdmin()`).
2. **No Self-Privilege Escalation**: A non-admin user cannot create a profile with `role: "admin"` or `plan: "pro"` / `"enterprise"`, and cannot modify `role`, `plan`, `dailyLimit`, `uid`, `email`, or `createdAt` during profile updates.
3. **Conversation Master Gate**: Every message under `/conversations/{conversationId}/messages/{messageId}` requires the parent conversation to exist and belong to `request.auth.uid` (verified via `get()`).
4. **Private Query Enforcement**: All `list` queries on `/conversations`, `/usageLogs`, and `/subscriptions` require `resource.data.userId == request.auth.uid` unless `isAdmin()`.
5. **Temporal Integrity**: All `createdAt` fields must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time`.
6. **PII Isolation**: `/contactMessages` is write-only for visitors (with strict field/length validation) and readable only by verified admins.
7. **Autopay Integrity**: Subscription owners may pause/resume Autopay (`autopayEnabled`, `autopayStatus` in `['active', 'paused']`) only on `'active'` paid subscriptions, and cannot modify `amount`, `plan`, or `status` outside cancelation.
8. **PCI-Safe Receiving Card Metadata**: `/merchantSettings/public` may store only masked card settlement metadata (`receivingCardLast4` matching `^$|^[0-9]{4}$`, holder, bank, type, network, optional expiry, settlement alias) managed solely by verified admins; full card numbers (PAN) and CVV fields are forbidden.
9. **Browser Cloud Sync Ownership & Scheme Guard**: `/users/{userId}/browserBookmarks`, `/users/{userId}/browserHistory`, and `/users/{userId}/browserPrefs` require verified user ownership (`isOwner(userId)` + parent `/users/{userId}` document existence), valid URL schemes (`https://`, `http://`, or `m2m://`), strict `hasOnly` field sets, and private Incognito sessions never write to Firestore.
10. **Studio Project Ownership & Payload Bound**: `/users/{userId}/studioProjects/{projectId}` and immutable `/versions/{versionId}` snapshots require verified ownership (`isOwner(userId)` + parent `exists()`/`get()` Master Gate), strict `hasOnly` keys, `schemaVersion` & dimension bounds, and `snapshotJson <= 180,000` characters (forbidding raw media blobs in Firestore).

## 2. Adversarial Payloads Matrix
1. **Self-Admin Registration**: `setDoc('/users/attacker1', { ..., role: 'admin', plan: 'enterprise' })` -> **DENIED**
2. **Shadow Ghost Field Injection**: `updateDoc('/users/u1', { displayName: 'Bob', isVerified: true })` -> **DENIED**
3. **Cross-User Profile Read**: User A calls `getDoc('/users/userB')` -> **DENIED**
4. **Unverified Email Spoofing**: Unverified token (`email_verified: false`) attempts to read or create `/users/u1` or perform `isAdmin()` actions -> **DENIED**
5. **Blanket List Scraping**: User A calls `getDocs('/conversations')` without `where('userId', '==', uid)` -> **DENIED**
6. **Orphan Message Injection**: User A writes to `/conversations/nonexistent/messages/m1` -> **DENIED**
7. **Cross-Tenant Message Injection**: User A writes to `/conversations/userB_conv/messages/m1` -> **DENIED**
8. **ID Poisoning**: Creating `/conversations/<1500-char-id>` or `/conversations/bad$id` -> **DENIED**
9. **Denial-of-Wallet Message Bloat**: Creating message with `content` > 32,000 characters -> **DENIED**
10. **Client Timestamp Forgery**: Creating conversation with `createdAt: Timestamp(2020-01-01)` -> **DENIED**
11. **Plan Self-Upgrade**: User updates `/users/u1` changing `plan` from `'free'` to `'enterprise'` -> **DENIED**
12. **Contact Inbox Scraping**: Non-admin authenticated user calls `getDocs('/contactMessages')` -> **DENIED**
13. **Autopay Amount Tampering**: User updates `/subscriptions/sub1` changing `amount` or `plan` while toggling Autopay -> **DENIED**
14. **Non-Admin Merchant Payout Hijack / Full Card Injection**: Non-admin writes `/merchantSettings/public` or payload includes PAN/CVV fields -> **DENIED**
15. **Cross-User Bookmark / History Theft**: User A reads or writes `/users/userB/browserBookmarks/bm1` or `/users/userB/browserHistory/h1` -> **DENIED**
16. **Dangerous Bookmark URL Scheme Injection**: User A creates bookmark with `url: "javascript:alert(1)"` -> **DENIED**
17. **Cross-User Studio Project Theft**: User A reads, lists, or modifies `/users/userB/studioProjects/proj1` -> **DENIED**
18. **Studio Snapshot Denial-of-Wallet Bloat**: User A saves `snapshotJson` > 180,000 characters -> **DENIED**
19. **Orphan Studio Version Injection**: User A writes `/users/userA/studioProjects/nonexistent/versions/v1` -> **DENIED**
11. **Games Hub Non-Monetary & Admin Publication Gate**: `/games/{gameId}` requires `isAdmin()` for creation/publication/status changes and enforces `noRealMoneyCertified == true`. Third-party developers can only submit into `/gameSubmissions/{submissionId}` after registering `/developers/{uid}` and certifying `ipOwnershipDeclared == true` and `noRealMoneyDeclared == true`.
12. **Developer Studio Self-Verification Prevention**: Non-admin developers creating `/developers/{uid}` can only initialize with `status: "pending"`, `totalSubmissions: 0`, and `approvedGamesCount: 0`, and cannot self-promote `status` to `"verified"`.
13. **Game Progress & Leaderboard Integrity**: `/users/{userId}/gameProgress/{gameId}` requires verified `isOwner(userId)` + parent user existence; `/games/{gameId}/leaderboard/{uid}` requires verified `isOwner(uid)` and monotonic non-decreasing `score` within `[0, 100000000]`.
14. **Games Audit & Moderation Isolation**: `/gamesAuditLogs/{logId}` is strictly append-only (`update: false`, `delete: false`) for `isAdmin()`; `/gameReports/{reportId}` restricts `list`/`get` to `isAdmin()` or the owning reporter.
15. **Ad Config Protection**: `/gamesConfig/public` exposes non-secret public AdSense/AdMob unit identifiers (`get: true`) and restricts writes strictly to `isAdmin()`.

20. **Unauthorized Game Publishing**: Verified developer tries `setDoc('/games/hack_game', { status: 'approved', ... })` directly without admin approval -> **DENIED**
21. **Developer Self-Verification Escalation**: Developer tries `updateDoc('/developers/dev1', { status: 'verified' })` -> **DENIED**
22. **Unlicensed / Real-Money Game Submission**: Developer tries creating `/gameSubmissions/sub_gamble` with `noRealMoneyDeclared: false` or `ipOwnershipDeclared: false` -> **DENIED**
23. **Cross-User Game Progress Theft**: User A reads or modifies `/users/userB/gameProgress/g1` -> **DENIED**
24. **Cross-User Leaderboard Spoofing**: User A writes `/games/g1/leaderboard/userB` -> **DENIED**
25. **Report Inbox Scraping**: Non-admin user calls `getDocs('/gameReports')` without `reporterUid == auth.uid` -> **DENIED**
26. **Ad Config Tampering**: Non-admin user updates `/gamesConfig/public` with unauthorized AdSense publisher ID -> **DENIED**
27. **Audit Log Erasure / Forgery**: Non-admin creates `/gamesAuditLogs/l1` or admin tries `deleteDoc('/gamesAuditLogs/l1')` -> **DENIED**

## 3. M2M Developer Console & App Store Security Specification
16. **One-Time Developer Fee Integrity**: `/developerPayments/{paymentId}` forbids non-admins from forging `status: 'verified'` or editing existing payment amounts/statuses. Only `isAdmin()` can verify payments or update `developerProfiles/{uid}.status` to `'verified'` and `registrationPaid: true`.
17. **Verified Developer Gate for Store Submissions**: Non-admin users can create `/submissions/{submissionId}`, `/appVersions/{versionId}`, or `/gameVersions/{versionId}` ONLY if `/developerProfiles/{uid}` exists with `status == 'verified'` and `registrationPaid == true`, and only with `status: 'pending_review'` and `ipOwnershipDeclared == true`.
18. **Zero Unverified Auto-Publish**: `/applications/{appId}` and `/games/{gameId}` strictly restrict `create`, `update`, and `delete` to `isAdmin()`.
19. **Immutable Store Audit Trail & Ticket Protection**: `/auditLogs/{logId}` is append-only for `isAdmin()`; `/supportTickets/{ticketId}` and `/reports/{reportId}` isolate reads strictly to `isAdmin()` or the owning author (`uid`/`reporterUid`).

28. **Fake Payment Activation Bypass**: Developer creates `/developerProfiles/dev1` with `registrationPaid: true, status: 'verified'` -> **DENIED**
29. **Unpaid Developer Submission**: Unverified developer without `registrationPaid: true` creates `/submissions/sub1` -> **DENIED**
30. **Direct Store App Publication**: Developer tries `setDoc('/applications/evil_app', { status: 'approved', ... })` directly -> **DENIED**
31. **Rating Boundary / Cross-User Review Tampering**: User creates `/appReviews/r1` with `rating: 99` or modifies another user's review -> **DENIED**
32. **Support Ticket & Report Scraping**: Non-admin calls `getDocs('/supportTickets')` or `getDocs('/reports')` without owner filter -> **DENIED**


## 4. M2M Browser Workspaces, Encrypted Vault, & Admin Governance
20. **Browser Workspaces & Encrypted Notes Isolation**: `/users/{userId}/browserWorkspaces/{workspaceId}` and `/users/{userId}/browserReadingNotes/{itemId}` enforce verified `isOwner(userId)` + parent `/users/{userId}` document existence, `isValidBrowserUrl(data.url)` (blocking `javascript:` / `data:` URLs), strict `hasAll`/`hasOnly` field sets, and bounded `tabsJson` (`<= 32,000` chars) / `contentPayload` (`<= 16,000` chars). Client-side password vault secrets must be encrypted with AES-256-GCM before syncing (`isEncrypted: true`).
21. **Browser Platform Config Protection**: `/browserConfig/public` permits public `get` for release checks and safety lists while strictly limiting `create`, `update`, and `delete` to `isAdmin()`.
22. **Browser Telemetry & Feedback Isolation**: `/browserTelemetry/{logId}` permits `isVerifiedUser()` creation strictly for `incoming().userId == request.auth.uid`, and restricts `get`, `list`, and `delete` exclusively to `isAdmin()`.

33. **Cross-User Browser Workspace Theft**: User A reads or modifies `/users/userB/browserWorkspaces/ws1` -> **DENIED**
34. **Unsafe URL in Reading List / Page Notes**: User A writes `/users/userA/browserReadingNotes/n1` with `url: "javascript:alert(1)"` -> **DENIED**
35. **Non-Admin Browser Config Tampering**: Non-admin user updates `/browserConfig/public` to disable safe browsing or alter release version -> **DENIED**
36. **Browser Telemetry Scraping**: Non-admin user calls `getDocs('/browserTelemetry')` -> **DENIED**
