import { useState } from 'react';
import { Text, View } from 'react-native';

import { FollowupDateTimeField } from '@/components/leads/FollowupDateTimeField';
import { NoteComposer, appendClipLinks, type VoiceClip } from '@/components/leads/NoteComposer';
import { getErrorMessage } from '@/api/client';

import { leadDetailApi, type FollowUpKind, type FollowUpOutcome, type FollowUpRow } from './api';
import {
  FOLLOWUP_KINDS,
  LOST_OUTCOMES,
  NEXT_REQUIRED_OUTCOMES,
  asDate,
  fmtDayLong,
  hm,
  kindMeta,
  outcomesFor,
  quickPicks,
  ymd,
} from './model';
import { useLeadUi } from './theme';
import { Btn, CheckRow, Field, Pill, Sheet } from './ui';

type Common = {
  followUp: FollowUpRow | null;
  accountId: string;
  onClose: () => void;
  onDone: (message: string) => void;
  onError: (message: string) => void;
};

export function CompleteFollowupSheet({
  followUp,
  accountId,
  onClose,
  onDone,
  onError,
  onMarkLost,
  canScheduleNext,
}: Common & { onMarkLost: () => void; canScheduleNext: boolean }) {
  const ui = useLeadUi();
  const [outcome, setOutcome] = useState<FollowUpOutcome | null>(null);
  const [note, setNote] = useState(followUp?.note ?? '');
  const [clips, setClips] = useState<VoiceClip[]>([]);
  const [recording, setRecording] = useState(false);
  const [nextKind, setNextKind] = useState<FollowUpKind>(followUp?.kind ?? 'CALL');
  const [when, setWhen] = useState<Date | null>(null);
  const [noNext, setNoNext] = useState(false);
  const [markLost, setMarkLost] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!followUp) return null;
  const required = !!outcome && NEXT_REQUIRED_OUTCOMES.includes(outcome);
  const lostOutcome = !!outcome && LOST_OUTCOMES.includes(outcome);
  const scheduling = canScheduleNext && !!outcome && !noNext;
  const base = followUp.dueIsDateOnly ? null : asDate(followUp.dueAt);

  async function save() {
    if (!followUp || !outcome || busy) return;
    if (scheduling && !when) {
      setError('Please select a date and time.');
      return;
    }
    if (scheduling && when && when.getTime() <= Date.now()) {
      setError('Pick a time in the future');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const text = await appendClipLinks(note.trim(), clips, { accountId });
      const now = new Date();
      await leadDetailApi.followUpAction(
        followUp.id,
        {
          action: 'complete',
          date: ymd(now),
          time: hm(now),
          note: text || null,
          outcome,
          next:
            scheduling && when
              ? { type: nextKind, date: ymd(when), time: hm(when), reminderMinutes: 10 }
              : null,
        },
        { accountId }
      );
      onDone(scheduling ? 'Follow-up completed and next follow-up scheduled' : 'Follow-up completed');
      onClose();
      if (markLost) onMarkLost();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not complete the follow-up'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      title="Complete follow-up"
      onClose={onClose}
      tall
      footer={
        <>
          <Btn label="Cancel" variant="secondary" onPress={onClose} />
          <Btn
            label={scheduling ? 'Complete & schedule' : 'Complete'}
            onPress={() => void save()}
            disabled={!outcome || recording}
            loading={busy}
          />
        </>
      }
    >
      <Text style={{ color: ui.ink, fontWeight: '700' }}>What happened? *</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {outcomesFor(followUp.kind).map((o) => (
          <Pill
            key={o.key}
            label={o.label}
            active={outcome === o.key}
            color={o.color}
            bg={outcome === o.key ? o.bg : ui.card}
            border={outcome === o.key ? o.color : ui.border}
            onPress={() => {
              setOutcome(o.key);
              setNoNext(LOST_OUTCOMES.includes(o.key));
              if (!LOST_OUTCOMES.includes(o.key)) setMarkLost(false);
            }}
          />
        ))}
      </View>
      <NoteComposer
        note={note}
        onChangeNote={setNote}
        clips={clips}
        onChangeClips={setClips}
        channels={[]}
        channelId={null}
        onChangeChannel={() => undefined}
        onRecordingChange={setRecording}
        placeholder="Write a note…"
      />
      {outcome && canScheduleNext ? (
        <View style={{ gap: 10 }}>
          <Text style={{ color: ui.ink, fontWeight: '700' }}>
            Next follow-up{required ? ' *' : ''}
          </Text>
          {required ? (
            <Text style={{ color: ui.muted, fontSize: 12.5 }}>Required so this lead doesn&apos;t go cold</Text>
          ) : (
            <CheckRow label="No follow-up needed" checked={noNext} onPress={() => setNoNext((v) => !v)} />
          )}
          {lostOutcome ? (
            <CheckRow
              label="Mark lead as Lost — you'll pick the Lost reasons next."
              checked={markLost}
              onPress={() => setMarkLost((v) => !v)}
            />
          ) : null}
          {scheduling ? (
            <>
              <Text style={{ color: ui.muted, fontSize: 12, fontWeight: '600' }}>Type</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {FOLLOWUP_KINDS.map((k) => (
                  <Pill
                    key={k.key}
                    label={k.label}
                    active={nextKind === k.key}
                    color={nextKind === k.key ? k.color : undefined}
                    bg={nextKind === k.key ? k.bg : undefined}
                    border={nextKind === k.key ? k.color : undefined}
                    onPress={() => setNextKind(k.key)}
                  />
                ))}
              </View>
              <Text style={{ color: ui.muted, fontSize: 12, fontWeight: '600' }}>When</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {quickPicks(base).map((q) => (
                  <Pill
                    key={q.key}
                    label={q.label}
                    active={when?.getTime() === q.value.getTime()}
                    onPress={() => setWhen(q.value)}
                  />
                ))}
              </View>
              <FollowupDateTimeField label="Date & time" value={when} onChange={setWhen} />
            </>
          ) : null}
        </View>
      ) : null}
      {error ? <Text style={{ color: ui.danger }}>{error}</Text> : null}
    </Sheet>
  );
}

