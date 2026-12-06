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
