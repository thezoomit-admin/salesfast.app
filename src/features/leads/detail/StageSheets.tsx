import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { getErrorMessage } from '@/api/client';

import { leadDetailApi } from './api';
import type { LifecycleStageDef } from './model';
import { useLeadUi } from './theme';
import { Btn, CheckRow, Field, Sheet, type IonName } from './ui';

export type StagePlacement = 'past' | 'current' | 'next';

export type StageMoveState = {
  stages: LifecycleStageDef[];
  initialName: string | null;
  placement: StagePlacement;
  reasons: string[];
  note: string;
  historyId: number | null;
  editOnly?: boolean;
  lost?: boolean;
};

export function stageIcon(name: string): IonName {
  const n = name.toLowerCase();
  if (n === 'new') return 'person-add-outline';
  if (n === 'intake') return 'log-in-outline';
  if (n.includes('reachable')) return 'call-outline';
  if (n === 'contacted') return 'call';
  if (n === 'invalid' || n === 'lost' || n.includes('not qualified')) return 'close-circle-outline';
  if (n === 'qualified') return 'person-circle-outline';
  if (n === 'negotiation') return 'hand-left-outline';
  if (n === 'converted') return 'ribbon-outline';
  return 'ellipse-outline';
}

export function StageMoveSheet({
  state,
  currentName,
  leadId,
  version,
  lostReasons,
  accountId,
  onClose,
  onSaved,
  onError,
}: {
  state: StageMoveState;
  currentName?: string | null;
  leadId: number;
  version?: number | null;
  lostReasons: Array<{ id: number; name: string }>;
  accountId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const ui = useLeadUi();
  const [picked, setPicked] = useState<string | null>(state.initialName);
  const [reasons, setReasons] = useState<string[]>(state.reasons);
  const [note, setNote] = useState(state.note);
  const [saving, setSaving] = useState<'move' | 'update' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const target = state.stages.find((s) => s.name.toLowerCase() === (picked ?? '').toLowerCase());
  const sameAsNow = !!target && !!currentName && target.name.toLowerCase() === currentName.trim().toLowerCase();
  const recorded = !!target && !!state.initialName && target.name.toLowerCase() === state.initialName.toLowerCase();
  const options = target?.reasons ?? [];
  const lost = !!state.lost || target?.name.toLowerCase() === 'lost';

  async function save(action: 'move' | 'update') {
    if (!target || saving) return;
    const chosen = options.length ? reasons.filter((r) => options.includes(r)) : [];
    if (lost && chosen.some((r) => r.toLowerCase() === 'other') && !note.trim()) {
      setError('A note is required when the reason is Other');
      return;
    }
    setSaving(action);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        stageName: target.name,
        reasons: lost ? [] : chosen,
        note: note.trim(),
        action,
        historyId: recorded ? state.historyId : null,
        ...(version != null ? { expectedVersion: version } : {}),
      };
      if (lost) {
        body.lostReasonIds = chosen
          .map((n) => lostReasons.find((r) => r.name === n)?.id)
          .filter((v): v is number => v != null);
      }
      await leadDetailApi.applyStage(leadId, body, { accountId });
      onSaved('Stage updated successfully');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not update the stage'));
    } finally {
      setSaving(null);
    }
  }

  const title = target ? `Update Stage to ${target.name}` : 'Select Stage';

  return (
    <Sheet
      open
      title={title}
      onClose={onClose}
      footer={
        target ? (
          <>
            {state.stages.length > 1 ? <Btn label="Back" variant="secondary" onPress={() => setPicked(null)} /> : null}
            <Btn label="Cancel" variant="secondary" onPress={onClose} />
            {state.editOnly || sameAsNow || (state.placement === 'past' && recorded) ? (
              <Btn label="Update" variant="secondary" loading={saving === 'update'} disabled={!!saving} onPress={() => void save('update')} />
            ) : null}
            {!sameAsNow && !state.editOnly ? (
              <Btn
                label={state.placement === 'past' ? `Back to ${target.name}` : 'Save'}
                loading={saving === 'move'}
                disabled={!!saving}
                onPress={() => void save('move')}
              />
            ) : null}
          </>
        ) : undefined
      }
    >
      {!target ? (
        state.stages.map((s) => {
          const current = !!currentName && s.name.toLowerCase() === currentName.trim().toLowerCase();
          const color =
            s.tone === 'negative' ? '#D92D20' : s.tone === 'warning' ? '#DC6803' : current ? ui.purpleDeep : ui.muted;
          return (
            <Pressable
              key={s.name}
              accessibilityRole="button"
              onPress={() => {
                const openingRecorded = !!state.initialName && s.name.toLowerCase() === state.initialName.toLowerCase();
                setReasons(openingRecorded ? state.reasons : []);
                setNote(openingRecorded ? state.note : '');
                setPicked(s.name);
              }}
              style={{
                minHeight: 48,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingHorizontal: 12,
                borderRadius: 10,
                backgroundColor: current ? ui.purpleSoft : 'transparent',
              }}
            >
              <Ionicons name={stageIcon(s.name)} size={20} color={color} />
              <Text style={{ color: current ? ui.purpleDeep : ui.ink, fontWeight: '600', fontSize: 15 }}>{s.name}</Text>
            </Pressable>
          );
        })
      ) : (
        <>
          {options.length ? (
            <View>
              <Text style={{ color: ui.ink, fontWeight: '600', marginBottom: 6 }}>Select Reason</Text>
              {options.map((o) => (
                <CheckRow
                  key={o}
                  label={o}
                  checked={reasons.includes(o)}
                  onPress={() =>
                    setReasons((cur) => (cur.includes(o) ? cur.filter((r) => r !== o) : [...cur, o]))
                  }
                />
              ))}
            </View>
          ) : null}
          <Field
            label="Note (Optional)"
            value={note}
            onChangeText={setNote}
            placeholder="Add a note about this stage change..."
            multiline
            maxLength={4000}
          />
          {error ? <Text style={{ color: ui.danger }}>{error}</Text> : null}
        </>
      )}
    </Sheet>
  );
}

