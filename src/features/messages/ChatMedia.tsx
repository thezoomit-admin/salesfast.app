import Ionicons from '@expo/vector-icons/Ionicons';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/api/client';
import { API_BASE_URL } from '@/constants/config';
import { useLeadUi } from '@/features/leads/detail/theme';
import { absoluteUrl } from '@/features/leads/detail/ui';
import { secureStorage } from '@/services/secureStorage';

import type { InboxAttachment } from './model';

export type PickedFile = { uri: string; name: string; mimeType: string };

export async function pickFromLibrary(camera: boolean): Promise<PickedFile | null> {
  const ImagePicker = await import('expo-image-picker');
  const permission = camera
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    Alert.alert(camera ? 'Camera access needed' : 'Photo access needed', 'Allow access in Settings to attach a photo.');
    return null;
  }
  const options = { mediaTypes: ['images', 'videos'] as ('images' | 'videos')[], quality: 0.8 };
  const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  const asset = result.canceled ? null : result.assets?.[0];
  if (!asset) return null;
  const video = asset.type === 'video';
  const ext = video ? 'mp4' : 'jpg';
  return {
    uri: asset.uri,
    name: asset.fileName || `${camera ? 'camera' : 'photo'}-${Date.now()}.${ext}`,
    mimeType: asset.mimeType || (video ? 'video/mp4' : 'image/jpeg'),
  };
}

let active: { key: string; stop: () => void } | null = null;

function fmtSec(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

async function audioSource(messageId: string, index: number, attachment: InboxAttachment) {
  const base = API_BASE_URL.replace(/\/$/, '');
  const endpoint = `${base}/inbox/messages/${encodeURIComponent(messageId)}/audio/${index}`;
  const token = await secureStorage.getAccessToken();
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  if (Platform.OS === 'web') {
    const res = await api.get<ArrayBuffer>(`/inbox/messages/${encodeURIComponent(messageId)}/audio/${index}`, {
      responseType: 'arraybuffer',
    });
    const type = String(res.headers?.['content-type'] || attachment.mime || 'audio/ogg');
    const blob = new Blob([res.data], { type });
    return { uri: URL.createObjectURL(blob), headers: undefined as Record<string, string> | undefined, revoke: true };
  }
  try {
    const mime = String(attachment.mime || '').toLowerCase();
    const ext = mime.includes('mpeg') || mime.includes('mp3') ? 'mp3' : mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac') ? 'm4a' : mime.includes('wav') ? 'wav' : 'ogg';
    const dest = new File(Paths.cache, `inbox-audio-${messageId}-${index}.${ext}`);
    const file = await File.downloadFileAsync(endpoint, dest, { headers, idempotent: true });
    return { uri: file.uri, headers: undefined as Record<string, string> | undefined, revoke: false };
  } catch {
    const direct = absoluteUrl(attachment.url);
    if (direct) return { uri: direct, headers: undefined as Record<string, string> | undefined, revoke: false };
    return { uri: endpoint, headers, revoke: false };
  }
}

export function VoicePlayer({
  messageId,
  index,
  attachment,
}: {
  messageId: string;
  index: number;
  attachment: InboxAttachment;
}) {
  const ui = useLeadUi();
  const key = `${messageId}:${index}`;
  const playerRef = useRef<AudioPlayer | null>(null);
  const revokeRef = useRef<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(attachment.durationMs ? attachment.durationMs / 1000 : 0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    return () => {
      if (active?.key === key) active = null;
      playerRef.current?.remove();
      playerRef.current = null;
      if (revokeRef.current) URL.revokeObjectURL(revokeRef.current);
      revokeRef.current = null;
    };
  }, [key]);

  async function toggle() {
    if (loading) return;
    if (playerRef.current && playing) {
      playerRef.current.pause();
      setPlaying(false);
      return;
    }
    if (active && active.key !== key) active.stop();
    try {
      setFailed(false);
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
      if (!playerRef.current) {
        setLoading(true);
        const source = await audioSource(messageId, index, attachment);
        if (source.revoke) revokeRef.current = source.uri;
        const player = createAudioPlayer(source.headers ? { uri: source.uri, headers: source.headers } : source.uri);
        player.addListener('playbackStatusUpdate', (status) => {
          setPosition(status.currentTime || 0);
          if (status.duration) setDuration(status.duration);
          setPlaying(!!status.playing);
          if (status.didJustFinish) {
            player.seekTo(0).catch(() => undefined);
            setPlaying(false);
            setPosition(0);
          }
        });
        playerRef.current = player;
      }
      const player = playerRef.current;
      active = {
        key,
        stop: () => {
          player.pause();
          setPlaying(false);
        },
      };
      player.play();
      setPlaying(true);
    } catch {
      setFailed(true);
      setPlaying(false);
    } finally {
      setLoading(false);
    }
  }

  const progress = duration > 0 ? Math.min(1, position / duration) : 0;

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 180, paddingVertical: 2 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playing ? 'Pause voice message' : 'Play voice message'}
        onPress={() => void toggle()}
        hitSlop={6}
        style={{
          width: 34,
          height: 34,
          borderRadius: 17,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(0,0,0,0.08)',
        }}
      >
        {loading ? (
          <ActivityIndicator size="small" color={ui.ink} />
        ) : (
          <Ionicons name={playing ? 'pause' : 'play'} size={18} color={ui.ink} />
        )}
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: 'rgba(0,0,0,0.12)', overflow: 'hidden' }}>
          <View style={{ width: `${progress * 100}%`, height: 4, backgroundColor: '#00A884' }} />
        </View>
        <Text style={{ color: failed ? ui.danger : ui.muted, fontSize: 11 }}>
          {failed ? 'Could not play this voice message' : `${fmtSec(playing || position ? position : 0)} / ${duration ? fmtSec(duration) : fmtSec(0)}`}
        </Text>
      </View>
      <Ionicons name="mic" size={16} color={ui.muted} />
    </View>
  );
}

export function ImageViewer({ uri, onClose }: { uri: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={!!uri} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 12, alignItems: 'flex-end' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close photo"
            onPress={onClose}
            hitSlop={10}
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: 'rgba(255,255,255,0.16)',
            }}
          >
            <Ionicons name="close" size={22} color="#fff" />
          </Pressable>
        </View>
        <Pressable style={{ flex: 1 }} onPress={onClose}>
          {uri ? <Image source={{ uri }} style={{ flex: 1, width: '100%' }} resizeMode="contain" /> : null}
        </Pressable>
        <View style={{ height: insets.bottom }} />
      </View>
    </Modal>
  );
}
