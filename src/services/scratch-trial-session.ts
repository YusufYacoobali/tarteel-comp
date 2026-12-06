import type { PcmChunk, StreamFormat } from '../../modules/quran-audio-stream/src/QuranAudioStream.types';
import type { RecitationEngine } from './recitation-engine';

export type TrialState = {
  phase: 'idle' | 'connecting' | 'listening' | 'stopping' | 'error';
  text: string; final: boolean; modelVersion: string; seconds: number; error: string | null;
};
export const initialTrialState: TrialState = { phase: 'idle', text: '', final: false, modelVersion: '', seconds: 0, error: null };
type Ports = {
  permission(): Promise<boolean>; startCapture(): Promise<StreamFormat>; stopCapture(): Promise<void>;
  ack(streamId: number): Promise<void>;
  subscribe(events: { pcm(chunk: PcmChunk): void; error(message: string): void; stopped(streamId: number): void }): () => void;
  createEngine(): RecitationEngine; expectedModelVersion: string; changed(state: TrialState): void;
  foreground?(): boolean;
};
type Context = {
  engine: RecitationEngine; cancelled: boolean; error: string | null; streamId: number | null;
  offset: number; unsubscribe?: () => void; startup?: Promise<void>; shutdown?: Promise<void>;
  permissionPending: boolean;
};

/** Android-only trial. No expected Quran text, alignment, corrections or audio persistence. */
export class ScratchTrialSession {
  private current: Context | null = null;
  private state = { ...initialTrialState };
  private readonly ports: Ports;
  constructor(ports: Ports) { this.ports = ports; }
  get requestingPermission() { return this.current?.permissionPending ?? false; }

  private publish(change: Partial<TrialState>) {
    this.state = { ...this.state, ...change };
    this.ports.changed(this.state);
  }

  start(): Promise<void> {
    if (this.current) return Promise.resolve();
    const context: Context = { engine: this.ports.createEngine(), cancelled: false, error: null, streamId: null, offset: 0, permissionPending: true };
    this.current = context;
    this.state = { ...initialTrialState };
    this.publish({ phase: 'connecting' });
    context.startup = this.open(context).catch(error => { if (!context.cancelled) this.fail(context, error); });
    return context.startup;
  }

  private async open(context: Context) {
    let allowed: boolean;
    try { allowed = await this.ports.permission(); }
    finally { context.permissionPending = false; }
    if (!allowed) throw new Error('Microphone permission is needed for this test.');
    if (context.cancelled) return;
    if (this.ports.foreground && !this.ports.foreground()) { void this.finish(context); return; }
    await context.engine.start({ startVerse: '', sampleRate: 16000, onEvent: event => {
      if (this.current !== context) return;
      if (event.type === 'error' && !(context.cancelled && event.message === 'Session cancelled before recognition started.')) this.fail(context, new Error(event.message));
      if (event.type === 'transcript') this.publish({ text: event.text, final: event.final, modelVersion: event.modelVersion });
    } });
    if (context.cancelled) return;
    if (!this.ports.expectedModelVersion || context.engine.modelVersion !== this.ports.expectedModelVersion) {
      throw new Error('The laptop is serving a different model checkpoint. Check the test setup.');
    }
    this.publish({ modelVersion: context.engine.modelVersion });
    context.unsubscribe = this.ports.subscribe({
      pcm: chunk => this.receive(context, chunk),
      error: message => { if (!context.cancelled) this.fail(context, new Error(message)); },
      stopped: streamId => {
        if (!context.cancelled && (context.streamId === null || streamId === context.streamId)) {
          this.fail(context, new Error('Microphone capture was interrupted. Start a new test.'));
        }
      },
    });
    const format = await this.ports.startCapture();
    if (context.cancelled) { await this.ports.stopCapture(); return; }
    if (format.sampleRate !== 16000 || format.channels !== 1 || !Number.isSafeInteger(format.streamId) || format.streamId < 0
      || (context.streamId !== null && format.streamId !== context.streamId)) {
      throw new Error('This trial requires continuous mono 16 kHz Android audio.');
    }
    context.streamId = format.streamId;
    this.publish({ phase: 'listening' });
  }

  private receive(context: Context, chunk: PcmChunk) {
    const ack = () => void this.ports.ack(chunk.streamId).catch(error => this.fail(context, error));
    if (this.current !== context || context.cancelled) { ack(); return; }
    try {
      if (chunk.sampleRate !== 16000 || chunk.channels !== 1 || !Number.isSafeInteger(chunk.streamId) || chunk.streamId < 0
        || !Number.isSafeInteger(chunk.frameOffset) || chunk.frameOffset !== context.offset
        || (context.streamId !== null && chunk.streamId !== context.streamId)
        || !chunk.samples.length || chunk.samples.length > 16000 || chunk.samples.some(value => !Number.isFinite(value))) {
        throw new Error('An audio gap or format change was detected. Start a new test.');
      }
      context.streamId = chunk.streamId;
      const pcm = Int16Array.from(chunk.samples, value => {
        const clamped = Math.max(-1, Math.min(1, value));
        return Math.round(clamped * (clamped < 0 ? 32768 : 32767));
      });
      context.offset += pcm.length;
      this.publish({ seconds: context.offset / 16000 });
      // Acknowledge native capture after remote consumption, including failures.
      // The native eight-packet queue and transport budget bound pending audio.
      void context.engine.pushAudio(pcm).then(ack, error => { ack(); this.fail(context, error); });
    } catch (error) { ack(); this.fail(context, error); }
  }

  private fail(context: Context, error: unknown) {
    if (this.current !== context) return;
    context.error ??= error instanceof Error ? error.message : 'Model test failed.';
    this.publish({ error: context.error, phase: 'error' });
    void this.finish(context);
  }

  stop(): Promise<void> { return this.current ? this.finish(this.current) : Promise.resolve(); }

  private finish(context: Context): Promise<void> {
    if (context.shutdown) return context.shutdown;
    context.cancelled = true;
    if (!context.error) this.publish({ phase: 'stopping' });
    // Yield once so recursive error callbacks see the assigned shutdown promise.
    context.shutdown = Promise.resolve().then(async () => {
      const noteError = (error: unknown) => { context.error ??= error instanceof Error ? error.message : 'Unable to stop the test.'; };
      const transport = context.engine.stop().catch(noteError);
      await this.ports.stopCapture().catch(noteError);
      await context.startup;
      await transport;
      context.unsubscribe?.();
      if (this.current === context) {
        this.current = null;
        this.publish({ phase: context.error ? 'error' : 'idle', error: context.error });
      }
    });
    return context.shutdown;
  }
}
