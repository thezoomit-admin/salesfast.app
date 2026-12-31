import { useQuery } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { getErrorMessage } from '@/api/client';
import { blue } from '@/theme';
import { FollowupDateTimeField } from '@/components/leads/FollowupDateTimeField';
import type { LeadDetail } from '@/types/api';

import { isSalesAgent, leadDetailApi, type CrmUserOption, type TmTask } from './api';
import { useLeadUi } from './theme';
import { Avatar, Btn, CheckRow, Field, MenuRow, Sheet } from './ui';

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const ui = useLeadUi();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={ui.label}
      style={{
        minHeight: 42,
        borderWidth: 1,
        borderColor: ui.border,
        borderRadius: 10,
        paddingHorizontal: 12,
        color: ui.ink,
        backgroundColor: ui.card,
      }}
    />
  );
}

export function ManagersSheet({
  lead,
  canAssign,
  accountId,
  onClose,
  onSaved,
  onError,
}: {
  lead: LeadDetail;
  canAssign: boolean;
  accountId: string;
  onClose: () => void;
  onSaved: (m: string) => void;
  onError: (m: string) => void;
}) {
  const ui = useLeadUi();
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [assignFor, setAssignFor] = useState<CrmUserOption | null>(null);
  const [choosingOwner, setChoosingOwner] = useState(false);
  const [note, setNote] = useState('');
  const users = useQuery({ queryKey: ['crm-users'], queryFn: () => leadDetailApi.users() });
  const scope = useQuery({ queryKey: ['crm-manager-options'], queryFn: leadDetailApi.managerOptions, retry: false });

  const options = useMemo(() => {
    const allowed = scope.data?.userIds ? new Set(scope.data.userIds.map(String)) : null;
    const all = users.data ?? [];
    const agents = all.filter((u) => isSalesAgent(u) && (!allowed || allowed.has(String(u.id))));
    const base = agents.length ? agents : all.filter((u) => !allowed || allowed.has(String(u.id)));
    const q = search.trim().toLowerCase();
    return base.filter((u) => !q || u.name.toLowerCase().includes(q));
  }, [users.data, scope.data, search]);

  const ownerId = lead.assignedTo ? String(lead.assignedTo) : null;
  const coIds = new Set((lead.coManagers ?? []).map((c) => String(c.userId)));

  async function pick(u: CrmUserOption) {
    if (busy) return;
    if (choosingOwner) {
      setAssignFor(u);
      setNote('');
      return;
    }
    if (ownerId && String(u.id) === ownerId) {
      if (canAssign) {
        setAssignFor(u);
        setNote('');
      }
      return;
    }
    if (coIds.has(String(u.id))) {
      setBusy(u.id);
      try {
        await leadDetailApi.removeCoManager(lead.id, u.id, lead.version, { accountId });
        onSaved('Manager removed');
      } catch (e) {
        onError(getErrorMessage(e, 'Could not remove the manager'));
      } finally {
        setBusy(null);
      }
      return;
    }
    if (!ownerId) {
      if (!canAssign) {
        onError("You don't have permission to assign this lead.");
        return;
      }
      setAssignFor(u);
      setNote('');
      return;
    }
    setBusy(u.id);
    try {
      await leadDetailApi.addCoManager(lead.id, u.id, lead.version, { accountId });
      onSaved('Manager added');
    } catch (e) {
      onError(getErrorMessage(e, 'Could not add the manager'));
    } finally {
      setBusy(null);
    }
  }

  async function assign() {
    if (!assignFor || busy) return;
    setBusy(assignFor.id);
    try {
      await leadDetailApi.assign(lead.id, { assignedTo: assignFor.id, note: note.trim() || null }, { accountId });
      onSaved('Lead assigned');
      setAssignFor(null);
      setChoosingOwner(false);
    } catch (e) {
      onError(getErrorMessage(e, 'Could not assign the lead'));
    } finally {
      setBusy(null);
    }
  }

  if (assignFor) {
    return (
      <Sheet
        open
        title="Assign Manager"
        onClose={() => setAssignFor(null)}
        footer={
          <>
            <Btn label="Back" variant="secondary" onPress={() => setAssignFor(null)} />
            <Btn label="Assign" onPress={() => void assign()} loading={!!busy} />
          </>
        }
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={assignFor.name} uri={assignFor.photo} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: ui.ink, fontWeight: '700' }}>{assignFor.name}</Text>
            <Text style={{ color: ui.label, fontSize: 12 }}>{assignFor.designation || 'Sales Agent'}</Text>
          </View>
        </View>
        <Text style={{ color: ui.muted, fontSize: 13 }}>
          {ownerId ? 'This person becomes the lead owner.' : 'Choose the owner of this lead.'}
        </Text>
        <Field label="Note" value={note} onChangeText={setNote} multiline placeholder="Optional note for this assignment" />
      </Sheet>
    );
  }

  return (
    <Sheet open title="Assign Manager" onClose={onClose} tall>
      <SearchBox value={search} onChange={setSearch} placeholder="Search Sales Agents" />
      {canAssign && ownerId ? (
        <Btn
          label={choosingOwner ? 'Back to adding managers' : 'Change owner'}
          variant="secondary"
          onPress={() => setChoosingOwner((v) => !v)}
        />
      ) : null}
      {choosingOwner ? <Text style={{ color: ui.muted, fontSize: 12 }}>Pick the new owner of this lead.</Text> : null}
      {users.isLoading ? <Text style={{ color: ui.label }}>Loading managers…</Text> : null}
      {options.map((u) => {
        const owner = ownerId === String(u.id);
        const co = coIds.has(String(u.id));
        return (
          <Pressable
            key={u.id}
            onPress={() => void pick(u)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, opacity: busy === u.id ? 0.5 : 1 }}
          >
            <Avatar name={u.name} uri={u.photo} size={32} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: ui.ink, fontWeight: '600' }}>{u.name}</Text>
              <Text style={{ color: ui.label, fontSize: 12 }}>{u.designation || 'Sales Agent'}</Text>
            </View>
            {owner ? <Text style={{ color: ui.purpleDeep, fontWeight: '700', fontSize: 12 }}>Owner</Text> : null}
            {co ? <Text style={{ color: ui.success, fontWeight: '700', fontSize: 12 }}>Added · Remove</Text> : null}
          </Pressable>
        );
      })}
      {!users.isLoading && options.length === 0 ? (
        <Text style={{ color: ui.label, textAlign: 'center' }}>No Sales Agents found</Text>
      ) : null}
    </Sheet>
  );
}