export function ConvertLeadSheet({
  leadName,
  reasons,
  leadId,
  accountId,
  onClose,
  onSaved,
  onError,
}: {
  leadName: string;
  reasons: string[];
  leadId: number;
  accountId: string;
  onClose: () => void;
  onSaved: (message: string) => void;
  onError: (message: string) => void;
}) {
  const ui = useLeadUi();
  const [step, setStep] = useState<'choose' | 'mark'>('choose');
  const [picked, setPicked] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      await leadDetailApi.markConverted(leadId, { reasons: picked, note: note.trim() }, { accountId });
      onSaved('Lead marked converted');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not convert this lead'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      title={step === 'choose' ? 'Convert this lead' : 'Update Stage to Converted'}
      onClose={onClose}
      footer={
        step === 'mark' ? (
          <>
            <Btn label="Cancel" variant="secondary" onPress={onClose} />
            <Btn label="Save" onPress={() => void save()} loading={busy} />
          </>
        ) : (
          <Btn label="Cancel" variant="secondary" onPress={onClose} />
        )
      }
    >
      {step === 'choose' ? (
        <>
          <Text style={{ color: ui.ink, fontSize: 15 }}>How do you want to convert {leadName}?</Text>
          <View
            style={{
              borderWidth: 1,
              borderColor: ui.border,
              borderRadius: 12,
              padding: 14,
              gap: 4,
              opacity: 0.7,
            }}
          >
            <Text style={{ color: ui.ink, fontWeight: '700' }}>Create a booking</Text>
            <Text style={{ color: ui.muted, fontSize: 13, lineHeight: 18 }}>
              Full flow. The Create Booking wizard is available on the web ERP. Use Just mark as Converted here.
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => setStep('mark')}
            style={{
              borderWidth: 1.5,
              borderColor: ui.purple,
              backgroundColor: ui.purpleSoft,
              borderRadius: 12,
              padding: 14,
              gap: 4,
            }}
          >
            <Text style={{ color: ui.purpleDeep, fontWeight: '700' }}>Just mark as Converted</Text>
            <Text style={{ color: ui.muted, fontSize: 13, lineHeight: 18 }}>
              No booking. Moves the lead to Converted with a note and tags, and adds them to your Clients register.
            </Text>
          </Pressable>
        </>
      ) : (
        <>
          {reasons.length ? (
            <View>
              <Text style={{ color: ui.ink, fontWeight: '600', marginBottom: 6 }}>Select Reason</Text>
              {reasons.map((r) => (
                <CheckRow
                  key={r}
                  label={r}
                  checked={picked.includes(r)}
                  onPress={() => setPicked((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]))}
                />
              ))}
            </View>
          ) : null}
          <Field label="Note (Optional)" value={note} onChangeText={setNote} multiline maxLength={4000} />
        </>
      )}
    </Sheet>
  );
}
