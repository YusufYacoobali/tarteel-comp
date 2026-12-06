import type { RecitationEngine, RecitationEvent } from './recitation-engine';

export type SocketPort = {
  onopen: (() => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onerror: (() => void) | null;
  onclose: (() => void) | null;
  send(value: string): void;
  close(): void;
};
type Pending = { resolve(): void; reject(error: Error): void };
type Packet = Pending & { pcm: Int16Array };

function encodePcm(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  samples.forEach((sample, index) => view.setInt16(index * 2, sample, true));
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let text = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const value = (bytes[index] << 16) | ((bytes[index + 1] ?? 0) << 8) | (bytes[index + 2] ?? 0);
    text += alphabet[(value >>> 18) & 63] + alphabet[(value >>> 12) & 63]
      + (index + 1 < bytes.length ? alphabet[(value >>> 6) & 63] : '=')
      + (index + 2 < bytes.length ? alphabet[value & 63] : '=');
  }
  return text;
}

/** Opt-in transport only. Caller must disclose destination before starting capture.
 * No UI selects this adapter until a project model has been evaluated.
 * Audio callers must pass continuous 16 kHz PCM; gaps fail rather than get hidden.
 */
export class ScratchRecitationEngine implements RecitationEngine {
  modelVersion = 'unavailable';
  private socket: SocketPort | null = null;
  private generation = 0;
  private session = '';
  private sequence = 0;
  private offset = 0;
  private revision = 0;
  private queued: Packet[] = [];
  private inFlight: Packet | null = null;
  private queuedSamples = 0;
  private ready: Pending | null = null;
  private finished: Pending | null = null;
  private stopping = false;
  private stopSent = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private emit: (event: RecitationEvent) => void = () => {};
  private readonly options: { enabled: boolean; url: string; createSocket(url: string): SocketPort };

  constructor(options: { enabled: boolean; url: string; createSocket(url: string): SocketPort }) {
    this.options = options;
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

  pushAudio(pcm: Int16Array): Promise<void> {
    if (!this.socket || this.ready || this.stopping) return Promise.reject(new Error('Scratch recognizer is not accepting audio.'));
    if (!pcm.length || this.queuedSamples + pcm.length > 32000) {
      const error = new Error('Audio exceeded the bounded stream buffer. Start a new session.');
      this.fail(error);
      return Promise.reject(error);
    }
    // Each packet <=1 second; bound includes the packet awaiting acknowledgment.
    if (pcm.length > 16000) {
      const error = new Error('Send at most one second of PCM per packet. Start a new session after this audio gap.');
      this.fail(error); return Promise.reject(error);
    }
    return new Promise<void>((resolve, reject) => {
      this.queued.push({ pcm: pcm.slice(), resolve, reject });
      this.queuedSamples += pcm.length;
      this.pump();
    });
  }

  stop(): Promise<void> {
    if (!this.socket) return Promise.resolve();
    if (this.ready) { this.fail(new Error('Session cancelled before recognition started.')); return Promise.resolve(); }
    if (this.stopping) return Promise.reject(new Error('Session is already stopping.'));
    this.stopping = true;
    return new Promise<void>((resolve, reject) => { this.finished = { resolve, reject }; this.pump(); });
  }

  private pump() {
    if (!this.socket || this.inFlight) return;
    try {
      const packet = this.queued.shift();
      if (packet) {
        this.inFlight = packet;
        this.socket.send(JSON.stringify({ type: 'audio', sessionId: this.session, sequence: this.sequence, sampleOffset: this.offset, pcm: encodePcm(packet.pcm) }));
        this.deadline();
      } else if (this.stopping && !this.stopSent) {
        this.stopSent = true;
        this.socket.send(JSON.stringify({ type: 'stop', sessionId: this.session, sequence: this.sequence, sampleOffset: this.offset }));
        this.deadline();
      }
    } catch (error) { this.fail(error instanceof Error ? error : new Error('Audio transport failed.')); }
  }

  private receive(raw: unknown) {
    if (typeof raw !== 'string' || raw.length > 120000) throw new Error('Invalid stream response.');
    const data = JSON.parse(raw) as Record<string, unknown>;
    if (!data || typeof data !== 'object') throw new Error('Invalid stream response.');
    if (data.type === 'error') throw new Error(typeof data.message === 'string' ? data.message : 'Scratch recognition failed.');
    if (data.sessionId !== this.session) return;
    if (data.type === 'ready') {
      if (!this.ready || data.protocol !== 2 || typeof data.modelVersion !== 'string' || data.correctionAvailable !== false) throw new Error('Unsupported scratch capabilities.');
      this.modelVersion = data.modelVersion;
      this.clearTimer(); this.ready.resolve(); this.ready = null;
    } else if (data.type === 'ack') {
      if (data.sequence !== this.sequence) throw new Error('Scratch acknowledgment is out of sequence.');
      const packet = this.inFlight;
      if (packet) {
        this.inFlight = null; this.offset += packet.pcm.length; this.queuedSamples -= packet.pcm.length; this.sequence++;
        this.clearTimer(); packet.resolve(); this.pump();
      } else if (!this.stopSent) throw new Error('Unexpected scratch acknowledgment.');
    } else if (data.type === 'transcript') {
      if (this.ready || data.modelVersion !== this.modelVersion || typeof data.text !== 'string' || data.text.length > 100000
        || !Number.isInteger(data.revision) || Number(data.revision) <= this.revision || typeof data.final !== 'boolean'
        || typeof data.startMs !== 'number' || !Number.isFinite(data.startMs) || data.startMs < 0
        || typeof data.endMs !== 'number' || !Number.isFinite(data.endMs) || data.endMs < data.startMs || data.confidence !== null) throw new Error('Invalid scratch transcript.');
      this.revision = Number(data.revision);
      this.emit({ type: 'transcript', sessionId: this.session, modelVersion: this.modelVersion, revision: this.revision,
        text: data.text, final: data.final, startMs: data.startMs, endMs: data.endMs, confidence: null });
    } else if (data.type === 'stopped') {
      if (!this.stopSent || this.inFlight || this.queued.length) throw new Error('Scratch session stopped before audio was processed.');
      const finished = this.finished; this.finished = null;
      this.close(); finished?.resolve();
    } else throw new Error('Unsupported scratch event.');
  }

  private deadline() { this.clearTimer(); this.timer = setTimeout(() => this.fail(new Error('Scratch recognizer timed out.')), 30000); }
  private clearTimer() { if (this.timer) clearTimeout(this.timer); this.timer = null; }
  private close() {
    this.clearTimer(); ++this.generation;
    const socket = this.socket; this.socket = null;
    if (socket) { socket.onopen = null; socket.onmessage = null; socket.onerror = null; socket.onclose = null; socket.close(); }
  }
  private fail(error: Error) {
    this.close();
    this.ready?.reject(error); this.ready = null;
    this.inFlight?.reject(error); this.inFlight = null;
    this.queued.forEach(packet => packet.reject(error)); this.queued = []; this.queuedSamples = 0;
    this.finished?.reject(error); this.finished = null;
    this.emit({ type: 'error', message: error.message, recoverable: true });
  }
}