export function LabelsSheet({
  lead,
  kind,
  accountId,
  onClose,
  onSaved,
  onError,
}: {
  lead: LeadDetail;
  kind: 'groups' | 'tags';
  accountId: string;
  onClose: () => void;
  onSaved: (m: string) => void;
  onError: (m: string) => void;
}) {
  const ui = useLeadUi();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const labels = useQuery({
    queryKey: ['lead-labels', kind, kind === 'tags' ? 'lead' : 'all'],
    queryFn: () => leadDetailApi.labels(kind, kind === 'tags' ? 'lead' : undefined),
  });
  const current = new Set(
    kind === 'groups' ? (lead.groupLinks ?? []).map((g) => g.group.id) : (lead.tagLinks ?? []).map((t) => t.tag.id)
  );
  const q = search.trim().toLowerCase();
  const rows = (labels.data ?? []).filter((l) => !current.has(l.id) && (!q || l.name.toLowerCase().includes(q)));
  const exact = (labels.data ?? []).some((l) => l.name.trim().toLowerCase() === q);

  async function save() {
    if (!picked.length || busy) return;
    setBusy(true);
    try {
      await leadDetailApi.applyLabels(kind, { leadIds: [lead.id], ids: picked, mode: 'add' }, { accountId });
      onSaved(kind === 'groups' ? 'Added to group' : 'Tags added');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, kind === 'groups' ? 'Could not add the group' : 'Could not add tags'));
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    const name = search.trim();
    if (!name || creating) return;
    setCreating(true);
    try {
      const created = await leadDetailApi.createLabel(
        kind,
        { name, color: blue[500], ...(kind === 'tags' ? { category: 'lead' } : {}) },
        { accountId }
      );
      await labels.refetch();
      if (created?.id != null) setPicked((cur) => [...cur, created.id]);
      setSearch('');
    } catch (e) {
      onError(getErrorMessage(e, 'Could not create it'));
    } finally {
      setCreating(false);
    }
  }

  return (
    <Sheet
      open
      title={kind === 'groups' ? 'Add to group' : 'Add tags'}
      onClose={onClose}
      tall
      footer={
        <>
          <Btn label="Cancel" variant="secondary" onPress={onClose} />
          <Btn label="Save" onPress={() => void save()} disabled={!picked.length} loading={busy} />
        </>
      }
    >
      <SearchBox value={search} onChange={setSearch} placeholder={kind === 'groups' ? 'Search groups' : 'Search tags'} />
      {rows.map((l) => (
        <CheckRow
          key={l.id}
          label={l.name}
          checked={picked.includes(l.id)}
          onPress={() => setPicked((cur) => (cur.includes(l.id) ? cur.filter((x) => x !== l.id) : [...cur, l.id]))}
        />
      ))}
      {search.trim() && !exact ? (
        <Btn
          label={`Create "${search.trim()}"`}
          variant="secondary"
          icon="add"
          loading={creating}
          onPress={() => void create()}
        />
      ) : null}
      {!labels.isLoading && rows.length === 0 && !search.trim() ? (
        <Text style={{ color: ui.label, textAlign: 'center' }}>
          {kind === 'groups' ? 'No more groups to add' : 'No more tags to add'}
        </Text>
      ) : null}
    </Sheet>
  );
}

