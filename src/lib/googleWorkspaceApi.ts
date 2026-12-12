export class WorkspaceAuthError extends Error {
  constructor(message = 'Your Google Workspace session expired. Please reconnect with Google.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

export class WorkspaceApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'WorkspaceApiError';
    this.status = status;
  }
}

interface WorkspaceRequestOptions extends RequestInit {
  onUnauthorized?: () => void;
}

async function workspaceFetch<T>(
  url: string,
  accessToken: string,
  options: WorkspaceRequestOptions = {}
): Promise<T> {
  const { onUnauthorized, headers, ...rest } = options;
  const response = await fetch(url, {
    ...rest,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(headers || {}),
    },
  });

  if (response.status === 401) {
    onUnauthorized?.();
    throw new WorkspaceAuthError();
  }

  if (response.status === 204) {
    return {} as T;
  }

  const text = await response.text();
  let json: Record<string, unknown> | null = null;
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : null;
  } catch {
    json = null;
  }

  if (!response.ok) {
    const apiErr = json?.error as { message?: string } | undefined;
    const message =
      apiErr?.message ||
      `Google Workspace API request failed with status ${response.status}.`;
    throw new WorkspaceApiError(response.status, message);
  }

  return (json ?? {}) as T;
}

export function isSafeHttpUrl(url?: string | null): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

// ============================================================================
// GOOGLE DRIVE
// ============================================================================

export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  owners?: Array<{ displayName?: string; emailAddress?: string }>;
}

export async function listDriveFiles(
  accessToken: string,
  opts: { query?: string; mimeType?: string; pageSize?: number } = {},
  onUnauthorized?: () => void
): Promise<DriveFileItem[]> {
  const conditions = ['trashed = false'];
  if (opts.mimeType) {
    const escapedMime = opts.mimeType.replace(/'/g, "\\'");
    conditions.push(`mimeType = '${escapedMime}'`);
  }
  if (opts.query?.trim()) {
    const escapedQuery = opts.query.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    conditions.push(`name contains '${escapedQuery}'`);
  }

  const params = new URLSearchParams({
    q: conditions.join(' and '),
    pageSize: String(opts.pageSize || 30),
    orderBy: 'modifiedTime desc',
    fields: 'files(id,name,mimeType,modifiedTime,size,webViewLink,owners)',
  });

  const data = await workspaceFetch<{ files?: DriveFileItem[] }>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken,
    { onUnauthorized }
  );
  return data.files || [];
}

export async function createDriveFolder(
  accessToken: string,
  name: string,
  onUnauthorized?: () => void
): Promise<DriveFileItem> {
  return workspaceFetch<DriveFileItem>(
    'https://www.googleapis.com/drive/v3/files?fields=id,name,mimeType,modifiedTime,webViewLink',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: name.trim(),
        mimeType: 'application/vnd.google-apps.folder',
      }),
      onUnauthorized,
    }
  );
}

export async function createDriveTextDocument(
  accessToken: string,
  name: string,
  content: string,
  asGoogleDoc = true,
  onUnauthorized?: () => void
): Promise<DriveFileItem> {
  const boundary = 'm2m_drive_multipart_' + Math.random().toString(36).slice(2);
  const metadata = {
    name: name.trim(),
    mimeType: asGoogleDoc ? 'application/vnd.google-apps.document' : 'text/plain',
  };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: text/plain; charset=UTF-8\r\n\r\n` +
    `${content}\r\n` +
    `--${boundary}--`;

  return workspaceFetch<DriveFileItem>(
    'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,mimeType,modifiedTime,webViewLink',
    accessToken,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
      onUnauthorized,
    }
  );
}

export async function trashDriveFile(
  accessToken: string,
  fileId: string,
  onUnauthorized?: () => void
): Promise<void> {
  await workspaceFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
      onUnauthorized,
    }
  );
}

// ============================================================================
// GOOGLE SHEETS
// ============================================================================

export interface SheetTabMeta {
  sheetId: number;
  title: string;
  index: number;
  rowCount?: number;
  columnCount?: number;
}

export interface SpreadsheetMeta {
  spreadsheetId: string;
  title: string;
  spreadsheetUrl?: string;
  sheets: SheetTabMeta[];
}

export async function listSpreadsheets(
  accessToken: string,
  query?: string,
  onUnauthorized?: () => void
): Promise<DriveFileItem[]> {
  return listDriveFiles(
    accessToken,
    {
      mimeType: 'application/vnd.google-apps.spreadsheet',
      query,
      pageSize: 25,
    },
    onUnauthorized
  );
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string,
  onUnauthorized?: () => void
): Promise<SpreadsheetMeta> {
  const data = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        index?: number;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
    accessToken,
    { onUnauthorized }
  );

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Untitled Spreadsheet',
    spreadsheetUrl: data.spreadsheetUrl,
    sheets: (data.sheets || []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || `Sheet${idx + 1}`,
      index: s.properties?.index ?? idx,
      rowCount: s.properties?.gridProperties?.rowCount,
      columnCount: s.properties?.gridProperties?.columnCount,
    })),
  };
}

function escapeSheetTitleForA1(sheetTitle: string): string {
  return `'${sheetTitle.replace(/'/g, "''")}'`;
}

