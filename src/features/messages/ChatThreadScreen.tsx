import Ionicons from '@expo/vector-icons/Ionicons';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Clipboard,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getErrorMessage } from '@/api/client';
import { HeaderIconButton, ScreenHeader } from '@/components/ui/ScreenHeader';
import { EmptyState, QueryPlaceholder } from '@/components/ui/StateViews';
import { useLeadUi } from '@/features/leads/detail/theme';
import { absoluteUrl, Avatar, Btn, Field, MenuRow, Sheet } from '@/features/leads/detail/ui';
import { formatPhoneDisplay, openWhatsApp } from '@/utils/phone';

import { ImageViewer, pickFromLibrary, VoicePlayer, type PickedFile } from './ChatMedia';
import { inboxMessageSendFeedback, inboxSendResultOf } from './inboxMessageSendFeedback';
import { messagesApi } from './messagesApi';
import {
  canQuote,
  channelLabel,
  chatModuleOn,
  clockTime,
  conversationName,
  deliveryTick,
  fillTemplate,
  isOutgoing,
  messageAttachments,
  splitName,
  templateVars,
  withDaySeparators,
  type InboxMessage,
  type ThreadItem,
} from './model';

type Overlay = 'menu' | 'contact' | 'quick' | 'template' | 'link' | 'lead' | 'starred' | 'message' | 'info' | 'attach' | null;

function fullTime(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function statusLabel(status?: string | null) {
  const s = String(status ?? '').toLowerCase();
  if (s === 'read') return 'Read';
  if (s === 'delivered') return 'Delivered';
  if (s === 'sent') return 'Sent';
  if (s === 'failed') return 'Failed';
  if (s === 'not_sent') return 'Not sent';
  if (s === 'queued' || s === 'sending' || s === 'pending') return 'Sending';
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '—';
}

function InfoLine({ label, value }: { label: string; value: string }) {
  const ui = useLeadUi();
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Text style={{ width: 84, color: ui.muted, fontSize: 13 }}>{label}</Text>
      <Text style={{ flex: 1, color: ui.ink, fontSize: 13 }}>{value}</Text>
    </View>
  );
}

function quoteLabel(m: InboxMessage, contactName: string) {
  const q = m.replyTo;
  if (!q) return null;
  const who = String(q.direction).toLowerCase() === 'in' ? contactName : q.senderName || 'You';
  const body = q.deleted
    ? 'This message was deleted'
    : q.body?.trim() || (q.kind ? q.kind.charAt(0).toUpperCase() + q.kind.slice(1) : 'Message');
  return { who, body };
}

