import type { EngineEvent } from "@tilawa/core";
import type { RecitationEvent, MistakeClass, Issue } from "./recitation-engine";
import { mapReference } from "./quran-repository";
const supported = new Set([
  "wrong_word",
  "omitted_word",
  "added_word",
  "skipped_passage",
]);
export function translate(
  event: EngineEvent,
  declared: boolean,
): RecitationEvent | null {
  if (event.type === "capabilities")
    return {
      type: "capabilities",
      model: event.modelVersion + "@" + (event.modelRelease ?? "1"),
      reference: event.referenceVersion,
      supported: event.supported.filter((k) => supported.has(k)),
    };
  if (event.type === "position") {
    if (event.state === "acquiring")
      return { type: "position", status: "Finding your place", words: [] };
    const reliable = event.state === "locked" && !event.hold && !event.spanHold;
    const words = reliable
      ? mapReference(declared ? event.expected : event.observed[0]?.word)
      : [];
    return {
      type: "position",
      status: words.length ? "Following recitation" : "Tracking uncertain",
      words,
    };
  }
  if (!supported.has(event.errorClass)) return null;
  const words = mapReference(event.location);
  if (!words.length) return null;
  return {
    type: "checker",
    issue: {
      id: event.id + "/" + (event.occurrence ?? 1),
      kind: event.errorClass as MistakeClass,
      state: event.state,
      words,
      timeMs: event.timeMs,
    },
  };
}

// Confirmation can arrive several seconds after the initial word evidence.
export function updateIssue(previous: Issue | undefined, next: Issue): Issue {
  return {
    ...next,
    timeMs: previous?.timeMs ?? next.timeMs,
    decisionMs: next.timeMs,
  };
}