export async function readSheetValues(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  cellRange = 'A1:Z50',
  onUnauthorized?: () => void
): Promise<string[][]> {
  const cleanRange = cellRange.trim() || 'A1:Z50';
  const fullRange = cleanRange.includes('!')
    ? cleanRange
    : `${escapeSheetTitleForA1(sheetTitle)}!${cleanRange}`;

  const data = await workspaceFetch<{ values?: unknown[][] }>(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(fullRange)}`,
    accessToken,
    { onUnauthorized }
  );

  return (data.values || []).map((row) =>
    Array.isArray(row) ? row.map((cell) => String(cell ?? '')) : []
  );
}

export async function appendSheetRow(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  rowValues: string[],
  onUnauthorized?: () => void
): Promise<void> {
  const targetRange = `${escapeSheetTitleForA1(sheetTitle)}!A1`;
  await workspaceFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(targetRange)}:append?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        values: [rowValues],
      }),
      onUnauthorized,
    }
  );
}

export async function updateSheetRange(
  accessToken: string,
  spreadsheetId: string,
  sheetTitle: string,
  cellA1: string,
  values: string[][],
  onUnauthorized?: () => void
): Promise<void> {
  const targetRange = cellA1.includes('!')
    ? cellA1
    : `${escapeSheetTitleForA1(sheetTitle)}!${cellA1}`;
  await workspaceFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId
    )}/values/${encodeURIComponent(targetRange)}?valueInputOption=USER_ENTERED`,
    accessToken,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ values }),
      onUnauthorized,
    }
  );
}

export async function createSpreadsheet(
  accessToken: string,
  title: string,
  initialSheetTitle = 'Data',
  onUnauthorized?: () => void
): Promise<SpreadsheetMeta> {
  const data = await workspaceFetch<{
    spreadsheetId: string;
    spreadsheetUrl?: string;
    properties?: { title?: string };
    sheets?: Array<{ properties?: { sheetId?: number; title?: string; index?: number } }>;
  }>('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      properties: { title: title.trim() },
      sheets: [{ properties: { title: initialSheetTitle.trim() || 'Data' } }],
    }),
    onUnauthorized,
  });

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || title.trim(),
    spreadsheetUrl: data.spreadsheetUrl,
    sheets: (data.sheets || []).map((s, idx) => ({
      sheetId: s.properties?.sheetId ?? idx,
      title: s.properties?.title || initialSheetTitle,
      index: s.properties?.index ?? idx,
    })),
  };
}

// ============================================================================
// GOOGLE SLIDES
// ============================================================================

export interface SlideSummary {
  objectId: string;
  index: number;
  texts: string[];
}

export interface PresentationDetail {
  presentationId: string;
  title: string;
  slides: SlideSummary[];
}

interface RawSlideElement {
  shape?: {
    text?: {
      textElements?: Array<{ textRun?: { content?: string } }>;
    };
  };
  table?: {
    tableRows?: Array<{
      tableCells?: Array<{
        text?: {
          textElements?: Array<{ textRun?: { content?: string } }>;
        };
      }>;
    }>;
  };
}

export async function listPresentations(
  accessToken: string,
  query?: string,
  onUnauthorized?: () => void
): Promise<DriveFileItem[]> {
  return listDriveFiles(
    accessToken,
    {
      mimeType: 'application/vnd.google-apps.presentation',
      query,
      pageSize: 25,
    },
    onUnauthorized
  );
}

