import { Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type TextProps } from 'react-native';
import { Host, BottomSheet, RNHostView } from '@expo/ui';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useApp } from '@/state/app-state';
import { fonts, sizes, space } from '@/theme';
import { Icon, IconName } from './icon';
import { SheetFrame } from './sheet-frame';
import type { ReactNode } from 'react';
export function Label({ style, muted = false, ...props }: TextProps & { muted?: boolean }) { const { colors } = useApp(); return <Text {...props} style={[{ fontFamily: fonts.regular, fontSize: sizes.body, color: muted ? colors.muted : colors.text }, style]} />; }
export function IconButton({ name, label, onPress, active = false, disabled = false }: { name: IconName; label: string; onPress: () => void; active?: boolean; disabled?: boolean }) { const { colors } = useApp(); return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled, selected: active }} onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.iconButton, { backgroundColor: active ? colors.tint : 'transparent', opacity: disabled ? .3 : pressed ? .5 : 1 }]}><Icon name={name} color={colors.ink} filled={active && name === 'bookmark'} /></Pressable>; }
export function Action({ children, onPress, secondary = false, disabled = false }: { children: ReactNode; onPress: () => void; secondary?: boolean; disabled?: boolean }) { const { colors } = useApp(); return <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.action, { backgroundColor: secondary ? colors.tint : colors.ink, opacity: disabled ? .4 : pressed ? .7 : 1 }]}><Label style={{ color: secondary ? colors.ink : colors.background, fontFamily: fonts.medium, textAlign: 'center' }}>{children}</Label></Pressable>; }
export function Sheet({ open, close, title, children }: { open: boolean; close: () => void; title: string; children: ReactNode }) {
 const { colors, state } = useApp();
 const { width, height } = useWindowDimensions();
 const insets = useSafeAreaInsets();
 const contentWidth = Math.max(0, Math.min(width - 32, 508));
 return <Host colorScheme={state.theme === 'dark' ? 'dark' : 'light'} seedColor={colors.accent}>
  <BottomSheet isPresented={open} onDismiss={close} containerColor={colors.background} contentPadding={0}>
   <SheetFrame>
    <RNHostView matchContents>
     <View style={{ width: contentWidth, maxHeight: Math.max(160, height * .78 - insets.top), paddingBottom: Math.max(16, insets.bottom), gap: 12 }}>
      <View style={styles.row}><View style={{ width: 44 }} /><Label accessibilityRole="header" style={{ fontFamily: fonts.medium, fontSize: sizes.heading, flex: 1, minWidth: 0, textAlign: 'center' }}>{title}</Label><IconButton name="close" label="Close sheet" onPress={close} /></View>
      <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled style={{ flexShrink: 1, width: '100%' }} contentContainerStyle={{ gap: space.lg, paddingBottom: 8 }}>
       {children}
      </ScrollView>
     </View>
    </RNHostView>
   </SheetFrame>
  </BottomSheet>
 </Host>;
}
export function PageHeading({ title, detail, trailing }: { title: string; detail?: string; trailing?: ReactNode }) { return <View style={{ paddingTop: space.lg, paddingBottom: space.lg, gap: space.sm }}><View style={styles.row}><Label accessibilityRole="header" style={{ fontFamily: fonts.medium, fontSize: sizes.heading, flex: 1 }}>{title}</Label>{trailing}</View>{detail && <Label muted style={{ lineHeight: 22 }}>{detail}</Label>}</View>; }
export const shared = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center', gap: space.md }, screen: { flex: 1 }, content: { paddingHorizontal: space.xl, paddingBottom: space.xxl }, section: { gap: space.lg, marginVertical: space.lg }, kicker: { fontSize: sizes.caption, letterSpacing: 1.6, fontFamily: fonts.bold }, divider: { height: 1, marginVertical: space.lg } });
const styles = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center' }, iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22 }, action: { minHeight: 50, padding: space.lg, borderRadius: 16, borderCurve: 'continuous', justifyContent: 'center' } });
/** Provider boundary for a future evaluated Quran ASR/alignment model.
 * The app currently records locally. No adapter is enabled and no scores are fabricated.
 * Word references match QUL's surah:ayah:position identifiers.
 */
export type RecitationEvent =
 | { type: 'transcript'; sessionId: string; modelVersion: string; revision: number; text: string; final: boolean; startMs: number; endMs: number; confidence: null }
 | { type: 'aligned'; wordKey: string; confidence: number; startMs: number; endMs: number }
 | { type: 'correction'; wordKey: string; kind: 'omission' | 'substitution' | 'insertion'; heard: string; confidence: number }
 | { type: 'uncertain'; startMs: number; endMs: number }
 | { type: 'error'; message: string; recoverable: boolean };
export interface RecitationEngine {
 readonly modelVersion: string;
 start(options: { startVerse: string; sampleRate: 16000; onEvent: (event: RecitationEvent) => void }): Promise<void>;
 pushAudio(pcm16: Int16Array): Promise<void>;
 stop(): Promise<void>;
}
  start(options: { startVerse: string; sampleRate: 16000; onEvent(event: RecitationEvent): void }): Promise<void> {
    if (!this.options.enabled) return Promise.reject(new Error('Scratch recognition is disabled until explicitly enabled for evaluation.'));
    if (this.socket) return Promise.reject(new Error('A scratch session is already active.'));
    if (options.sampleRate !== 16000) return Promise.reject(new Error('Scratch recognition requires 16 kHz PCM.'));
    let endpoint: URL;
    try { endpoint = new URL(this.options.url); } catch { return Promise.reject(new Error('Invalid scratch recognizer address.')); }
    if (!['ws:', 'wss:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) return Promise.reject(new Error('Invalid scratch recognizer address.'));
    this.emit = options.onEvent;
    const generation = ++this.generation;
    this.session = `scratch_${Date.now()}_${generation}`;
    this.sequence = 0; this.offset = 0; this.revision = 0; this.stopping = false; this.stopSent = false;
    this.modelVersion = 'unavailable';
    return new Promise<void>((resolve, reject) => {
      this.ready = { resolve, reject };
      try {
        const socket = this.options.createSocket(endpoint.toString());
        this.socket = socket;
        socket.onopen = () => {
          if (generation !== this.generation) return;
          // Intentionally omit startVerse: expected text never enters acoustic decoding.
          try { socket.send(JSON.stringify({ type: 'start', protocol: 2, sessionId: this.session, sampleRate: 16000 })); }
          catch { this.fail(new Error('Scratch recognizer connection failed.')); }
        };
        socket.onmessage = event => {
          if (generation !== this.generation) return;
          try { this.receive(event.data); } catch (error) { this.fail(error instanceof Error ? error : new Error('Invalid stream response.')); }
        };
        socket.onerror = () => { if (generation === this.generation) this.fail(new Error('Scratch recognizer connection failed.')); };
        socket.onclose = () => { if (generation === this.generation) this.fail(new Error('Scratch recognizer disconnected.')); };
        this.deadline();
      } catch (error) { this.fail(error instanceof Error ? error : new Error('Connection failed.')); }
    });
  }
