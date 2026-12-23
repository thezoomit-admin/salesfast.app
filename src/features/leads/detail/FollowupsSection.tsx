import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import type { FollowUpKind, FollowUpRow } from './api';
import {
  FOLLOWUP_KINDS,
  FOLLOWUP_STATUS,
  asDate,
  countdownLabel,
  countdownParts,
  fmtDayLong,
  fmtLongDay,
  fmtShort,
  followupDeleteMode,
  isOpenFollowup,
  kindMeta,
  outcomeMeta,
  plainNote,
  reminderLabel,
  scheduledTitle,
} from './model';
import { useLeadUi } from './theme';
import { Btn, Card, Empty, IconBtn, Tag, type IonName } from './ui';

export function kindIcon(kind?: string | null): IonName {
  switch (kind) {
    case 'SMS':
      return 'chatbubble-outline';
    case 'MEETING':
      return 'people-outline';
    case 'PROJECT_VISIT':
      return 'business-outline';
    case 'OFFICE_VISIT':
      return 'briefcase-outline';
    default:
      return 'call-outline';
  }
}

export type FollowupActions = {
  onComplete: (f: FollowUpRow) => void;
  onReschedule: (f: FollowUpRow) => void;
  onCancel: (f: FollowUpRow) => void;
  onDelete: (f: FollowUpRow, mode: 'own' | 'moderation') => void;
  onSetNew: () => void;
};

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [active]);
  return now;
}

function Countdown({ dueAt }: { dueAt: string }) {
  const ui = useLeadUi();
  const now = useNow(true);
  const parts = countdownParts(dueAt, now);
  const labels = ['DAYS', 'HOURS', 'MINUTES', 'SECONDS'];
  return (
    <View accessibilityLabel="Time left" style={{ flexDirection: 'row', gap: 6 }}>
      {parts.map((p, i) => (
        <View key={labels[i]} style={{ alignItems: 'center', gap: 2 }}>
          <View
            style={{
              minWidth: 36,
              height: 30,
              borderRadius: 6,
              backgroundColor: ui.purpleSoft,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: ui.purpleDeep, fontWeight: '700', fontSize: 14 }}>{p}</Text>
          </View>
          <Text style={{ color: ui.label, fontSize: 9, fontWeight: '600' }}>{labels[i]}</Text>
        </View>
      ))}
    </View>
  );
}