export async function getPresentation(
  accessToken: string,
  presentationId: string,
  onUnauthorized?: () => void
): Promise<PresentationDetail> {
  const data = await workspaceFetch<{
    presentationId: string;
    title?: string;
    slides?: Array<{
      objectId: string;
      pageElements?: RawSlideElement[];
    }>;
  }>(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(presentationId)}`,
    accessToken,
    { onUnauthorized }
  );

  const slides: SlideSummary[] = (data.slides || []).map((slide, index) => {
    const texts: string[] = [];
    for (const el of slide.pageElements || []) {
      const shapeRuns = el.shape?.text?.textElements || [];
      const joined = shapeRuns
        .map((r) => r.textRun?.content || '')
        .join('')
        .trim();
      if (joined) texts.push(joined);

      if (el.table?.tableRows) {
        for (const row of el.table.tableRows) {
          const rowText = (row.tableCells || [])
            .map((cell) =>
              (cell.text?.textElements || [])
                .map((r) => r.textRun?.content || '')
                .join('')
                .trim()
            )
            .filter(Boolean)
            .join(' | ');
          if (rowText) texts.push(rowText);
        }
      }
    }
    return {
      objectId: slide.objectId,
      index: index + 1,
      texts,
    };
  });

  return {
    presentationId: data.presentationId,
    title: data.title || 'Untitled Presentation',
    slides,
  };
}

export async function createPresentation(
  accessToken: string,
  title: string,
  onUnauthorized?: () => void
): Promise<PresentationDetail> {
  const created = await workspaceFetch<{
    presentationId: string;
    title?: string;
  }>('https://slides.googleapis.com/v1/presentations', accessToken, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: title.trim() }),
    onUnauthorized,
  });

  return getPresentation(accessToken, created.presentationId, onUnauthorized);
}

export async function appendSlideToPresentation(
  accessToken: string,
  presentationId: string,
  slideTitle: string,
  slideBody: string,
  onUnauthorized?: () => void
): Promise<void> {
  const uid = Math.random().toString(36).slice(2, 10);
  const slideId = `m2m_slide_${uid}`;
  const titleId = `m2m_title_${uid}`;
  const bodyId = `m2m_body_${uid}`;

  const requests: Array<Record<string, unknown>> = [
    {
      createSlide: {
        objectId: slideId,
        slideLayoutReference: { predefinedLayout: 'TITLE_AND_BODY' },
        placeholderIdMappings: [
          {
            layoutPlaceholder: { type: 'TITLE', index: 0 },
            objectId: titleId,
          },
          {
            layoutPlaceholder: { type: 'BODY', index: 0 },
            objectId: bodyId,
          },
        ],
      },
    },
  ];

  if (slideTitle.trim()) {
    requests.push({
      insertText: {
        objectId: titleId,
        insertionIndex: 0,
        text: slideTitle.trim(),
      },
    });
  }
  if (slideBody.trim()) {
    requests.push({
      insertText: {
        objectId: bodyId,
        insertionIndex: 0,
        text: slideBody.trim(),
      },
    });
  }

  await workspaceFetch(
    `https://slides.googleapis.com/v1/presentations/${encodeURIComponent(
      presentationId
    )}:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests }),
      onUnauthorized,
    }
  );
}

// ============================================================================
// GOOGLE TASKS
// ============================================================================

export interface TaskListItem {
  id: string;
  title: string;
  updated?: string;
}

export interface TaskItem {
  id: string;
  title: string;
  notes?: string;
  status: 'needsAction' | 'completed';
  due?: string;
  updated?: string;
}

export async function listTaskLists(
  accessToken: string,
  onUnauthorized?: () => void
): Promise<TaskListItem[]> {
  const data = await workspaceFetch<{ items?: TaskListItem[] }>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists?maxResults=50',
    accessToken,
    { onUnauthorized }
  );
  return data.items || [];
}

export async function createTaskList(
  accessToken: string,
  title: string,
  onUnauthorized?: () => void
): Promise<TaskListItem> {
  return workspaceFetch<TaskListItem>(
    'https://tasks.googleapis.com/tasks/v1/users/@me/lists',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: title.trim() }),
      onUnauthorized,
    }
  );
}

