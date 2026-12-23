import { onlineManager, useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { getErrorMessage } from '@/api/client';
import { FollowupDateTimeField } from '@/components/leads/FollowupDateTimeField';
import { NoteComposer, appendClipLinks, type VoiceClip } from '@/components/leads/NoteComposer';
import { noteChannelsQuery, updateLead } from '@/features/leads/leadsApi';
import { ADD_NOTE_MUTATION, newLeadWrite, onWriteQueued, type AddNoteVars } from '@/features/leads/leadWrites';
import { useQueryClient } from '@tanstack/react-query';
import type { LeadDetail, LeadNote, LeadStatus, LeadTemperature } from '@/types/api';

import { leadDetailApi } from './api';
import {
  ACTIVITY_TYPES,
  BOOKED_KIND_LABEL,
  FOLLOWUP_KIND_BY_ACTIVITY,
  REMINDER_OPTIONS,
  activityFromNote,
  asDate,
  channelIdFor,
  fmtShort,
  parseActivityFlow,
  ratingOf,
  serializeActivityFlow,
  temperatureOf,
  ymd,
  type ActivityTypeKey,
} from './model';
import { useLeadUi } from './theme';
import { Btn, Pill, Sheet } from './ui';

const TEMPS: Array<{ key: LeadTemperature; label: string; color: string; bg: string }> = [
  { key: 'COLD', label: 'Low', color: '#0BA5EC', bg: '#EFF8FF' },
  { key: 'WARM', label: 'Medium', color: '#D97706', bg: '#FFFBEB' },
  { key: 'HOT', label: 'High', color: '#F04438', bg: '#FFF1F0' },
];

export function AddNotesSheet({
  lead,
  leadName,
  statuses,
  accountId,
  title,
  submitLabel,
  initialActivity,
  editNote,
  onClose,
  onSaved,
  onError,
}: {
  lead: LeadDetail;
  leadName: string;
  statuses: LeadStatus[];
  accountId: string;
  title: string;
  submitLabel: string;
  initialActivity?: ActivityTypeKey;
  editNote?: LeadNote | null;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const ui = useLeadUi();
  const queryClient = useQueryClient();
  const editing = !!editNote?.id;
  const channels = useQuery({ ...noteChannelsQuery, enabled: true });
  const purposes = useQuery({
    queryKey: ['follow-up-purposes'],
    queryFn: leadDetailApi.purposes,
    staleTime: 10 * 60_000,
  });
  const tags = useQuery({
    queryKey: ['lead-labels', 'tags', 'note'],
    queryFn: () => leadDetailApi.labels('tags', 'note'),
  });

  const [rating, setRating] = useState<LeadTemperature | null>(temperatureOf(lead));
  const [activity, setActivity] = useState<ActivityTypeKey>(initialActivity ?? 'phone_call');
  const [note, setNote] = useState('');
  const [clips, setClips] = useState<VoiceClip[]>([]);
  const [recording, setRecording] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [due, setDue] = useState<Date | null>(null);
  const [reminder, setReminder] = useState<number | null>(null);
  const [purpose, setPurpose] = useState<string | null>(null);
  const [tagIds, setTagIds] = useState<number[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset the draft when the edited note changes
    setRating(temperatureOf(lead));
    if (editNote) {
      setActivity(activityFromNote(editNote));
      setNote(parseActivityFlow(editNote.note).rest);
      setIsPrivate(!!editNote.isPrivate);
      setTagIds((editNote.tags ?? []).map((t) => t.id));
      const scheduled = parseActivityFlow(editNote.note).steps.find((s) => /next follow-up/i.test(s.title));
      const raw =
        scheduled?.lines?.find((l) => /^Scheduled for:/i.test(l))?.replace(/^Scheduled for:\s*/i, '').trim() ?? '';
      const year = editNote.followupDate
        ? (asDate(String(editNote.followupDate))?.getFullYear() ?? new Date().getFullYear())
        : new Date(editNote.createdAt).getFullYear();
      const parsed = raw ? new Date(`${raw} ${year}`) : null;
      const day = editNote.followupDate ? asDate(`${String(editNote.followupDate).slice(0, 10)}T00:00:00`) : null;
      setDue(parsed && !Number.isNaN(parsed.getTime()) ? parsed : day);
    } else {
      setActivity(initialActivity ?? 'phone_call');
      setNote('');
      setIsPrivate(false);
      setTagIds([]);
      setDue(null);
    }
    setClips([]);
    setReminder(null);
    setPurpose(null);
    setError(null);
    // Only when the sheet opens for this note.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editNote?.id, initialActivity]);

  const addMutation = useMutation<unknown, unknown, AddNoteVars>({ mutationKey: ADD_NOTE_MUTATION });
  const channelId = channelIdFor(activity, channels.data ?? []);
  const canSave = (!!note.trim() || clips.length > 0) && !recording;
  const stageName = lead.leadStatus?.name;

  const coldCalling = useMemo(() => {
    const sorted = [...statuses].sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
    const cold = sorted.find((s) => /cold\s*call/i.test(s.name));
    const current = sorted.find((s) => s.id === lead.leadStatus?.id);
    if (!cold) return null;
    if (!current || (current.sortOrder ?? 0) < (cold.sortOrder ?? 0)) return cold;
    return null;
  }, [statuses, lead.leadStatus?.id]);

  async function save() {
    if (!canSave || busy) return;
    if (!editing && due && due.getTime() <= Date.now()) {
      setError('Pick a time in the future');
      return;
    }
    if (due && !activity) {
      setError('Set a channel for the follow-up.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const noteText = (await appendClipLinks(note.trim(), clips, { accountId })).trim();
      if (!noteText) {
        setError('A note is required. Please describe this activity before saving.');
        return;
      }
      const followupType = FOLLOWUP_KIND_BY_ACTIVITY[activity];
      const flow = due
        ? serializeActivityFlow([
            {
              title: 'Next Follow-up',
              detail: BOOKED_KIND_LABEL[followupType],
              lines: [`Scheduled for: ${fmtShort(due)}`],
            },
          ])
        : '';

      if (editing && editNote) {
        const otherSteps = parseActivityFlow(editNote.note).steps.filter((s) => !/next follow-up/i.test(s.title));
        const steps = due
          ? [...otherSteps, { title: 'Next Follow-up', detail: BOOKED_KIND_LABEL[followupType], lines: [`Scheduled for: ${fmtShort(due)}`] }]
          : otherSteps;
        const stored = steps.length ? `${noteText}\n\n${serializeActivityFlow(steps)}` : noteText;
        const hadFollowup = !!(editNote.followupDate || editNote.channel);
        await leadDetailApi.updateNote(
          lead.id,
          editNote.id,
          {
            note: stored,
            isPrivate,
            tagIds,
            ...(due || hadFollowup
              ? { channelId: channelId ?? editNote.channel?.id ?? null, followupDate: due ? ymd(due) : null }
              : {}),
          },
          { accountId }
        );
        onSaved('Note updated');
        onClose();
        return;
      }

      const initial = temperatureOf(lead);
      if (rating && rating !== initial && onlineManager.isOnline()) {
        await updateLead(
          lead.id,
          { priority: ratingOf(rating), ...(lead.version != null ? { expectedVersion: lead.version } : {}) },
          { accountId }
        );
      }

      if (coldCalling && onlineManager.isOnline()) {
        await leadDetailApi.applyStage(
          lead.id,
          { stageName: coldCalling.name, reasons: [], note: '', action: 'move' },
          { accountId }
        );
      }

      const vars: AddNoteVars = {
        ...newLeadWrite(accountId, lead.id),
        note: flow ? `${noteText}\n\n${flow}` : noteText,
        isPrivate,
        keepFollowUps: true,
        tagIds,
        ...(channelId != null ? { channelId } : {}),
        ...(due
          ? {
              followupDate: ymd(due),
              followupAt: due.toISOString(),
              followupType,
              ...(reminder != null ? { reminderMinutes: reminder } : {}),
              ...(purpose ? { purpose } : {}),
            }
          : {}),
      };
      onWriteQueued(queryClient, vars.clientId, () => onSaved('Note saved on this device · waiting to sync'));
      addMutation.mutate(vars);
      onSaved('Note saved');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not save note'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      title={title}
      onClose={onClose}
      tall
      footer={
        <>
          <Btn label="Cancel" variant="secondary" onPress={onClose} />
          <Btn label={submitLabel} onPress={() => void save()} disabled={!canSave} loading={busy} />
        </>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: ui.ink, fontSize: 16, fontWeight: '700' }} numberOfLines={1}>
            {leadName}
          </Text>
          <Text style={{ color: ui.muted, fontSize: 12.5 }}>
            {stageName ? stageName : 'Lead'} · {lead.buyerPersona?.phone || '—'}
          </Text>
        </View>
      </View>

      {!editing ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: ui.muted, fontSize: 12, fontWeight: '600' }}>Priority</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {TEMPS.map((t) => (
              <Pill
                key={t.key}
                label={t.label}
                active={rating === t.key}
                color={rating === t.key ? t.color : undefined}
                bg={rating === t.key ? t.bg : undefined}
                border={rating === t.key ? t.color : undefined}
                onPress={() => setRating(t.key)}
              />
            ))}
          </View>
        </View>
      ) : null}

      {(tags.data ?? []).length ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: ui.muted, fontSize: 12, fontWeight: '600' }}>Tags</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {(tags.data ?? []).map((t) => {
              const on = tagIds.includes(t.id);
              return (
                <Pill
                  key={t.id}
                  label={t.name}
                  active={on}
                  onPress={() =>
                    setTagIds((cur) => (on ? cur.filter((id) => id !== t.id) : cur.length >= 10 ? cur : [...cur, t.id]))
                  }
                />
              );
            })}
          </View>
        </View>
      ) : null}

      <Text style={{ color: ui.ink, fontWeight: '600' }}>Note</Text>
      <NoteComposer
        note={note}
        onChangeNote={setNote}
        clips={clips}
        onChangeClips={setClips}
        channels={[]}
        channelId={null}
        onChangeChannel={() => undefined}
        onRecordingChange={setRecording}
        placeholder="Write what was discussed with the lead…"
      />

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Switch
          value={!isPrivate}
          onValueChange={(pub) => setIsPrivate(!pub)}
          trackColor={{ true: ui.purple }}
          accessibilityLabel="Note visibility"
        />
        <Text style={{ flex: 1, color: ui.muted, fontSize: 12.5 }}>
          {isPrivate ? 'Private · Only you and All Leads managers can see this note.' : 'Public · Everyone who can see this lead can read it.'}
        </Text>
      </View>

      <FollowupDateTimeField label="Followup Date" value={due} onChange={setDue} disablePastDays={!editing} />
      {due || editing ? (
        <View style={{ gap: 8 }}>
          <Text style={{ color: ui.ink, fontWeight: '600' }}>Channel</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ACTIVITY_TYPES.map((a) => (
              <Pill key={a.key} label={a.label} active={activity === a.key} onPress={() => setActivity(a.key)} />
            ))}
          </View>
        </View>
      ) : null}

      {!editing ? (
        <>
          <View style={{ gap: 8 }}>
            <Text style={{ color: ui.ink, fontWeight: '600' }}>Reminder</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Pill label="No reminder" active={reminder == null} onPress={() => setReminder(null)} disabled={!due} />
              {REMINDER_OPTIONS.map((o) => (
                <Pill
                  key={o.value}
                  label={o.label}
                  active={reminder === o.value}
                  disabled={!due}
                  onPress={() => setReminder(o.value)}
                />
              ))}
            </View>
          </View>
          <View style={{ gap: 8 }}>
            <Text style={{ color: ui.ink, fontWeight: '600' }}>Meeting Purpose</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Pill label="Select Purpose" active={!purpose} disabled={!due} onPress={() => setPurpose(null)} />
              {(purposes.data ?? []).map((p) => (
                <Pill
                  key={p.key || p.label}
                  label={p.label}
                  active={purpose === p.label}
                  disabled={!due}
                  onPress={() => setPurpose(p.label)}
                />
              ))}
            </View>
          </View>
        </>
      ) : null}
      {error ? <Text style={{ color: ui.danger }}>{error}</Text> : null}
    </Sheet>
  );
}