function KindBadge({ kind }: { kind: FollowUpKind }) {
  const ui = useLeadUi();
  const meta = kindMeta(kind);
  return (
    <View
      style={{
        width: 36,
        height: 36,
        borderRadius: 18,
        backgroundColor: ui.dark ? `${meta.color}33` : meta.bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons name={kindIcon(kind)} size={16} color={meta.color} />
    </View>
  );
}

export function FollowupCard({
  row,
  canAct,
  me,
  canManageAll,
  actions,
  compact,
}: {
  row: FollowUpRow;
  canAct: boolean;
  me: string | null;
  canManageAll: boolean;
  actions: FollowupActions;
  compact?: boolean;
}) {
  const ui = useLeadUi();
  const [menu, setMenu] = useState(false);
  const now = useNow(isOpenFollowup(row.displayStatus));
  const status = FOLLOWUP_STATUS[row.displayStatus] ?? FOLLOWUP_STATUS.IN_SCHEDULE;
  const kind = kindMeta(row.kind);
  const open = isOpenFollowup(row.displayStatus);
  const upcoming = open && row.displayStatus === 'IN_SCHEDULE' && (asDate(row.dueAt)?.getTime() ?? 0) > now;
  const del = followupDeleteMode(row, me, canManageAll);
  const outcome = outcomeMeta(row.outcome, row.kind);
  const note = plainNote(row.note);
  const showMenu = canAct && row.displayStatus !== 'COMPLETED';

  return (
    <Card style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <KindBadge kind={row.kind} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: ui.ink, fontWeight: '700', fontSize: 14 }}>
            {compact ? fmtDayLong(row.dueAt, row.dueIsDateOnly) : scheduledTitle(row.kind)}
          </Text>
          <Text style={{ color: ui.muted, fontSize: 12 }}>
            {compact ? kind.label : `Scheduled Create by ${row.createdByName || row.assignedUserName || '—'}`}
          </Text>
        </View>
        <Tag
          label={status.label}
          color={status.color}
          bg={ui.dark ? `${status.color}33` : status.bg}
        />
        {showMenu ? (
          <IconBtn icon="ellipsis-vertical" label="Follow-up actions" onPress={() => setMenu((v) => !v)} />
        ) : null}
      </View>
      {menu ? (
        <View style={{ borderTopWidth: 1, borderTopColor: ui.border, paddingTop: 6, gap: 4 }}>
          {open ? (
            <>
              <Btn label="Complete" variant="ghost" icon="checkmark" onPress={() => { setMenu(false); actions.onComplete(row); }} />
              <Btn label="Reschedule" variant="ghost" icon="calendar-outline" onPress={() => { setMenu(false); actions.onReschedule(row); }} />
            </>
          ) : null}
          {open ? (
            <Btn label="Cancel follow-up" variant="ghost" icon="close-circle-outline" onPress={() => { setMenu(false); actions.onCancel(row); }} />
          ) : null}
          {del ? (
            <Btn label="Delete" variant="ghost" icon="trash-outline" onPress={() => { setMenu(false); actions.onDelete(row, del); }} />
          ) : null}
        </View>
      ) : null}
      {!compact ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="calendar-outline" size={14} color={ui.muted} />
          <Text style={{ color: ui.ink, fontSize: 13 }}>
            {fmtLongDay(row.dueAt, !row.dueIsDateOnly)}
          </Text>
        </View>
      ) : null}
      {row.rescheduleCount ? (
        <Text style={{ color: '#C2410C', fontSize: 12 }}>
          Rescheduled{row.rescheduleCount > 1 ? ` ${row.rescheduleCount}×` : ''}
          {row.rescheduleHistory?.[0]?.fromDueAt ? ` · Originally ${fmtShort(row.rescheduleHistory[0].fromDueAt, row.rescheduleHistory[0].fromDateOnly)}` : ''}
        </Text>
      ) : null}
      <Text style={{ color: ui.muted, fontSize: 13 }} numberOfLines={compact ? 2 : 3}>
        {note || 'No note added'}
      </Text>
      {open && upcoming ? <Countdown dueAt={row.dueAt} /> : null}
      {open && !upcoming ? (
        <Text style={{ color: row.displayStatus === 'MISSED' ? ui.danger : ui.muted, fontSize: 12 }}>
          {countdownLabel(row.dueAt, now)}
        </Text>
      ) : null}
      {row.displayStatus === 'COMPLETED' ? (
        <Text style={{ color: ui.success, fontSize: 12 }}>
          Completed {fmtShort(row.doneAt)} by {row.doneByName || '—'}
          {outcome ? ` · ${outcome.label}` : ''}
        </Text>
      ) : null}
      {row.displayStatus === 'CANCELLED' ? (
        <Text style={{ color: ui.muted, fontSize: 12 }}>
          Cancelled {fmtShort(row.cancelledAt)} by {row.cancelledByName || '—'}
          {row.cancelReason ? ` · ${row.cancelReason}` : ''}
        </Text>
      ) : null}
      <Text style={{ color: ui.label, fontSize: 11 }}>
        {[
          row.projectName ? `Project: ${row.projectName}` : null,
          row.purpose ? row.purpose : null,
          open ? reminderLabel(row.reminderMinutes) : null,
          `Set by ${row.createdByName || '—'}`,
        ]
          .filter(Boolean)
          .join(' · ')}
      </Text>
      {canAct && open ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn label="Complete" icon="checkmark" compact onPress={() => actions.onComplete(row)} style={{ flex: 1 }} />
          <Btn label="Reschedule" icon="calendar-outline" variant="secondary" compact onPress={() => actions.onReschedule(row)} style={{ flex: 1 }} />
        </View>
      ) : null}
    </Card>
  );
}

