# M2M AI Firestore Security Specification

## 1. Data Invariants
1. **Identity & Ownership**: A user profile at `/users/{userId}` can only be read or created by the matching verified user (`request.auth.uid == userId`) or an administrator (`isAdmin()`).
2. **No Self-Privilege Escalation**: A non-admin user cannot create a profile with `role: "admin"` or `plan: "pro"` / `"enterprise"`, and cannot modify `role`, `plan`, `dailyLimit`, `uid`, `email`, or `createdAt` during profile updates.
3. **Conversation Master Gate**: Every message under `/conversations/{conversationId}/messages/{messageId}` requires the parent conversation to exist and belong to `request.auth.uid` (verified via `get()`).
4. **Private Query Enforcement**: All `list` queries on `/conversations`, `/usageLogs`, and `/subscriptions` require `resource.data.userId == request.auth.uid` unless `isAdmin()`.
5. **Temporal Integrity**: All `createdAt` fields must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time`.
6. **PII & Admin Isolation**: `/contactMessages` is write-only for visitors (with strict field/length validation) and readable only by verified admins.
7. **API Key Metadata Isolation & Plan Parity**: `/apiKeys/{keyId}` stores only key hashes (`keyHash`) and prefixes (`keyPrefix`) — never raw secrets — and users can only create keys matching their verified `/users/{uid}` `plan` and `dailyLimit`, and can only transition `status` from `'active'` to `'revoked'`.
8. **Autopay Integrity**: Subscription owners may pause/resume Autopay (`autopayEnabled`, `autopayStatus` in `['active', 'paused']`) only on `'active'` paid subscriptions, and cannot modify `amount`, `plan`, or `status` outside cancelation.
9. **PCI-Safe Receiving Card Metadata**: `/merchantSettings/public` may store only masked card settlement metadata (`receivingCardLast4` matching `^$|^[0-9]{4}$`, holder, bank, type, network, optional expiry, settlement alias) managed solely by verified admins; full card numbers (PAN) and CVV fields are forbidden.

## 2. The "Dirty Dozen" Malicious Payloads
1. **Self-Admin Registration**: `setDoc('/users/attacker1', { ..., role: 'admin', plan: 'enterprise' })` -> **DENIED**
2. **Shadow Ghost Field Injection**: `updateDoc('/users/u1', { displayName: 'Bob', isVerified: true })` -> **DENIED**
3. **Cross-User Profile Read**: User A calls `getDoc('/users/userB')` -> **DENIED**
4. **Unverified Email Spoofing**: Unverified token (`email_verified: false`) with admin email attempts `list('/users')` -> **DENIED**
5. **Blanket List Scraping**: User A calls `getDocs('/conversations')` without `where('userId', '==', uid)` -> **DENIED**
6. **Orphan Message Injection**: User A writes to `/conversations/nonexistent/messages/m1` -> **DENIED**
7. **Cross-Tenant Message Injection**: User A writes to `/conversations/userB_conv/messages/m1` -> **DENIED**
8. **ID Poisoning**: Creating `/conversations/<1500-char-id>` or `/conversations/bad$id` -> **DENIED**
9. **Denial-of-Wallet Message Bloat**: Creating message with `content` > 32,000 characters -> **DENIED**
10. **Client Timestamp Forgery**: Creating conversation with `createdAt: Timestamp(2020-01-01)` -> **DENIED**
11. **Plan Self-Upgrade**: User updates `/users/u1` changing `plan` from `'free'` to `'enterprise'` -> **DENIED**
12. **Contact Inbox Scraping**: Non-admin authenticated user calls `getDocs('/contactMessages')` -> **DENIED**
13. **API Key Plan Forgery**: Free user writes `/apiKeys/k1` with `plan: 'enterprise'` and `dailyLimit: 5000` -> **DENIED**
14. **Revoked API Key Reactivation**: User updates `/apiKeys/k1` from `status: 'revoked'` back to `'active'` -> **DENIED**
15. **Blanket API Key Scraping**: User calls `getDocs('/apiKeys')` without `where('userId', '==', uid)` -> **DENIED**
16. **Autopay Amount Tampering**: User pauses Autopay while simultaneously mutating `amount` from `299` to `1` -> **DENIED**
17. **Full Card PAN / CVV Injection**: Admin or attacker writes undocumented `fullCardNumber` or `receivingCardLast4: '4111111111111111'` to `/merchantSettings/public` -> **DENIED**
18. **Non-Admin Merchant Payout Hijack**: Non-admin user writes `/merchantSettings/public` to redirect UPI/card settlement handles -> **DENIED**
