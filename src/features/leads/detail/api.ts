import { api } from '@/api/client';
import type { ApiResponse, AuthUser } from '@/types/api';

type WriteOptions = { accountId?: string };

export type FollowUpKind = 'CALL' | 'SMS' | 'MEETING' | 'PROJECT_VISIT' | 'OFFICE_VISIT';
export type FollowUpDisplayStatus =
  | 'IN_SCHEDULE'
  | 'DUE_NOW'
  | 'MISSED'
  | 'ONGOING'
  | 'COMPLETED'
  | 'CANCELLED'
  | 'UNAVAILABLE';
export type FollowUpOutcome =
  | 'REACHED'
  | 'NO_ANSWER'
  | 'BUSY'
  | 'SWITCHED_OFF'
  | 'WRONG_NUMBER'
  | 'CALL_BACK_LATER'
  | 'NOT_INTERESTED'
  | 'SENT'
  | 'LEAD_DIDNT_SHOW';

export type FollowUpRow = {
  id: number;
  leadId: number;
  type: string | null;
  kind: FollowUpKind;
  status: string;
  displayStatus: FollowUpDisplayStatus;
  dueAt: string;
  dueIsDateOnly: boolean;
  reminderMinutes: number | null;
  purpose: string | null;
  projectName: string | null;
  note: string | null;
  doneAt: string | null;
  doneByName: string | null;
  outcome?: FollowUpOutcome | null;
  assignedUserName: string | null;
  createdByName: string | null;
  createdAt: string;
  rescheduleCount?: number;
  rescheduleHistory?: Array<{
    fromDueAt: string;
    fromDateOnly: boolean;
    toDueAt: string;
    toDateOnly: boolean;
    wasOverdue: boolean;
    at: string;
  }> | null;
  createdById?: string | null;
  cancelReason?: string | null;
  cancelledAt?: string | null;
  cancelledByName?: string | null;
};

export type FollowUpsPayload = {
  followUps: FollowUpRow[];
  counts: Record<FollowUpKind, number>;
};

export type LeadLabel = {
  id: number;
  name: string;
  color?: string | null;
  leadCount?: number;
  category?: string;
};

export type CrmUserOption = {
  id: string;
  name: string;
  photo?: string | null;
  designation?: string | null;
  designationKey?: string | null;
  activeWorkload?: number | null;
  maxActiveLeads?: number | null;
  remainingCapacity?: number | null;
};

export type ProjectOption = {
  id: string;
  code?: string | null;
  name: string;
  type?: string | null;
  status?: string | null;
  address?: string | null;
  logo?: string | null;
  available?: number | null;
  availableLabel?: string | null;
  deleted?: boolean;
};

export type LeadEmailRow = {
  id: number;
  subject?: string | null;
  body?: string | null;
  toEmail?: string | null;
  cc?: string | null;
  status?: string | null;
  scheduledAt?: string | null;
  createdAt?: string | null;
  error?: string | null;
  createdByName?: string | null;
};

export type ChatAttachment = {
  kind?: string | null;
  name?: string | null;
  mime?: string | null;
  url?: string | null;
  caption?: string | null;
  bytes?: number | null;
};

export type LeadChatRow = {
  id: number;
  uid: string;
  channel: 'WHATSAPP' | 'MESSENGER' | 'SMS';
  direction: 'IN' | 'OUT';
  body: string;
  status: string;
  error: string | null;
  createdByName: string | null;
  createdAt: string;
  conversationId?: string | null;
  attachments?: ChatAttachment[] | null;
  type?: string;
  replyTo?: { uid: string; id: number; direction: 'IN' | 'OUT'; body: string; senderName: string | null } | null;
  reactions?: Array<{ by: string; emoji: string }>;
  starred?: boolean;
};