const RESCHEDULE_REASONS = ['Lead asked for later', "Couldn't reach", 'I was busy', 'Other'];
const CANCEL_REASONS = ['Lead asked to stop', 'Lead closed (Won/Lost)', 'Duplicate', 'Created by mistake', 'Other'];

export function RescheduleFollowupSheet({ followUp, accountId, onClose, onDone, onError }: Common) {
  const ui = useLeadUi();
  const [when, setWhen] = useState<Date | null>(() => {
    if (!followUp) return null;
    const due = asDate(followUp.dueAt);
    const now = Date.now();
    if (due && due.getTime() > now) return due;
    if (!due) return null;
    const today = new Date(now);
    today.setHours(due.getHours(), due.getMinutes(), 0, 0);
    if (today.getTime() <= now) today.setDate(today.getDate() + 1);
    return today;
  });
  const [openedAt] = useState(() => Date.now());
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!followUp) return null;
  const overdue = followUp.displayStatus === 'MISSED' || (asDate(followUp.dueAt)?.getTime() ?? 0) < openedAt;
  const kind = kindMeta(followUp.kind);

  async function save() {
    if (!followUp || busy) return;
    if (!when) return setError('Please select a date and time.');
    if (when.getTime() <= Date.now()) return setError('Pick a time in the future');
    setBusy(true);
    try {
      const why = reason === 'Other' ? other.trim() || 'Other' : reason;
      await leadDetailApi.followUpAction(
        followUp.id,
        { action: 'reschedule', date: ymd(when), time: hm(when), reason: why },
        { accountId }
      );
      onDone('Follow-up rescheduled');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not reschedule the follow-up'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      title="Reschedule follow-up"
      onClose={onClose}
      footer={
        <>
          <Btn label="Cancel" variant="secondary" onPress={onClose} />
          <Btn label="Reschedule" onPress={() => void save()} loading={busy} />
        </>
      }
    >
      <Text style={{ color: overdue ? ui.danger : ui.muted, fontSize: 13 }}>
        {kind.label} · {overdue ? 'Was due' : 'Currently'} {fmtDayLong(followUp.dueAt, followUp.dueIsDateOnly)}
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {quickPicks(followUp.dueIsDateOnly ? null : asDate(followUp.dueAt)).map((q) => (
          <Pill key={q.key} label={q.label} active={when?.getTime() === q.value.getTime()} onPress={() => setWhen(q.value)} />
        ))}
      </View>
      <FollowupDateTimeField label="New date & time *" value={when} onChange={setWhen} />
      <Text style={{ color: ui.muted, fontSize: 12, fontWeight: '600' }}>Reason (optional)</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {RESCHEDULE_REASONS.map((r) => (
          <Pill key={r} label={r} active={reason === r} onPress={() => setReason((cur) => (cur === r ? null : r))} />
        ))}
      </View>
      {reason === 'Other' ? <Field label="Other reason" value={other} onChangeText={setOther} /> : null}
      {error ? <Text style={{ color: ui.danger }}>{error}</Text> : null}
    </Sheet>
  );
}