export async function listTasks(
  accessToken: string,
  taskListId: string,
  onUnauthorized?: () => void
): Promise<TaskItem[]> {
  const data = await workspaceFetch<{ items?: TaskItem[] }>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks?showCompleted=true&showHidden=true&maxResults=100`,
    accessToken,
    { onUnauthorized }
  );
  return data.items || [];
}

export async function createTask(
  accessToken: string,
  taskListId: string,
  payload: { title: string; notes?: string; dueDate?: string },
  onUnauthorized?: () => void
): Promise<TaskItem> {
  const body: Record<string, string> = { title: payload.title.trim() };
  if (payload.notes?.trim()) body.notes = payload.notes.trim();
  if (payload.dueDate?.trim()) {
    body.due = `${payload.dueDate.trim()}T00:00:00.000Z`;
  }

  return workspaceFetch<TaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      onUnauthorized,
    }
  );
}

export async function updateTaskStatus(
  accessToken: string,
  taskListId: string,
  taskId: string,
  status: 'needsAction' | 'completed',
  onUnauthorized?: () => void
): Promise<TaskItem> {
  return workspaceFetch<TaskItem>(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
      onUnauthorized,
    }
  );
}

export async function deleteTask(
  accessToken: string,
  taskListId: string,
  taskId: string,
  onUnauthorized?: () => void
): Promise<void> {
  await workspaceFetch(
    `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(
      taskListId
    )}/tasks/${encodeURIComponent(taskId)}`,
    accessToken,
    {
      method: 'DELETE',
      onUnauthorized,
    }
  );
}

// ============================================================================
// GOOGLE CONTACTS (PEOPLE API)
// ============================================================================

export interface ContactRecord {
  resourceName: string;
  displayName: string;
  givenName?: string;
  familyName?: string;
  emails: string[];
  phones: string[];
  organization?: string;
  jobTitle?: string;
  address?: string;
  birthday?: string;
  photoUrl?: string;
}

interface RawPerson {
  resourceName: string;
  names?: Array<{ displayName?: string; givenName?: string; familyName?: string }>;
  emailAddresses?: Array<{ value?: string }>;
  phoneNumbers?: Array<{ value?: string }>;
  organizations?: Array<{ name?: string; title?: string }>;
  addresses?: Array<{ formattedValue?: string }>;
  birthdays?: Array<{ date?: { year?: number; month?: number; day?: number } }>;
  photos?: Array<{ url?: string }>;
}

function mapPersonToContact(person: RawPerson): ContactRecord {
  const primaryName = person.names?.[0];
  const emails = (person.emailAddresses || [])
    .map((e) => e.value || '')
    .filter(Boolean);
  const phones = (person.phoneNumbers || [])
    .map((p) => p.value || '')
    .filter(Boolean);
  const org = person.organizations?.[0];
  const bday = person.birthdays?.[0]?.date;
  const birthday =
    bday && bday.month && bday.day
      ? `${bday.year ? `${bday.year}-` : ''}${String(bday.month).padStart(2, '0')}-${String(
          bday.day
        ).padStart(2, '0')}`
      : undefined;

  return {
    resourceName: person.resourceName,
    displayName: primaryName?.displayName || emails[0] || phones[0] || 'Unnamed Contact',
    givenName: primaryName?.givenName,
    familyName: primaryName?.familyName,
    emails,
    phones,
    organization: org?.name,
    jobTitle: org?.title,
    address: person.addresses?.[0]?.formattedValue,
    birthday,
    photoUrl: person.photos?.[0]?.url,
  };
}

export async function listContacts(
  accessToken: string,
  query?: string,
  onUnauthorized?: () => void
): Promise<ContactRecord[]> {
  if (query?.trim()) {
    const params = new URLSearchParams({
      query: query.trim(),
      readMask: 'names,emailAddresses,phoneNumbers,organizations,addresses,birthdays,photos',
      pageSize: '30',
    });
    const data = await workspaceFetch<{ results?: Array<{ person: RawPerson }> }>(
      `https://people.googleapis.com/v1/people:searchContacts?${params.toString()}`,
      accessToken,
      { onUnauthorized }
    );
    return (data.results || []).map((r) => mapPersonToContact(r.person));
  }

  const params = new URLSearchParams({
    personFields: 'names,emailAddresses,phoneNumbers,organizations,addresses,birthdays,photos',
    pageSize: '60',
    sortOrder: 'LAST_MODIFIED_DESCENDING',
  });
  const data = await workspaceFetch<{ connections?: RawPerson[] }>(
    `https://people.googleapis.com/v1/people/me/connections?${params.toString()}`,
    accessToken,
    { onUnauthorized }
  );
  return (data.connections || []).map(mapPersonToContact);
}