export type WhatsAppSession = {
  windowOpen: boolean;
  expiresAt: string | null;
  conversations?: Array<{
    id: string;
    accountId: string;
    accountName: string | null;
    unreadCount?: number;
    aiActive?: boolean;
  }>;
  sender?: {
    accountId: string;
    accountName: string;
    displayPhone: string | null;
    canSend: boolean;
    reason: string | null;
  } | null;
  number?: {
    value: string | null;
    hasNumber: boolean;
    unavailable: boolean;
    reason: string | null;
  } | null;
  metaHealth?: { level?: string; reason?: string | null } | null;
};

export type LeadExtras = {
  coManagers?: Array<{ userId: string; userName?: string | null }>;
  buyerPersona?: Record<string, unknown> | null;
  question?: string | null;
};

export type MetaStatus = {
  isFacebookLead: boolean;
  configured: boolean;
  events: Array<{ id: number | string; eventName: string; status: string; createdAt: string; error?: string | null }>;
  pending: string[];
};

export type TmTask = {
  id: string;
  code?: string;
  title: string;
  status: { id: string; name: string; color?: string | null; category?: string | null };
  dueAt?: string | null;
  assignee?: { id: string; name: string } | null;
  parent?: { id: string } | null;
};

export type TmMeta = {
  statuses: Array<{ id: string; name: string; color?: string | null; category?: string | null }>;
  types: Array<{ id: string; name: string }>;
  me?: { id: string; name: string };
};

function unwrapList<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (value && typeof value === 'object') {
    const v = value as { data?: unknown; rows?: unknown };
    if (Array.isArray(v.data)) return v.data as T[];
    if (Array.isArray(v.rows)) return v.rows as T[];
  }
  return [];
}

async function get<T>(url: string, params?: Record<string, unknown>, options: WriteOptions = {}) {
  const { data } = await api.get<ApiResponse<T>>(url, { params, accountId: options.accountId });
  return data.data;
}

