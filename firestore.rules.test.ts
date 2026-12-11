/**
 * Security Rule Verification Matrix for M2M AI ("Dirty Dozen" Adversarial Payloads)
 * Intended for Firebase Emulator Suite (`@firebase/rules-unit-testing`).
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED' | 'ALLOWED';
  description: string;
}

export const DIRTY_DOZEN_SECURITY_CASES: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Admin Registration',
    collectionPath: '/users/attacker1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Non-admin user tries to create profile with role: "admin" and plan: "enterprise".',
  },
  {
    id: 2,
    name: 'Shadow Ghost Field Injection',
    collectionPath: '/users/user1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'User appends extra undocumented key isVerified: true during update.',
  },
  {
    id: 3,
    name: 'Cross-User Profile Read',
    collectionPath: '/users/user2',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'User1 attempts to read PII profile belonging to User2.',
  },
  {
    id: 4,
    name: 'Unverified Email Admin Spoof',
    collectionPath: '/users',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Token with admin email but email_verified: false attempts to list users.',
  },
  {
    id: 5,
    name: 'Blanket Conversation Scraping',
    collectionPath: '/conversations',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Authenticated user lists /conversations without userId == auth.uid constraint.',
  },
  {
    id: 6,
    name: 'Orphan Message Injection',
    collectionPath: '/conversations/missing_conv/messages/msg1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'User writes message to nonexistent parent conversation.',
  },
  {
    id: 7,
    name: 'Cross-Tenant Message Injection',
    collectionPath: '/conversations/user2_conv/messages/msg1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'User1 writes message into User2 conversation.',
  },
  {
    id: 8,
    name: 'ID Poisoning (Oversized ID)',
    collectionPath: '/conversations/' + 'a'.repeat(200),
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Document ID exceeding 128 chars or containing invalid symbols is rejected.',
  },
  {
    id: 9,
    name: 'Denial-of-Wallet Bloat',
    collectionPath: '/conversations/c1/messages/m1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Message content exceeding 32,000 characters is rejected.',
  },
  {
    id: 10,
    name: 'Client Timestamp Forgery',
    collectionPath: '/conversations/c1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Conversation created with backdated timestamp != request.time.',
  },
  {
    id: 11,
    name: 'Plan Self-Upgrade',
    collectionPath: '/users/user1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Standard user tries to mutate plan from free to pro.',
  },
  {
    id: 12,
    name: 'Contact Inbox Scraping',
    collectionPath: '/contactMessages',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Non-admin authenticated user attempts to list contact submissions.',
  },
  {
    id: 13,
    name: 'Invalid ToolId Rejection',
    collectionPath: '/conversations/c_bad_tool',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'User attempts to create a conversation with removed toolId "coding" or undocumented tool name instead of valid toolId like "music".',
  },
  {
    id: 14,
    name: 'Legacy ApiKeys Collection Blocked',
    collectionPath: '/apiKeys/k1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Removed /apiKeys collection rejects all client reads and writes.',
  },
  {
    id: 15,
    name: 'UsageLog ToolId Validation',
    collectionPath: '/usageLogs/u1',
    operation: 'create',
    expected: 'ALLOWED',
    description: 'Verified user creates a usageLog entry for toolId: "music" matching their own userId.',
  },
  {
    id: 16,
    name: 'Autopay Amount Tampering',
    collectionPath: '/subscriptions/sub1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'User attempts to mutate subscription amount or plan during Autopay pause/resume.',
  },
  {
    id: 17,
    name: 'Full Card PAN / CVV Injection',
    collectionPath: '/merchantSettings/public',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Payload attempts to store full PAN in receivingCardLast4 or undocumented card CVV/number keys.',
  },
  {
    id: 18,
    name: 'Non-Admin Merchant Payout Hijack',
    collectionPath: '/merchantSettings/public',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Standard authenticated user attempts to overwrite merchant UPI, bank, or receiving card settings.',
  },
];

