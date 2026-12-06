// Offline comparisons only. Supply this to Node's --import before running the same
// recorded session at each stage. The installed application has no policy switch.
import { registerHooks } from "node:module";
const stage = process.env.TILAWAH_BENCH_STAGE;
if (!["word", "localized", "heads", "presence"].includes(stage))
  throw Error("Expected a pronunciation benchmark stage");
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    if (url.endsWith("/dist/runtime/session.js")) {
      const source = String(loaded.source),
        needle = "const replay = harakah ?";
      if (!source.includes(needle))
        throw Error("Replay measurement point changed");
      return {
        ...loaded,
        source: source.replace(needle, "const replay = false ?"),
      };
    }
    if (!url.endsWith("/dist/engine/checker-harakah.js")) return loaded;
    const original = "return scorePronunciation(input);";
    const source = String(loaded.source);
    if (!source.includes(original))
      throw Error("Pronunciation entry point changed");
    // B and C retain signal-quality metadata, but receive no intermediate
    // or timing probabilities. Only D onward may use those outputs.
    const argument = stage === "word" || stage === "localized"
      ? "{...input, heads:{stats:(a,b)=>input.heads.stats(a,b),inter1Row:()=>null,timingRow:()=>null}}"
      : "input";
    return {
      ...loaded,
      source: source.replace(
        original,
        'return scorePronunciation(' + argument + ', "' + stage + '");',
      ),
    };
  },
});
