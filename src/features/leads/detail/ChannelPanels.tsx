import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';

import { getErrorMessage } from '@/api/client';
import { FollowupDateTimeField } from '@/components/leads/FollowupDateTimeField';
import { pickFromLibrary } from '@/features/messages/ChatMedia';
import { messagesApi } from '@/features/messages/messagesApi';
import { formatPhoneDisplay, openWhatsApp } from '@/utils/phone';

import { leadDetailApi, newKey, type LeadChatRow, type LeadEmailRow } from './api';
import { leadMessageSendFeedback } from './messageSendFeedback';
import { fmtShort } from './model';
import { useLeadUi } from './theme';
import { absoluteUrl, Btn, Card, Empty, Field, MenuRow, Pill, Sheet, Tag } from './ui';

const EMAIL_STATUS: Record<string, { label: string; color: string; bg: string }> = {
  SENDING: { label: 'Sending…', color: '#B45309', bg: '#FFFBEB' },
  SCHEDULED: { label: 'Scheduled', color: '#7C3AED', bg: '#F3EEFF' },
  SENT: { label: 'Sent', color: '#059669', bg: '#ECFDF5' },
  FAILED: { label: 'Failed', color: '#DC2626', bg: '#FEF2F2' },
  CANCELLED: { label: 'Cancelled', color: '#6B7280', bg: '#F3F4F6' },
  DRAFT: { label: 'Draft', color: '#6B7280', bg: '#F3F4F6' },
};