export function CancelFollowupSheet({ followUp, accountId, onClose, onDone, onError }: Common) {
  const ui = useLeadUi();
  const [reason, setReason] = useState<string | null>(null);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  if (!followUp) return null;
  const ready = !!reason && (reason !== 'Other' || !!other.trim());

  async function save() {
    if (!followUp || !ready || busy) return;
    setBusy(true);
    try {
      const why = reason === 'Other' ? `Other: ${other.trim()}`.slice(0, 200) : reason;
      await leadDetailApi.followUpAction(followUp.id, { action: 'cancel', reason: why }, { accountId });
      onDone('Follow-up cancelled');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not cancel the follow-up'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      title="Cancel this follow-up?"
      onClose={onClose}
      footer={
        <>
          <Btn label="Keep it" variant="secondary" onPress={onClose} />
          <Btn label="Cancel follow-up" variant="danger" onPress={() => void save()} disabled={!ready} loading={busy} />
        </>
      }
    >
      <Text style={{ color: ui.muted }}>It moves to Past follow-ups and its reminders stop.</Text>
      <Text style={{ color: ui.ink, fontWeight: '600' }}>Reason *</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {CANCEL_REASONS.map((r) => (
          <Pill key={r} label={r} active={reason === r} onPress={() => setReason(r)} />
        ))}
      </View>
      {reason === 'Other' ? (
        <Field label="Why is it cancelled?" value={other} onChangeText={setOther} maxLength={200} multiline />
      ) : null}
    </Sheet>
  );
}

export function DeleteFollowupSheet({
  followUp,
  mode,
  accountId,
  onClose,
  onDone,
  onError,
}: Common & { mode: 'own' | 'moderation' }) {
  const ui = useLeadUi();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  if (!followUp) return null;
  const ready = mode === 'own' || !!reason.trim();

  async function save() {
    if (!followUp || !ready || busy) return;
    setBusy(true);
    try {
      await leadDetailApi.deleteFollowUp(followUp.id, mode === 'moderation' ? reason.trim() : null, { accountId });
      onDone('Follow-up deleted');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not delete the follow-up'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      title="Delete this follow-up?"
      onClose={onClose}
      footer={
        <>
          <Btn label="Keep it" variant="secondary" onPress={onClose} />
          <Btn label="Delete" variant="danger" onPress={() => void save()} disabled={!ready} loading={busy} />
        </>
      }
    >
      <Text style={{ color: ui.muted }}>
        Only for a follow-up created by mistake. To stop it, cancel it instead.
      </Text>
      {mode === 'moderation' ? (
        <Field
          label="Reason *"
          placeholder="Why are you deleting someone else's follow-up?"
          value={reason}
          onChangeText={setReason}
          maxLength={300}
          multiline
        />
      ) : null}
    </Sheet>
  );
}
