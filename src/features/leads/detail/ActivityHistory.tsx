import Ionicons from '@expo/vector-icons/Ionicons';
import { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { blue } from '@/theme';
import type { LeadDetail, LeadNote } from '@/types/api';

import { buildActivityHistory, fmtStamp, noteDeleteMode, type HistoryItem } from './model';
import { useLeadUi } from './theme';
import { Card, Empty, IconBtn, type IonName } from './ui';

function look(title: string, type: string): { icon: IonName; color: string; bg: string } {
  const t = title.toLowerCase();
  if (/follow-up completed$/.test(t) || type === 'followupDone') return { icon: 'checkmark-circle-outline', color: '#12B76A', bg: '#E8F8EF' };
  if (/follow-up (cancelled|deleted)$/.test(t)) return { icon: 'close-circle-outline', color: '#F04438', bg: '#FEF3F2' };
  if (/follow-up/.test(t) || type === 'followup' || type === 'meeting') return { icon: 'calendar-outline', color: '#F79009', bg: '#FFF4E5' };
  if (t.startsWith('document') || type === 'document') return { icon: 'document-outline', color: '#2E90FA', bg: '#EEF4FF' };
  if (t.startsWith('email') || type === 'email') return { icon: 'mail-outline', color: '#2970FF', bg: '#EFF4FF' };
  if (t.startsWith('sms') || type === 'message') return { icon: 'chatbubble-outline', color: '#0E9384', bg: '#E6F7F4' };
  if (t.includes('updated') || type === 'change') return { icon: 'create-outline', color: '#2E90FA', bg: '#EFF4FF' };
  if (t === 'lead assigned') return { icon: 'people-outline', color: blue[500], bg: blue[50] };
  if (t === 'status changed' || type === 'status') return { icon: 'swap-horizontal', color: '#F79009', bg: '#FFF4E5' };
  if (t.includes('whatsapp')) return { icon: 'logo-whatsapp', color: '#12B76A', bg: '#E8F8EF' };
  if (t.startsWith('call') || type === 'call' || t.includes('number changed') || type === 'contact') {
    return { icon: 'call-outline', color: '#2E90FA', bg: '#EFF4FF' };
  }
  if (t.startsWith('manager')) return { icon: 'people-outline', color: blue[500], bg: blue[50] };
  if (/^(group|tag|project)/.test(t)) return { icon: 'pricetag-outline', color: '#667085', bg: '#F2F4F7' };
  return { icon: 'chatbubbles-outline', color: '#12B76A', bg: '#E8F8EF' };
}

export function ActivityHistory({
  lead,
  me,
  canManageAll,
  canEdit,
  onView,
  onDeleteNote,
}: {
  lead: LeadDetail;
  me: string | null;
  canManageAll: boolean;
  canEdit: boolean;
  onView: (item: HistoryItem) => void;
  onDeleteNote: (note: LeadNote, mode: 'self' | 'moderation') => void;
}) {
  const ui = useLeadUi();
  const items = useMemo(() => buildActivityHistory(lead), [lead]);
  const [shown, setShown] = useState(8);
  const [menu, setMenu] = useState<string | null>(null);
  const visible = items.slice(0, shown);
  const remaining = items.length - visible.length;

  return (
    <Card style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="time-outline" size={16} color={ui.success} />
        <Text style={{ flex: 1, color: ui.ink, fontWeight: '700', fontSize: 14 }}>Activity History</Text>
        <Text style={{ color: ui.label, fontSize: 12 }}>{items.length} activities</Text>
      </View>
      {items.length === 0 ? (
        <Empty icon="pulse-outline" title="No activity yet" />
      ) : (
        visible.map((item, index) => {
          const tone = look(item.title, item.type);
          const note = item.noteId != null ? (lead.notes ?? []).find((n) => n.id === item.noteId) : undefined;
          const del = note ? noteDeleteMode(note, me, canManageAll, canEdit) : null;
          return (
            <View key={item.key} style={{ flexDirection: 'row', gap: 10 }}>
              <View style={{ alignItems: 'center', width: 36 }}>
                <View
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    backgroundColor: ui.dark ? `${tone.color}33` : tone.bg,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Ionicons name={tone.icon} size={16} color={tone.color} />
                </View>
                {index < visible.length - 1 ? (
                  <View style={{ flex: 1, width: 2, backgroundColor: ui.dark ? '#1F3A2C' : '#D1FAE5', marginTop: 4 }} />
                ) : null}
              </View>
              <View style={{ flex: 1, paddingBottom: 10, gap: 3 }}>
                <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6 }}>
                  <Text style={{ flex: 1, color: ui.ink, fontWeight: '700', fontSize: 14 }}>{item.title}</Text>
                  <IconBtn icon="ellipsis-vertical" label="More" onPress={() => setMenu((m) => (m === item.key ? null : item.key))} />
                </View>
                <Text style={{ color: ui.label, fontSize: 12 }}>{fmtStamp(item.date)}</Text>
                {item.body ? (
                  <Text style={{ color: ui.muted, fontSize: 13, lineHeight: 19 }}>{item.body}</Text>
                ) : null}
                <Text style={{ color: ui.label, fontSize: 11 }}>by {item.by || 'System'}</Text>
                {menu === item.key ? (
                  <View style={{ flexDirection: 'row', gap: 12, paddingTop: 4 }}>
                    <Pressable onPress={() => { setMenu(null); onView(item); }}>
                      <Text style={{ color: ui.purpleDeep, fontWeight: '600' }}>View</Text>
                    </Pressable>
                    {note && del ? (
                      <Pressable onPress={() => { setMenu(null); onDeleteNote(note, del); }}>
                        <Text style={{ color: ui.danger, fontWeight: '600' }}>Delete</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            </View>
          );
        })
      )}
      {items.length > 8 ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setShown(remaining > 0 ? shown + 10 : 8)}
          style={{ alignItems: 'center', paddingVertical: 8 }}
        >
          <Text style={{ color: ui.purpleDeep, fontWeight: '600' }}>
            {remaining > 0 ? `Load more · ${remaining} remaining` : 'Show less'}
          </Text>
        </Pressable>
      ) : null}
    </Card>
  );
}