export const leadDetailApi = {
  extras: (leadId: number) => get<LeadExtras>(`/crm/lead-ops/leads/${leadId}/extras`),
  followUps: async (leadId: number) => {
    const data = await get<FollowUpsPayload>(`/crm/lead-ops/leads/${leadId}/follow-ups`);
    return {
      followUps: data?.followUps ?? [],
      counts: data?.counts ?? { CALL: 0, SMS: 0, MEETING: 0, PROJECT_VISIT: 0, OFFICE_VISIT: 0 },
    };
  },
  followUpAction: async (id: number, body: Record<string, unknown>, options: WriteOptions = {}) => {
    const { data } = await api.patch<ApiResponse<FollowUpRow>>(`/crm/lead-ops/follow-ups/${id}`, body, {
      accountId: options.accountId,
    });
    return data.data;
  },
  deleteFollowUp: async (id: number, reason: string | null, options: WriteOptions = {}) => {
    const { data } = await api.delete<ApiResponse<unknown>>(`/crm/lead-ops/follow-ups/${id}`, {
      data: reason ? { reason } : undefined,
      accountId: options.accountId,
    });
    return data.data;
  },
  purposes: async () => unwrapList<{ key: string; label: string }>(await get('/crm/lead-ops/follow-up-purposes')),
  applyStage: async (leadId: number, body: Record<string, unknown>, options: WriteOptions = {}) => {
    const { data } = await api.post<ApiResponse<unknown>>(`/crm/lead-ops/leads/${leadId}/stage`, body, {
      accountId: options.accountId,
    });
    return data.data;
  },
  markConverted: async (leadId: number, body: Record<string, unknown>, options: WriteOptions = {}) => {
    const { data } = await api.post<ApiResponse<unknown>>(
      `/crm/lead-ops/leads/${leadId}/mark-converted`,
      body,
      { accountId: options.accountId }
    );
    return data.data;
  },
  saveDetails: async (leadId: number, body: Record<string, unknown>, options: WriteOptions = {}) => {
    const { data } = await api.put<ApiResponse<unknown>>(`/crm/lead-ops/leads/${leadId}/details`, body, {
      accountId: options.accountId,
    });
    return data.data;
  },
  updateNote: async (
    leadId: number,
    noteId: number,
    body: Record<string, unknown>,
    options: WriteOptions = {}
  ) => {
    const { data } = await api.put<ApiResponse<unknown>>(`/crm/leads/${leadId}/notes/${noteId}`, body, {
      accountId: options.accountId,
    });
    return data.data;
  },
  deleteNote: async (leadId: number, noteId: number, reason: string | null, options: WriteOptions = {}) => {
    const { data } = await api.delete<ApiResponse<unknown>>(`/crm/leads/${leadId}/notes/${noteId}`, {
      data: reason ? { reason } : undefined,
      accountId: options.accountId,
    });
    return data.data;
  },
  uploadLeadFile: async (
    leadId: number,
    file: { uri: string; name: string; mimeType: string },
    options: WriteOptions = {}
  ) => {
    const form = new FormData();
    form.append('files', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
    form.append('title', file.name);
    form.append('folder', 'crm/documents');
    const { data } = await api.post<ApiResponse<Array<{ url: string; name?: string }> | { url: string; name?: string }>>(
      `/crm/leads/${leadId}/files`,
      form,
      { accountId: options.accountId, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120_000 }
    );
    const uploaded = data.data;
    const first = Array.isArray(uploaded) ? uploaded[0] : uploaded;
    if (!first?.url) throw new Error('Upload failed — no media URL returned');
    return { url: first.url, name: file.name || first.name || 'Attachment' };
  },
  addDocument: async (leadId: number, body: { name: string; url: string }, options: WriteOptions = {}) => {
    const { data } = await api.post<ApiResponse<unknown>>(`/crm/leads/${leadId}/documents`, body, {
      accountId: options.accountId,
    });
    return data.data;
  },
  deleteDocument: async (leadId: number, docId: number, options: WriteOptions = {}) => {
    await api.delete(`/crm/leads/${leadId}/documents/${docId}`, { accountId: options.accountId });
  },
  projectOptions: async () => unwrapList<ProjectOption>(await get('/crm/leads/project-options')),
  addProjects: async (leadId: number, projectIds: string[], options: WriteOptions = {}) => {
    const { data } = await api.post<ApiResponse<unknown>>(
      `/crm/leads/${leadId}/interested-projects`,
      { projectIds },
      { accountId: options.accountId }
    );
    return data.data;
  },
  removeProject: async (leadId: number, projectId: string, options: WriteOptions = {}) => {
    await api.delete(`/crm/leads/${leadId}/interested-projects/${encodeURIComponent(projectId)}`, {
      accountId: options.accountId,
    });
  },
  users: async (search?: string) =>
    unwrapList<CrmUserOption>(await get('/crm/users', { search: search || undefined })),
  managerOptions: () =>
    get<{ canViewAll: boolean; selfId: string; userIds: string[] | null }>('/crm/leads/manager-options'),
  access: () => get<{ canViewAll?: boolean }>('/crm/lead-assignment/access'),
  lostReasons: async () =>
    unwrapList<{ id: number; name: string }>(await get('/crm/lost-reasons', { select: true })),
  eligibleAssignees: async () => unwrapList<CrmUserOption>(await get('/crm/leads/eligible-assignees')),
  addCoManager: async (leadId: number, userId: string, expectedVersion?: number | null, options: WriteOptions = {}) => {
    await api.post(
      `/crm/lead-ops/leads/${leadId}/co-managers`,
      { userId, ...(expectedVersion != null ? { expectedVersion } : {}) },
      { accountId: options.accountId }
    );
  },
  removeCoManager: async (leadId: number, userId: string, expectedVersion?: number | null, options: WriteOptions = {}) => {
    await api.delete(`/crm/lead-ops/leads/${leadId}/co-managers/${encodeURIComponent(userId)}`, {
      params: expectedVersion != null ? { expectedVersion } : undefined,
      accountId: options.accountId,
    });
  },
  assign: async (
    leadId: number,
    body: { assignedTo: string | null; note?: string | null; overrideReason?: string | null },
    options: WriteOptions = {}
  ) => {
    const { data } = await api.post<ApiResponse<unknown>>(`/crm/leads/${leadId}/assign`, body, {
      accountId: options.accountId,
    });
    return data;
  },
  labels: async (kind: 'groups' | 'tags', category?: string) =>
    unwrapList<LeadLabel>(await get(`/crm/lead-ops/labels/${kind}`, category ? { category } : undefined)),
  createLabel: async (
    kind: 'groups' | 'tags',
    body: { name: string; color?: string; category?: string },
    options: WriteOptions = {}
  ) => {
    const { data } = await api.post<ApiResponse<LeadLabel>>(`/crm/lead-ops/labels/${kind}`, body, {
      accountId: options.accountId,
    });
    return data.data;
  },
  applyLabels: async (
    kind: 'groups' | 'tags',
    body: { leadIds: number[]; ids: number[]; mode: 'add' | 'remove' },
    options: WriteOptions = {}
  ) => {
    await api.post(`/crm/lead-ops/labels/${kind}/apply`, body, { accountId: options.accountId });
  },
  meta: (leadId: number) => get<MetaStatus>(`/crm/lead-ops/leads/${leadId}/meta`),
  triggerMeta: async (leadId: number, eventName: string, options: WriteOptions = {}) => {
    await api.post(`/crm/lead-ops/leads/${leadId}/meta`, { eventName }, { accountId: options.accountId });
  },
  crmTasks: async (leadId: number) =>
    unwrapList<{
      id: number;
      title: string;
      status: string;
      dueDate?: string | null;
      assignedToName?: string | null;
      assignees?: Array<{ userId?: string; userName?: string | null; name?: string | null }>;
    }>(await get('/crm/tasks', { leadId, per_page: 100 })),
  createCrmTask: async (
    body: { leadId: number; title: string; dueDate?: string | null; assignedTo?: string | null },
    options: WriteOptions = {}
  ) => {
    await api.post('/crm/tasks', body, { accountId: options.accountId });
  },
  updateCrmTask: async (id: number, body: Record<string, unknown>, options: WriteOptions = {}) => {
    await api.put(`/crm/tasks/${id}`, body, { accountId: options.accountId });
  },
  tmMeta: () => get<TmMeta>('/task-manager/meta'),
  tmTasks: async (leadId: number) => {
    const data = await get<{ rows?: TmTask[] } | TmTask[]>('/task-manager/tasks', {
      linkedType: 'lead',
      linkedId: String(leadId),
      limit: 50,
      page: 1,
    });
    return unwrapList<TmTask>(data);
  },
  tmUpdateTask: async (id: string, body: Record<string, unknown>, options: WriteOptions = {}) => {
    await api.patch(`/task-manager/tasks/${id}`, body, { accountId: options.accountId });
  },
  tmCreateTask: async (body: Record<string, unknown>, options: WriteOptions = {}) => {
    await api.post('/task-manager/tasks', body, { accountId: options.accountId });
  },
  emails: async (leadId: number) => unwrapList<LeadEmailRow>(await get(`/crm/lead-ops/leads/${leadId}/emails`)),
  createEmail: async (leadId: number, body: Record<string, unknown>, idempotencyKey: string, options: WriteOptions = {}) => {
    const { data } = await api.post<ApiResponse<LeadEmailRow>>(`/crm/lead-ops/leads/${leadId}/emails`, body, {
      accountId: options.accountId,
      headers: { 'Idempotency-Key': idempotencyKey },
    });
    return data.data;
  },
  updateEmail: async (id: number, body: Record<string, unknown>, options: WriteOptions = {}) => {
    await api.patch(`/crm/lead-ops/emails/${id}`, body, { accountId: options.accountId });
  },
  messages: async (leadId: number, channel: string, extra: Record<string, unknown> = {}) =>
    unwrapList<LeadChatRow>(
      await get(`/crm/lead-ops/leads/${leadId}/messages`, { channel, limit: 50, ...extra })
    ),
  whatsappSession: (leadId: number) =>
    get<WhatsAppSession>(`/crm/lead-ops/leads/${leadId}/messages/whatsapp-session`),
  sendMessage: async (
    leadId: number,
    body: Record<string, unknown>,
    idempotencyKey: string,
    options: WriteOptions = {}
  ) => {
    const { data } = await api.post<ApiResponse<LeadChatRow>>(
      `/crm/lead-ops/leads/${leadId}/messages`,
      body,
      { accountId: options.accountId, headers: { 'Idempotency-Key': idempotencyKey } }
    );
    return data.data;
  },
  sendWhatsAppMedia: async (
    leadId: number,
    file: { uri: string; name: string; mimeType: string },
    caption: string,
    options: WriteOptions = {}
  ) => {
    const form = new FormData();
    form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
    if (caption) form.append('caption', caption);
    const { data } = await api.post<ApiResponse<LeadChatRow>>(
      `/crm/lead-ops/leads/${leadId}/messages/whatsapp-media`,
      form,
      { accountId: options.accountId, headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120_000 }
    );
    return data.data;
  },
  markWhatsAppRead: async (leadId: number) => {
    await api.post(`/crm/lead-ops/leads/${leadId}/messages/whatsapp-read`);
  },
  convertToContact: async (leadId: number, options: WriteOptions = {}) => {
    const { data } = await api.post<ApiResponse<{ leadId: number; contactId: number }>>(
      `/crm/lead-ops/leads/${leadId}/convert-to-contact`,
      {},
      { accountId: options.accountId }
    );
    return data.data;
  },
  deleteLead: async (leadId: number, options: WriteOptions = {}) => {
    await api.delete(`/crm/leads/${leadId}`, { accountId: options.accountId });
  },
};

export function newKey() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

export type CrmPerms = {
  update: boolean;
  create: boolean;
  delete: boolean;
  review: boolean;
};

/** CRM module flags. Missing ACL on the mobile user → allow; the server still enforces. */
export function crmPermissions(user: AuthUser | null | undefined): CrmPerms {
  const all = { update: true, create: true, delete: true, review: true };
  if (!user) return all;
  if (String(user.role ?? '').toUpperCase() === 'SUPER_ADMIN') return all;
  if (user.designation?.key === 'administration') return all;
  const permissions = user.designation?.permissions as
    | Array<{ module?: string; actions?: unknown }>
    | { modules?: Array<{ module?: string; actions?: unknown }>; fullAccess?: boolean }
    | null
    | undefined;
  if (permissions == null) return all;
  if (!Array.isArray(permissions) && (permissions as { fullAccess?: boolean }).fullAccess) return all;
  const rows = Array.isArray(permissions)
    ? permissions
    : Array.isArray(permissions.modules)
      ? permissions.modules
      : null;
  if (!rows || rows.length === 0) return all;
  const row = rows.find((p) => String(p?.module ?? '').toLowerCase() === 'crm');
  if (!row) return { update: false, create: false, delete: false, review: false };
  const actions = Array.isArray(row.actions) ? row.actions.map((a) => String(a).toLowerCase()) : [];
  const update = actions.includes('update');
  return {
    update,
    create: actions.includes('create'),
    delete: actions.includes('delete'),
    review: actions.includes('review') || update,
  };
}

export function isSalesAgent(user: { designation?: string | null; designationKey?: string | null }) {
  const key = String(user.designationKey ?? '').trim().toLowerCase();
  if (key === 'sales_agent') return true;
  const name = String(user.designation ?? '').trim().toLowerCase();
  return name.includes('sales agent') || name.includes('সেলস এজেন্ট');
}
