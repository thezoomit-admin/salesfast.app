import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useState, type ComponentProps, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Clipboard,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { API_BASE_URL } from '@/constants/config';

import { useLeadUi } from './theme';

export const MEDIA_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '').replace(/\/$/, '');

export type IonName = ComponentProps<typeof Ionicons>['name'];

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const ui = useLeadUi();
  return (
    <View
      style={[
        {
          backgroundColor: ui.card,
          borderColor: ui.border,
          borderWidth: StyleSheet.hairlineWidth * 2,
          borderRadius: 14,
          padding: 14,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: ReactNode }) {
  const ui = useLeadUi();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
      <Text style={{ fontSize: 14, fontWeight: '700', color: ui.ink }}>{title}</Text>
      {right}
    </View>
  );
}

export function Btn({
  label,
  onPress,
  variant = 'primary',
  icon,
  disabled,
  loading,
  compact,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
  icon?: IonName;
  disabled?: boolean;
  loading?: boolean;
  compact?: boolean;
  style?: ViewStyle;
  accessibilityLabel?: string;
}) {
  const ui = useLeadUi();
  const bg =
    variant === 'primary'
      ? ui.purple
      : variant === 'danger'
        ? ui.dangerSoft
        : variant === 'success'
          ? ui.successSoft
          : variant === 'ghost'
            ? 'transparent'
            : ui.card;
  const fg =
    variant === 'primary'
      ? '#FFFFFF'
      : variant === 'danger'
        ? ui.danger
        : variant === 'success'
          ? ui.success
          : variant === 'ghost'
            ? ui.purpleDeep
            : ui.ink;
  const border =
    variant === 'primary' ? ui.purple : variant === 'danger' ? ui.danger : variant === 'success' ? ui.success : ui.border;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!(disabled || loading) }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        {
          minHeight: compact ? 34 : 44,
          paddingHorizontal: compact ? 10 : 14,
          borderRadius: 10,
          borderWidth: variant === 'ghost' ? 0 : 1,
          borderColor: border,
          backgroundColor: bg,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={fg} />
      ) : icon ? (
        <Ionicons name={icon} size={16} color={fg} />
      ) : null}
      <Text style={{ color: fg, fontWeight: '600', fontSize: compact ? 12.5 : 14 }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

export function IconBtn({
  icon,
  onPress,
  label,
  color,
  size = 36,
}: {
  icon: IonName;
  onPress: () => void;
  label: string;
  color?: string;
  size?: number;
}) {
  const ui = useLeadUi();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      onPress={onPress}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: 10,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: pressed ? ui.subtle : 'transparent',
      })}
    >
      <Ionicons name={icon} size={18} color={color ?? ui.muted} />
    </Pressable>
  );
}

export function Sheet({
  open,
  title,
  onClose,
  children,
  footer,
  tall,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  tall?: boolean;
}) {
  const ui = useLeadUi();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: ui.overlay }}
      >
        <Pressable accessibilityLabel="Close" style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={{
            backgroundColor: ui.card,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            maxHeight: tall ? '92%' : '86%',
            paddingBottom: Math.max(insets.bottom, 10),
          }}
        >
          <View style={{ alignItems: 'center', paddingTop: 8 }}>
            <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: ui.border }} />
          </View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              paddingHorizontal: 16,
              paddingVertical: 10,
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: ui.border,
            }}
          >
            <Text style={{ flex: 1, fontSize: 16, fontWeight: '700', color: ui.ink }} numberOfLines={1}>
              {title}
            </Text>
            <IconBtn icon="close" label="Close" onPress={onClose} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 16, gap: 12 }}
            style={{ flexGrow: 0 }}
          >
            {children}
          </ScrollView>
          {footer ? (
            <View
              style={{
                paddingHorizontal: 16,
                paddingTop: 10,
                borderTopWidth: StyleSheet.hairlineWidth,
                borderTopColor: ui.border,
                flexDirection: 'row',
                gap: 8,
                justifyContent: 'flex-end',
              }}
            >
              {footer}
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function Field({
  label,
  error,
  hint,
  ...input
}: TextInputProps & { label: string; error?: string | null; hint?: string | null }) {
  const ui = useLeadUi();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: ui.muted }}>{label}</Text>
      <TextInput
        placeholderTextColor={ui.label}
        {...input}
        style={[
          {
            minHeight: input.multiline ? 88 : 44,
            borderWidth: 1,
            borderColor: error ? ui.danger : ui.border,
            borderRadius: 10,
            paddingHorizontal: 12,
            paddingVertical: 10,
            color: ui.ink,
            backgroundColor: input.editable === false ? ui.subtle : ui.card,
            fontSize: 14,
            textAlignVertical: input.multiline ? 'top' : 'center',
          },
          input.style,
        ]}
      />
      {error ? <Text style={{ color: ui.danger, fontSize: 12 }}>{error}</Text> : null}
      {!error && hint ? <Text style={{ color: ui.label, fontSize: 12 }}>{hint}</Text> : null}
    </View>
  );
}

export function Pill({
  label,
  active,
  onPress,
  color,
  bg,
  border,
  icon,
  disabled,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
  color?: string;
  bg?: string;
  border?: string;
  icon?: IonName;
  disabled?: boolean;
}) {
  const ui = useLeadUi();
  const fg = color ?? (active ? ui.purpleDeep : ui.ink);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      disabled={disabled || !onPress}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 34,
        paddingHorizontal: 12,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: border ?? (active ? ui.purple : ui.border),
        backgroundColor: bg ?? (active ? ui.purpleSoft : ui.card),
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
      })}
    >
      {icon ? <Ionicons name={icon} size={14} color={fg} /> : null}
      <Text style={{ color: fg, fontSize: 12.5, fontWeight: '600' }}>{label}</Text>
    </Pressable>
  );
}

