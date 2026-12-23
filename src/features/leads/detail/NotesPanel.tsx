import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import type { LeadNote } from '@/types/api';

import { leadDetailApi } from './api';
import {
  fmtStamp,
  isCallHistoryNote,
  isSourceNote,
  isSystemFlowNote,
  noteDeleteMode,
  parseActivityFlow,
  splitNoteLinks,
} from './model';
import { useLeadUi } from './theme';
import { absoluteUrl, Card, Empty, IconBtn, Pill, Tag } from './ui';

function isUserNote(n: LeadNote) {
  const text = String(n.note ?? '');
  if (!n.createdAt || !text.trim()) return false;
  if (isSystemFlowNote(text) || isCallHistoryNote(n)) return false;
  if (/^\[(Meeting|Email|Status Change|Lost Reason|Presentation)/i.test(text)) return false;
  return true;
}

export function NotesPanel({
  notes,
  me,
  canManageAll,
  canEdit,
  onEdit,
  onDelete,
}: {
  notes: LeadNote[];
  me: string | null;
  canManageAll: boolean;
  canEdit: boolean;
  onEdit: (n: LeadNote) => void;
  onDelete: (n: LeadNote, mode: 'self' | 'moderation') => void;
}) {
  const ui = useLeadUi();
  const [filter, setFilter] = useState<number[]>([]);
  const [untagged, setUntagged] = useState(false);
  const [menu, setMenu] = useState<number | null>(null);
  const tags = useQuery({
    queryKey: ['lead-labels', 'tags', 'note'],
    queryFn: () => leadDetailApi.labels('tags', 'note'),
  });

  const rows = useMemo(() => {
    return [...notes]
      .filter(isUserNote)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .sort((a, b) => Number(isSourceNote(b.note)) - Number(isSourceNote(a.note)));
  }, [notes]);

  const filterTags = useMemo(() => {
    const map = new Map<number, { id: number; name: string; color?: string | null }>();
    for (const t of tags.data ?? []) map.set(t.id, t);
    for (const n of rows) for (const t of n.tags ?? []) if (!map.has(t.id)) map.set(t.id, t);
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [tags.data, rows]);

  const userNotes = rows.filter((n) => !isSourceNote(n.note));
  const visible = rows.filter((n) => {
    if (isSourceNote(n.note)) return true;
    if (!filter.length && !untagged) return true;
    const ids = (n.tags ?? []).map((t) => t.id);
    if (untagged && ids.length === 0) return true;
    return filter.some((id) => ids.includes(id));
  });

  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: ui.ink, fontWeight: '700', fontSize: 14 }}>Notes</Text>
        <Text style={{ color: ui.label, fontSize: 12 }}>{userNotes.length} notes</Text>
      </View>
      {filterTags.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {filterTags.map((t) => (
            <Pill
              key={t.id}
              label={`${t.name} (${userNotes.filter((n) => (n.tags ?? []).some((x) => x.id === t.id)).length})`}
              active={filter.includes(t.id)}
              onPress={() => setFilter((cur) => (cur.includes(t.id) ? cur.filter((id) => id !== t.id) : [...cur, t.id]))}
            />
          ))}
          <Pill
            label={`Untagged (${userNotes.filter((n) => !(n.tags ?? []).length).length})`}
            active={untagged}
            onPress={() => setUntagged((v) => !v)}
          />
          {filter.length || untagged ? (
            <Pill label="Clear" onPress={() => { setFilter([]); setUntagged(false); }} />
          ) : null}
        </View>
      ) : null}
      {userNotes.length === 0 && visible.every((n) => isSourceNote(n.note)) ? (
        <Card>
          <Empty
            icon="reader-outline"
            title="No notes yet"
            body="Notes you add with Add Note — text, voice or files — will appear here."
          />
        </Card>
      ) : null}
      {visible.map((n) => {
        const source = isSourceNote(n.note);
        const parsed = parseActivityFlow(n.note);
        const { plain, links } = splitNoteLinks(parsed.rest);
        const canEditNote = canEdit && !!me && String(n.addedBy ?? '') === me && !source;
        const del = source ? null : noteDeleteMode(n, me, canManageAll, canEdit);
        const channel = n.channel?.name;
        return (
          <Card key={n.id} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: ui.ink, fontWeight: '700', fontSize: 15 }}>
                  {source ? 'Source Note' : 'Note Added'}{' '}
                  {!source ? (
                    <Text style={{ color: '#3B6FF5', fontWeight: '600', fontSize: 13 }}>{n.addedByName || 'System'}</Text>
                  ) : null}
                </Text>
                <Text style={{ color: ui.label, fontSize: 12 }}>
                  {fmtStamp(n.createdAt)}
                  {n.editedAt ? ' · Edited' : ''}
                </Text>
              </View>
              {n.isPrivate ? <Tag label="Private" color="#475467" bg={ui.subtle} /> : null}
              {canEditNote || del ? (
                <IconBtn icon="ellipsis-vertical" label="Note actions" onPress={() => setMenu((m) => (m === n.id ? null : n.id))} />
              ) : null}
            </View>
            {menu === n.id ? (
              <View style={{ flexDirection: 'row', gap: 16 }}>
                {canEditNote ? (
                  <Pressable onPress={() => { setMenu(null); onEdit(n); }}>
                    <Text style={{ color: ui.purpleDeep, fontWeight: '600' }}>Edit</Text>
                  </Pressable>
                ) : null}
                {del ? (
                  <Pressable onPress={() => { setMenu(null); onDelete(n, del); }}>
                    <Text style={{ color: ui.danger, fontWeight: '600' }}>Delete</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
            {channel || n.followupDate ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {channel ? <Tag label={`Follow-up channel: ${channel}`} color="#1D4ED8" bg={ui.dark ? '#1E3A5F' : '#EFF4FF'} /> : null}
                {n.followupDate ? (
                  <Tag label={`Schedule: ${fmtStamp(n.followupDate)}`} color="#067647" bg={ui.dark ? '#143528' : '#ECFDF3'} />
                ) : null}
              </View>
            ) : null}
            {plain ? <Text style={{ color: ui.ink, fontSize: 14, lineHeight: 20 }}>{plain}</Text> : null}
            {links.map((l) => (
              <Pressable
                key={`${l.url}-${l.label}`}
                onPress={() => {
                  const url = absoluteUrl(l.url);
                  if (url) void Linking.openURL(url);
                }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <Ionicons name={l.audio ? 'mic-outline' : 'attach-outline'} size={14} color={ui.purpleDeep} />
                <Text style={{ color: ui.purpleDeep, fontWeight: '600' }}>{l.label}</Text>
              </Pressable>
            ))}
            {(n.tags ?? []).length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(n.tags ?? []).map((t) => (
                  <Tag key={t.id} label={t.name} color={t.color || ui.purpleDeep} bg={ui.purpleSoft} />
                ))}
              </View>
            ) : null}
          </Card>
        );
      })}
    </View>
  );
}
