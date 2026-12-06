export type RecognitionResult = {
  status: 'transcribed' | 'no_audio' | 'uncertain';
  text: string;
  candidates: { verseKey: string; page: number }[];
};

/** Treat the model response as untrusted, and never interpret retrieval as correction. */
export function parseRecognitionResult(value: unknown): RecognitionResult {
  if (!value || typeof value !== 'object') throw new Error('The recognizer returned an invalid response.');
  const data = value as Record<string, unknown>;
  if (!['transcribed', 'no_audio', 'uncertain'].includes(String(data.status)) || typeof data.text !== 'string' || data.text.length > 10000) {
    throw new Error('The recognizer returned an invalid response.');
  }
  const candidates: RecognitionResult['candidates'] = [];
  if (Array.isArray(data.verseCandidates)) for (const item of data.verseCandidates.slice(0, 5)) {
    if (item && typeof item.verseKey === 'string' && /^\d{1,3}:\d{1,3}$/.test(item.verseKey) && Number.isInteger(item.page) && item.page >= 1 && item.page <= 847) {
      candidates.push({ verseKey: item.verseKey, page: item.page });
    }
  }
  return { status: data.status as RecognitionResult['status'], text: data.text, candidates };
}
