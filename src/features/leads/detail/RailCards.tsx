import Ionicons from '@expo/vector-icons/Ionicons';
import { useQuery } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { getErrorMessage } from '@/api/client';
import type { LeadDetail } from '@/types/api';

import { leadDetailApi, type TmTask } from './api';
import { fmtShort } from './model';
import { useLeadUi } from './theme';
import { absoluteUrl, Avatar, Btn, Card, Empty, IconBtn, Tag, type IonName } from './ui';

function RailCard({
  title,
  icon,
  color,
  children,
  action,
}: {
  title: string;
  icon: IonName;
  color: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  const ui = useLeadUi();
  const [open, setOpen] = useState(true);
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            backgroundColor: ui.dark ? `${color}33` : `${color}1A`,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={icon} size={15} color={color} />
        </View>
        <Text style={{ flex: 1, color: ui.ink, fontWeight: '700', fontSize: 13 }}>{title}</Text>
        {action}
        <Pressable accessibilityRole="button" onPress={() => setOpen((v) => !v)}>
          <Text style={{ color: ui.muted, fontSize: 12, fontWeight: '600' }}>{open ? 'Close' : 'Open'}</Text>
        </Pressable>
      </View>
      {open ? children : null}
    </Card>
  );
}

const CRM_TASK: Record<string, { label: string; color: string; bg: string }> = {
  OPEN: { label: 'Pending', color: '#475467', bg: '#F9FAFB' },
  IN_PROGRESS: { label: 'In Progress', color: '#175CD3', bg: '#EFF8FF' },
  DONE: { label: 'Done', color: '#067647', bg: '#ECFDF3' },
  CANCELLED: { label: 'Cancelled', color: '#B42318', bg: '#FEF3F2' },
};

