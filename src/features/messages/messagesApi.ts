import { infiniteQueryOptions } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { api } from '@/api/client';
import type { ApiResponse } from '@/types/api';

import type {
  InboxConversation,
  InboxMessage,
  InboxMessagesPage,
  InboxMeta,
  InboxPage,
  QuickReply,
  WaTemplate,
} from './model';

export const INBOX_KEY = ['inbox'] as const;

async function get<T>(path: string, params?: Record<string, unknown>) {
  const { data } = await api.get<ApiResponse<T>>(path, { params });
  return data.data;
}

export type InboxListParams = {
  view: 'inbox' | 'archived';
  channel?: string;
  account?: string;
  assignee?: string;
  q?: string;
  filter?: 'unread' | 'open' | 'unlinked';
};

export const inboxListQuery = (params: InboxListParams) =>
  infiniteQueryOptions({
    queryKey: ['inbox', 'conversations', params],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      get<InboxPage>('/inbox/conversations', {
        view: params.view,
        channel: params.channel || undefined,
        account: params.account || undefined,
        assignee: params.assignee || undefined,
        q: params.q || undefined,
        filter: params.filter || undefined,
        cursor: pageParam ?? undefined,
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

export const messagesApi = {
  meta: () => get<InboxMeta>('/inbox/meta'),
  /** False when this server does not mount the inbox (module off or an older backend). */
  available: async () => {
    try {
      await get<InboxMeta>('/inbox/meta');
      return true;
    } catch (e) {
      const status = (e as { response?: { status?: number } })?.response?.status;
      if (status === 404) return false;
      return true;
    }
  },
  unreadCount: async () => {
    try {
      const count = await get<{ chats?: number }>('/inbox/unread-count', { channel: 'whatsapp' });
      return Number(count?.chats ?? 0);
    } catch {
      // Older servers have no count endpoint: walk the pages instead.
      let chats = 0;
      let cursor: string | null = null;
      for (let page = 0; page < 20; page += 1) {
        const res: InboxPage = await get<InboxPage>('/inbox/conversations', {
          view: 'inbox',
          channel: 'whatsapp',
          cursor: cursor ?? undefined,
        });
        chats += (res.items ?? []).filter((c) => (c.unreadCount ?? 0) > 0).length;
        if (!res.nextCursor) break;
        cursor = res.nextCursor;
      }
      return chats;
    }
  },
  conversation: (id: string) => get<InboxConversation>(`/inbox/conversations/${encodeURIComponent(id)}`),
  messages: (id: string, before?: string | null, starred = false) =>
    get<InboxMessagesPage>(`/inbox/conversations/${encodeURIComponent(id)}/messages`, {
      before: before || undefined,
      starred: starred ? 1 : undefined,
    }),
  quickReplies: async () => (await get<{ items: QuickReply[] }>('/inbox/quick-replies')).items ?? [],
  templates: async () => (await get<{ items: WaTemplate[] }>('/inbox/templates')).items ?? [],
  search: (q: string) =>
    get<{ leads: { id: number; name?: string | null; phone?: string | null }[] }>('/inbox/search', { q }),
  send: async (id: string, text: string, replyTo?: string | null) => {
    const { data } = await api.post<ApiResponse<InboxMessage>>(
      `/inbox/conversations/${encodeURIComponent(id)}/messages`,
      { text, ...(replyTo ? { replyTo } : {}) }
    );
    return data.data;
  },
  sendMedia: async (
    id: string,
    file: { uri: string; name: string; mimeType: string },
    caption: string,
    replyTo?: string | null
  ) => {
    const form = new FormData();
    if (Platform.OS === 'web') {
      const blob = await (await fetch(file.uri)).blob();
      form.append('file', blob, file.name);
    } else {
      form.append('file', { uri: file.uri, name: file.name, type: file.mimeType } as unknown as Blob);
    }
    if (caption) form.append('caption', caption);
    if (replyTo) form.append('replyTo', replyTo);
    const { data } = await api.post<ApiResponse<InboxMessage>>(
      `/inbox/conversations/${encodeURIComponent(id)}/media`,
      form,
      { headers: { 'Content-Type': 'multipart/form-data' }, timeout: 120_000 }
    );
    return data.data;
  },
  sendTemplate: async (id: string, templateId: string, variables: Record<string, string>) => {
    const { data } = await api.post<ApiResponse<unknown>>(
      `/inbox/conversations/${encodeURIComponent(id)}/template`,
      { templateId, variables }
    );
    return data.data;
  },
  startChat: async (body: {
    accountId: string;
    templateId: string;
    phone: string;
    name?: string;
    variables?: Record<string, string>;
  }) => {
    const { data } = await api.post<ApiResponse<{ conversation: InboxConversation }>>('/inbox/chats', body);
    return data.data;
  },
  action: async (path: string, body?: unknown, method: 'POST' | 'DELETE' = 'POST') => {
    const { data } =
      method === 'DELETE'
        ? await api.delete<ApiResponse<unknown>>(path)
        : await api.post<ApiResponse<unknown>>(path, body ?? {});
    return data.data;
  },
};