export async function createContact(
  accessToken: string,
  input: {
    givenName: string;
    familyName?: string;
    email?: string;
    phone?: string;
    organization?: string;
    jobTitle?: string;
  },
  onUnauthorized?: () => void
): Promise<ContactRecord> {
  const payload: Record<string, unknown> = {
    names: [
      {
        givenName: input.givenName.trim(),
        ...(input.familyName?.trim() ? { familyName: input.familyName.trim() } : {}),
      },
    ],
  };

  if (input.email?.trim()) {
    payload.emailAddresses = [{ value: input.email.trim() }];
  }
  if (input.phone?.trim()) {
    payload.phoneNumbers = [{ value: input.phone.trim() }];
  }
  if (input.organization?.trim() || input.jobTitle?.trim()) {
    payload.organizations = [
      {
        ...(input.organization?.trim() ? { name: input.organization.trim() } : {}),
        ...(input.jobTitle?.trim() ? { title: input.jobTitle.trim() } : {}),
      },
    ];
  }

  const created = await workspaceFetch<RawPerson>(
    'https://people.googleapis.com/v1/people:createContact',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      onUnauthorized,
    }
  );
  return mapPersonToContact(created);
}

export async function deleteContact(
  accessToken: string,
  resourceName: string,
  onUnauthorized?: () => void
): Promise<void> {
  await workspaceFetch(
    `https://people.googleapis.com/v1/${resourceName}:deleteContact`,
    accessToken,
    {
      method: 'DELETE',
      onUnauthorized,
    }
  );
}

// ============================================================================
// GMAIL
// ============================================================================

export interface GmailLabel {
  id: string;
  name: string;
  type?: string;
}

export interface GmailMessageDetail {
  id: string;
  threadId: string;
  labelIds: string[];
  snippet: string;
  subject: string;
  from: string;
  to: string;
  date: string;
  isUnread: boolean;
  plainBody: string;
  htmlBody: string;
}

interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
}

