import Ionicons from '@expo/vector-icons/Ionicons';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { getErrorMessage } from '@/api/client';
import { AppRefreshControl } from '@/components/ui/AppRefreshControl';
import { HeaderIconButton, ScreenHeader } from '@/components/ui/ScreenHeader';
import { EmptyState, QueryPlaceholder } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { Avatar, Btn, Field, MenuRow, Sheet } from '@/features/leads/detail/ui';
import { useLeadUi } from '@/features/leads/detail/theme';

import { inboxListQuery, messagesApi } from './messagesApi';
import {
  QUICK_FILTERS,
  applyQuickFilter,
  canViewInbox,
  channelLabel,
  chatModuleOn,
  conversationName,
  fillTemplate,
  listTime,
  templateVars,
  type InboxConversation,
  type QuickFilter,
} from './model';

function Chip({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  const ui = useLeadUi();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={{
        height: 32,
        paddingHorizontal: 12,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: active ? ui.purple : ui.border,
        backgroundColor: active ? ui.purpleSoft : ui.card,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text style={{ color: active ? ui.purpleDeep : ui.muted, fontSize: 13, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

function NewChatSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ui = useLeadUi();
  const router = useRouter();
  const qc = useQueryClient();
  const meta = useQuery({ queryKey: ['inbox', 'meta'], queryFn: messagesApi.meta, enabled: open });
  const templates = useQuery({ queryKey: ['inbox', 'templates'], queryFn: messagesApi.templates, enabled: open });
  const accounts = (meta.data?.accounts ?? []).filter((a) => a.channel === 'whatsapp' && a.canSend !== false);
  const [accountId, setAccountId] = useState('');
  const [templateId, setTemplateId] = useState('');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [vars, setVars] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const pickedAccount = accountId || accounts[0]?.id || '';
  const template = (templates.data ?? []).find((t) => t.id === templateId) ?? null;
  const needed = template ? templateVars(template.body) : [];
  const ready =
    !!pickedAccount && !!template && phone.trim().length >= 7 && needed.every((k) => (vars[k] ?? '').trim());

  async function start() {
    if (!ready || busy || !template) return;
    setBusy(true);
    setError('');
    try {
      const res = await messagesApi.startChat({
        accountId: pickedAccount,
        templateId: template.id,
        phone: phone.trim(),
        name: name.trim() || undefined,
        variables: vars,
      });
      await qc.invalidateQueries({ queryKey: ['inbox'] });
      onClose();
      router.push(`/messages/${res.conversation.id}`);
    } catch (e) {
      setError(getErrorMessage(e, 'Could not start this chat'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      title="New WhatsApp chat"
      onClose={onClose}
      tall
      footer={<Btn label="Start chat" onPress={() => void start()} loading={busy} disabled={!ready} />}
    >
      <View style={{ gap: 12 }}>
        {accounts.length > 1 ? (
          <View style={{ gap: 6 }}>
            <Text style={{ color: ui.muted, fontSize: 12, fontWeight: '600' }}>From number</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {accounts.map((a) => (
                <Chip
                  key={a.id}
                  label={a.name || a.displayPhone || 'WhatsApp'}
                  active={pickedAccount === a.id}
                  onPress={() => setAccountId(a.id)}
                />
              ))}
            </View>
          </View>
        ) : null}
        {accounts.length === 0 && !meta.isLoading ? (
          <Text style={{ color: ui.muted }}>
            No WhatsApp number can send from the app right now.
          </Text>
        ) : null}
        <Field label="Name" value={name} onChangeText={setName} placeholder="Customer name" />
        <Field
          label="WhatsApp number"
          value={phone}
          onChangeText={setPhone}
          placeholder="+8801…"
          keyboardType="phone-pad"
        />
        <Text style={{ color: ui.muted, fontSize: 12, fontWeight: '600' }}>Approved template</Text>
        {templates.isLoading ? <ActivityIndicator color={ui.purple} /> : null}
        {!templates.isLoading && (templates.data ?? []).length === 0 ? (
          <Text style={{ color: ui.muted }}>
            A new WhatsApp chat starts with an approved template. None are approved yet.
          </Text>
        ) : null}
        {(templates.data ?? []).map((t) => (
          <Pressable
            key={t.id}
            onPress={() => {
              setTemplateId(t.id);
              setVars({});
            }}
            style={{
              borderWidth: 1,
              borderColor: templateId === t.id ? ui.purple : ui.border,
              backgroundColor: templateId === t.id ? ui.purpleSoft : ui.card,
              borderRadius: 12,
              padding: 10,
              gap: 4,
            }}
          >
            <Text style={{ color: ui.ink, fontWeight: '600' }}>{t.name}</Text>
            <Text style={{ color: ui.muted, fontSize: 12 }} numberOfLines={3}>
              {t.body}
            </Text>
          </Pressable>
        ))}
        {needed.map((k) => (
          <Field
            key={k}
            label={`Variable ${k}`}
            value={vars[k] ?? ''}
            onChangeText={(v) => setVars((cur) => ({ ...cur, [k]: v }))}
          />
        ))}
        {template ? <Text style={{ color: ui.muted, fontSize: 12 }}>{fillTemplate(template.body, vars)}</Text> : null}
        {error ? <Text style={{ color: ui.danger }}>{error}</Text> : null}
      </View>
    </Sheet>
  );
}

export function MessagesListScreen() {
  const ui = useLeadUi();
  const router = useRouter();
  const [view, setView] = useState<'inbox' | 'archived'>('inbox');
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [quick, setQuick] = useState<QuickFilter>('all');
  const [assignee, setAssignee] = useState('');
  const [channel, setChannel] = useState('whatsapp');
  const [account, setAccount] = useState('');
  const [newOpen, setNewOpen] = useState(false);

  useEffect(() => {
    const next = search.trim();
    const timer = setTimeout(() => setTerm(next), next ? 350 : 0);
    return () => clearTimeout(timer);
  }, [search]);

  const { user } = useAuth();
  const allowed = canViewInbox(user);
  const [menuFor, setMenuFor] = useState<InboxConversation | null>(null);
  const [menuError, setMenuError] = useState('');
  const meta = useQuery({ queryKey: ['inbox', 'meta'], queryFn: messagesApi.meta, retry: 1, enabled: allowed });
  const chatOn = chatModuleOn(meta.data);
  const accounts = useMemo(() => meta.data?.accounts ?? [], [meta.data]);
  const channels = useMemo(
    () => [...new Set(accounts.map((a) => a.channel).filter((c) => c && (chatOn || c === 'whatsapp')))],
    [accounts, chatOn]
  );
  const multiChannel = chatOn && channels.length > 1;
  const effectiveChannel = multiChannel ? channel : 'whatsapp';
  const numberOptions = accounts.filter((a) => !effectiveChannel || a.channel === effectiveChannel);
  const anyCanSend = numberOptions.some((a) => a.canSend !== false);

  const params = useMemo(
    () => ({
      view,
      channel: effectiveChannel || undefined,
      account: account || undefined,
      assignee: chatOn ? assignee || undefined : undefined,
      q: term || undefined,
      filter: quick === 'all' ? undefined : quick,
    }),
    [view, effectiveChannel, account, assignee, term, quick, chatOn]
  );
  const list = useInfiniteQuery({ ...inboxListQuery(params), refetchInterval: 30_000, enabled: allowed });
  const { refetch } = list;
  const qc = useQueryClient();

  useFocusEffect(
    useCallback(() => {
      if (allowed) void refetch({ cancelRefetch: false });
    }, [refetch, allowed])
  );

  const allItems = useMemo(() => list.data?.pages.flatMap((p) => p.items ?? []) ?? [], [list.data]);
  // The server applies the quick filter across every page; the client pass covers an older server.
  const items = useMemo(() => applyQuickFilter(allItems, quick), [allItems, quick]);
  const unread = allItems.reduce((n, c) => n + ((c.unreadCount ?? 0) > 0 ? 1 : 0), 0);
  const hasAssigned = chatOn && allItems.some((c) => c.assignedAgentId);
  const hasAi = chatOn && allItems.some((c) => c.aiMode === 'auto' || c.aiMode === 'suggest');
  const filters = QUICK_FILTERS.filter(([key]) => key !== 'open' || anyCanSend);
  const filtered = !!term || quick !== 'all' || !!assignee || !!account;

  const openChat = (c: InboxConversation) => router.push(`/messages/${c.id}`);

  async function toggleArchive(c: InboxConversation) {
    setMenuError('');
    try {
      await messagesApi.action(`/inbox/conversations/${c.id}/${c.archivedAt ? 'unarchive' : 'archive'}`);
      setMenuFor(null);
      await qc.invalidateQueries({ queryKey: ['inbox'] });
    } catch (e) {
      setMenuError(getErrorMessage(e, 'Could not update this chat'));
    }
  }

  function confirmDelete(c: InboxConversation) {
    Alert.alert('Delete chat', 'Delete this chat? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void messagesApi
            .action(`/inbox/conversations/${c.id}`, undefined, 'DELETE')
            .then(() => {
              setMenuFor(null);
              return qc.invalidateQueries({ queryKey: ['inbox'] });
            })
            .catch((e) => setMenuError(getErrorMessage(e, 'Could not delete this chat')));
        },
      },
    ]);
  }

  if (!allowed) {
    return (
      <View style={{ flex: 1, backgroundColor: ui.card }}>
        <ScreenHeader title="Messages" />
        <EmptyState
          title="No inbox access"
          message="Your designation cannot open Messages."
          icon="lock-closed-outline"
        />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: ui.card }}>
      <ScreenHeader
        title={view === 'archived' ? 'Archived chats' : 'Messages'}
        onBack={view === 'archived' ? () => setView('inbox') : undefined}
        right={
          <>
            {chatOn ? (
              <HeaderIconButton label="New chat" onPress={() => setNewOpen(true)}>
                <Ionicons name="create-outline" size={22} color={ui.ink} />
              </HeaderIconButton>
            ) : null}
            <HeaderIconButton
              label={view === 'archived' ? 'Back to chats' : 'Archived chats'}
              onPress={() => setView((v) => (v === 'archived' ? 'inbox' : 'archived'))}
            >
              <Ionicons name={view === 'archived' ? 'chatbubbles-outline' : 'archive-outline'} size={22} color={ui.ink} />
            </HeaderIconButton>
          </>
        }
      />

      <View style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 8, gap: 10, backgroundColor: ui.card }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            backgroundColor: ui.subtle,
            borderRadius: 12,
            paddingHorizontal: 10,
            height: 42,
          }}
        >
          <Ionicons name="search" size={16} color={ui.label} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Search name, number or message"
            placeholderTextColor={ui.label}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            style={{ flex: 1, color: ui.ink, fontSize: 14, paddingVertical: 0 }}
          />
          {search ? (
            <Pressable accessibilityLabel="Clear search" onPress={() => setSearch('')} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color={ui.label} />
            </Pressable>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {filters.map(([key, label]) => (
            <Chip
              key={key}
              label={label}
              active={quick === key && !assignee}
              onPress={() => {
                setQuick(key);
                setAssignee('');
              }}
            />
          ))}
          {hasAssigned || assignee === 'mine' ? (
            <Chip
              label="Mine"
              active={assignee === 'mine'}
              onPress={() => {
                setAssignee(assignee === 'mine' ? '' : 'mine');
                setQuick('all');
              }}
            />
          ) : null}
          {hasAssigned || assignee === 'unassigned' ? (
            <Chip
              label="Unassigned"
              active={assignee === 'unassigned'}
              onPress={() => {
                setAssignee(assignee === 'unassigned' ? '' : 'unassigned');
                setQuick('all');
              }}
            />
          ) : null}
          {hasAi || assignee === 'ai' ? (
            <Chip
              label="AI handled"
              active={assignee === 'ai'}
              onPress={() => {
                setAssignee(assignee === 'ai' ? '' : 'ai');
                setQuick('all');
              }}
            />
          ) : null}
        </ScrollView>
        {multiChannel || numberOptions.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {multiChannel
              ? ['', ...channels].map((c) => (
                  <Chip
                    key={`ch-${c || 'all'}`}
                    label={c ? channelLabel(c) : 'All channels'}
                    active={channel === c}
                    onPress={() => {
                      setChannel(c);
                      setAccount('');
                    }}
                  />
                ))
              : null}
            {numberOptions.length > 1
              ? [{ id: '', name: 'All numbers' }, ...numberOptions].map((a) => (
                  <Chip
                    key={`acc-${a.id || 'all'}`}
                    label={a.name || 'WhatsApp'}
                    active={account === a.id}
                    onPress={() => setAccount(a.id)}
                  />
                ))
              : null}
          </ScrollView>
        ) : null}
        <Text style={{ color: ui.muted, fontSize: 12 }}>
          {allItems.length} {allItems.length === 1 ? 'chat' : 'chats'}
          {unread ? <Text style={{ color: '#039855', fontWeight: '600' }}>{` · ${unread} unread`}</Text> : null}
        </Text>
      </View>

      {list.isLoading || (list.isError && !list.data) ? (
        <QueryPlaceholder
          query={list}
          errorMessage={
            (list.error as { response?: { status?: number } } | null)?.response?.status === 404
              ? 'Messages is not available on this server yet.'
              : getErrorMessage(list.error, 'Could not load chats')
          }
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(c) => c.id}
          refreshControl={
            <AppRefreshControl refreshing={list.isRefetching && !list.isFetchingNextPage} onRefresh={() => void refetch()} />
          }
          onEndReached={() => {
            if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
          }}
          onEndReachedThreshold={0.4}
          ListFooterComponent={
            list.isFetchingNextPage ? <ActivityIndicator style={{ margin: 16 }} color={ui.purple} /> : undefined
          }
          ListEmptyComponent={
            <EmptyState
              title={filtered ? 'No chats found' : view === 'archived' ? 'No archived chats' : 'No chats yet'}
              message={
                filtered
                  ? 'Try another search or filter.'
                  : view === 'archived'
                    ? 'Chats you archive show up here.'
                    : 'WhatsApp conversations with your company number show up here.'
              }
              icon="chatbubbles-outline"
              actionLabel={filtered ? 'Clear filters' : undefined}
              onAction={
                filtered
                  ? () => {
                      setSearch('');
                      setTerm('');
                      setQuick('all');
                      setAssignee('');
                      setAccount('');
                    }
                  : undefined
              }
            />
          }
          renderItem={({ item: c }) => {
            const unreadRow = (c.unreadCount ?? 0) > 0;
            const showWindow = anyCanSend && c.channel === 'whatsapp';
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={conversationName(c)}
                onPress={() => openChat(c)}
                onLongPress={() => {
                  setMenuError('');
                  setMenuFor(c);
                }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingLeft: 14,
                  backgroundColor: pressed ? ui.subtle : ui.card,
                })}
              >
                <View>
                  <Avatar name={conversationName(c)} uri={c.customerAvatar} size={48} />
                  <View
                    style={{
                      position: 'absolute',
                      right: -2,
                      bottom: -2,
                      width: 18,
                      height: 18,
                      borderRadius: 9,
                      backgroundColor: c.channel === 'whatsapp' ? '#25D366' : ui.purple,
                      alignItems: 'center',
                      justifyContent: 'center',
                      borderWidth: 2,
                      borderColor: ui.card,
                    }}
                  >
                    <Ionicons name={c.channel === 'whatsapp' ? 'logo-whatsapp' : 'chatbubble'} size={9} color="#fff" />
                  </View>
                </View>
                <View
                  style={{
                    flex: 1,
                    paddingVertical: 12,
                    paddingRight: 14,
                    borderBottomWidth: 1,
                    borderBottomColor: ui.border,
                    gap: 3,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, color: ui.ink, fontSize: 15, fontWeight: unreadRow ? '700' : '600' }}
                    >
                      {conversationName(c)}
                    </Text>
                    <Text style={{ color: unreadRow ? '#039855' : ui.label, fontSize: 11, fontWeight: unreadRow ? '700' : '500' }}>
                      {listTime(c.lastMsgAt)}
                    </Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text
                      numberOfLines={1}
                      style={{ flex: 1, color: unreadRow ? ui.ink : ui.muted, fontSize: 13 }}
                    >
                      {multiChannel ? `${channelLabel(c.channel)} · ` : ''}
                      {c.lastPreview || 'No messages yet'}
                    </Text>
                    {unreadRow ? (
                      <View
                        style={{
                          minWidth: 20,
                          height: 20,
                          borderRadius: 10,
                          paddingHorizontal: 6,
                          backgroundColor: '#12B76A',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Text style={{ color: '#fff', fontSize: 11, fontWeight: '700' }}>{c.unreadCount}</Text>
                      </View>
                    ) : null}
                  </View>
                  {c.leadId || showWindow ? (
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
                      {c.leadId ? (
                        <Text
                          style={{
                            backgroundColor: ui.purpleSoft,
                            color: ui.purpleDeep,
                            fontSize: 11,
                            fontWeight: '600',
                            paddingHorizontal: 6,
                            paddingVertical: 1,
                            borderRadius: 6,
                            overflow: 'hidden',
                          }}
                        >
                          Lead #{c.leadId}
                        </Text>
                      ) : null}
                      {showWindow ? (
                        <Text
                          style={{
                            backgroundColor: c.windowOpen ? (c.closingSoon ? '#FFFAEB' : '#ECFDF3') : ui.subtle,
                            color: c.windowOpen ? (c.closingSoon ? '#B54708' : '#027A48') : ui.muted,
                            fontSize: 11,
                            paddingHorizontal: 6,
                            paddingVertical: 1,
                            borderRadius: 6,
                            overflow: 'hidden',
                          }}
                        >
                          {c.windowOpen ? (c.closingSoon ? '24h closing' : '24h open') : 'Template only'}
                        </Text>
                      ) : null}
                    </View>
                  ) : null}
                </View>
              </Pressable>
            );
          }}
        />
      )}
      {chatOn && newOpen ? <NewChatSheet open onClose={() => setNewOpen(false)} /> : null}
      {menuFor ? (
        <Sheet open title={conversationName(menuFor)} onClose={() => setMenuFor(null)}>
          <MenuRow
            icon="chatbubble-ellipses-outline"
            label="Open chat"
            onPress={() => {
              const c = menuFor;
              setMenuFor(null);
              openChat(c);
            }}
          />
          {menuFor.leadId ? (
            <MenuRow
              icon="person-outline"
              label="Open lead"
              onPress={() => {
                const leadId = menuFor.leadId;
                setMenuFor(null);
                router.push(`/leads/${leadId}`);
              }}
            />
          ) : null}
          <MenuRow
            icon="archive-outline"
            label={menuFor.archivedAt ? 'Unarchive chat' : 'Archive chat'}
            onPress={() => void toggleArchive(menuFor)}
          />
          {meta.data?.me?.canDelete ? (
            <MenuRow icon="trash-outline" label="Delete chat" danger onPress={() => confirmDelete(menuFor)} />
          ) : null}
          {menuError ? <Text style={{ color: ui.danger, padding: 8 }}>{menuError}</Text> : null}
        </Sheet>
      ) : null}
    </View>
  );
}