export function EmailPanel({
  leadId,
  defaultTo,
  canEdit,
  autoOpen,
  accountId,
  onToast,
  onError,
  onChanged,
}: {
  leadId: number;
  defaultTo?: string | null;
  canEdit: boolean;
  autoOpen: number;
  accountId: string;
  onToast: (m: string) => void;
  onError: (m: string) => void;
  onChanged: () => void;
}) {
  const ui = useLeadUi();
  const qc = useQueryClient();
  const emails = useQuery({
    queryKey: ['lead-emails', leadId],
    queryFn: () => leadDetailApi.emails(leadId),
    refetchInterval: (q) => ((q.state.data ?? []).some((e) => e.status === 'SENDING') ? 5000 : false),
  });
  const [composing, setComposing] = useState(false);
  const [editing, setEditing] = useState<LeadEmailRow | null>(null);
  const [subject, setSubject] = useState('');
  const [cc, setCc] = useState('');
  const [body, setBody] = useState('');
  const [when, setWhen] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState(newKey);

  const [seenOpen, setSeenOpen] = useState(0);
  if (autoOpen && autoOpen !== seenOpen) {
    setSeenOpen(autoOpen);
    if (canEdit) {
      setEditing(null);
      setComposing(true);
    }
  }

  function close() {
    setComposing(false);
    setEditing(null);
    setSubject('');
    setCc('');
    setBody('');
    setWhen(null);
    setKey(newKey());
  }

  async function refresh() {
    await qc.invalidateQueries({ queryKey: ['lead-emails', leadId] });
    onChanged();
  }

  async function send(scheduled: boolean) {
    if (!subject.trim() || !body.trim()) {
      onError('Subject and message are required');
      return;
    }
    if (scheduled && (!when || when.getTime() <= Date.now())) {
      onError('Pick a time in the future');
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await leadDetailApi.updateEmail(
          editing.id,
          { subject: subject.trim(), body: body.trim(), scheduledAt: when ? when.toISOString() : editing.scheduledAt },
          { accountId }
        );
        onToast('Email updated');
      } else {
        await leadDetailApi.createEmail(
          leadId,
          {
            to: defaultTo || undefined,
            cc: cc.trim() || undefined,
            subject: subject.trim(),
            body: body.trim(),
            scheduledAt: scheduled && when ? when.toISOString() : null,
          },
          key,
          { accountId }
        );
        onToast(scheduled ? 'Email scheduled' : 'Email sent');
      }
      close();
      await refresh();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not send the email'));
    } finally {
      setBusy(false);
    }
  }

  async function act(id: number, action: 'send_now' | 'cancel' | 'retry') {
    try {
      await leadDetailApi.updateEmail(id, { action }, { accountId });
      onToast(action === 'cancel' ? 'Email cancelled' : 'Email sent');
      await refresh();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not update the email'));
    }
  }

  const rows = emails.data ?? [];

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: ui.ink, fontWeight: '700', fontSize: 14 }}>Email</Text>
        {canEdit && !composing ? (
          <Btn label="Compose Email" icon="mail-open-outline" compact onPress={() => setComposing(true)} />
        ) : null}
      </View>
      {composing ? (
        <Card style={{ gap: 10 }}>
          <Field label="To" value={defaultTo || '—'} editable={false} />
          <Field label="Subject" value={subject} onChangeText={setSubject} maxLength={300} />
          {!editing ? (
            <Field label="CC (optional, comma separated)" value={cc} onChangeText={setCc} maxLength={500} autoCapitalize="none" />
          ) : null}
          <Field label="Write the email" value={body} onChangeText={setBody} multiline />
          <FollowupDateTimeField label="Schedule" value={when} onChange={setWhen} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Btn label="Cancel" variant="secondary" onPress={close} />
            {editing ? (
              <Btn label="Save changes" onPress={() => void send(true)} loading={busy} />
            ) : (
              <>
                <Btn label="Schedule Send" variant="secondary" onPress={() => void send(true)} disabled={!when || busy} />
                <Btn label="Send" onPress={() => void send(false)} loading={busy} />
              </>
            )}
          </View>
        </Card>
      ) : null}
      {emails.isLoading ? <Text style={{ color: ui.muted }}>Loading emails…</Text> : null}
      {emails.isError ? (
        <Card>
          <Empty icon="alert-circle-outline" title="Couldn't load emails" body={getErrorMessage(emails.error)} />
          <Btn label="Retry" variant="secondary" onPress={() => void emails.refetch()} />
        </Card>
      ) : null}
      {!emails.isLoading && !emails.isError && rows.length === 0 && !composing ? (
        <Card>
          <Empty icon="mail-outline" title="No emails yet" body="Compose an email to start this conversation." />
        </Card>
      ) : null}
      {rows.map((r) => {
        const st = EMAIL_STATUS[String(r.status ?? '').toUpperCase()] ?? { label: String(r.status ?? 'Draft'), color: ui.muted, bg: ui.subtle };
        return (
          <Card key={r.id} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Text style={{ flex: 1, color: ui.ink, fontWeight: '600' }}>{r.subject || '(No subject)'}</Text>
              <Tag label={st.label} color={st.color} bg={ui.dark ? `${st.color}33` : st.bg} />
            </View>
            <Text style={{ color: ui.muted, fontSize: 13 }} numberOfLines={3}>
              {r.body}
            </Text>
            <Text style={{ color: ui.label, fontSize: 11 }}>
              {r.toEmail}
              {r.cc ? ` · CC ${r.cc}` : ''}
              {r.scheduledAt ? ` · ${fmtShort(r.scheduledAt)}` : r.createdAt ? ` · ${fmtShort(r.createdAt)}` : ''}
            </Text>
            {r.error ? <Text style={{ color: ui.danger, fontSize: 12 }}>{r.error}</Text> : null}
            {canEdit && r.status === 'SCHEDULED' ? (
              <View style={{ flexDirection: 'row', gap: 14 }}>
                <Pressable
                  onPress={() => {
                    setEditing(r);
                    setSubject(r.subject ?? '');
                    setBody(r.body ?? '');
                    setWhen(r.scheduledAt ? new Date(r.scheduledAt) : null);
                    setComposing(true);
                  }}
                >
                  <Text style={{ color: ui.purpleDeep, fontWeight: '600' }}>Edit</Text>
                </Pressable>
                <Pressable onPress={() => void act(r.id, 'send_now')}>
                  <Text style={{ color: ui.purpleDeep, fontWeight: '600' }}>Send Now</Text>
                </Pressable>
                <Pressable onPress={() => void act(r.id, 'cancel')}>
                  <Text style={{ color: ui.muted, fontWeight: '600' }}>Cancel</Text>
                </Pressable>
              </View>
            ) : null}
            {canEdit && r.status === 'FAILED' ? (
              <Pressable onPress={() => void act(r.id, 'retry')}>
                <Text style={{ color: ui.purpleDeep, fontWeight: '600' }}>Retry</Text>
              </Pressable>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}

export type MsgChannel = 'WHATSAPP' | 'MESSENGER' | 'SMS';

function tick(row: LeadChatRow) {
  if (row.direction === 'IN') return null;
  const s = String(row.status).toUpperCase();
  if (s === 'SENDING') return 'time-outline' as const;
  if (s === 'SENT') return 'checkmark' as const;
  if (s === 'DELIVERED') return 'checkmark-done' as const;
  if (s === 'READ') return 'checkmark-done' as const;
  if (s === 'FAILED' || s === 'NOT_SENT') return 'alert-circle' as const;
  return null;
}

export function MessagePanel({
  leadId,
  canEdit,
  leadName,
  phone,
  accountId,
  request,
  onError,
  onToast,
}: {
  leadId: number;
  canEdit: boolean;
  leadName: string;
  phone?: string | null;
  accountId: string;
  request: { channel: MsgChannel; nonce: number } | null;
  onError: (m: string) => void;
  onToast: (m: string) => void;
}) {
  const ui = useLeadUi();
  const router = useRouter();
  const qc = useQueryClient();
  const [channel, setChannel] = useState<MsgChannel>(request?.channel ?? 'WHATSAPP');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<LeadChatRow | null>(null);
  const [attachOpen, setAttachOpen] = useState(false);

  const [seenRequest, setSeenRequest] = useState(request);
  if (request !== seenRequest) {
    setSeenRequest(request);
    if (request) setChannel(request.channel);
  }

  const messages = useQuery({
    queryKey: ['lead-messages', leadId, channel],
    queryFn: () => leadDetailApi.messages(leadId, channel),
    refetchInterval: 30_000,
  });
  const session = useQuery({
    queryKey: ['lead-wa-session', leadId],
    queryFn: () => leadDetailApi.whatsappSession(leadId),
    enabled: channel === 'WHATSAPP',
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (channel !== 'WHATSAPP') return;
    void leadDetailApi.markWhatsAppRead(leadId).catch(() => undefined);
  }, [channel, leadId]);

  const rows = useMemo(
    () =>
      [...(messages.data ?? [])].sort(
        (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      ),
    [messages.data]
  );
  const wa = channel === 'WHATSAPP';
  const historyOnly = wa && !!session.data?.sender && !session.data.sender.canSend;
  const noNumber = wa && session.data?.number ? !session.data.number.hasNumber : wa && !phone;
  const messengerEmpty = channel === 'MESSENGER' && !messages.isLoading && rows.length === 0;
  const conversationId =
    [...rows].reverse().find((r) => r.conversationId)?.conversationId ||
    (wa ? session.data?.conversations?.[0]?.id : null) ||
    null;
  const inboxAvailable = useQuery({
    queryKey: ['inbox', 'available'],
    queryFn: () => messagesApi.available(),
    retry: false,
    staleTime: 5 * 60_000,
  });

  async function send() {
    const body = text.trim();
    if (!body || busy || !canEdit) return;
    setBusy(true);
    try {
      const row = await leadDetailApi.sendMessage(
        leadId,
        { channel, text: body, ...(reply ? { replyTo: reply.id } : {}) },
        newKey(),
        { accountId }
      );
      setText('');
      setReply(null);
      await qc.invalidateQueries({ queryKey: ['lead-messages', leadId, channel] });
      const feedback = leadMessageSendFeedback(channel, row);
      if (!feedback.ok) {
        onError(feedback.error);
        return;
      }
      onToast(feedback.toast);
    } catch (e) {
      onError(getErrorMessage(e, 'Could not send the message'));
    } finally {
      setBusy(false);
    }
  }

  async function attach(source: 'camera' | 'gallery' | 'document' = 'document') {
    if (!canEdit) return;
    let file: { uri: string; name: string; mimeType: string } | null = null;
    try {
      if (source === 'document') {
        const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
        const asset = result.canceled ? null : result.assets?.[0];
        if (!asset) return;
        file = { uri: asset.uri, name: asset.name, mimeType: asset.mimeType || 'application/octet-stream' };
      } else {
        file = await pickFromLibrary(source === 'camera');
        if (!file) return;
      }
    } catch (e) {
      onError(getErrorMessage(e, 'Could not open the picker'));
      return;
    }
    setBusy(true);
    try {
      const row = await leadDetailApi.sendWhatsAppMedia(
        leadId,
        file,
        text.trim(),
        { accountId }
      );
      setText('');
      await qc.invalidateQueries({ queryKey: ['lead-messages', leadId, channel] });
      const feedback = leadMessageSendFeedback('WHATSAPP', row, 'file');
      if (!feedback.ok) {
        onError(feedback.error);
        return;
      }
      onToast(feedback.toast);
    } catch (e) {
      onError(getErrorMessage(e, 'Could not send the file'));
    } finally {
      setBusy(false);
    }
  }

  const headerBg = channel === 'WHATSAPP' ? '#008069' : channel === 'MESSENGER' ? '#7C3AED' : '#344054';

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pill label="WhatsApp" active={channel === 'WHATSAPP'} onPress={() => setChannel('WHATSAPP')} />
        <Pill label="Messenger" active={channel === 'MESSENGER'} onPress={() => setChannel('MESSENGER')} />
        {channel === 'SMS' || request?.channel === 'SMS' ? (
          <Pill label="SMS" active={channel === 'SMS'} onPress={() => setChannel('SMS')} />
        ) : null}
      </View>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <View style={{ backgroundColor: headerBg, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{(leadName || 'L').slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 16 }} numberOfLines={1}>
              {leadName}
            </Text>
            <Text style={{ color: 'rgba(255,255,255,0.85)', fontSize: 12 }}>
              {channel === 'MESSENGER'
                ? 'Messenger'
                : noNumber
                  ? 'No WhatsApp number'
                  : phone
                    ? formatPhoneDisplay(phone)
                    : 'No number'}
            </Text>
          </View>
          {channel !== 'SMS' && inboxAvailable.data === true ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open in Messages"
              onPress={() => router.push(conversationId ? `/messages/${conversationId}` : '/messages')}
              hitSlop={8}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                paddingHorizontal: 8,
                paddingVertical: 6,
                borderRadius: 10,
                backgroundColor: 'rgba(255,255,255,0.18)',
              }}
            >
              <Ionicons name="open-outline" size={14} color="#fff" />
              <Text style={{ color: '#fff', fontSize: 12, fontWeight: '700' }}>Messages</Text>
            </Pressable>
          ) : null}
        </View>
        <View style={{ backgroundColor: wa ? (ui.dark ? '#0B141A' : '#EFEAE2') : ui.subtle, padding: 10, minHeight: 180, gap: 8 }}>
          {messages.isLoading ? <Text style={{ color: ui.muted, textAlign: 'center' }}>Loading…</Text> : null}
          {messages.isError ? (
            <Empty icon="alert-circle-outline" title="Couldn't load messages" body={getErrorMessage(messages.error)} />
          ) : null}
          {messengerEmpty ? (
            <Empty
              icon="chatbubble-ellipses-outline"
              title="Messenger isn't connected"
              body="Messenger isn't set up for this company yet. Connect a Facebook Page in Integrations, and customer chats will show up on this lead."
            />
          ) : null}
          {!messengerEmpty && !messages.isLoading && rows.length === 0 ? (
            <Empty
              icon={channel === 'SMS' ? 'chatbox-outline' : 'logo-whatsapp'}
              title={channel === 'SMS' ? 'No SMS yet' : 'No messages yet'}
              body={channel === 'SMS' ? 'SMS messages with this lead appear here.' : 'WhatsApp messages with this lead appear here.'}
            />
          ) : null}
          {rows.map((r) => {
            const out = r.direction === 'OUT';
            const icon = tick(r);
            const atts = Array.isArray(r.attachments) ? r.attachments : [];
            return (
              <Pressable
                key={r.uid || String(r.id)}
                onLongPress={() => setReply(r)}
                style={{
                  alignSelf: out ? 'flex-end' : 'flex-start',
                  maxWidth: '84%',
                  backgroundColor: out ? (ui.dark ? '#005C4B' : '#D9FDD3') : ui.card,
                  borderRadius: 12,
                  paddingHorizontal: 10,
                  paddingVertical: 7,
                  gap: 4,
                }}
              >
                {r.replyTo ? (
                  <Text style={{ color: ui.muted, fontSize: 12 }} numberOfLines={2}>
                    {r.replyTo.senderName || (r.replyTo.direction === 'OUT' ? 'You' : leadName)}: {r.replyTo.body}
                  </Text>
                ) : null}
                {atts.map((a, i) => (
                  <Pressable
                    key={`${a.url ?? a.name ?? i}`}
                    onPress={() => {
                      const url = absoluteUrl(a.url);
                      if (url) void Linking.openURL(url);
                    }}
                  >
                    <Text style={{ color: ui.purpleDeep, fontSize: 12 }}>
                      {a.name || a.kind || 'Attachment'}
                    </Text>
                  </Pressable>
                ))}
                {r.body ? <Text style={{ color: ui.ink, fontSize: 14 }}>{r.body}</Text> : null}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end' }}>
                  <Text style={{ color: ui.label, fontSize: 10 }}>{fmtShort(r.createdAt)}</Text>
                  {icon ? (
                    <Ionicons
                      name={icon}
                      size={13}
                      color={String(r.status).toUpperCase() === 'READ' ? '#53BDEB' : ui.label}
                    />
                  ) : null}
                </View>
                {r.error ? <Text style={{ color: ui.danger, fontSize: 11 }}>{r.error}</Text> : null}
              </Pressable>
            );
          })}
        </View>
        {historyOnly ? (
          <View style={{ padding: 10, gap: 8 }}>
            <Text style={{ color: ui.muted, fontSize: 12 }}>
              WhatsApp chat history. To reply, use Continue chat on WhatsApp below.
            </Text>
            <Btn
              label="Continue chat on WhatsApp"
              icon="logo-whatsapp"
              onPress={() => void openWhatsApp(phone)}
            />
          </View>
        ) : noNumber ? (
          <Text style={{ padding: 12, color: ui.muted }}>
            This lead has no phone or WhatsApp number. Add one in Contact Info to chat on WhatsApp.
          </Text>
        ) : canEdit && channel !== 'MESSENGER' ? (
          <View style={{ padding: 10, gap: 8 }}>
            {reply ? (
              <Pressable onPress={() => setReply(null)}>
                <Text style={{ color: ui.muted, fontSize: 12 }} numberOfLines={1}>
                  Replying to {reply.body || 'message'} · tap to cancel
                </Text>
              </Pressable>
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
              {wa ? (
                <Pressable accessibilityLabel="Attach file" onPress={() => setAttachOpen(true)} style={{ padding: 8 }}>
                  <Ionicons name="attach" size={20} color={ui.muted} />
                </Pressable>
              ) : null}
              <TextInput
                value={text}
                onChangeText={setText}
                placeholder={channel === 'SMS' ? 'Write an SMS' : 'Type a message'}
                placeholderTextColor={ui.label}
                multiline
                maxLength={4096}
                style={{
                  flex: 1,
                  minHeight: 42,
                  maxHeight: 110,
                  borderWidth: 1,
                  borderColor: ui.border,
                  borderRadius: 18,
                  paddingHorizontal: 12,
                  paddingVertical: 8,
                  color: ui.ink,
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
                  backgroundColor: text.trim() ? ui.purple : ui.subtle,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Ionicons name="send" size={18} color="#fff" />
              </Pressable>
            </View>
          </View>
        ) : null}
      </Card>
      {attachOpen ? (
        <Sheet open title="Attach" onClose={() => setAttachOpen(false)}>
          <MenuRow
            icon="camera-outline"
            label="Camera"
            onPress={() => {
              setAttachOpen(false);
              void attach('camera');
            }}
          />
          <MenuRow
            icon="images-outline"
            label="Photos & videos"
            onPress={() => {
              setAttachOpen(false);
              void attach('gallery');
            }}
          />
          <MenuRow
            icon="document-outline"
            label="Document"
            onPress={() => {
              setAttachOpen(false);
              void attach('document');
            }}
          />
        </Sheet>
      ) : null}
    </View>
  );
}