function decodeBase64Url(input: string): string {
  try {
    const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(normalized);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

function toBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function encodeBase64UrlUtf8(input: string): string {
  return toBase64Utf8(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function extractGmailBodies(part?: GmailPart): { plainBody: string; htmlBody: string } {
  let plainBody = '';
  let htmlBody = '';

  const walk = (node?: GmailPart) => {
    if (!node) return;
    if (node.mimeType === 'text/plain' && node.body?.data && !plainBody) {
      plainBody = decodeBase64Url(node.body.data);
    } else if (node.mimeType === 'text/html' && node.body?.data && !htmlBody) {
      htmlBody = decodeBase64Url(node.body.data);
    }
    if (Array.isArray(node.parts)) {
      for (const child of node.parts) {
        walk(child);
      }
    }
  };

  walk(part);

  if (!plainBody && htmlBody && typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(htmlBody, 'text/html');
    plainBody = doc.body?.textContent?.trim() || '';
  }

  return { plainBody, htmlBody };
}

export async function listGmailLabels(
  accessToken: string,
  onUnauthorized?: () => void
): Promise<GmailLabel[]> {
  const data = await workspaceFetch<{ labels?: GmailLabel[] }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/labels',
    accessToken,
    { onUnauthorized }
  );
  return data.labels || [];
}

const gmailMessageCache = new Map<string, GmailMessageDetail>();
let gmailQuotaCooldownUntil = 0;

function getGmailCacheKey(accessToken: string, messageId: string): string {
  return `${accessToken.slice(-16)}:${messageId}`;
}

export async function getGmailMessage(
  accessToken: string,
  messageId: string,
  onUnauthorized?: () => void
): Promise<GmailMessageDetail> {
  const cacheKey = getGmailCacheKey(accessToken, messageId);
  const cached = gmailMessageCache.get(cacheKey);
  if (cached) return cached;

  const msg = await workspaceFetch<{
    id: string;
    threadId: string;
    labelIds?: string[];
    snippet?: string;
    payload?: GmailPart & { headers?: Array<{ name?: string; value?: string }> };
  }>(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
      messageId
    )}?format=full`,
    accessToken,
    { onUnauthorized }
  );

  const headers = msg.payload?.headers || [];
  const getHeader = (name: string) =>
    headers.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value || '';

  const { plainBody, htmlBody } = extractGmailBodies(msg.payload);
  const labelIds = msg.labelIds || [];

  const detail: GmailMessageDetail = {
    id: msg.id,
    threadId: msg.threadId,
    labelIds,
    snippet: msg.snippet || '',
    subject: getHeader('Subject') || '(No subject)',
    from: getHeader('From') || 'Unknown sender',
    to: getHeader('To') || '',
    date: getHeader('Date') || '',
    isUnread: labelIds.includes('UNREAD'),
    plainBody: plainBody || msg.snippet || '',
    htmlBody,
  };

  if (gmailMessageCache.size > 150) {
    const firstKey = gmailMessageCache.keys().next().value;
    if (firstKey) gmailMessageCache.delete(firstKey);
  }
  gmailMessageCache.set(cacheKey, detail);
  return detail;
}

export async function listGmailMessages(
  accessToken: string,
  opts: { query?: string; labelId?: string; maxResults?: number } = {},
  onUnauthorized?: () => void
): Promise<GmailMessageDetail[]> {
  const now = Date.now();
  if (now < gmailQuotaCooldownUntil) {
    const waitSec = Math.max(1, Math.ceil((gmailQuotaCooldownUntil - now) / 1000));
    throw new WorkspaceApiError(
      429,
      `Gmail API quota cooldown active. Please wait ${waitSec}s and click Refresh.`
    );
  }

  const limitCount = Math.max(1, Math.min(20, opts.maxResults || 10));
  const params = new URLSearchParams({
    maxResults: String(limitCount),
  });
  if (opts.query?.trim()) params.set('q', opts.query.trim());
  if (opts.labelId && opts.labelId !== 'ALL') params.set('labelIds', opts.labelId);

  try {
    const listData = await workspaceFetch<{ messages?: Array<{ id: string }> }>(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages?${params.toString()}`,
      accessToken,
      { onUnauthorized }
    );

    const uniqueIds = Array.from(
      new Set((listData.messages || []).map((m) => m.id).filter(Boolean))
    ).slice(0, limitCount);
    if (uniqueIds.length === 0) return [];

    // Fetch in small batches of 3 to avoid per-minute Gmail Total Query Cost bursts
    const details: GmailMessageDetail[] = [];
    for (let i = 0; i < uniqueIds.length; i += 3) {
      const chunk = uniqueIds.slice(i, i + 3);
      const chunkDetails = await Promise.all(
        chunk.map((id) => getGmailMessage(accessToken, id, onUnauthorized))
      );
      details.push(...chunkDetails);
    }
    return details;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      (err instanceof WorkspaceApiError && err.status === 429) ||
      /quota exceeded|total query cost|rate limit/i.test(msg)
    ) {
      gmailQuotaCooldownUntil = Date.now() + 30_000;
      throw new WorkspaceApiError(
        429,
        'Gmail API minute quota reached. Paused auto-requests for 30 seconds — click Refresh shortly.'
      );
    }
    throw err;
  }
}

export async function sendGmailMessage(
  accessToken: string,
  input: { to: string; subject: string; body: string },
  onUnauthorized?: () => void
): Promise<{ id: string }> {
  const cleanTo = input.to.replace(/[\r\n]+/g, ' ').trim();
  const cleanSubject = input.subject.replace(/[\r\n]+/g, ' ').trim();
  const encodedSubject = `=?UTF-8?B?${toBase64Utf8(cleanSubject)}?=`;

  const rawMime = [
    `To: ${cleanTo}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    input.body,
  ].join('\r\n');

  return workspaceFetch<{ id: string }>(
    'https://gmail.googleapis.com/gmail/v1/users/me/messages/send',
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raw: encodeBase64UrlUtf8(rawMime) }),
      onUnauthorized,
    }
  );
}

export async function toggleGmailUnread(
  accessToken: string,
  messageId: string,
  markUnread: boolean,
  onUnauthorized?: () => void
): Promise<void> {
  await workspaceFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
      messageId
    )}/modify`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(
        markUnread ? { addLabelIds: ['UNREAD'] } : { removeLabelIds: ['UNREAD'] }
      ),
      onUnauthorized,
    }
  );
  gmailMessageCache.delete(getGmailCacheKey(accessToken, messageId));
}

export async function trashGmailMessage(
  accessToken: string,
  messageId: string,
  onUnauthorized?: () => void
): Promise<void> {
  await workspaceFetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(
      messageId
    )}/trash`,
    accessToken,
    {
      method: 'POST',
      onUnauthorized,
    }
  );
  gmailMessageCache.delete(getGmailCacheKey(accessToken, messageId));
}