export function ProjectsSheet({
  lead,
  accountId,
  onClose,
  onSaved,
  onError,
}: {
  lead: LeadDetail;
  accountId: string;
  onClose: () => void;
  onSaved: (m: string) => void;
  onError: (m: string) => void;
}) {
  const ui = useLeadUi();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const options = useQuery({ queryKey: ['lead-project-options'], queryFn: leadDetailApi.projectOptions });
  const have = new Set((lead.interestedProjects ?? []).map((p) => String(p.id)));
  const q = search.trim().toLowerCase();
  const rows = (options.data ?? []).filter(
    (p) => !have.has(String(p.id)) && !p.deleted && (!q || `${p.name} ${p.code ?? ''} ${p.address ?? ''}`.toLowerCase().includes(q))
  );

  async function save() {
    if (!picked.length || busy) return;
    setBusy(true);
    try {
      await leadDetailApi.addProjects(lead.id, picked, { accountId });
      onSaved('Interested projects added');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not add projects'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      title="Add Interested Projects"
      onClose={onClose}
      tall
      footer={
        <>
          <Btn label="Cancel" variant="secondary" onPress={onClose} />
          <Btn label="Add" onPress={() => void save()} disabled={!picked.length} loading={busy} />
        </>
      }
    >
      <SearchBox value={search} onChange={setSearch} placeholder="Search projects" />
      {options.isLoading ? <Text style={{ color: ui.label }}>Loading projects…</Text> : null}
      {rows.map((p) => (
        <CheckRow
          key={p.id}
          label={p.address ? `${p.name} · ${p.address}` : p.name}
          checked={picked.includes(String(p.id))}
          onPress={() =>
            setPicked((cur) => (cur.includes(String(p.id)) ? cur.filter((x) => x !== String(p.id)) : [...cur, String(p.id)]))
          }
        />
      ))}
      {!options.isLoading && rows.length === 0 ? (
        <Text style={{ color: ui.label, textAlign: 'center' }}>No projects found</Text>
      ) : null}
    </Sheet>
  );
}

export function AttachmentSheet({
  leadId,
  accountId,
  onClose,
  onSaved,
  onError,
}: {
  leadId: number;
  accountId: string;
  onClose: () => void;
  onSaved: (m: string) => void;
  onError: (m: string) => void;
}) {
  const ui = useLeadUi();
  const [file, setFile] = useState<{ uri: string; name: string; mimeType: string } | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);

  async function choose() {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
    if (res.canceled || !res.assets?.[0]) return;
    const a = res.assets[0];
    setFile({ uri: a.uri, name: a.name, mimeType: a.mimeType || 'application/octet-stream' });
    setName((cur) => cur || a.name);
  }

  async function save() {
    if (!file || busy) return;
    setBusy(true);
    try {
      const uploaded = await leadDetailApi.uploadLeadFile(leadId, file, { accountId });
      await leadDetailApi.addDocument(leadId, { name: name.trim() || uploaded.name, url: uploaded.url }, { accountId });
      onSaved('Attachment added');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not add the attachment'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      title="Add attachment"
      onClose={onClose}
      footer={
        <>
          <Btn label="Cancel" variant="secondary" onPress={onClose} />
          <Btn label="Upload" onPress={() => void save()} disabled={!file} loading={busy} />
        </>
      }
    >
      <Btn label={file ? 'Choose another file' : 'Choose file'} icon="attach-outline" variant="secondary" onPress={() => void choose()} />
      {file ? <Text style={{ color: ui.muted }}>{file.name}</Text> : null}
      <Field label="Title" value={name} onChangeText={setName} placeholder="Attachment title" />
    </Sheet>
  );
}

export function NewTaskSheet({
  leadId,
  leadName,
  accountId,
  onClose,
  onSaved,
  onError,
}: {
  leadId: number;
  leadName: string;
  accountId: string;
  onClose: () => void;
  onSaved: (m: string) => void;
  onError: (m: string) => void;
}) {
  const [title, setTitle] = useState('');
  const [due, setDue] = useState<Date | null>(null);
  const [busy, setBusy] = useState(false);
  const meta = useQuery({ queryKey: ['tm-meta'], queryFn: leadDetailApi.tmMeta, retry: false });

  async function save() {
    if (title.trim().length < 2 || busy) return;
    setBusy(true);
    try {
      if (meta.isError) {
        await leadDetailApi.createCrmTask(
          { leadId, title: title.trim(), dueDate: due ? due.toISOString() : null, assignedTo: accountId || null },
          { accountId }
        );
      } else {
        await leadDetailApi.tmCreateTask(
          {
            title: title.trim(),
            linkedType: 'lead',
            linkedId: String(leadId),
            linkedLabel: `${leadName} · L-${leadId}`,
            ...(due ? { dueAt: due.toISOString() } : {}),
            ...(meta.data?.me?.id ? { assigneeId: meta.data.me.id } : {}),
          },
          { accountId }
        );
      }
      onSaved('Task created');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not create the task'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open
      title="New task"
      onClose={onClose}
      footer={
        <>
          <Btn label="Cancel" variant="secondary" onPress={onClose} />
          <Btn label="Create" onPress={() => void save()} disabled={title.trim().length < 2} loading={busy} />
        </>
      }
    >
      <Field label="Title *" value={title} onChangeText={setTitle} placeholder="What needs to be done?" />
      <FollowupDateTimeField label="Due" value={due} onChange={setDue} disablePastDays />
    </Sheet>
  );
}

export function TaskStatusSheet({
  task,
  accountId,
  onClose,
  onSaved,
  onError,
}: {
  task: TmTask;
  accountId: string;
  onClose: () => void;
  onSaved: (m: string) => void;
  onError: (m: string) => void;
}) {
  const meta = useQuery({ queryKey: ['tm-meta'], queryFn: leadDetailApi.tmMeta, retry: false });
  const [busy, setBusy] = useState(false);
  async function setStatus(statusId: string) {
    if (busy) return;
    setBusy(true);
    try {
      await leadDetailApi.tmUpdateTask(task.id, { statusId }, { accountId });
      onSaved('Task updated');
      onClose();
    } catch (e) {
      onError(getErrorMessage(e, 'Could not update the task'));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet open title="Task status" onClose={onClose}>
      {(meta.data?.statuses ?? []).map((s) => (
        <MenuRow key={s.id} label={s.name} selected={s.id === task.status?.id} onPress={() => void setStatus(s.id)} />
      ))}
    </Sheet>
  );
}