export function RailCards({
  lead,
  canEdit,
  onAddTask,
  onAddProjects,
  onRemoveProject,
  onEditStageTag,
  onAddLabel,
  onRemoveLabel,
  onAddAttachment,
  onRemoveDocument,
  onTriggerMeta,
  onTaskStatus,
  onTmStatus,
}: {
  lead: LeadDetail;
  canEdit: boolean;
  onAddTask: () => void;
  onAddProjects: () => void;
  onRemoveProject: (projectId: string, name: string) => void;
  onEditStageTag: (tag: NonNullable<LeadDetail['stageTags']>[number]) => void;
  onAddLabel: (kind: 'groups' | 'tags') => void;
  onRemoveLabel: (kind: 'groups' | 'tags', id: number) => void;
  onAddAttachment: () => void;
  onRemoveDocument: (id: number) => void;
  onTriggerMeta: () => void;
  onTaskStatus: (task: { id: number; status: string; title: string }) => void;
  onTmStatus: (task: TmTask) => void;
}) {
  const ui = useLeadUi();
  const crmTasks = useQuery({
    queryKey: ['lead-crm-tasks', lead.id],
    queryFn: () => leadDetailApi.crmTasks(lead.id),
  });
  const tmMeta = useQuery({
    queryKey: ['tm-meta'],
    queryFn: leadDetailApi.tmMeta,
    retry: false,
    staleTime: 5 * 60_000,
  });
  const tmTasks = useQuery({
    queryKey: ['lead-tm-tasks', lead.id],
    queryFn: () => leadDetailApi.tmTasks(lead.id),
    enabled: !tmMeta.isError,
    retry: false,
  });
  const meta = useQuery({
    queryKey: ['lead-meta-capi', lead.id],
    queryFn: () => leadDetailApi.meta(lead.id),
    retry: false,
  });

  const crm = crmTasks.data ?? ((lead.tasks ?? []) as Array<{ id: number; title: string; status: string; dueDate?: string | null; assignedToName?: string | null }>);
  const tm = (tmTasks.data ?? []).filter((t) => !t.parent);
  const projects = lead.interestedProjects ?? [];
  const stageTags = lead.stageTags ?? [];
  const groups = (lead.groupLinks ?? []).map((g) => g.group);
  const tags = (lead.tagLinks ?? []).map((t) => t.tag);
  const docs = lead.documents ?? [];
  const legacyProject =
    lead.leadProject && !projects.some((p) => p.name === lead.leadProject) ? lead.leadProject : null;

  const metaData = meta.data;
  const latest = new Map<string, NonNullable<typeof metaData>['events'][number]>();
  for (const e of metaData?.events ?? []) {
    const prev = latest.get(e.eventName);
    if (!prev || new Date(e.createdAt).getTime() > new Date(prev.createdAt).getTime()) latest.set(e.eventName, e);
  }
  const lastFailure = [...latest.values()].filter((e) => e.status === 'FAILED')[0];
  const sent = (metaData?.events ?? []).filter((e) => e.status === 'SENT');
  const metaLabel: Record<string, string> = { LEADS: 'Lead', QUALIFIED: 'Qualified', CONVERTED: 'Converted' };

  return (
    <View style={{ gap: 12 }}>
      <RailCard title="Tasks" icon="checkbox-outline" color={ui.purple}>
        {tmMeta.isError ? (
          <Text style={{ color: ui.muted, fontSize: 12 }}>
            {crm.length ? 'Task Manager tasks need Task Manager access.' : 'No CRM tasks · Task Manager tasks need Task Manager access'}
          </Text>
        ) : null}
        {tm.map((t) => {
          const closed = t.status?.category === 'DONE' || t.status?.category === 'CANCELLED';
          return (
            <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text
                  style={{
                    color: ui.ink,
                    fontWeight: '600',
                    textDecorationLine: closed ? 'line-through' : 'none',
                  }}
                >
                  {t.title}
                </Text>
                <Text style={{ color: ui.label, fontSize: 11 }}>
                  {t.assignee?.name || 'Unassigned'}
                  {t.dueAt ? ` · Due ${fmtShort(t.dueAt)}` : ''}
                </Text>
              </View>
              <Pressable disabled={!canEdit || closed} onPress={() => onTmStatus(t)}>
                <Tag label={t.status?.name || 'Open'} color={t.status?.color || ui.muted} bg={ui.subtle} />
              </Pressable>
            </View>
          );
        })}
        {crm.map((t) => {
          const st = CRM_TASK[String(t.status).toUpperCase()] ?? CRM_TASK.OPEN!;
          const closed = t.status === 'DONE' || t.status === 'CANCELLED';
          return (
            <View key={`crm-${t.id}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: ui.ink, fontWeight: '600' }}>{t.title}</Text>
                <Text style={{ color: ui.label, fontSize: 11 }}>
                  {t.assignedToName || 'Unassigned'}
                  {t.dueDate ? ` · Due ${fmtShort(t.dueDate)}` : ''}
                </Text>
              </View>
              <Pressable
                disabled={!canEdit || closed}
                onPress={() => onTaskStatus(t)}
              >
                <Tag label={st.label} color={st.color} bg={ui.dark ? `${st.color}33` : st.bg} />
              </Pressable>
            </View>
          );
        })}
        {!crm.length && !tm.length && !tmMeta.isError ? (
          <Empty icon="checkbox-outline" title="No tasks yet" />
        ) : null}
        {canEdit ? <Btn label="+ New task" variant="secondary" onPress={onAddTask} /> : null}
        {crmTasks.isError ? (
          <Text style={{ color: ui.danger, fontSize: 12 }}>{getErrorMessage(crmTasks.error, "Couldn't load tasks")}</Text>
        ) : null}
      </RailCard>

      <RailCard title="Projects" icon="briefcase-outline" color="#EA580C">
        {canEdit ? <Btn label="+ Add Interested Projects" variant="secondary" onPress={onAddProjects} /> : null}
        {projects.length === 0 && !legacyProject ? (
          <Text style={{ color: ui.label, textAlign: 'center' }}>No interested projects yet</Text>
        ) : null}
        {projects.map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Avatar name={p.name} uri={absoluteUrl(p.logo)} size={36} color="#EA580C" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: ui.ink, fontWeight: '600' }}>{p.name}</Text>
              {p.address ? <Text style={{ color: ui.label, fontSize: 11 }}>{p.address}</Text> : null}
              {p.availableLabel ? <Text style={{ color: ui.success, fontSize: 12 }}>{p.availableLabel}</Text> : null}
              {p.deleted ? <Tag label="In trash" color={ui.danger} bg={ui.dangerSoft} /> : null}
            </View>
            {canEdit ? (
              <IconBtn icon="trash-outline" label={`Remove ${p.name}`} color={ui.danger} onPress={() => onRemoveProject(p.id, p.name)} />
            ) : null}
          </View>
        ))}
        {legacyProject ? <Text style={{ color: ui.label, fontSize: 12 }}>{legacyProject}</Text> : null}
      </RailCard>

      {stageTags.length ? (
        <RailCard title="Stage Tags" icon="flag-outline" color={ui.purple}>
          {stageTags.map((t) => (
            <View key={t.historyId} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, color: ui.ink, fontWeight: '600' }}>{t.stage}</Text>
                <Text style={{ color: ui.label, fontSize: 11 }}>{fmtShort(t.at, true)}</Text>
                {canEdit ? (
                  <IconBtn icon="pencil" label={`Edit ${t.stage} reasons`} onPress={() => onEditStageTag(t)} />
                ) : null}
              </View>
              <Text style={{ color: ui.label, fontSize: 11 }}>by {t.by || 'System'}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(t.reasons ?? []).map((r) => (
                  <Tag key={r} label={r} color={ui.purpleDeep} bg={ui.purpleSoft} border={ui.purpleBorder} />
                ))}
              </View>
            </View>
          ))}
        </RailCard>
      ) : null}

      <RailCard title="Leads Group" icon="people-outline" color="#DB2777">
        {groups.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {groups.map((g) => (
              <Pressable key={g.id} onPress={() => canEdit && onRemoveLabel('groups', g.id)}>
                <Tag label={canEdit ? `${g.name}  ×` : g.name} color={g.color || '#BE185D'} bg={ui.dark ? '#3A1D2B' : '#FDF2F8'} />
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={{ color: ui.label }}>No groups assigned yet.</Text>
        )}
        {canEdit ? <Btn label="+ Add to group" variant="secondary" onPress={() => onAddLabel('groups')} /> : null}
      </RailCard>

      <RailCard title="Tags" icon="pricetag-outline" color="#059669">
        {tags.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {tags.map((g) => (
              <Pressable key={g.id} onPress={() => canEdit && onRemoveLabel('tags', g.id)}>
                <Tag label={canEdit ? `${g.name}  ×` : g.name} color={g.color || '#047857'} bg={ui.dark ? '#143528' : '#ECFDF3'} />
              </Pressable>
            ))}
          </View>
        ) : (
          <Text style={{ color: ui.label }}>No tags assigned</Text>
        )}
        {canEdit ? <Btn label="+ Add tags" variant="secondary" onPress={() => onAddLabel('tags')} /> : null}
      </RailCard>

      <RailCard title="Attachment" icon="attach-outline" color="#0284C7">
        {canEdit ? <Btn label="+ Add attachment" variant="secondary" onPress={onAddAttachment} /> : null}
        {docs.length === 0 ? <Text style={{ color: ui.label, textAlign: 'center' }}>No attachments yet</Text> : null}
        {docs.map((d) => (
          <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="document-outline" size={18} color="#0284C7" />
            <Pressable
              style={{ flex: 1 }}
              onPress={() => {
                const url = absoluteUrl(d.url);
                if (url) void Linking.openURL(url);
              }}
            >
              <Text style={{ color: ui.ink, fontWeight: '600' }} numberOfLines={1}>
                {d.name}
              </Text>
            </Pressable>
            <IconBtn
              icon="eye-outline"
              label="Open"
              onPress={() => {
                const url = absoluteUrl(d.url);
                if (url) void Linking.openURL(url);
              }}
            />
            {canEdit ? (
              <IconBtn icon="trash-outline" label="Remove" color={ui.danger} onPress={() => onRemoveDocument(d.id)} />
            ) : null}
          </View>
        ))}
      </RailCard>

      {metaData?.isFacebookLead || meta.isError ? (
        <RailCard title="Meta Conversion Status" icon="flash-outline" color={ui.purple}>
          {meta.isError ? <Text style={{ color: ui.label }}>Couldn&apos;t load the Meta status.</Text> : null}
          {metaData?.isFacebookLead ? (
            <>
              {sent.length ? (
                sent.map((e) => (
                  <View key={String(e.id)} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                    <Text style={{ color: ui.success, fontWeight: '600', fontSize: 12 }}>
                      {metaLabel[e.eventName] ?? e.eventName} Triggered
                    </Text>
                    <Text style={{ color: ui.label, fontSize: 12 }}>{fmtShort(e.createdAt)}</Text>
                  </View>
                ))
              ) : (
                <Text style={{ color: ui.label, textAlign: 'center' }}>No conversion events triggered yet.</Text>
              )}
              {lastFailure ? (
                <Text style={{ color: ui.danger, fontSize: 12 }}>Last failure: {lastFailure.error}</Text>
              ) : null}
              {canEdit && metaData.pending?.length ? (
                <Btn label="Trigger CAPI Event" variant="secondary" icon="flash-outline" onPress={onTriggerMeta} />
              ) : null}
            </>
          ) : null}
        </RailCard>
      ) : null}
    </View>
  );
}