function Bubble({
  message,
  contactName,
  onRetry,
  onLongPress,
  onOpenImage,
}: {
  message: InboxMessage;
  contactName: string;
  onRetry: () => void;
  onLongPress: () => void;
  onOpenImage: (uri: string) => void;
}) {
  const ui = useLeadUi();
  const out = isOutgoing(message);
  const deleted = message.status === 'deleted';
  const tick = deliveryTick(message);
  const atts = deleted ? [] : messageAttachments(message);
  const failed = message.status === 'failed' || message.status === 'not_sent';
  const quote = deleted ? null : quoteLabel(message, contactName);
  return (
    <Pressable
      onLongPress={onLongPress}
      style={{
        alignSelf: out ? 'flex-end' : 'flex-start',
        maxWidth: '84%',
        marginVertical: 3,
        backgroundColor: out ? (ui.dark ? '#005C4B' : '#D9FDD3') : ui.card,
        borderRadius: 12,
        paddingHorizontal: 10,
        paddingVertical: 7,
        gap: 4,
      }}
    >
      {!out && message.senderName && message.senderName !== contactName ? (
        <Text style={{ color: ui.purpleDeep, fontSize: 11, fontWeight: '600' }}>{message.senderName}</Text>
      ) : null}
      {message.templateName ? (
        <Text style={{ color: ui.muted, fontSize: 11, fontWeight: '600' }}>Template · {message.templateName}</Text>
      ) : null}
      {quote ? (
        <View
          style={{
            borderLeftWidth: 3,
            borderLeftColor: '#00A884',
            backgroundColor: ui.dark ? 'rgba(0,0,0,0.22)' : 'rgba(0,0,0,0.05)',
            borderRadius: 6,
            paddingHorizontal: 8,
            paddingVertical: 4,
          }}
        >
          <Text style={{ color: '#00A884', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
            {quote.who}
          </Text>
          <Text style={{ color: ui.muted, fontSize: 12 }} numberOfLines={2}>
            {quote.body}
          </Text>
        </View>
      ) : null}
      {atts.map((a, i) => {
        const url = absoluteUrl(a.url);
        const image = a.kind === 'image' && !!url;
        const audio = a.kind === 'audio' || !!a.voice || String(a.mime || '').startsWith('audio/');
        if (audio) return <VoicePlayer key={`${a.url ?? a.name ?? i}`} messageId={message.id} index={i} attachment={a} />;
        return (
          <Pressable
            key={`${a.url ?? a.name ?? i}`}
            onPress={() => {
              if (!url) return;
              if (image) onOpenImage(url);
              else void Linking.openURL(url);
            }}
            onLongPress={onLongPress}
          >
            {image ? (
              <Image
                source={{ uri: url! }}
                style={{ width: 220, height: 160, borderRadius: 8, backgroundColor: ui.subtle }}
                resizeMode="cover"
              />
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons
                  name={a.kind === 'audio' || a.voice ? 'mic-outline' : a.kind === 'video' ? 'videocam-outline' : 'document-outline'}
                  size={16}
                  color={ui.purpleDeep}
                />
                <Text style={{ color: ui.purpleDeep, fontSize: 13, flexShrink: 1 }} numberOfLines={2}>
                  {a.name || a.kind || 'Attachment'}
                </Text>
              </View>
            )}
          </Pressable>
        );
      })}
      {deleted ? (
        <Text style={{ color: ui.muted, fontStyle: 'italic', fontSize: 14 }}>This message was deleted</Text>
      ) : message.body ? (
        <Text style={{ color: ui.ink, fontSize: 15 }}>{message.body}</Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end' }}>
        {message.starred ? <Ionicons name="star" size={11} color="#F59E0B" /> : null}
        <Text style={{ color: ui.label, fontSize: 10 }}>{clockTime(message.createdAt)}</Text>
        {tick ? (
          <Ionicons name={tick} size={13} color={message.status === 'read' ? '#53BDEB' : failed ? ui.danger : ui.label} />
        ) : null}
      </View>
      {failed ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: ui.danger, fontSize: 11, flexShrink: 1 }}>
            {message.status === 'not_sent' ? 'Not sent' : 'Failed'}
            {message.error ? `: ${message.error}` : ''}
          </Text>
          <Pressable onPress={onRetry} hitSlop={6}>
            <Text style={{ color: '#027EB5', fontSize: 11, fontWeight: '700' }}>Retry</Text>
          </Pressable>
        </View>
      ) : null}
    </Pressable>
  );
}

export function ChatThreadScreen() {
  const ui = useLeadUi();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { id } = useLocalSearchParams<{ id: string }>();
  const chatId = String(id ?? '');

  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [picked, setPicked] = useState<InboxMessage | null>(null);
  const [replyTo, setReplyTo] = useState<InboxMessage | null>(null);
  const [viewer, setViewer] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [templateId, setTemplateId] = useState('');
  const [vars, setVars] = useState<Record<string, string>>({});
  const [linkQuery, setLinkQuery] = useState('');
  const [leadForm, setLeadForm] = useState({ firstName: '', lastName: '', phone: '', email: '' });

  const thread = useQuery({
    queryKey: ['inbox', 'conversation', chatId],
    queryFn: () => messagesApi.conversation(chatId),
    enabled: !!chatId,
    refetchInterval: 30_000,
  });
  const messages = useInfiniteQuery({
    queryKey: ['inbox', 'messages', chatId],
    enabled: !!chatId,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => messagesApi.messages(chatId, pageParam),
    getNextPageParam: (last) => (last.items.length >= 50 ? last.items[0]?.createdAt : undefined),
    refetchInterval: 20_000,
  });
  const meta = useQuery({ queryKey: ['inbox', 'meta'], queryFn: messagesApi.meta });
  const replies = useQuery({
    queryKey: ['inbox', 'quick-replies'],
    queryFn: messagesApi.quickReplies,
    enabled: overlay === 'quick',
  });
  const templates = useQuery({
    queryKey: ['inbox', 'templates'],
    queryFn: messagesApi.templates,
    enabled: overlay === 'template',
  });
  const starred = useQuery({
    queryKey: ['inbox', 'messages', chatId, 'starred'],
    queryFn: () => messagesApi.messages(chatId, null, true),
    enabled: overlay === 'starred' && !!chatId,
  });
  const leadSearch = useQuery({
    queryKey: ['inbox', 'search', linkQuery.trim()],
    queryFn: () => messagesApi.search(linkQuery.trim()),
    enabled: overlay === 'link' && linkQuery.trim().length >= 2,
  });

  const conv = thread.data;
  const chronological = useMemo(() => {
    const pages = messages.data?.pages ?? [];
    const seen = new Set<string>();
    const rows: InboxMessage[] = [];
    for (let i = pages.length - 1; i >= 0; i -= 1) {
      for (const m of pages[i].items ?? []) {
        if (seen.has(m.id)) continue;
        seen.add(m.id);
        rows.push(m);
      }
    }
    return rows.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  }, [messages.data]);
  const items = useMemo(() => withDaySeparators(chronological).reverse(), [chronological]);

  const name = conv ? conversationName(conv) : 'Chat';
  const chatOn = chatModuleOn(meta.data);
  const historyOnly = !!conv && conv.channel === 'whatsapp' && conv.sender?.canSend === false;
  const composer = messages.data?.pages[0]?.composer ?? conv?.composer ?? null;
  const composerOpen = !composer?.state || composer.state === 'open';
  const canSend = !!conv && !historyOnly && composerOpen;
  const template = (templates.data ?? []).find((t) => t.id === templateId) ?? null;
  const needed = template ? templateVars(template.body) : [];

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ['inbox'] });
  }

  async function run(work: () => Promise<unknown>, fallback: string) {
    setError('');
    try {
      await work();
      await refresh();
      return true;
    } catch (e) {
      setError(getErrorMessage(e, fallback));
      return false;
    }
  }

  async function runSend(
    work: () => Promise<unknown>,
    fallback: string,
    kind: 'message' | 'file' | 'template' = 'message'
  ) {
    setError('');
    try {
      const row = inboxSendResultOf(await work());
      await refresh();
      const feedback = inboxMessageSendFeedback(row, kind);
      if (feedback.ok) return true;
      setError(feedback.error);
      return false;
    } catch (e) {
      await refresh();
      setError(getErrorMessage(e, fallback));
      return false;
    }
  }

  async function send() {
    const body = text.trim();
    if (!body || busy || !canSend) return;
    setBusy(true);
    const ok = await runSend(() => messagesApi.send(chatId, body, replyTo?.id), 'Could not send the message');
    if (ok) {
      setText('');
      setReplyTo(null);
    }
    setBusy(false);
  }

  async function sendPicked(file: PickedFile) {
    setOverlay(null);
    setBusy(true);
    const ok = await runSend(
      () => messagesApi.sendMedia(chatId, file, text.trim(), replyTo?.id),
      'Could not send the file',
      'file'
    );
    if (ok) {
      setText('');
      setReplyTo(null);
    }
    setBusy(false);
  }

  async function attach(source: 'camera' | 'gallery' | 'document') {
    if (busy || !canSend) return;
    try {
      if (source === 'document') {
        const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
        const asset = result.canceled ? null : result.assets?.[0];
        if (!asset) return;
        await sendPicked({ uri: asset.uri, name: asset.name, mimeType: asset.mimeType || 'application/octet-stream' });
        return;
      }
      const file = await pickFromLibrary(source === 'camera');
      if (file) await sendPicked(file);
    } catch (e) {
      setOverlay(null);
      setError(getErrorMessage(e, 'Could not open the picker'));
    }
  }

  function openMessage(m: InboxMessage) {
    if (m.status === 'deleted') return;
    setPicked(m);
    setCopied(false);
    setOverlay('message');
  }

  function copyPicked() {
    const body = picked?.body?.trim();
    if (!body) return;
    Clipboard.setString(body);
    setCopied(true);
  }

  function deletePicked() {
    if (!picked) return;
    const target = picked;
    Alert.alert('Delete message', 'Delete this message for everyone in SalesFast?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setOverlay(null);
          void act(`/inbox/messages/${target.id}`, undefined, 'DELETE');
        },
      },
    ]);
  }

  const act = (path: string, body?: unknown, method: 'POST' | 'DELETE' = 'POST') =>
    run(() => messagesApi.action(path, body, method), 'Could not update this chat');

  function openLeadForm() {
    const split = splitName(conv?.customerName);
    setLeadForm({
      firstName: split.firstName,
      lastName: split.lastName,
      phone: conv?.customerPhone ?? '',
      email: conv?.customerEmail ?? '',
    });
    setOverlay('lead');
  }

  function confirmArchive() {
    if (!conv) return;
    const archived = !!conv.archivedAt;
    Alert.alert(archived ? 'Unarchive chat' : 'Archive chat', archived ? 'Move this chat back to Messages?' : 'Archive this chat?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: archived ? 'Unarchive' : 'Archive',
        onPress: () => {
          setOverlay(null);
          void act(`/inbox/conversations/${chatId}/${archived ? 'unarchive' : 'archive'}`).then((ok) => {
            if (ok) router.back();
          });
        },
      },
    ]);
  }

  function confirmDelete() {
    Alert.alert('Delete chat', 'Delete this chat? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          setOverlay(null);
          void act(`/inbox/conversations/${chatId}`, undefined, 'DELETE').then((ok) => {
            if (ok) router.back();
          });
        },
      },
    ]);
  }

  const wall = conv?.channel === 'whatsapp' || !conv ? (ui.dark ? '#0B141A' : '#EFEAE2') : ui.canvas;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: ui.card }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScreenHeader
        title={name}
        right={
          <>
            {conv?.lead?.id ? (
              <HeaderIconButton label="Open lead" onPress={() => router.push(`/leads/${conv.lead!.id}`)}>
                <Ionicons name="person-outline" size={21} color={ui.ink} />
              </HeaderIconButton>
            ) : null}
            <HeaderIconButton label="Chat options" onPress={() => setOverlay('menu')}>
              <Ionicons name="ellipsis-vertical" size={20} color={ui.ink} />
            </HeaderIconButton>
          </>
        }
      />

      {conv ? (
        <Pressable
          onPress={() => setOverlay('contact')}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            paddingHorizontal: 14,
            paddingVertical: 8,
            backgroundColor: conv.channel === 'whatsapp' ? '#008069' : ui.purpleDeep,
          }}
        >
          <Avatar name={name} uri={conv.customerAvatar} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }} numberOfLines={1}>
              {name}
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }} numberOfLines={1}>
              {conv.customerPhone ? formatPhoneDisplay(conv.customerPhone) : conv.account?.name || channelLabel(conv.channel)}
              {conv.lead?.id ? ` · Lead #${conv.lead.id}` : ' · No lead'}
            </Text>
          </View>
          {conv.customerPhone ? (
            <Pressable
              accessibilityLabel="Call"
              onPress={() => void Linking.openURL(`tel:${conv.customerPhone}`)}
              hitSlop={8}
            >
              <Ionicons name="call" size={18} color="#fff" />
            </Pressable>
          ) : null}
        </Pressable>
      ) : null}

      {thread.isLoading || messages.isLoading ? (
        <QueryPlaceholder query={thread.isError ? thread : messages} errorMessage={getErrorMessage(thread.error ?? messages.error, 'Could not open this chat')} />
      ) : thread.isError || !conv ? (
        <EmptyState
          title="Couldn't open this chat"
          message={getErrorMessage(thread.error, 'This chat is not available.')}
          icon="alert-circle-outline"
          actionLabel="Retry"
          onAction={() => void refresh()}
        />
      ) : (
        <FlatList<ThreadItem>
          inverted
          data={items}
          keyExtractor={(item) => item.key}
          style={{ flex: 1, backgroundColor: wall }}
          contentContainerStyle={{ paddingHorizontal: 10, paddingVertical: 10 }}
          onEndReached={() => {
            if (messages.hasNextPage && !messages.isFetchingNextPage) void messages.fetchNextPage();
          }}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            messages.isFetchingNextPage ? <ActivityIndicator style={{ margin: 12 }} color={ui.muted} /> : undefined
          }
          ListEmptyComponent={
            <View style={{ transform: [{ scaleY: -1 }] }}>
              <EmptyState
                title="No messages yet"
                message="Messages with this number show up here."
                icon="chatbubble-ellipses-outline"
              />
            </View>
          }
          renderItem={({ item }) =>
            item.kind === 'day' ? (
              <View style={{ alignItems: 'center', marginVertical: 8 }}>
                <Text
                  style={{
                    backgroundColor: ui.dark ? '#182229' : '#FFFFFF',
                    color: ui.muted,
                    fontSize: 12,
                    paddingHorizontal: 10,
                    paddingVertical: 4,
                    borderRadius: 8,
                    overflow: 'hidden',
                  }}
                >
                  {item.label}
                </Text>
              </View>
            ) : (
              <Bubble
                message={item.message}
                contactName={name}
                onRetry={() =>
                  void runSend(
                    () => messagesApi.action(`/inbox/messages/${item.message.id}/retry`),
                    'Could not retry this message'
                  )
                }
                onLongPress={() => openMessage(item.message)}
                onOpenImage={setViewer}
              />
            )
          }
        />
      )}

      {conv ? (
        <View
          style={{
            borderTopWidth: 1,
            borderTopColor: ui.border,
            backgroundColor: ui.card,
            paddingHorizontal: 10,
            paddingTop: 8,
            paddingBottom: Math.max(insets.bottom, 8),
            gap: 8,
          }}
        >
          {error ? <Text style={{ color: ui.danger, fontSize: 12 }}>{error}</Text> : null}
          {historyOnly ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: ui.muted, fontSize: 12 }}>
                WhatsApp chat history. To reply, continue this chat on WhatsApp.
              </Text>
              {conv.customerPhone ? (
                <Btn label="Continue chat on WhatsApp" icon="logo-whatsapp" onPress={() => void openWhatsApp(conv.customerPhone)} />
              ) : (
                <Text style={{ color: ui.muted, textAlign: 'center' }}>This chat has no phone number to open in WhatsApp.</Text>
              )}
            </View>
          ) : !composerOpen ? (
            <View style={{ gap: 8 }}>
              <Text style={{ color: ui.ink, fontSize: 13 }}>{composer?.message || 'Replies are paused'}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {chatOn && composer?.actions?.includes('template') ? (
                  <Btn label="Send a template" compact onPress={() => setOverlay('template')} />
                ) : null}
                {chatOn && composer?.actions?.includes('takeover') ? (
                  <Btn label="Take over" compact variant="secondary" onPress={() => void act(`/inbox/conversations/${chatId}/takeover`)} />
                ) : null}
                {composer?.actions?.includes('restore') ? (
                  <Btn label="Restore to reply" compact variant="secondary" onPress={() => void act(`/inbox/conversations/${chatId}/unarchive`)} />
                ) : null}
              </View>
            </View>
          ) : (
            <View style={{ gap: 8 }}>
              {replyTo ? (
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    borderLeftWidth: 3,
                    borderLeftColor: '#00A884',
                    backgroundColor: ui.subtle,
                    borderRadius: 8,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: '#00A884', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
                      Replying to {isOutgoing(replyTo) ? replyTo.senderName || 'You' : name}
                    </Text>
                    <Text style={{ color: ui.muted, fontSize: 12 }} numberOfLines={1}>
                      {replyTo.body?.trim() || messageAttachments(replyTo)[0]?.name || replyTo.type || 'Message'}
                    </Text>
                  </View>
                  <Pressable accessibilityLabel="Cancel reply" onPress={() => setReplyTo(null)} hitSlop={8}>
                    <Ionicons name="close" size={18} color={ui.muted} />
                  </Pressable>
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 14 }}>
                <Pressable onPress={() => setOverlay('quick')} hitSlop={6}>
                  <Text style={{ color: ui.purpleDeep, fontWeight: '600', fontSize: 12 }}>Quick replies</Text>
                </Pressable>
                {chatOn && conv.channel === 'whatsapp' ? (
                  <Pressable onPress={() => setOverlay('template')} hitSlop={6}>
                    <Text style={{ color: ui.purpleDeep, fontWeight: '600', fontSize: 12 }}>Template</Text>
                  </Pressable>
                ) : null}
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
                <Pressable accessibilityLabel="Attach file" disabled={busy} onPress={() => setOverlay('attach')} style={{ padding: 8 }}>
                  <Ionicons name="attach" size={22} color={ui.muted} />
                </Pressable>
                <TextInput
                  value={text}
                  onChangeText={setText}
                  placeholder="Type a message"
                  placeholderTextColor={ui.label}
                  multiline
                  maxLength={4096}
                  style={{
                    flex: 1,
                    minHeight: 42,
                    maxHeight: 120,
                    borderWidth: 1,
                    borderColor: ui.border,
                    borderRadius: 20,
                    paddingHorizontal: 12,
                    paddingVertical: 8,
                    color: ui.ink,
                    backgroundColor: ui.subtle,
                  }}
                />
                <Pressable
                  accessibilityLabel="Send"
                  disabled={!text.trim() || busy}
                  onPress={() => void send()}
                  style={{
                    width: 42,
                    height: 42,
                    borderRadius: 21,
                    backgroundColor: text.trim() && !busy ? '#00A884' : ui.subtle,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {busy ? <ActivityIndicator color="#fff" /> : <Ionicons name="send" size={18} color="#fff" />}
                </Pressable>
              </View>
            </View>
          )}
        </View>
      ) : null}

      {overlay === 'attach' && conv ? (
        <Sheet open title="Attach" onClose={() => setOverlay(null)}>
          <MenuRow icon="camera-outline" label="Camera" onPress={() => void attach('camera')} />
          <MenuRow icon="images-outline" label="Photos & videos" onPress={() => void attach('gallery')} />
          <MenuRow icon="document-outline" label="Document" onPress={() => void attach('document')} />
        </Sheet>
      ) : null}

      {overlay === 'message' && picked ? (
        <Sheet open title="Message" onClose={() => setOverlay(null)}>
          {canSend && canQuote(picked) ? (
            <MenuRow
              icon="arrow-undo-outline"
              label="Reply"
              onPress={() => {
                setReplyTo(picked);
                setOverlay(null);
              }}
            />
          ) : null}
          {picked.body?.trim() ? (
            <MenuRow icon="copy-outline" label={copied ? 'Copied' : 'Copy'} onPress={copyPicked} />
          ) : null}
          <MenuRow
            icon={picked.starred ? 'star' : 'star-outline'}
            label={picked.starred ? 'Unstar' : 'Star'}
            onPress={() => {
              const target = picked;
              setOverlay(null);
              void act(`/inbox/messages/${target.id}/star`, { starred: !target.starred });
            }}
          />
          <MenuRow icon="information-circle-outline" label="Message info" onPress={() => setOverlay('info')} />
          {isOutgoing(picked) &&
          picked.status !== 'deleted' &&
          (picked.senderUserId === meta.data?.me?.id || meta.data?.me?.canDelete) ? (
            <MenuRow icon="trash-outline" label="Delete" danger onPress={deletePicked} />
          ) : null}
        </Sheet>
      ) : null}

      {overlay === 'info' && picked ? (
        <Sheet open title="Message info" onClose={() => setOverlay(null)}>
          <View style={{ gap: 10 }}>
            <InfoLine label="From" value={isOutgoing(picked) ? picked.senderName || 'You' : picked.senderName || name} />
            <InfoLine label="Sent" value={fullTime(picked.createdAt)} />
            {isOutgoing(picked) ? <InfoLine label="Status" value={statusLabel(picked.status)} /> : null}
            {picked.deliveredAt ? <InfoLine label="Delivered" value={fullTime(picked.deliveredAt)} /> : null}
            {picked.readAt ? <InfoLine label="Read" value={fullTime(picked.readAt)} /> : null}
            {picked.templateName ? <InfoLine label="Template" value={picked.templateName} /> : null}
            {picked.error ? <InfoLine label="Error" value={picked.error} /> : null}
            {messageAttachments(picked).map((a, i) => (
              <InfoLine key={i} label={a.kind || 'Attachment'} value={a.name || a.mime || 'File'} />
            ))}
          </View>
        </Sheet>
      ) : null}

      <ImageViewer uri={viewer} onClose={() => setViewer(null)} />

      {overlay === 'menu' && conv ? (
        <Sheet open title="Chat options" onClose={() => setOverlay(null)}>
          <MenuRow icon="person-outline" label="Contact info" onPress={() => setOverlay('contact')} />
          {conv.lead?.id ? (
            <MenuRow
              icon="open-outline"
              label="Open lead"
              onPress={() => {
                setOverlay(null);
                router.push(`/leads/${conv.lead!.id}`);
              }}
            />
          ) : (
            <MenuRow icon="link-outline" label="Link to a lead" onPress={() => setOverlay('link')} />
          )}
          <MenuRow icon="star-outline" label="Starred messages" onPress={() => setOverlay('starred')} />
          <MenuRow
            icon="archive-outline"
            label={conv.archivedAt ? 'Unarchive chat' : 'Archive chat'}
            onPress={confirmArchive}
          />
          {meta.data?.me?.canDelete ? (
            <MenuRow icon="trash-outline" label="Delete chat" danger onPress={confirmDelete} />
          ) : null}
        </Sheet>
      ) : null}

      {overlay === 'contact' && conv ? (
        <Sheet open title="Contact info" onClose={() => setOverlay(null)}>
          <View style={{ gap: 12 }}>
            <View style={{ alignItems: 'center', gap: 8, paddingVertical: 6 }}>
              <Avatar name={name} uri={conv.customerAvatar} size={64} />
              <Text style={{ color: ui.ink, fontSize: 18, fontWeight: '700' }}>{name}</Text>
              <Text style={{ color: ui.muted }}>
                {conv.customerPhone ? formatPhoneDisplay(conv.customerPhone) : 'No number'}
              </Text>
              {conv.customerEmail ? <Text style={{ color: ui.muted }}>{conv.customerEmail}</Text> : null}
              {conv.account?.name ? <Text style={{ color: ui.label, fontSize: 12 }}>Via {conv.account.name}</Text> : null}
            </View>
            {conv.lead ? (
              <View style={{ borderWidth: 1, borderColor: ui.border, borderRadius: 12, padding: 12, gap: 8 }}>
                <Text style={{ color: ui.ink, fontWeight: '700' }}>
                  {conv.lead.buyerPersona?.fullName || `Lead #${conv.lead.id}`}
                </Text>
                <Text style={{ color: ui.muted, fontSize: 12 }}>
                  {[conv.lead.leadStatus?.name, conv.lead.leadSource?.name].filter(Boolean).join(' · ') || `Lead #${conv.lead.id}`}
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn
                    label="Open lead"
                    compact
                    onPress={() => {
                      setOverlay(null);
                      router.push(`/leads/${conv.lead!.id}`);
                    }}
                  />
                  <Btn
                    label="Unlink"
                    compact
                    variant="secondary"
                    onPress={() => void act(`/inbox/conversations/${chatId}/unlink`)}
                  />
                </View>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                {conv.suggestion?.name ? (
                  <View style={{ backgroundColor: '#FFFAEB', borderRadius: 12, padding: 12, gap: 8 }}>
                    <Text style={{ color: '#93370D' }}>This number may belong to {conv.suggestion.name}.</Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Btn label="Link" compact onPress={() => void act(`/inbox/conversations/${chatId}/suggestion/link`)} />
                      <Btn
                        label="Dismiss"
                        compact
                        variant="secondary"
                        onPress={() => void act(`/inbox/conversations/${chatId}/suggestion/dismiss`)}
                      />
                    </View>
                  </View>
                ) : null}
                <Btn label="Link to a lead" variant="secondary" onPress={() => setOverlay('link')} />
                <Btn label="Create lead" onPress={openLeadForm} />
              </View>
            )}
            {error ? <Text style={{ color: ui.danger }}>{error}</Text> : null}
          </View>
        </Sheet>
      ) : null}

      {overlay === 'quick' ? (
        <Sheet open title="Quick replies" onClose={() => setOverlay(null)}>
          {replies.isLoading ? <ActivityIndicator color={ui.purple} /> : null}
          {!replies.isLoading && (replies.data ?? []).length === 0 ? (
            <Text style={{ color: ui.muted }}>No quick replies yet</Text>
          ) : null}
          {(replies.data ?? []).map((r) => (
            <Pressable
              key={r.id}
              onPress={() => {
                setText(r.message);
                setOverlay(null);
              }}
              style={{ paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: ui.border, gap: 2 }}
            >
              <Text style={{ color: ui.ink, fontWeight: '600' }}>
                {r.shortcut ? `${r.shortcut} · ` : ''}
                {r.title}
              </Text>
              <Text style={{ color: ui.muted, fontSize: 13 }} numberOfLines={2}>
                {r.message}
              </Text>
            </Pressable>
          ))}
        </Sheet>
      ) : null}

      {overlay === 'template' ? (
        <Sheet
          open
          title="Send a template"
          onClose={() => setOverlay(null)}
          tall
          footer={
            <Btn
              label="Send template"
              loading={busy}
              disabled={!template || needed.some((k) => !(vars[k] ?? '').trim())}
              onPress={() => {
                if (!template) return;
                setBusy(true);
                void runSend(
                  () =>
                    messagesApi.action(`/inbox/conversations/${chatId}/template`, {
                      templateId: template.id,
                      variables: vars,
                    }),
                  'Could not send the template',
                  'template'
                ).then((ok) => {
                  setBusy(false);
                  if (ok) setOverlay(null);
                });
              }}
            />
          }
        >
          <View style={{ gap: 10 }}>
            {templates.isLoading ? <ActivityIndicator color={ui.purple} /> : null}
            {!templates.isLoading && (templates.data ?? []).length === 0 ? (
              <Text style={{ color: ui.muted }}>No approved templates yet.</Text>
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
      ) : null}

      {overlay === 'starred' ? (
        <Sheet open title="Starred messages" onClose={() => setOverlay(null)} tall>
          {starred.isLoading ? <ActivityIndicator color={ui.purple} /> : null}
          {!starred.isLoading && (starred.data?.items ?? []).length === 0 ? (
            <Text style={{ color: ui.muted }}>No starred messages. Long-press a message and choose Star.</Text>
          ) : null}
          {(starred.data?.items ?? [])
            .filter((m) => m.type !== 'reaction')
            .map((m) => (
              <Bubble
                key={m.id}
                message={m}
                contactName={name}
                onRetry={() =>
                  void runSend(
                    () => messagesApi.action(`/inbox/messages/${m.id}/retry`),
                    'Could not retry this message'
                  )
                }
                onLongPress={() => openMessage(m)}
                onOpenImage={setViewer}
              />
            ))}
        </Sheet>
      ) : null}

      {overlay === 'link' ? (
        <Sheet open title="Link to a lead" onClose={() => setOverlay(null)} tall>
          <View style={{ gap: 10 }}>
            <Field label="Search leads" value={linkQuery} onChangeText={setLinkQuery} placeholder="Name or phone" autoCapitalize="none" />
            {leadSearch.isFetching ? <ActivityIndicator color={ui.purple} /> : null}
            {(leadSearch.data?.leads ?? []).map((lead) => (
              <MenuRow
                key={lead.id}
                icon="person-outline"
                label={`${lead.name || `Lead #${lead.id}`}${lead.phone ? ` · ${lead.phone}` : ''}`}
                onPress={() =>
                  void act(`/inbox/conversations/${chatId}/link`, { leadId: lead.id }).then((ok) => {
                    if (ok) setOverlay(null);
                  })
                }
              />
            ))}
            {linkQuery.trim().length >= 2 && !leadSearch.isFetching && (leadSearch.data?.leads ?? []).length === 0 ? (
              <Text style={{ color: ui.muted }}>No leads found.</Text>
            ) : null}
            <Btn label="Create a new lead" variant="secondary" onPress={openLeadForm} />
            {error ? <Text style={{ color: ui.danger }}>{error}</Text> : null}
          </View>
        </Sheet>
      ) : null}

      {overlay === 'lead' ? (
        <Sheet
          open
          title="Create lead"
          onClose={() => setOverlay(null)}
          footer={
            <Btn
              label="Create & link"
              loading={busy}
              disabled={!leadForm.firstName.trim() || !leadForm.lastName.trim() || leadForm.phone.trim().length < 7}
              onPress={() => {
                setBusy(true);
                void act(`/inbox/conversations/${chatId}/lead`, {
                  firstName: leadForm.firstName.trim(),
                  lastName: leadForm.lastName.trim(),
                  phone: leadForm.phone.trim(),
                  email: leadForm.email.trim() || undefined,
                }).then((ok) => {
                  setBusy(false);
                  if (ok) setOverlay(null);
                });
              }}
            />
          }
        >
          <View style={{ gap: 10 }}>
            <Field label="First name" value={leadForm.firstName} onChangeText={(v) => setLeadForm((c) => ({ ...c, firstName: v }))} />
            <Field label="Last name" value={leadForm.lastName} onChangeText={(v) => setLeadForm((c) => ({ ...c, lastName: v }))} />
            <Field
              label="Phone"
              value={leadForm.phone}
              onChangeText={(v) => setLeadForm((c) => ({ ...c, phone: v }))}
              keyboardType="phone-pad"
            />
            <Field
              label="Email (optional)"
              value={leadForm.email}
              onChangeText={(v) => setLeadForm((c) => ({ ...c, email: v }))}
              autoCapitalize="none"
              keyboardType="email-address"
            />
            {error ? <Text style={{ color: ui.danger }}>{error}</Text> : null}
          </View>
        </Sheet>
      ) : null}
    </KeyboardAvoidingView>
  );
}