export function FollowupsSection({
  rows,
  canAct,
  me,
  canManageAll,
  actions,
  meetings,
  loading,
  expandSignal,
}: {
  rows: FollowUpRow[];
  canAct: boolean;
  me: string | null;
  canManageAll: boolean;
  actions: FollowupActions;
  meetings?: boolean;
  loading?: boolean;
  expandSignal?: number;
}) {
  const ui = useLeadUi();
  const [openScheduled, setOpenScheduled] = useState(!!meetings);
  const [seenExpand, setSeenExpand] = useState(expandSignal);
  if (expandSignal !== seenExpand) {
    setSeenExpand(expandSignal);
    if (expandSignal) setOpenScheduled(true);
  }
  const [openPast, setOpenPast] = useState(true);
  const scoped = meetings
    ? rows.filter((r) => r.kind === 'MEETING' || r.kind === 'PROJECT_VISIT' || r.kind === 'OFFICE_VISIT')
    : rows;
  const open = scoped.filter((r) => isOpenFollowup(r.displayStatus)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const closed = scoped.filter((r) => !isOpenFollowup(r.displayStatus));
  const counts = FOLLOWUP_KINDS.map((k) => ({
    ...k,
    count: rows.filter((r) => r.kind === k.key).length,
  }));

  return (
    <View style={{ gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: openScheduled }}
        onPress={() => setOpenScheduled((v) => !v)}
        style={{
          minHeight: 44,
          borderRadius: 12,
          borderWidth: 1,
          borderColor: openScheduled ? ui.purpleBorder : ui.border,
          backgroundColor: openScheduled ? ui.purpleSoft : ui.card,
          paddingHorizontal: 12,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <Ionicons name={openScheduled ? 'chevron-down' : 'chevron-forward'} size={16} color={ui.purpleDeep} />
        <Text style={{ flex: 1, color: ui.ink, fontWeight: '700', fontSize: 14 }}>
          Scheduled Activity ({open.length})
        </Text>
        <Text style={{ color: ui.purpleDeep, fontWeight: '600', fontSize: 13 }}>{openScheduled ? 'Hide' : 'View'}</Text>
      </Pressable>
      {openScheduled ? (
        <View style={{ gap: 8 }}>
          {canAct ? (
            <Btn
              label={open.length ? '+ Add Another Follow-up' : meetings ? 'Set Meeting' : '+ Set New Follow-up'}
              variant="secondary"
              onPress={actions.onSetNew}
            />
          ) : null}
          {loading ? (
            <Text style={{ color: ui.muted }}>Loading follow-ups…</Text>
          ) : open.length === 0 ? (
            <Card>
              <Empty
                icon={meetings ? 'calendar-outline' : 'calendar-outline'}
                title={meetings ? 'No meetings or visits scheduled' : 'No follow-up scheduled'}
                body={
                  meetings
                    ? 'Book a meeting, project visit or office visit with this lead.'
                    : "Book the next one so this lead doesn't go cold."
                }
              />
            </Card>
          ) : (
            open.map((r) => (
              <FollowupCard
                key={r.id}
                row={r}
                canAct={canAct}
                me={me}
                canManageAll={canManageAll}
                actions={actions}
                compact={r.displayStatus !== 'IN_SCHEDULE'}
              />
            ))
          )}
        </View>
      ) : null}

      {closed.length ? (
        <View style={{ gap: 8 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setOpenPast((v) => !v)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 }}
          >
            <Ionicons name={openPast ? 'chevron-down' : 'chevron-forward'} size={16} color={ui.muted} />
            <Text style={{ color: ui.ink, fontWeight: '700', fontSize: 14 }}>Past follow-ups ({closed.length})</Text>
          </Pressable>
          {openPast
            ? closed.map((r) => (
                <FollowupCard key={r.id} row={r} canAct={canAct} me={me} canManageAll={canManageAll} actions={actions} compact />
              ))
            : null}
        </View>
      ) : null}

      {!meetings ? (
        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ color: ui.ink, fontWeight: '700', fontSize: 14 }}>Follow-up History</Text>
            <Text style={{ color: ui.label, fontSize: 12 }}>Total {rows.length}</Text>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {counts.map((k) => (
              <View
                key={k.key}
                style={{
                  flexGrow: 1,
                  flexBasis: '30%',
                  borderRadius: 10,
                  padding: 10,
                  backgroundColor: ui.dark ? `${k.color}22` : k.bg,
                  opacity: k.count ? 1 : 0.45,
                  gap: 2,
                }}
              >
                <Ionicons name={kindIcon(k.key)} size={16} color={k.color} />
                <Text style={{ color: k.color, fontSize: 18, fontWeight: '800' }}>{k.count}</Text>
                <Text style={{ color: ui.muted, fontSize: 11 }}>{k.label}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}
    </View>
  );
}

export function NextFollowupCard({
  rows,
  canAct,
  me,
  canManageAll,
  actions,
}: {
  rows: FollowUpRow[];
  canAct: boolean;
  me: string | null;
  canManageAll: boolean;
  actions: FollowupActions;
}) {
  const ui = useLeadUi();
  const [more, setMore] = useState(false);
  const open = rows.filter((r) => isOpenFollowup(r.displayStatus)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const next = open[0];
  const now = useNow(!!next);
  if (!next) return null;
  const overdue = (asDate(next.dueAt)?.getTime() ?? 0) < now;
  const del = followupDeleteMode(next, me, canManageAll);
  const gap = Math.abs(now - (asDate(next.dueAt)?.getTime() ?? now));
  const mins = Math.floor(gap / 60_000);
  const overdueText = (() => {
    const d = Math.floor(mins / 1440);
    const h = Math.floor((mins % 1440) / 60);
    const m = mins % 60;
    const bits = [d ? `${d}d` : null, h ? `${h}h` : null, `${m}m`].filter(Boolean);
    return `Overdue by ${bits.join(' ')}`;
  })();
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="time-outline" size={16} color={ui.purple} />
        <Text style={{ flex: 1, color: ui.ink, fontWeight: '700' }}>Next Follow-up</Text>
        <Tag label={`${open.length} scheduled`} color={ui.muted} bg={ui.subtle} />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <KindBadge kind={next.kind} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: ui.ink, fontWeight: '700' }}>{kindMeta(next.kind).label}</Text>
          <Text style={{ color: ui.muted, fontSize: 12 }}>{fmtLongDay(next.dueAt, !next.dueIsDateOnly)}</Text>
        </View>
      </View>
      {overdue ? (
        <Tag label={overdueText} color="#DC2626" bg={ui.dark ? '#3A1D1D' : '#FEF2F2'} />
      ) : (
        <Countdown dueAt={next.dueAt} />
      )}
      {canAct ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn label="Complete" icon="checkmark" compact onPress={() => actions.onComplete(next)} style={{ flex: 1 }} />
          <Btn label="Reschedule" icon="calendar-outline" variant="secondary" compact onPress={() => actions.onReschedule(next)} style={{ flex: 1 }} />
          {del ? (
            <IconBtn icon="trash-outline" label="Delete follow-up" color={ui.danger} onPress={() => actions.onDelete(next, del)} />
          ) : null}
        </View>
      ) : null}
      {open.length > 1 ? (
        <Pressable onPress={() => setMore((v) => !v)} accessibilityRole="button">
          <Text style={{ color: ui.purpleDeep, fontWeight: '600', fontSize: 12 }}>
            {more ? 'Hide' : `See all (${open.length - 1} more)`}
          </Text>
        </Pressable>
      ) : null}
      {more
        ? open.slice(1).map((r) => (
            <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}>
              <Ionicons name={kindIcon(r.kind)} size={14} color={kindMeta(r.kind).color} />
              <Text style={{ flex: 1, color: ui.ink, fontSize: 12.5 }} numberOfLines={1}>
                {kindMeta(r.kind).label} · {fmtShort(r.dueAt, r.dueIsDateOnly)}
              </Text>
              <Text style={{ color: (asDate(r.dueAt)?.getTime() ?? 0) < now ? ui.danger : ui.muted, fontSize: 12 }}>
                {(asDate(r.dueAt)?.getTime() ?? 0) < now ? 'Overdue' : countdownLabel(r.dueAt, now)}
              </Text>
              {canAct ? (
                <IconBtn icon="checkmark-circle-outline" label="Complete follow-up" onPress={() => actions.onComplete(r)} />
              ) : null}
            </View>
          ))
        : null}
    </Card>
  );
}
