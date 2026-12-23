import Ionicons from '@expo/vector-icons/Ionicons';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { getErrorMessage } from '@/api/client';
import { updateLead } from '@/features/leads/leadsApi';
import type { LeadDetail } from '@/types/api';
import { formatPhoneDisplay } from '@/utils/phone';

import { leadDetailApi, type FollowUpRow } from './api';
import { asDate, fmtLongDay, fmtShort, fullAddress, isOpenFollowup, kindMeta, lastActivityAt, savedNumberChanged } from './model';
import { useLeadUi } from './theme';
import { absoluteUrl, Avatar, Btn, CopyButton, Field, Sheet } from './ui';

const PHONE_RE = /^\+?\d[\d\s-]{8,18}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type ContactDraft = { phone: string; whatsapp: string; alternatePhone: string; email: string; reason: string };
type ExtraDraft = { address: string; jobTitle: string; companyName: string; dateOfBirth: string };

export function LeadInfoSheet({
  lead,
  name,
  phone,
  whatsapp,
  email,
  accountId,
  canEdit,
  canChangeSavedNumbers,
  followUps,
  startEditing,
  temperature,
  onClose,
  onCall,
  onSms,
  onEmail,
  onWhatsApp,
  onOpenFollowups,
  onSetFollowup,
  onAddNote,
  onMoreInfo,
  onActions,
  onManagers,
  onSaved,
  onError,
  onCopied,
}: {
  lead: LeadDetail;
  name: string;
  phone: string;
  whatsapp: string;
  email: string;
  accountId: string;
  canEdit: boolean;
  canChangeSavedNumbers: boolean;
  followUps: FollowUpRow[];
  startEditing?: boolean;
  temperature: ReactNode;
  onClose: () => void;
  onCall: () => void;
  onSms: () => void;
  onEmail: () => void;
  onWhatsApp: () => void;
  onOpenFollowups: () => void;
  onSetFollowup: () => void;
  onAddNote: () => void;
  onMoreInfo: () => void;
  onActions: () => void;
  onManagers: () => void;
  onSaved: (m: string) => void;
  onError: (m: string) => void;
  onCopied: (m: string) => void;
}) {
  const ui = useLeadUi();
  const persona = lead.buyerPersona;
  const address = fullAddress(persona);
  const initialContact: ContactDraft = {
    phone: phone,
    whatsapp: persona?.whatsapp || '',
    alternatePhone: persona?.alternatePhone || '',
    email,
    reason: '',
  };
  const initialExtra: ExtraDraft = {
    address,
    jobTitle: persona?.jobTitle || lead.occupationDetail || '',
    companyName: persona?.companyName || lead.crmService?.name || '',
    dateOfBirth: String(persona?.dateOfBirth ?? '').slice(0, 10),
  };
  const [mode, setMode] = useState<'view' | 'contact' | 'extra'>(startEditing ? 'contact' : 'view');
  const [contact, setContact] = useState(initialContact);
  const [extra, setExtra] = useState(initialExtra);
  const [errors, setErrors] = useState<Partial<Record<keyof ContactDraft, string>>>({});
  const [busy, setBusy] = useState(false);

  const syncKey = `${lead.id}:${lead.version ?? ''}`;
  const [seenKey, setSeenKey] = useState(syncKey);
  if (seenKey !== syncKey) {
    setSeenKey(syncKey);
    setContact(initialContact);
    setExtra(initialExtra);
  }

  const openFollow = followUps.filter((f) => isOpenFollowup(f.displayStatus)).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const next = openFollow[0];
  const missed = openFollow.filter((f) => f.displayStatus === 'MISSED');
  const last = lastActivityAt(lead, followUps);
  const managers = [
    ...(lead.assignedTo ? [{ id: lead.assignedTo, name: lead.assignedToName || 'Owner', owner: true }] : []),
    ...(lead.coManagers ?? []).map((c) => ({ id: c.userId, name: c.userName || 'Manager', owner: false })),
  ];

  async function saveContact() {
    const e: Partial<Record<keyof ContactDraft, string>> = {};
    if (initialContact.phone.trim() && !contact.phone.trim()) e.phone = 'Phone number is required';
    for (const k of ['phone', 'whatsapp', 'alternatePhone'] as const) {
      if (!e[k] && contact[k].trim() && !PHONE_RE.test(contact[k].trim())) e[k] = 'Enter a valid phone number';
    }
    if (initialContact.email.trim() && !contact.email.trim()) e.email = 'Email is required';
    else if (contact.email.trim() && !EMAIL_RE.test(contact.email.trim())) e.email = 'Enter a valid email';
    if (savedNumberChanged(initialContact, contact) && !contact.reason.trim()) {
      e.reason = 'Enter a reason for changing the number';
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    const body: Record<string, unknown> = { expectedVersion: lead.version };
    if (contact.phone.trim() !== initialContact.phone.trim()) body.phone = contact.phone.trim();
    if (contact.whatsapp.trim() !== initialContact.whatsapp.trim()) body.whatsapp = contact.whatsapp.trim();
    if (contact.alternatePhone.trim() !== initialContact.alternatePhone.trim()) body.alternatePhone = contact.alternatePhone.trim();
    if (contact.email.trim() !== initialContact.email.trim()) body.email = contact.email.trim();
    if (savedNumberChanged(initialContact, contact)) body.contactChangeReason = contact.reason.trim();
    setBusy(true);
    try {
      await updateLead(lead.id, body, { accountId });
      onSaved('Lead updated successfully');
      setMode('view');
    } catch (err) {
      onError(getErrorMessage(err, 'Could not update the lead'));
    } finally {
      setBusy(false);
    }
  }

  async function saveExtra() {
    const details: Record<string, unknown> = { expectedVersion: lead.version };
    if (extra.address.trim() !== initialExtra.address.trim()) {
      const address = extra.address.trim() || null;
      Object.assign(details, { address, street: address, area: null, city: null, postalCode: null, country: null });
    }
    if (extra.jobTitle.trim() !== initialExtra.jobTitle.trim()) details.jobTitle = extra.jobTitle.trim() || null;
    if (extra.companyName.trim() !== initialExtra.companyName.trim()) details.companyName = extra.companyName.trim() || null;
    if (extra.dateOfBirth.trim() !== initialExtra.dateOfBirth.trim()) {
      const dob = extra.dateOfBirth.trim();
      if (dob && !/^\d{4}-\d{2}-\d{2}$/.test(dob)) {
        onError('Date of Birth must be YYYY-MM-DD');
        return;
      }
      if (dob && (asDate(dob)?.getTime() ?? 0) > Date.now()) {
        onError('Date of Birth cannot be in the future');
        return;
      }
      details.dateOfBirth = dob || null;
    }
    setBusy(true);
    try {
      await leadDetailApi.saveDetails(lead.id, details, { accountId });
      onSaved('Lead details saved');
      setMode('view');
    } catch (err) {
      onError(getErrorMessage(err, 'Could not save lead details'));
    } finally {
      setBusy(false);
    }
  }

  const lockPhone = !canChangeSavedNumbers && !!initialContact.phone.trim();
  const lockWa = !canChangeSavedNumbers && !!initialContact.whatsapp.trim();

  const info = (label: string, value: string, copyLabel?: string, onPress?: () => void) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: ui.label, fontSize: 11, fontWeight: '600' }}>{label}</Text>
        <Pressable disabled={!onPress} onPress={onPress}>
          <Text style={{ color: onPress ? ui.purpleDeep : ui.ink, fontSize: 14, fontWeight: '600' }}>{value || '—'}</Text>
        </Pressable>
      </View>
      {copyLabel && value ? (
        <CopyButton value={value} label={copyLabel} onCopied={() => onCopied('Copied')} onFail={() => onError('Could not copy — please copy it by hand')} />
      ) : null}
    </View>
  );

  return (
    <Sheet open title="Lead Information" onClose={onClose} tall>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Avatar name={name} uri={absoluteUrl(persona?.profilePicture)} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: ui.ink, fontWeight: '700', fontSize: 16 }}>{name}</Text>
          <Text style={{ color: ui.label, fontSize: 12 }}>
            {phone ? formatPhoneDisplay(phone) : persona?.jobTitle || 'Lead'}
          </Text>
        </View>
        {temperature}
        <Pressable accessibilityLabel="Lead actions" onPress={onActions} style={{ padding: 8 }}>
          <Ionicons name="ellipsis-vertical" size={18} color={ui.muted} />
        </Pressable>
      </View>

      <Text style={{ color: ui.label, fontSize: 12 }}>Last activity: {last ? fmtLongDay(last) : '—'}</Text>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn label="Call" icon="call-outline" variant="secondary" compact onPress={onCall} style={{ flex: 1 }} />
        <Btn label="SMS" icon="chatbox-outline" variant="secondary" compact onPress={onSms} style={{ flex: 1 }} />
        <Btn label="Email" icon="mail-outline" variant="secondary" compact onPress={onEmail} style={{ flex: 1 }} />
        <Btn label="WP" icon="logo-whatsapp" variant="secondary" compact onPress={onWhatsApp} style={{ flex: 1 }} />
      </View>

      <Pressable
        onPress={onOpenFollowups}
        style={{
          borderRadius: 12,
          borderWidth: 1,
          borderColor: missed.length ? '#FECACA' : next ? ui.purpleBorder : ui.border,
          backgroundColor: missed.length ? ui.dangerSoft : next ? ui.purpleSoft : ui.subtle,
          padding: 12,
          gap: 2,
        }}
      >
        {missed.length ? (
          <Text style={{ color: ui.danger, fontWeight: '700' }}>
            {missed.length} Missed · oldest {fmtShort(missed[0]?.dueAt, true)}
          </Text>
        ) : next ? (
          <Text style={{ color: ui.purpleDeep, fontWeight: '700' }}>
            {next.displayStatus === 'DUE_NOW' ? 'Due now' : 'Next'}: {kindMeta(next.kind).label} ·{' '}
            {fmtShort(next.dueAt, next.dueIsDateOnly)}
          </Text>
        ) : (
          <Text style={{ color: ui.muted, fontWeight: '700' }}>No follow-up scheduled</Text>
        )}
        {!next && canEdit ? (
          <Pressable onPress={onSetFollowup}>
            <Text style={{ color: ui.purpleDeep, fontWeight: '600', marginTop: 4 }}>+ Set Follow-up</Text>
          </Pressable>
        ) : null}
        {missed.length && next ? (
          <Text style={{ color: ui.muted, fontSize: 12 }}>
            Next: {kindMeta(next.kind).label} · {fmtShort(next.dueAt, next.dueIsDateOnly)}
          </Text>
        ) : null}
      </Pressable>

      {canEdit ? <Btn label="Add Note" icon="add" onPress={onAddNote} /> : null}

      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, color: ui.ink, fontWeight: '700' }}>Contact Info</Text>
          {canEdit && persona && mode === 'view' ? (
            <Pressable accessibilityLabel="Edit Contact Info" onPress={() => setMode('contact')} style={{ padding: 6 }}>
              <Ionicons name="pencil" size={15} color={ui.muted} />
            </Pressable>
          ) : null}
        </View>
        {mode === 'contact' ? (
          <View style={{ gap: 10 }}>
            <Field label="Phone *" value={contact.phone} editable={!lockPhone} onChangeText={(v) => setContact((c) => ({ ...c, phone: v }))} error={errors.phone} hint={lockPhone ? 'Only a manager can change a saved number' : 'e.g. 01712345678'} keyboardType="phone-pad" />
            <Field label="WhatsApp" value={contact.whatsapp} editable={!lockWa} onChangeText={(v) => setContact((c) => ({ ...c, whatsapp: v }))} error={errors.whatsapp} hint={lockWa ? 'Only a manager can change a saved number' : 'WhatsApp number'} keyboardType="phone-pad" />
            <Field label="Alternate" value={contact.alternatePhone} onChangeText={(v) => setContact((c) => ({ ...c, alternatePhone: v }))} error={errors.alternatePhone} keyboardType="phone-pad" />
            <Field label="Email" value={contact.email} onChangeText={(v) => setContact((c) => ({ ...c, email: v }))} error={errors.email} autoCapitalize="none" keyboardType="email-address" />
            {savedNumberChanged(initialContact, contact) ? (
              <Field label="Reason for changing the number *" value={contact.reason} onChangeText={(v) => setContact((c) => ({ ...c, reason: v }))} error={errors.reason} multiline placeholder="e.g. Customer changed SIM" />
            ) : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label="Cancel" variant="secondary" onPress={() => { setContact(initialContact); setMode('view'); }} style={{ flex: 1 }} />
              <Btn label="Save" onPress={() => void saveContact()} loading={busy} style={{ flex: 1 }} />
            </View>
          </View>
        ) : (
          <>
            {info('Phone', phone ? formatPhoneDisplay(phone) : '', 'Copy phone')}
            {info('WhatsApp', whatsapp ? formatPhoneDisplay(whatsapp) : '', 'Copy WhatsApp number')}
            {info('Alternate', persona?.alternatePhone ? formatPhoneDisplay(persona.alternatePhone) : '', 'Copy alternate number')}
            {info('Email', email, 'Copy email', email ? () => void Linking.openURL(`mailto:${email}`) : undefined)}
          </>
        )}
      </View>

      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, color: ui.ink, fontWeight: '700' }}>Additional Info</Text>
          {canEdit && persona && mode === 'view' ? (
            <Pressable accessibilityLabel="Edit Additional Info" onPress={() => setMode('extra')} style={{ padding: 6 }}>
              <Ionicons name="pencil" size={15} color={ui.muted} />
            </Pressable>
          ) : null}
        </View>
        {mode === 'extra' ? (
          <View style={{ gap: 10 }}>
            <Field label="Address" value={extra.address} onChangeText={(v) => setExtra((c) => ({ ...c, address: v }))} multiline placeholder="House, road, area, city" />
            <Field label="Job Title" value={extra.jobTitle} onChangeText={(v) => setExtra((c) => ({ ...c, jobTitle: v }))} placeholder="e.g. Senior Engineer" />
            <Field label="Company" value={extra.companyName} onChangeText={(v) => setExtra((c) => ({ ...c, companyName: v }))} placeholder="Company / organization name" />
            <Field label="Date of Birth" value={extra.dateOfBirth} onChangeText={(v) => setExtra((c) => ({ ...c, dateOfBirth: v }))} placeholder="YYYY-MM-DD" />
            {info('Lead Added Time', fmtLongDay(lead.createdAt))}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn label="Cancel" variant="secondary" onPress={() => { setExtra(initialExtra); setMode('view'); }} style={{ flex: 1 }} />
              <Btn label="Save" onPress={() => void saveExtra()} loading={busy} style={{ flex: 1 }} />
            </View>
          </View>
        ) : (
          <>
            {info('Address', address)}
            {info('Job Title', persona?.jobTitle || '')}
            {info('Company', persona?.companyName || lead.crmService?.name || '')}
            {info('Date of Birth', persona?.dateOfBirth ? fmtLongDay(String(persona.dateOfBirth).slice(0, 10), false) : '')}
            {info('Lead Added Time', fmtLongDay(lead.createdAt))}
            <Pressable onPress={onMoreInfo} style={{ paddingVertical: 6 }}>
              <Text style={{ color: ui.purpleDeep, fontWeight: '600' }}>Check more info</Text>
            </Pressable>
          </>
        )}
      </View>

      <View style={{ borderTopWidth: 1, borderTopColor: ui.border, paddingTop: 10, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, color: ui.ink, fontWeight: '700' }}>Lead Managers</Text>
          {canEdit ? (
            <Pressable accessibilityLabel="Add manager" onPress={onManagers}>
              <Ionicons name="add-circle-outline" size={20} color={ui.purpleDeep} />
            </Pressable>
          ) : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {managers.length ? (
            managers.slice(0, 3).map((m) => <Avatar key={m.id} name={m.name} size={28} color={ui.purple} />)
          ) : (
            <Text style={{ color: ui.label }}>Unassigned</Text>
          )}
          <Text style={{ flex: 1, color: ui.muted, fontSize: 12 }} numberOfLines={1}>
            {managers.map((m) => m.name).join(', ')}
          </Text>
        </View>
        <Text style={{ color: ui.label, fontSize: 11, fontWeight: '600' }}>Lead Source</Text>
        <Text style={{ color: ui.ink, fontWeight: '700' }}>{lead.leadSource?.name || '—'}</Text>
      </View>
    </Sheet>
  );
}