export function Tag({ label, color, bg, border }: { label: string; color: string; bg: string; border?: string }) {
  return (
    <View
      style={{
        paddingHorizontal: 8,
        paddingVertical: 3,
        borderRadius: 999,
        backgroundColor: bg,
        borderWidth: border ? 1 : 0,
        borderColor: border,
        alignSelf: 'flex-start',
      }}
    >
      <Text style={{ color, fontSize: 11, fontWeight: '700' }}>{label}</Text>
    </View>
  );
}

export function Empty({ icon, title, body }: { icon: IonName; title: string; body?: string }) {
  const ui = useLeadUi();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 22, gap: 6 }}>
      <View
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          backgroundColor: ui.subtle,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Ionicons name={icon} size={20} color={ui.label} />
      </View>
      <Text style={{ color: ui.ink, fontWeight: '600', fontSize: 14, textAlign: 'center' }}>{title}</Text>
      {body ? (
        <Text style={{ color: ui.muted, fontSize: 12.5, textAlign: 'center', lineHeight: 18 }}>{body}</Text>
      ) : null}
    </View>
  );
}

export function CopyButton({ value, label, onCopied, onFail }: { value?: string | null; label: string; onCopied?: () => void; onFail?: () => void }) {
  const ui = useLeadUi();
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);
  if (!value) return null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={8}
      onPress={() => {
        try {
          Clipboard.setString(value);
          setCopied(true);
          onCopied?.();
        } catch {
          onFail?.();
        }
      }}
      style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}
    >
      <Ionicons name={copied ? 'checkmark' : 'copy-outline'} size={14} color={copied ? ui.success : ui.label} />
    </Pressable>
  );
}

export function MenuRow({
  icon,
  label,
  onPress,
  danger,
  selected,
}: {
  icon?: IonName;
  label: string;
  onPress: () => void;
  danger?: boolean;
  selected?: boolean;
}) {
  const ui = useLeadUi();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 46,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        paddingHorizontal: 10,
        borderRadius: 10,
        backgroundColor: selected ? ui.purpleSoft : pressed ? ui.subtle : 'transparent',
      })}
    >
      {icon ? <Ionicons name={icon} size={18} color={danger ? ui.danger : selected ? ui.purpleDeep : ui.muted} /> : null}
      <Text style={{ flex: 1, color: danger ? ui.danger : selected ? ui.purpleDeep : ui.ink, fontSize: 14, fontWeight: '600' }}>
        {label}
      </Text>
      {selected ? <Ionicons name="checkmark" size={16} color={ui.purpleDeep} /> : null}
    </Pressable>
  );
}

export function CheckRow({
  label,
  checked,
  onPress,
}: {
  label: string;
  checked: boolean;
  onPress: () => void;
}) {
  const ui = useLeadUi();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked }}
      onPress={onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 }}
    >
      <View
        style={{
          width: 20,
          height: 20,
          borderRadius: 5,
          borderWidth: 1.5,
          borderColor: checked ? ui.purpleDeep : ui.label,
          backgroundColor: checked ? ui.purpleDeep : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? <Ionicons name="checkmark" size={14} color="#fff" /> : null}
      </View>
      <Text style={{ flex: 1, color: ui.ink, fontSize: 14 }}>{label}</Text>
    </Pressable>
  );
}

export function Avatar({
  name,
  uri,
  size = 40,
  color,
}: {
  name?: string | null;
  uri?: string | null;
  size?: number;
  color?: string;
}) {
  const ui = useLeadUi();
  const initials = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color ?? ui.subtle,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      {uri ? (
        <AvatarImage uri={absoluteUrl(uri) ?? uri} />
      ) : initials ? (
        <Text style={{ color: color ? '#fff' : ui.muted, fontWeight: '700', fontSize: size * 0.36 }}>{initials}</Text>
      ) : (
        <Ionicons name="person" size={size * 0.48} color={ui.label} />
      )}
    </View>
  );
}

function AvatarImage({ uri }: { uri: string }) {
  return <Image source={{ uri }} style={{ width: '100%', height: '100%' }} />;
}

export function Banner({
  tone,
  icon,
  children,
}: {
  tone: 'warning' | 'info';
  icon: IonName;
  children: ReactNode;
}) {
  const ui = useLeadUi();
  const color = tone === 'warning' ? ui.warning : ui.purpleDeep;
  const bg = tone === 'warning' ? ui.warningSoft : ui.purpleSoft;
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 8,
        alignItems: 'flex-start',
        borderWidth: 1,
        borderColor: tone === 'warning' ? '#FDE68A' : ui.purpleBorder,
        backgroundColor: bg,
        borderRadius: 12,
        padding: 10,
      }}
    >
      <Ionicons name={icon} size={16} color={color} style={{ marginTop: 1 }} />
      <Text style={{ flex: 1, color, fontSize: 13, lineHeight: 18 }}>{children}</Text>
    </View>
  );
}

export function absoluteUrl(url: string | null | undefined, origin = MEDIA_ORIGIN) {
  if (!url) return null;
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  if (url.startsWith('/')) return `${origin}${url}`;
  return url;
}
