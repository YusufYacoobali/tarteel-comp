import type { EngineEvent } from "@tilawa/core";
import type { RecitationEvent, MistakeClass, Issue } from "./recitation-engine";
import { mapReference } from "./quran-repository";
const supported = new Set([
  "wrong_word",
  "omitted_word",
  "added_word",
  "skipped_passage",
  "short_vowel",
]);
export const supportedError = (kind: string) => supported.has(kind);
export function translate(
  event: EngineEvent,
  _declared: boolean,
): RecitationEvent | null {
  if (event.type === "capabilities")
    return {
      type: "capabilities",
      model: event.modelVersion + "@" + (event.modelRelease ?? "1"),
      reference: event.referenceVersion,
      sdk: event.sdkVersion,
      backend: event.backend,
      supported: event.supported.filter((k) => supported.has(k)),
    };
  if (event.type === "position") {
    const reliable =
      event.hifdh?.accepted !== false &&
      event.state === "locked" &&
      !event.hold &&
      !event.spanHold;
    const words = reliable
      ? mapReference(event.hifdh?.last ?? event.observed[0]?.word)
      : [];
    const candidate = event.observed[0];
    const hifdh = event.hifdh;
    const seen = hifdh?.observed;
    const next = hifdh?.next;
    const near =
      !reliable &&
      hifdh?.state === "reacquiring" &&
      !hifdh.deviationId &&
      hifdh.confidence >= 0.35 &&
      seen &&
      next &&
      seen.surah === next.surah &&
      seen.ayah === next.ayah &&
      seen.word === next.word;
    const provisional =
      !reliable &&
      !event.hifdh?.anchor &&
      candidate &&
      candidate.confidence >= 0.35 &&
      candidate.per <= 0.18 &&
      candidate.cost <= 0.18;
    return {
      type: "position",
      ...(near
        ? { provisionalWords: mapReference(next) }
        : provisional
          ? { provisionalWords: mapReference(candidate.word) }
          : {}),
      ...(reliable &&
        hifdh?.verifiedWords?.length && {
          acquired: hifdh.verifiedWords.map((source) => ({
            source,
            words: mapReference(source),
          })),
        }),
      status:
        event.hifdh?.state === "confirmed_deviation" ||
        event.hifdh?.state === "awaiting_correction"
          ? "Return to the expected passage"
          : event.state === "acquiring"
            ? "Finding your place"
            : words.length
              ? "Following recitation"
              : "Tracking uncertain",
      words,
      evidence: event,
    };
  }
  if (!supported.has(event.errorClass)) return null;
  const words = mapReference(event.location);
  if (!words.length) return null;
  return {
    type: "checker",
    issue: {
      id: event.id + "/" + (event.occurrence ?? 1),
      kind:
        event.subtype === "passage_deviation" &&
        event.errorClass !== "skipped_passage"
          ? "passage_deviation"
          : (event.errorClass as MistakeClass),
      ...(event.heardAt && { heardAt: event.heardAt }),
      ...(event.errorClass === "short_vowel" && {
        expected: event.expected,
        observed: event.observed,
        vowelSite: event.vowelSite,
        decisionMargin: event.decisionMargin,
        ...(event.pronunciationSource && {
          pronunciationSource: event.pronunciationSource,
        }),
      }),
      ...(event.evidenceIntervalMs && {
        evidenceIntervalMs: event.evidenceIntervalMs,
      }),
      state: event.state,
      words,
      timeMs: event.evidenceIntervalMs?.[0] ?? event.timeMs,
      ...(event.evidenceIntervalMs && { decisionMs: event.timeMs }),
    },
  };
}

// Confirmation can arrive several seconds after the initial word evidence.
export function updateIssue(previous: Issue | undefined, next: Issue): Issue {
  return {
    ...next,
    timeMs: previous?.timeMs ?? next.timeMs,
    decisionMs: next.decisionMs ?? next.timeMs,
  };
}
