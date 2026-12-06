import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, Platform, ScrollView, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { AudioModule } from 'expo-audio';
import AudioStream from '../../modules/quran-audio-stream';
import { Action, Label, shared } from '@/components/ui';
import { useApp } from '@/state/app-state';
import { fonts, space } from '@/theme';
import { ScratchRecitationEngine, type SocketPort } from '@/services/scratch-recitation-engine';
import { ScratchTrialSession, initialTrialState } from '@/services/scratch-trial-session';
import { scratchTrialEnabled, scratchTrialUrl, scratchTrialModelVersion } from '@/services/scratch-trial-config';

// Android otherwise sends the socket URL as Origin, which differs from the
// development app origin accepted by the laptop service. RN supports headers
// in its third constructor argument; the browser WebSocket type does not.
const AndroidSocket = WebSocket as unknown as new (
  url: string, protocols: string[], options: { headers: { origin: string } }
) => SocketPort;

export default function ModelTest() {
  const { colors } = useApp();
  const [state, setState] = useState(initialTrialState);
  const [laptop, setLaptop] = useState({ ready: false, message: 'Checking laptop connection…' });
  const available = Platform.OS === 'android' && !!AudioStream && scratchTrialEnabled && !!scratchTrialUrl && !!scratchTrialModelVersion;
  const session = useMemo(() => new ScratchTrialSession({
    permission: async () => {
      if (!available) throw new Error('This test needs the configured Android development build and laptop connection.');
      return (await AudioModule.requestRecordingPermissionsAsync()).granted;
    },
    startCapture: () => AudioStream!.startAsync(),
    stopCapture: () => AudioStream?.stopAsync() ?? Promise.resolve(),
    ack: streamId => AudioStream?.ackAsync(streamId) ?? Promise.resolve(),
    subscribe: events => {
      const subscriptions = [AudioStream!.addListener('onPcm', events.pcm),
        AudioStream!.addListener('onError', event => events.error(event.message)),
        AudioStream!.addListener('onStopped', event => events.stopped(event.streamId))];
      return () => subscriptions.forEach(subscription => subscription.remove());
    },
    createEngine: () => new ScratchRecitationEngine({ enabled: scratchTrialEnabled, url: scratchTrialUrl,
      createSocket: url => new AndroidSocket(url, [], { headers: { origin: 'http://127.0.0.1:8081' } }) }),
    expectedModelVersion: scratchTrialModelVersion,
    foreground: () => AppState.currentState === 'active',
    changed: setState,
  }), [available]);
  useFocusEffect(useCallback(() => () => { void session.stop(); }, [session]));
  useFocusEffect(useCallback(() => {
    if (!available) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    let request: AbortController | null = null;
    const check = async () => {
      request = new AbortController();
      const deadline = setTimeout(() => request?.abort(), 5000);
      try {
        const url = new URL(scratchTrialUrl);
        url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:';
        url.pathname = '/health'; url.search = ''; url.hash = '';
        const response = await fetch(url.toString(), { signal: request.signal });
        if (!response.ok) throw new Error('Laptop service unavailable');
        const health = await response.json();
        const ready = health.ready === true && health.protocol === 2 && health.experimental === true
          && health.modelVersion === scratchTrialModelVersion && health.correctionAvailable === false;
        if (!disposed) setLaptop({ ready, message: ready ? 'Laptop model connected' : 'Waiting for the correct laptop model…' });
      } catch {
        if (!disposed) setLaptop({ ready: false, message: 'Waiting for laptop. Keep the service running and USB connected.' });
      } finally {
        clearTimeout(deadline);
        if (!disposed) timer = setTimeout(() => { void check(); }, 3000);
      }
    };
    void check();
    return () => { disposed = true; clearTimeout(timer); request?.abort(); };
  }, [available]));
  useEffect(() => {
    const subscription = AppState.addEventListener('change', next => {
      // Android's permission activity can temporarily background the app before
      // any capture exists. Recheck foreground when permission resolves instead.
      if (next !== 'active' && !session.requestingPermission) void session.stop();
    });
    return () => subscription.remove();
  }, [session]);
  const busy = ['connecting', 'listening', 'stopping'].includes(state.phase);
  const status = { idle: state.final ? 'Finished' : 'Ready to test', connecting: 'Connecting to laptop…',
    listening: 'Listening', stopping: 'Finishing transcript…', error: 'Test stopped' }[state.phase];
  return <ScrollView contentInsetAdjustmentBehavior="automatic" contentContainerStyle={[shared.content, { gap: space.lg }]}>
    <View style={shared.section}>
      <Label style={[shared.kicker, { color: colors.accent }]}>EXPERIMENTAL · SMALL MODEL</Label>
      <Label muted style={{ lineHeight: 23 }}>Recite a short passage and see what our model hears. This test shows a raw transcript; it does not judge mistakes.</Label>
      <Label muted style={{ lineHeight: 23 }}>Audio is sent to your laptop while listening and is not saved or added to training. Keep the laptop awake and the USB cable connected.</Label>
      <Label selectable muted style={{ fontSize: 12 }}>{scratchTrialUrl || 'Laptop connection not configured'}</Label>
    </View>
    {!available && <Label accessibilityRole="alert">Use the Android development build with the model test enabled. Expo Go cannot access this microphone module.</Label>}
    <Label accessibilityLiveRegion="polite" style={{ fontFamily: fonts.medium }}>{laptop.message}</Label>
    <Label style={{ fontFamily: fonts.medium }}>{laptop.ready || busy ? status : 'Not connected yet'} · {state.seconds.toFixed(1)}s</Label>
    {state.error && <Label accessibilityRole="alert" style={{ color: colors.danger }}>{state.error}</Label>}
    <Action disabled={!available || (!busy && !laptop.ready) || state.phase === 'stopping'} onPress={() => { void (busy ? session.stop() : session.start()); }}>
      {state.phase === 'connecting' ? 'Cancel' : state.phase === 'listening' ? 'Stop and finish' : state.phase === 'stopping' ? 'Finishing…' : 'Start model test'}
    </Action>
    <View style={{ backgroundColor: colors.surface, borderRadius: 16, padding: space.lg, minHeight: 180, gap: space.md }}>
      <Label muted>{state.final ? 'Final transcript' : 'Live transcript — may change'}</Label>
      {state.text ? <Label selectable style={{ fontFamily: fonts.arabic, fontSize: 28, lineHeight: 50, textAlign: 'right', writingDirection: 'rtl' }}>{state.text}</Label>
        : <Label muted>No transcript yet. Tap Start and speak clearly.</Label>}
    </View>
    {!!state.modelVersion && <Label selectable muted style={{ fontSize: 12 }}>Checkpoint {state.modelVersion}</Label>}
  </ScrollView>;
}
