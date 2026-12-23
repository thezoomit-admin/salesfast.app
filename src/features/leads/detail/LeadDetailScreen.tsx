import Ionicons from '@expo/vector-icons/Ionicons';
import { useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, View, type ScrollViewInstance } from 'react-native';

import { getErrorMessage } from '@/api/client';
import { LeadBuyerProfilePanel } from '@/components/leads/LeadBuyerProfilePanel';
import { LeadCallHistoryPanel } from '@/components/leads/LeadCallHistoryPanel';
import { LeadRequirementsPanel } from '@/components/leads/LeadRequirementsPanel';
import { LeadViewHistoryPanel } from '@/components/leads/LeadViewHistoryPanel';
import { AppRefreshControl } from '@/components/ui/AppRefreshControl';
import { Screen } from '@/components/ui/Screen';
import { ScreenHeader } from '@/components/ui/ScreenHeader';
import { LeadDetailSkeleton, LeadSectionSkeleton } from '@/components/ui/skeletons';
import { ErrorState, QueryPlaceholder } from '@/components/ui/StateViews';
import { useAuth } from '@/features/auth/AuthContext';
import { findListLead, patchLeadInLists } from '@/features/leads/leadDetailCache';
import { fetchLeadViews, leadStatusesQuery, updateLead } from '@/features/leads/leadsApi';
import { ADD_NOTE_MUTATION, type AddNoteVars } from '@/features/leads/leadWrites';
import { useLeadDetail } from '@/features/leads/useLeadDetail';
import type { LeadDetail, LeadNote, LeadStatus } from '@/types/api';
import { formatPhoneDisplay, openPhoneDialer } from '@/utils/phone';

import { ActivityHistory } from './ActivityHistory';
import { AddNotesSheet } from './AddNotesSheet';
import { crmPermissions, leadDetailApi, type FollowUpRow, type TmTask } from './api';
import { EmailPanel, MessagePanel, type MsgChannel } from './ChannelPanels';
import {
  CancelFollowupSheet,
  CompleteFollowupSheet,
  DeleteFollowupSheet,
  RescheduleFollowupSheet,
} from './FollowupSheets';
import { FollowupsSection, NextFollowupCard, type FollowupActions } from './FollowupsSection';
import { LeadInfoSheet } from './LeadInfoSheet';
import {
  LIFECYCLE_GROUPS,
  LOST_STAGE,
  fmtLongDay,
  historyFullText,
  isLost,
  isWon,
  lifecycleIndexOf,
  plainNote,
  ratingOf,
  relativeAgo,
  splitBilingualName,
  splitStageReasons,
  stageNameKey,
  temperatureOf,
  withSettingsReasons,
  type ActivityTypeKey,
  type HistoryItem,
  type StageRating,
} from './model';
import { NotesPanel } from './NotesPanel';
import { AttachmentSheet, LabelsSheet, ManagersSheet, NewTaskSheet, ProjectsSheet, TaskStatusSheet } from './PickerSheets';
import { RailCards } from './RailCards';
import { ConvertLeadSheet, StageMoveSheet, stageIcon, type StageMoveState } from './StageSheets';
import { useLeadUi } from './theme';
import { absoluteUrl, Avatar, Banner, Btn, Card, CopyButton, Field, IconBtn, MenuRow, Pill, Sheet, Tag, type IonName } from './ui';

type Tab = 'activity' | 'notes' | 'meetings' | 'email' | 'message' | 'call' | 'details';

const TABS: Array<{ key: Tab; label: string; icon: IonName }> = [
  { key: 'activity', label: 'Activity', icon: 'pulse-outline' },
  { key: 'notes', label: 'Notes', icon: 'document-text-outline' },
  { key: 'meetings', label: 'Visit & Meetings', icon: 'calendar-outline' },
  { key: 'email', label: 'Email', icon: 'mail-outline' },
  { key: 'message', label: 'Message', icon: 'chatbubbles-outline' },
  { key: 'call', label: 'Call', icon: 'call-outline' },
  { key: 'details', label: 'Details', icon: 'albums-outline' },
];

const GROUP_ICON: Record<string, IonName> = {
  new: 'person-add-outline',
  contacted: 'call-outline',
  qualified: 'person-circle-outline',
  negotiation: 'hand-left-outline',
  converted: 'ribbon-outline',
};

type Confirm = { title: string; body?: string; ok: string; danger?: boolean; run: () => Promise<void> };

type Overlay =
  | { kind: 'info'; editing?: boolean }
  | { kind: 'actions' }
  | { kind: 'temperature' }
  | { kind: 'lifecycle' }
  | { kind: 'stage'; state: StageMoveState }
  | { kind: 'convert' }
  | { kind: 'note'; title: string; submit: string; activity?: ActivityTypeKey; edit?: LeadNote | null }
  | { kind: 'complete'; followUp: FollowUpRow }
  | { kind: 'reschedule'; followUp: FollowUpRow }
  | { kind: 'cancel'; followUp: FollowUpRow }
  | { kind: 'delete-followup'; followUp: FollowUpRow; mode: 'own' | 'moderation' }
  | { kind: 'delete-note'; note: LeadNote; mode: 'self' | 'moderation' }
  | { kind: 'history'; item: HistoryItem }
  | { kind: 'more' }
  | { kind: 'managers' }
  | { kind: 'labels'; labelKind: 'groups' | 'tags' }
  | { kind: 'projects' }
  | { kind: 'attachment' }
  | { kind: 'task' }
  | { kind: 'tm-status'; task: TmTask }
  | { kind: 'crm-status'; task: { id: number; status: string; title: string } }
  | { kind: 'meta' }
  | { kind: 'confirm'; confirm: Confirm }
  | null;

const TEMPS: Array<{ key: StageRating; label: string; color: string; bg: string; border: string; icon: IonName }> = [
  { key: 'HIGH', label: 'Hot', color: '#EF4444', bg: '#FEF2F2', border: '#FECACA', icon: 'flame' },
  { key: 'MEDIUM', label: 'Warm', color: '#D97706', bg: '#FFFBEB', border: '#FDE68A', icon: 'sunny-outline' },
  { key: 'LOW', label: 'Cold', color: '#0BA5EC', bg: '#EFF8FF', border: '#B2E0FE', icon: 'snow-outline' },
];

function tempMeta(rating: StageRating | null) {
  return TEMPS.find((t) => t.key === rating) ?? null;
}

