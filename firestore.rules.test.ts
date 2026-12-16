/**
 * Security Rule Verification Matrix for M2M AI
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
    description: 'Token without email_verified == true attempts admin list on /users.',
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
    collectionPath: '/conversations/nonexistent/messages/m1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'User attempts to write a message under a non-existent conversation.',
  },
  {
    id: 7,
    name: 'Cross-Tenant Message Injection',
    collectionPath: '/conversations/user2_conv/messages/m1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'User1 attempts to inject a message into User2 conversation.',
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
    name: 'Denial-of-Wallet Message Bloat',
    collectionPath: '/conversations/conv1/messages/m_big',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Message payload with content > 32,000 characters is rejected.',
  },
  {
    id: 10,
    name: 'Client Timestamp Forgery',
    collectionPath: '/conversations/conv_backdated',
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
    description: 'User updates own profile changing plan from free to enterprise without verified subscription.',
  },
  {
    id: 12,
    name: 'Contact Inbox Scraping',
    collectionPath: '/contactMessages',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
    description: 'Non-admin authenticated user attempts to list /contactMessages.',
  },
  {
    id: 13,
    name: 'Autopay Amount Tampering',
    collectionPath: '/subscriptions/sub1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'User attempts to mutate subscription amount or plan during Autopay pause/resume.',
  },
  {
    id: 14,
    name: 'Full Card PAN / CVV Injection',
    collectionPath: '/merchantSettings/public',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    description: 'Payload attempts to store full PAN in receivingCardLast4 or undocumented card keys.',
  },
  {
    id: 15,
    name: 'Cross-User Browser Bookmark / History Access',
    collectionPath: '/users/user2/browserBookmarks/bm1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'User1 attempts to read or create browser bookmarks or history under User2 profile.',
  },
  {
    id: 16,
    name: 'Javascript Scheme Bookmark Injection',
    collectionPath: '/users/user1/browserBookmarks/bm_xss',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Bookmark payload containing non-http(s)/m2m URL scheme such as javascript: is rejected.',
  },
  {
    id: 17,
    name: 'Cross-User Studio Project Theft',
    collectionPath: '/users/user2/studioProjects/proj1',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    description: 'User1 attempts to read or modify a Studio project belonging to User2.',
  },
  {
    id: 18,
    name: 'Studio Snapshot Bloat Rejection',
    collectionPath: '/users/user1/studioProjects/proj_big',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Studio project snapshot exceeding 180,000 characters is rejected to protect Firestore quota.',
  },
  {
    id: 19,
    name: 'Orphan Studio Version Snapshot Injection',
    collectionPath: '/users/user1/studioProjects/missing_proj/versions/v1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    description: 'Version snapshot under a non-existent parent Studio project is rejected.',
  },
];
