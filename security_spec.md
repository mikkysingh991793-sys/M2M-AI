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