export function LeadDetailScreen() {
  const ui = useLeadUi();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string; tab?: string }>();
  const leadId = Number(id);
  const { user } = useAuth();
  const accountId = user?.id ?? '';
  const me = user?.id != null ? String(user.id) : null;
  const qc = useQueryClient();
  const { leadQuery, metaQuery } = useLeadDetail(leadId);
  const statusesQuery = useQuery(leadStatusesQuery);
  const perms = useMemo(() => crmPermissions(user), [user]);

  const [tab, setTab] = useState<Tab>('activity');
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [toast, setToast] = useState<{ text: string; tone: 'ok' | 'error' } | null>(null);
  const [emailNonce, setEmailNonce] = useState(0);
  const [msgReq, setMsgReq] = useState<{ channel: MsgChannel; nonce: number } | null>(null);
  const [expandSignal, setExpandSignal] = useState(0);
  const [morePill, setMorePill] = useState<'profile' | 'requirements' | 'views'>('profile');
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scheduledY = useRef(0);

  useFocusEffect(
    useCallback(() => {
      setStatusBarStyle(ui.dark ? 'light' : 'dark');
      return () => setStatusBarStyle(ui.dark ? 'light' : 'dark');
    }, [ui.dark])
  );

  useEffect(() => () => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
  }, []);

  const notify = useCallback((text: string, tone: 'ok' | 'error' = 'ok') => {
    setToast({ text, tone });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2600);
  }, []);
  const ok = useCallback((m: string) => notify(m, 'ok'), [notify]);
  const fail = useCallback((m: string) => notify(m, 'error'), [notify]);

  const refresh = useCallback(() => {
    void qc.invalidateQueries({ queryKey: ['lead', leadId] });
    void qc.invalidateQueries({ queryKey: ['lead-followups', leadId] });
    void qc.invalidateQueries({ queryKey: ['lead-crm-tasks', leadId] });
    void qc.invalidateQueries({ queryKey: ['lead-tm-tasks', leadId] });
    void qc.invalidateQueries({ queryKey: ['lead-meta-capi', leadId] });
    void qc.invalidateQueries({ queryKey: ['leads'] });
  }, [qc, leadId]);

  const saved = useCallback(
    (m: string) => {
      ok(m);
      refresh();
    },
    [ok, refresh]
  );

  const fallbackRow =
    leadQuery.data === undefined && leadQuery.isError ? findListLead(qc, leadId) : undefined;
  const lead = (leadQuery.data ?? fallbackRow) as LeadDetail | undefined;
  const partial = leadQuery.isPlaceholderData || fallbackRow !== undefined;
  const refreshFailed = leadQuery.isError && !partial && !!lead;
  const statuses = statusesQuery.data ?? [];

  const followUpsQuery = useQuery({
    queryKey: ['lead-followups', leadId],
    queryFn: () => leadDetailApi.followUps(leadId),
    enabled: Number.isFinite(leadId) && !partial && !!lead,
  });
  const accessQuery = useQuery({
    queryKey: ['crm-lead-access'],
    queryFn: leadDetailApi.access,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const lostReasonsQuery = useQuery({
    queryKey: ['crm-lost-reasons'],
    queryFn: leadDetailApi.lostReasons,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const viewsQuery = useQuery({
    queryKey: ['lead-views', leadId],
    queryFn: () => fetchLeadViews(leadId),
    enabled: Number.isFinite(leadId) && !!lead && !partial,
    refetchInterval: 45_000,
  });
  const metaQueryCapi = useQuery({
    queryKey: ['lead-meta-capi', leadId],
    queryFn: () => leadDetailApi.meta(leadId),
    enabled: Number.isFinite(leadId) && !!lead && !partial,
    retry: false,
  });

  const pendingNotes = useMutationState({
    filters: { mutationKey: ADD_NOTE_MUTATION, status: 'pending' },
    select: (m) => m.state.variables as AddNoteVars,
  }).filter((v) => v?.leadId === leadId);

  const close = () => setOverlay(null);

  const header = (
    <ScreenHeader
      title="Lead Details"
      right={
        lead ? (
          <IconBtn icon="ellipsis-vertical" label="Lead actions" onPress={() => setOverlay({ kind: 'actions' })} />
        ) : undefined
      }
    />
  );

  if (!lead) {
    return (
      <Screen style={{ backgroundColor: ui.canvas }} header={header} contentStyle={{ padding: 14 }}>
        {Number.isFinite(leadId) ? (
          <QueryPlaceholder
            query={leadQuery}
            errorMessage={getErrorMessage(leadQuery.error, 'Lead not found')}
            skeleton={<LeadDetailSkeleton />}
          />
        ) : (
          <ErrorState message="Lead not found" />
        )}
      </Screen>
    );
  }

  const converted = !!lead.convertedToContactAt;
  const canEdit = perms.update && !converted && !partial;
  const canDelete = perms.delete && !partial;
  const canManageAll = !!accessQuery.data?.canViewAll;
  const canAssign = canEdit && !!lead.canReassign;
  const persona = lead.buyerPersona;
  const name = persona?.fullName?.trim() || `Lead #${lead.id}`;
  const bilingual = splitBilingualName(name);
  const phone = String(persona?.phone ?? '').trim();
  const whatsapp = String(persona?.whatsapp || phone || '').trim();
  const email = String(persona?.email ?? '').trim();
  const photo = absoluteUrl(persona?.profilePicture);
  const followUps = followUpsQuery.data?.followUps ?? [];
  const status = lead.leadStatus ?? null;
  const currentName = status?.name ?? '';
  const lost = isLost(status);
  const won = isWon(status);
  const lifecycleIndex = lifecycleIndexOf(status);
  const historyNewest = [...(lead.statusHistory ?? [])].sort(
    (a, b) => new Date(b.changedAt ?? 0).valueOf() - new Date(a.changedAt ?? 0).valueOf()
  );
  const lostFromIndex = lost
    ? (() => {
        const prev = historyNewest.find((row) => stageNameKey(row.toStatusName) !== 'lost');
        return prev ? lifecycleIndexOf(null, prev.toStatusName) : 0;
      })()
    : -1;
  const barIndex = lost ? lostFromIndex : lifecycleIndex;
  const rating = ratingOf(temperatureOf(lead));
  const temp = tempMeta(rating);

  function denyEdit() {
    fail(
      converted
        ? "This lead was converted to a contact. Edit it from the contact's page."
        : partial
          ? 'Lead details are still loading.'
          : "You don't have permission to edit this lead."
    );
  }

  function guard(fn: () => void) {
    if (!canEdit) return denyEdit();
    fn();
  }

  function openNote(opts?: { title?: string; submit?: string; activity?: ActivityTypeKey; edit?: LeadNote | null }) {
    guard(() =>
      setOverlay({
        kind: 'note',
        title: opts?.title ?? 'Add Notes',
        submit: opts?.submit ?? 'Add Note',
        activity: opts?.activity,
        edit: opts?.edit ?? null,
      })
    );
  }

  function openFollowup() {
    openNote({ title: 'Set Follow-up', submit: 'Set Follow-up' });
  }

  function openMeeting() {
    openNote({ title: 'Set Follow-up', submit: 'Set Follow-up', activity: 'meeting' });
  }

  async function onCall() {
    const dialed = await openPhoneDialer(phone);
    if (!dialed) fail('No phone number available.');
  }
  function onSms() {
    setOverlay(null);
    setTab('message');
    setMsgReq({ channel: 'SMS', nonce: Date.now() });
  }
  function onEmail() {
    setOverlay(null);
    setTab('email');
    setEmailNonce(Date.now());
  }
  function onWhatsApp() {
    setOverlay(null);
    setTab('message');
    setMsgReq({ channel: 'WHATSAPP', nonce: Date.now() });
  }

  function openSpecStage(groupIndex: number, forceName?: string | null) {
    if (!lead) return;
    if (!canEdit) return denyEdit();
    const group = LIFECYCLE_GROUPS[groupIndex];
    if (!group) return;
    if (group.key === 'converted' && !won) {
      setOverlay({ kind: 'convert' });
      return;
    }
    const names = new Set(group.stages.map((s) => stageNameKey(s.name)));
    const placement: StageMoveState['placement'] =
      groupIndex < lifecycleIndex ? 'past' : groupIndex === lifecycleIndex ? 'current' : 'next';
    const currentKey = stageNameKey(currentName);
    const recorded = historyNewest.find((row) => names.has(stageNameKey(row.toStatusName)));
    let initialName = forceName ?? null;
    let reasons: string[] = [];
    let note = '';
    let historyId: number | null = null;
    if (!initialName && placement === 'current' && names.has(currentKey)) {
      initialName = group.stages.find((s) => stageNameKey(s.name) === currentKey)?.name ?? null;
    } else if (!initialName && placement === 'past' && recorded) {
      initialName =
        group.stages.find((s) => stageNameKey(s.name) === stageNameKey(recorded.toStatusName))?.name ??
        String(recorded.toStatusName ?? '');
    } else if (!initialName && group.stages.length === 1) {
      initialName = group.stages[0]!.name;
    }
    if (initialName) {
      const key = stageNameKey(initialName);
      const row = historyNewest.find((entry) => stageNameKey(entry.toStatusName) === key);
      const onThisStage = key === currentKey;
      if (onThisStage || (placement === 'past' && row)) {
        const tag = (lead.stageTags ?? []).find((t) => row != null && t.historyId === row.id);
        reasons = tag?.reasons ?? splitStageReasons(onThisStage ? lead.stageOption : row?.stageOption);
        note = String(row?.note ?? '');
        historyId = row?.id ?? null;
      }
    }
    setOverlay({
      kind: 'stage',
      state: {
        stages: group.stages.map((s) => withSettingsReasons(s, statuses as LeadStatus[])),
        initialName,
        placement,
        reasons,
        note,
        historyId,
      },
    });
  }

  function openLostStage() {
    if (!lead) return;
    if (!canEdit) return denyEdit();
    const row = historyNewest.find((entry) => stageNameKey(entry.toStatusName) === 'lost');
    const tag = (lead.stageTags ?? []).find((t) => stageNameKey(t.stage) === 'lost');
    setOverlay({
      kind: 'stage',
      state: {
        stages: [{ ...LOST_STAGE, reasons: (lostReasonsQuery.data ?? []).map((r) => r.name) }],
        initialName: LOST_STAGE.name,
        placement: lost ? 'current' : 'next',
        reasons: lost ? (tag?.reasons ?? []) : [],
        note: lost ? String(row?.note ?? '') : '',
        historyId: lost ? (row?.id ?? null) : null,
        lost: true,
      },
    });
  }

  async function changeTemperature(next: StageRating | null) {
    if (!lead) return;
    if (!canEdit) return denyEdit();
    if (next == null ? !lead.temperatureManual : next === rating) {
      close();
      return;
    }
    close();
    const prev = qc.getQueryData<LeadDetail>(['lead', leadId]);
    if (prev) {
      qc.setQueryData<LeadDetail>(['lead', leadId], {
        ...prev,
        priority: next == null ? ((prev.stageRating as LeadDetail['priority']) ?? null) : next,
        temperature: next == null ? temperatureOf({ priority: prev.stageRating as LeadDetail['priority'], temperature: null, stageRating: prev.stageRating }) : temperatureOf({ priority: next, temperature: null }),
        temperatureManual: next != null,
      });
    }
    try {
      await updateLead(lead.id, { priority: next, ...(lead.version != null ? { expectedVersion: lead.version } : {}) }, { accountId });
      patchLeadInLists(qc, lead.id, { priority: next });
      saved(next == null ? 'Temperature is automatic again' : 'Temperature updated');
    } catch (e) {
      if (prev) qc.setQueryData(['lead', leadId], prev);
      fail(getErrorMessage(e, 'Could not change the temperature'));
      refresh();
    }
  }

  const followActions: FollowupActions = {
    onComplete: (followUp) => guard(() => setOverlay({ kind: 'complete', followUp })),
    onReschedule: (followUp) => guard(() => setOverlay({ kind: 'reschedule', followUp })),
    onCancel: (followUp) => guard(() => setOverlay({ kind: 'cancel', followUp })),
    onDelete: (followUp, mode) => guard(() => setOverlay({ kind: 'delete-followup', followUp, mode })),
    onSetNew: () => (tab === 'meetings' ? openMeeting() : openFollowup()),
  };

  const others = (() => {
    const seen = new Set<string>();
    const out: Array<{ userId: string; userName?: string | null; viewedAt: string }> = [];
    for (const v of [...(viewsQuery.data?.items ?? [])].reverse()) {
      if (!v.isLive || String(v.userId) === me || seen.has(String(v.userId))) continue;
      seen.add(String(v.userId));
      out.push(v);
    }
    return out;
  })();
  const presenceWho =
    others.length === 0
      ? ''
      : others.length === 1
        ? splitBilingualName(others[0]!.userName).en || 'Someone'
        : `${others.slice(0, -1).map((o) => splitBilingualName(o.userName).en || 'Someone').join(', ')} and ${splitBilingualName(others[others.length - 1]!.userName).en || 'Someone'}`;

  const temperatureBadge = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Temperature: ${temp?.label ?? 'Not set'}`}
      onPress={() => guard(() => setOverlay({ kind: 'temperature' }))}
      style={{
        height: 32,
        paddingHorizontal: 10,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: temp ? temp.border : ui.border,
        backgroundColor: temp ? (ui.dark ? `${temp.color}33` : temp.bg) : ui.card,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
      }}
    >
      <Ionicons name={temp?.icon ?? 'thermometer-outline'} size={14} color={temp?.color ?? ui.muted} />
      <Text style={{ color: temp?.color ?? ui.muted, fontWeight: '700', fontSize: 12 }}>{temp?.label ?? 'Temperature'}</Text>
      {lead.temperatureManual ? <Text style={{ color: temp?.color ?? ui.muted, fontSize: 10 }}>Manual</Text> : null}
    </Pressable>
  );

  const contactLine = (
    label: string,
    value: string,
    icon: IonName,
    color: string,
    copyLabel: string,
    onPress?: () => void,
    copyValue = value
  ) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 34 }}>
      <Ionicons name={icon} size={15} color={color} />
      <Text style={{ width: 68, color: ui.label, fontSize: 11, fontWeight: '700', letterSpacing: 0.3 }}>
        {label.toUpperCase()}
      </Text>
      <Pressable disabled={!onPress || !value} onPress={onPress} style={{ flex: 1 }}>
        <Text numberOfLines={1} style={{ color: value ? (onPress ? ui.purpleDeep : ui.ink) : ui.label, fontWeight: '600', fontSize: 13 }}>
          {value || '—'}
        </Text>
      </Pressable>
      {value ? (
        <CopyButton
          value={copyValue}
          label={copyLabel}
          onCopied={() => ok('Copied')}
          onFail={() => fail('Could not copy — please copy it by hand')}
        />
      ) : null}
    </View>
  );

  const detailPending = partial ? (
    <QueryPlaceholder
      query={leadQuery}
      errorMessage={getErrorMessage(leadQuery.error, 'Could not load lead details')}
      skeleton={<LeadSectionSkeleton />}
    />
  ) : null;

  const section = (() => {
    if (partial) return detailPending;
    if (tab === 'activity') {
      return (
        <View style={{ gap: 12 }}>
          <NextFollowupCard rows={followUps} canAct={canEdit} me={me} canManageAll={canManageAll} actions={followActions} />
          <View onLayout={(e) => (scheduledY.current = e.nativeEvent.layout.y)}>
            <FollowupsSection
              rows={followUps}
              canAct={canEdit}
              me={me}
              canManageAll={canManageAll}
              actions={followActions}
              loading={followUpsQuery.isLoading}
              expandSignal={expandSignal}
            />
          </View>
          {followUpsQuery.isError ? (
            <Pressable onPress={() => void followUpsQuery.refetch()}>
              <Banner tone="warning" icon="alert-circle-outline">
                Couldn&apos;t load follow-ups. Tap to retry.
              </Banner>
            </Pressable>
          ) : null}
          <ActivityHistory
            lead={lead}
            me={me}
            canManageAll={canManageAll}
            canEdit={canEdit}
            onView={(item) => setOverlay({ kind: 'history', item })}
            onDeleteNote={(note, mode) => guard(() => setOverlay({ kind: 'delete-note', note, mode }))}
          />
        </View>
      );
    }
    if (tab === 'notes') {
      return (
        <View style={{ gap: 12 }}>
          {pendingNotes.map((p) => (
            <Card key={p.clientId} style={{ gap: 6, borderColor: ui.purpleBorder }}>
              <Tag label="Waiting to sync" color={ui.warning} bg={ui.warningSoft} />
              <Text style={{ color: ui.ink }}>{plainNote(p.note)}</Text>
            </Card>
          ))}
          {canEdit ? <Btn label="Add Note" icon="add" onPress={() => openNote()} /> : null}
          <NotesPanel
            notes={lead.notes ?? []}
            me={me}
            canManageAll={canManageAll}
            canEdit={canEdit}
            onEdit={(n) => openNote({ title: 'Edit Note', submit: 'Save', edit: n })}
            onDelete={(n, mode) => guard(() => setOverlay({ kind: 'delete-note', note: n, mode }))}
          />
        </View>
      );
    }
    if (tab === 'meetings') {
      return (
        <View style={{ gap: 12 }}>
          {canEdit ? <Btn label="Schedule Visit / Meeting" icon="calendar-outline" onPress={openMeeting} /> : null}
          <FollowupsSection
            rows={followUps}
            canAct={canEdit}
            me={me}
            canManageAll={canManageAll}
            actions={followActions}
            meetings
            loading={followUpsQuery.isLoading}
          />
        </View>
      );
    }
    if (tab === 'email') {
      return (
        <EmailPanel
          leadId={lead.id}
          defaultTo={email}
          canEdit={canEdit}
          autoOpen={emailNonce}
          accountId={accountId}
          onToast={ok}
          onError={fail}
          onChanged={refresh}
        />
      );
    }
    if (tab === 'message') {
      return (
        <MessagePanel
          leadId={lead.id}
          canEdit={canEdit}
          leadName={bilingual.en || name}
          phone={whatsapp}
          accountId={accountId}
          request={msgReq}
          onError={fail}
          onToast={ok}
        />
      );
    }
    if (tab === 'call') {
      return (
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ flex: 1, color: ui.ink, fontWeight: '700', fontSize: 14 }}>Call History</Text>
            <Btn label="Call" icon="call" compact onPress={() => void onCall()} disabled={!phone} />
          </View>
          <LeadCallHistoryPanel lead={lead} />
        </View>
      );
    }
    return (
      <RailCards
        lead={lead}
        canEdit={canEdit}
        onAddTask={() => guard(() => setOverlay({ kind: 'task' }))}
        onAddProjects={() => guard(() => setOverlay({ kind: 'projects' }))}
        onRemoveProject={(projectId, projectName) =>
          guard(() =>
            setOverlay({
              kind: 'confirm',
              confirm: {
                title: `Remove ${projectName}?`,
                body: 'This project will no longer be listed as an interested project.',
                ok: 'Remove',
                danger: true,
                run: async () => {
                  await leadDetailApi.removeProject(lead.id, projectId, { accountId });
                  saved('Project removed');
                },
              },
            })
          )
        }
        onEditStageTag={(tag) => {
          const key = stageNameKey(tag.stage);
          if (key === 'lost') return openLostStage();
          const index = LIFECYCLE_GROUPS.findIndex((group) => group.stages.some((s) => stageNameKey(s.name) === key));
          if (index < 0 || (!lost && index > lifecycleIndex)) return;
          const def = LIFECYCLE_GROUPS[index]!.stages.find((s) => stageNameKey(s.name) === key)!;
          guard(() => {
            const row = historyNewest.find((entry) => entry.id === tag.historyId);
            setOverlay({
              kind: 'stage',
              state: {
                stages: [withSettingsReasons(def, statuses)],
                initialName: def.name,
                placement: 'past',
                reasons: tag.reasons ?? [],
                note: String(row?.note ?? ''),
                historyId: tag.historyId ?? null,
                editOnly: true,
              },
            });
          });
        }}
        onAddLabel={(labelKind) => guard(() => setOverlay({ kind: 'labels', labelKind }))}
        onRemoveLabel={(labelKind, labelId) =>
          guard(() =>
            setOverlay({
              kind: 'confirm',
              confirm: {
                title: labelKind === 'groups' ? 'Remove from this group?' : 'Remove this tag?',
                ok: 'Remove',
                danger: true,
                run: async () => {
                  await leadDetailApi.applyLabels(labelKind, { leadIds: [lead.id], ids: [labelId], mode: 'remove' }, { accountId });
                  saved(labelKind === 'groups' ? 'Removed from group' : 'Tag removed');
                },
              },
            })
          )
        }
        onAddAttachment={() => guard(() => setOverlay({ kind: 'attachment' }))}
        onRemoveDocument={(docId) =>
          guard(() =>
            setOverlay({
              kind: 'confirm',
              confirm: {
                title: 'Remove this attachment?',
                ok: 'Remove',
                danger: true,
                run: async () => {
                  await leadDetailApi.deleteDocument(lead.id, docId, { accountId });
                  saved('Attachment removed');
                },
              },
            })
          )
        }
        onTriggerMeta={() => guard(() => setOverlay({ kind: 'meta' }))}
        onTaskStatus={(task) => guard(() => setOverlay({ kind: 'crm-status', task }))}
        onTmStatus={(task) => guard(() => setOverlay({ kind: 'tm-status', task }))}
      />
    );
  })();

  return (
    <Screen style={{ backgroundColor: ui.canvas }} header={header} contentStyle={{ padding: 0 }}>
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        stickyHeaderIndices={[2]}
        contentContainerStyle={{ paddingBottom: 36 }}
        refreshControl={
          <AppRefreshControl
            refreshing={leadQuery.isRefetching && !partial}
            onRefresh={() => {
              void leadQuery.refetch();
              refresh();
            }}
            tintColor={ui.purple}
          />
        }
      >
        <View style={{ paddingHorizontal: 14, paddingTop: 12, gap: 10 }}>
          {refreshFailed ? (
            <Pressable accessibilityRole="button" onPress={() => void leadQuery.refetch()}>
              <Banner tone="warning" icon="cloud-offline-outline">
                Couldn&apos;t refresh — showing details saved on this device. Tap to retry.
              </Banner>
            </Pressable>
          ) : null}
          {lead.activityNoteRequired || lead.coldCallMissingNote ? (
            <Pressable onPress={() => openNote()}>
              <Banner tone="warning" icon="warning-outline">
                Cold called but no note added yet. Add a note to clear this alert.
              </Banner>
            </Pressable>
          ) : null}
          {others.length ? (
            <Banner tone="warning" icon="eye-outline">
              <Text style={{ fontWeight: '700' }}>{presenceWho}</Text>
              {others.length === 1 ? ' is' : ' are'} also viewing this lead
              {others.length === 1 ? ` (opened ${relativeAgo(others[0]!.viewedAt)})` : ''}. Changes saved by someone else will be flagged before yours overwrite them.
            </Banner>
          ) : null}
          {converted ? (
            <Banner tone="info" icon="person-outline">
              This lead was converted to a contact. It is read-only here.
            </Banner>
          ) : null}

          <Card style={{ gap: 12, backgroundColor: ui.dark ? ui.card : '#F8F5FF', borderColor: ui.purpleBorder }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={bilingual.en || name} uri={photo} size={52} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: ui.ink, fontSize: 18, fontWeight: '800' }} numberOfLines={2}>
                  {bilingual.en || 'Lead'}
                </Text>
                {bilingual.bn ? <Text style={{ color: ui.muted, fontSize: 13 }}>{bilingual.bn}</Text> : null}
                <Text style={{ color: ui.label, fontSize: 12 }} numberOfLines={1}>
                  L-{lead.id}
                  {persona?.jobTitle ? ` · ${persona.jobTitle}` : ''}
                  {lead.leadSource?.name ? ` · ${lead.leadSource.name}` : ''}
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <ContactChip label="Call" icon="call-outline" onPress={() => void onCall()} color="#2563EB" disabled={!phone} />
              <ContactChip label="SMS" icon="chatbox-outline" onPress={onSms} color="#0891B2" />
              <ContactChip label="Email" icon="mail-outline" onPress={onEmail} color={ui.purpleDeep} />
              <ContactChip label="WP" icon="logo-whatsapp" onPress={onWhatsApp} color="#16A34A" />
            </View>
            <View style={{ borderTopWidth: 1, borderTopColor: ui.border, paddingTop: 6 }}>
              {contactLine('Phone', phone ? formatPhoneDisplay(phone) : '', 'call-outline', ui.muted, 'Copy phone', undefined, phone)}
              {contactLine('WhatsApp', whatsapp ? formatPhoneDisplay(whatsapp) : '', 'logo-whatsapp', '#16A34A', 'Copy WhatsApp number', undefined, whatsapp)}
              {contactLine('Email', email, 'mail-outline', ui.muted, 'Copy email', email ? () => void Linking.openURL(`mailto:${email}`) : undefined)}
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label="View Details" icon="eye-outline" variant="secondary" onPress={() => setOverlay({ kind: 'info' })} style={{ flex: 1 }} />
              <Btn label="Add Note" icon="add" onPress={() => openNote()} style={{ flex: 1 }} />
            </View>
          </Card>
        </View>

        <View style={{ paddingHorizontal: 14, paddingTop: 12 }}>
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <Text style={{ color: ui.ink, fontWeight: '700', fontSize: 14 }}>Stages</Text>
              {lost ? <Tag label="Lost" color={ui.danger} bg={ui.dangerSoft} border="#FECDCA" /> : null}
              <View style={{ flex: 1 }} />
              {temperatureBadge}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Lifecycle stage: ${lost ? 'Lost' : currentName || 'Lifecycle stage'}`}
                onPress={() => guard(() => setOverlay({ kind: 'lifecycle' }))}
                style={{
                  height: 32,
                  maxWidth: 190,
                  paddingHorizontal: 10,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: ui.border,
                  backgroundColor: ui.card,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Ionicons name={stageIcon(lost ? 'Lost' : currentName)} size={14} color={ui.purpleDeep} />
                <Text numberOfLines={1} style={{ flexShrink: 1, color: ui.ink, fontWeight: '600', fontSize: 12 }}>
                  {lost ? 'Lost' : currentName || 'Lifecycle stage'}
                </Text>
                <Ionicons name="chevron-down" size={12} color={ui.label} />
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row' }}>
              {LIFECYCLE_GROUPS.map((group, i) => {
                const active = i === barIndex;
                const done = barIndex >= 0 && i < barIndex;
                const activeStage = active && !lost ? group.stages.find((s) => stageNameKey(s.name) === stageNameKey(currentName)) : undefined;
                const tone = lost && active ? 'negative' : activeStage?.tone;
                const accent = tone === 'negative' ? '#D92D20' : tone === 'warning' ? '#DC6803' : ui.purpleDeep;
                const filled = done || active;
                return (
                  <Pressable
                    key={group.key}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    accessibilityLabel={group.label}
                    onPress={() => openSpecStage(i)}
                    style={{ flex: 1, alignItems: 'center', gap: 6 }}
                  >
                    <View style={{ width: '100%', alignItems: 'center' }}>
                      {i < LIFECYCLE_GROUPS.length - 1 ? (
                        <View
                          style={{
                            position: 'absolute',
                            top: 16,
                            left: '50%',
                            right: '-50%',
                            height: 2,
                            backgroundColor: done ? ui.purpleDeep : ui.border,
                          }}
                        />
                      ) : null}
                      <View
                        style={{
                          width: 34,
                          height: 34,
                          borderRadius: 17,
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: filled ? accent : ui.card,
                          borderWidth: 2,
                          borderColor: filled ? accent : ui.border,
                          shadowColor: active ? accent : 'transparent',
                          shadowOpacity: active ? 0.35 : 0,
                          shadowRadius: 6,
                          elevation: active ? 3 : 0,
                        }}
                      >
                        <Ionicons name={done ? 'checkmark' : GROUP_ICON[group.key]} size={16} color={filled ? '#fff' : ui.label} />
                      </View>
                    </View>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={{ color: active ? accent : done ? ui.ink : ui.label, fontSize: 11, fontWeight: active ? '800' : '600' }}
                    >
                      {group.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </Card>
        </View>

        <View style={{ backgroundColor: ui.canvas, paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 }}>
          <View style={{ borderRadius: 12, borderWidth: 1, borderColor: ui.border, backgroundColor: ui.card, padding: 3 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 2 }}>
              {TABS.map((t) => {
                const on = tab === t.key;
                return (
                  <Pressable
                    key={t.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    onPress={() => {
                      setTab(t.key);
                      if (t.key !== 'email') setEmailNonce(0);
                    }}
                    style={{
                      minHeight: 36,
                      paddingHorizontal: 12,
                      borderRadius: 9,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      backgroundColor: on ? ui.purple : 'transparent',
                    }}
                  >
                    <Ionicons name={t.icon} size={14} color={on ? '#fff' : ui.muted} />
                    <Text style={{ color: on ? '#fff' : ui.ink, fontWeight: on ? '700' : '600', fontSize: 13 }}>{t.label}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>

        <View style={{ paddingHorizontal: 14, gap: 12 }}>{section}</View>
      </ScrollView>

      {toast ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: 22,
            borderRadius: 12,
            paddingHorizontal: 14,
            paddingVertical: 11,
            backgroundColor: toast.tone === 'error' ? '#B42318' : '#15202C',
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Ionicons name={toast.tone === 'error' ? 'alert-circle' : 'checkmark-circle'} size={16} color="#fff" />
          <Text style={{ flex: 1, color: '#fff', fontWeight: '600' }}>{toast.text}</Text>
        </View>
      ) : null}

      {overlay?.kind === 'info' ? (
        <LeadInfoSheet
          lead={lead}
          name={bilingual.en || name}
          phone={phone}
          whatsapp={whatsapp}
          email={email}
          accountId={accountId}
          canEdit={canEdit}
          canChangeSavedNumbers={canEdit && canManageAll}
          followUps={followUps}
          startEditing={overlay.editing}
          temperature={temperatureBadge}
          onClose={close}
          onCall={() => void onCall()}
          onSms={onSms}
          onEmail={onEmail}
          onWhatsApp={onWhatsApp}
          onOpenFollowups={() => {
            close();
            setTab('activity');
            setExpandSignal(Date.now());
            setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, scheduledY.current + 280), animated: true }), 80);
          }}
          onSetFollowup={openFollowup}
          onAddNote={() => openNote()}
          onMoreInfo={() => setOverlay({ kind: 'more' })}
          onActions={() => setOverlay({ kind: 'actions' })}
          onManagers={() => guard(() => setOverlay({ kind: 'managers' }))}
          onSaved={saved}
          onError={fail}
          onCopied={ok}
        />
      ) : null}

      {overlay?.kind === 'actions' ? (
        <Sheet open title="Lead actions" onClose={close}>
          <MenuRow icon="information-circle-outline" label="Lead Information" onPress={() => setOverlay({ kind: 'info' })} />
          <MenuRow icon="create-outline" label="Edit Lead" onPress={() => guard(() => setOverlay({ kind: 'info', editing: true }))} />
          <MenuRow icon="add-circle-outline" label="Add Note" onPress={() => openNote()} />
          <MenuRow icon="people-outline" label="Assign Manager" onPress={() => guard(() => setOverlay({ kind: 'managers' }))} />
          <MenuRow icon="albums-outline" label="More info" onPress={() => setOverlay({ kind: 'more' })} />
          {canEdit ? (
            <MenuRow
              icon="swap-horizontal-outline"
              label="Convert to Contact"
              onPress={() =>
                setOverlay({
                  kind: 'confirm',
                  confirm: {
                    title: 'Convert Lead to Contact',
                    body: `Are you sure you want to convert "${bilingual.en || name}" to a contact? This action cannot be undone.`,
                    ok: 'Convert to Contact',
                    run: async () => {
                      await leadDetailApi.convertToContact(lead.id, { accountId });
                      saved('Lead converted to contact');
                    },
                  },
                })
              }
            />
          ) : null}
          {canDelete ? (
            <MenuRow
              icon="trash-outline"
              label="Delete Lead"
              danger
              onPress={() =>
                setOverlay({
                  kind: 'confirm',
                  confirm: {
                    title: 'Delete this lead?',
                    body: 'The lead moves to Trash — you can restore it from Leads → Trash.',
                    ok: 'Move to Trash',
                    danger: true,
                    run: async () => {
                      await leadDetailApi.deleteLead(lead.id, { accountId });
                      void qc.invalidateQueries({ queryKey: ['leads'] });
                      if (router.canGoBack()) router.back();
                      else router.replace('/leads');
                    },
                  },
                })
              }
            />
          ) : null}
        </Sheet>
      ) : null}

      {overlay?.kind === 'temperature' ? (
        <Sheet open title="Temperature" onClose={close}>
          {TEMPS.map((t) => (
            <Pressable
              key={t.key}
              accessibilityRole="button"
              onPress={() => void changeTemperature(t.key)}
              style={{
                minHeight: 48,
                borderRadius: 12,
                borderWidth: 1,
                borderColor: rating === t.key ? t.border : ui.border,
                backgroundColor: rating === t.key ? (ui.dark ? `${t.color}33` : t.bg) : ui.card,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 10,
                paddingHorizontal: 12,
              }}
            >
              <Ionicons name={t.icon} size={18} color={t.color} />
              <Text style={{ flex: 1, color: t.color, fontWeight: '700' }}>{t.label}</Text>
              {rating === t.key ? <Ionicons name="checkmark" size={18} color={t.color} /> : null}
            </Pressable>
          ))}
          {lead.temperatureManual ? (
            <MenuRow icon="play-outline" label="Resume Auto" onPress={() => void changeTemperature(null)} />
          ) : null}
        </Sheet>
      ) : null}

      {overlay?.kind === 'lifecycle' ? (
        <Sheet open title="Lifecycle stage" onClose={close}>
          {[...LIFECYCLE_GROUPS.flatMap((g) => g.stages), LOST_STAGE].map((s) => (
            <MenuRow
              key={s.name}
              icon={stageIcon(s.name)}
              label={s.name}
              selected={stageNameKey(s.name) === stageNameKey(lost ? 'Lost' : currentName)}
              danger={s.name === 'Lost'}
              onPress={() => {
                if (s.name === LOST_STAGE.name) return openLostStage();
                const index = LIFECYCLE_GROUPS.findIndex((g) => g.stages.some((st) => st.name === s.name));
                if (index >= 0) openSpecStage(index, s.name);
              }}
            />
          ))}
        </Sheet>
      ) : null}

      {overlay?.kind === 'stage' ? (
        <StageMoveSheet
          state={overlay.state}
          currentName={currentName}
          leadId={lead.id}
          version={lead.version}
          lostReasons={lostReasonsQuery.data ?? []}
          accountId={accountId}
          onClose={close}
          onSaved={saved}
          onError={fail}
        />
      ) : null}

      {overlay?.kind === 'convert' ? (
        <ConvertLeadSheet
          leadName={bilingual.en || name}
          reasons={withSettingsReasons(LIFECYCLE_GROUPS[4]!.stages[0]!, statuses).reasons}
          leadId={lead.id}
          accountId={accountId}
          onClose={close}
          onSaved={saved}
          onError={fail}
        />
      ) : null}

      {overlay?.kind === 'note' ? (
        <AddNotesSheet
          lead={lead}
          leadName={bilingual.en || name}
          statuses={statuses}
          accountId={accountId}
          title={overlay.title}
          submitLabel={overlay.submit}
          initialActivity={overlay.activity}
          editNote={overlay.edit}
          onClose={close}
          onSaved={saved}
          onError={fail}
        />
      ) : null}

      {overlay?.kind === 'complete' ? (
        <CompleteFollowupSheet
          followUp={overlay.followUp}
          accountId={accountId}
          onClose={close}
          onDone={saved}
          onError={fail}
          onMarkLost={openLostStage}
          canScheduleNext={canEdit}
        />
      ) : null}
      {overlay?.kind === 'reschedule' ? (
        <RescheduleFollowupSheet followUp={overlay.followUp} accountId={accountId} onClose={close} onDone={saved} onError={fail} />
      ) : null}
      {overlay?.kind === 'cancel' ? (
        <CancelFollowupSheet followUp={overlay.followUp} accountId={accountId} onClose={close} onDone={saved} onError={fail} />
      ) : null}
      {overlay?.kind === 'delete-followup' ? (
        <DeleteFollowupSheet
          followUp={overlay.followUp}
          mode={overlay.mode}
          accountId={accountId}
          onClose={close}
          onDone={saved}
          onError={fail}
        />
      ) : null}
      {overlay?.kind === 'delete-note' ? (
        <DeleteNoteSheet
          mode={overlay.mode}
          onClose={close}
          onConfirm={async (reason) => {
            try {
              await leadDetailApi.deleteNote(lead.id, overlay.note.id, reason, { accountId });
              saved('Note deleted');
              close();
            } catch (e) {
              fail(getErrorMessage(e, 'Could not delete the note'));
            }
          }}
        />
      ) : null}
      {overlay?.kind === 'history' ? (
        <Sheet open title={overlay.item.title} onClose={close}>
          <Text style={{ color: ui.label, fontSize: 12 }}>
            {overlay.item.by || 'System'} · {fmtLongDay(overlay.item.date)}
          </Text>
          <Text style={{ color: ui.ink, fontSize: 14, lineHeight: 21 }}>
            {historyFullText(overlay.item.body) || 'No details'}
          </Text>
        </Sheet>
      ) : null}
      {overlay?.kind === 'more' ? (
        <Sheet open title="More info" onClose={close} tall>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Pill label="Buyer Profile" active={morePill === 'profile'} onPress={() => setMorePill('profile')} />
            <Pill label="Requirements" active={morePill === 'requirements'} onPress={() => setMorePill('requirements')} />
            <Pill label="View History" active={morePill === 'views'} onPress={() => setMorePill('views')} />
          </View>
          {morePill === 'profile' ? <LeadBuyerProfilePanel lead={lead} meta={metaQuery.data} /> : null}
          {morePill === 'requirements' ? <LeadRequirementsPanel lead={lead} meta={metaQuery.data} /> : null}
          {morePill === 'views' ? <LeadViewHistoryPanel leadId={lead.id} /> : null}
        </Sheet>
      ) : null}
      {overlay?.kind === 'managers' ? (
        <ManagersSheet lead={lead} canAssign={canAssign} accountId={accountId} onClose={close} onSaved={saved} onError={fail} />
      ) : null}
      {overlay?.kind === 'labels' ? (
        <LabelsSheet lead={lead} kind={overlay.labelKind} accountId={accountId} onClose={close} onSaved={saved} onError={fail} />
      ) : null}
      {overlay?.kind === 'projects' ? (
        <ProjectsSheet lead={lead} accountId={accountId} onClose={close} onSaved={saved} onError={fail} />
      ) : null}
      {overlay?.kind === 'attachment' ? (
        <AttachmentSheet leadId={lead.id} accountId={accountId} onClose={close} onSaved={saved} onError={fail} />
      ) : null}
      {overlay?.kind === 'task' ? (
        <NewTaskSheet leadId={lead.id} leadName={bilingual.en || name} accountId={accountId} onClose={close} onSaved={saved} onError={fail} />
      ) : null}
      {overlay?.kind === 'tm-status' ? (
        <TaskStatusSheet task={overlay.task} accountId={accountId} onClose={close} onSaved={saved} onError={fail} />
      ) : null}
      {overlay?.kind === 'crm-status' ? (
        <Sheet open title={overlay.task.title} onClose={close}>
          {[
            ['OPEN', 'Pending'],
            ['IN_PROGRESS', 'In Progress'],
            ['DONE', 'Done'],
            ['CANCELLED', 'Cancelled'],
          ].map(([key, label]) => (
            <MenuRow
              key={key}
              label={label!}
              selected={String(overlay.task.status).toUpperCase() === key}
              onPress={() => {
                void leadDetailApi
                  .updateCrmTask(overlay.task.id, { status: key }, { accountId })
                  .then(() => {
                    saved('Task updated');
                    close();
                  })
                  .catch((e) => fail(getErrorMessage(e, 'Could not update the task')));
              }}
            />
          ))}
        </Sheet>
      ) : null}
      {overlay?.kind === 'meta' ? (
        <Sheet open title="Trigger CAPI Event" onClose={close}>
          {(metaQueryCapi.data?.pending ?? []).map((event) => (
            <MenuRow
              key={event}
              icon="flash-outline"
              label={event === 'LEADS' ? 'Lead' : event === 'QUALIFIED' ? 'Qualified' : event === 'CONVERTED' ? 'Converted' : event}
              onPress={() => {
                void leadDetailApi
                  .triggerMeta(lead.id, event, { accountId })
                  .then(() => {
                    saved('CAPI event triggered');
                    close();
                  })
                  .catch((e) => fail(getErrorMessage(e, 'Could not trigger the CAPI event')));
              }}
            />
          ))}
        </Sheet>
      ) : null}
      {overlay?.kind === 'confirm' ? <ConfirmSheet confirm={overlay.confirm} onClose={close} onError={fail} /> : null}
    </Screen>
  );
}

function ContactChip({
  label,
  icon,
  onPress,
  color,
  disabled,
}: {
  label: string;
  icon: IonName;
  onPress: () => void;
  color: string;
  disabled?: boolean;
}) {
  const ui = useLeadUi();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 36,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: ui.border,
        backgroundColor: pressed ? ui.purpleSoft : ui.card,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 5,
        opacity: disabled ? 0.4 : 1,
      })}
    >
      <Ionicons name={icon} size={15} color={color} />
      <Text style={{ color: ui.ink, fontWeight: '600', fontSize: 12.5 }}>{label}</Text>
    </Pressable>
  );
}

function DeleteNoteSheet({
  mode,
  onClose,
  onConfirm,
}: {
  mode: 'self' | 'moderation';
  onClose: () => void;
  onConfirm: (reason: string | null) => Promise<void>;
}) {
  const ui = useLeadUi();
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const ready = mode === 'self' || !!reason.trim();
  return (
    <Sheet
      open
      title="Delete this note?"
      onClose={onClose}
      footer={
        <>
          <Btn label="Cancel" variant="secondary" onPress={onClose} />
          <Btn
            label="Delete"
            variant="danger"
            disabled={!ready}
            loading={busy}
            onPress={() => {
              setBusy(true);
              void onConfirm(mode === 'moderation' ? reason.trim() : null).finally(() => setBusy(false));
            }}
          />
        </>
      }
    >
      <Text style={{ color: ui.muted }}>
        {mode === 'self' ? 'This note will be removed from the lead.' : 'You are deleting someone else’s note. A reason is required.'}
      </Text>
      {mode === 'moderation' ? (
        <Field label="Reason *" value={reason} onChangeText={setReason} multiline placeholder="Why is this note being deleted?" />
      ) : null}
    </Sheet>
  );
}

function ConfirmSheet({ confirm, onClose, onError }: { confirm: Confirm; onClose: () => void; onError: (m: string) => void }) {
  const ui = useLeadUi();
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open
      title={confirm.title}
      onClose={onClose}
      footer={
        <>
          <Btn label="Cancel" variant="secondary" onPress={onClose} />
          <Btn
            label={confirm.ok}
            variant={confirm.danger ? 'danger' : 'primary'}
            loading={busy}
            onPress={() => {
              setBusy(true);
              void confirm
                .run()
                .then(onClose)
                .catch((e) => onError(getErrorMessage(e, 'Something went wrong')))
                .finally(() => setBusy(false));
            }}
          />
        </>
      }
    >
      {confirm.body ? <Text style={{ color: ui.muted, lineHeight: 20 }}>{confirm.body}</Text> : null}
    </Sheet>
  );
}
