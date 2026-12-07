import { useEffect, useRef, useState } from "react";
import { ScrollView, Switch, View, Platform } from "react-native";
import Constants from "expo-constants";
import { Directory, File } from "expo-file-system";
import { useApp } from "../state/app-state";
import { Action, Label, shared } from "../components/ui";
import { DiagnosticReadings } from "../components/diagnostic-readings";
import type { DiagnosticsReport } from "../services/diagnostics";
import { Field } from "../components/fields";
import { asDeclared } from "../services/practice";
import { displayWord, locate } from "../services/quran-repository";
import type { Tier } from "../services/model-registry";
import type { runWav } from "../services/test-audio";
async function createExport() {
  const dir = await Directory.pickDirectoryAsync();
  return dir.createFile(
    "tilawah-diagnostics-" + Date.now() + ".json",
    "application/json",
  );
}
type Result = Awaited<ReturnType<typeof runWav>>;
export default function DiagnosticsScreen() {
  const { state, update, sessions } = useApp();
  const [file, setFile] = useState<File | null>(null),
    [tier, setTier] = useState<Tier>(state.tier),
    [declared, setDeclared] = useState(true),
    [paced, setPaced] = useState(false),
    [nextWord, setNextWord] = useState(false),
    [threads, setThreads] = useState(1),
    [inspectVowels, setInspectVowels] = useState(false);
  const [from, setFrom] = useState("1:1:1"),
    [to, setTo] = useState("1:7:9"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false),
    [results, setResults] = useState<Result[]>([]);
  const [bundles, setBundles] = useState<string[]>([]);
  const [sdk, setSdk] = useState("Reading installed SDK…");
  useEffect(() => {
    if (Platform.OS !== "android") return;
    void import("@tilawa/core")
      .then((m) =>
        setSdk(
          m.SDK_VERSION +
            (Constants.expoConfig?.extra?.expectedSdk &&
            (m.SDK_VERSION !== Constants.expoConfig.extra.expectedSdk ||
              m.ENGINE_REVISION !== Constants.expoConfig.extra.expectedEngine)
              ? " · mismatch with app pin"
              : "") +
            " · " +
            (m.ENGINE_REVISION ?? "unavailable").slice(0, 12),
        ),
      )
      .catch((e) => setSdk(String(e)));
    void import("../services/android-diagnostic-files")
      .then((m) => setBundles(m.completedDiagnostics()))
      .catch((e) => setMessage(String(e)));
  }, [results.length, sessions.length]);
  const [loaded, setLoaded] = useState<string>("None");
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    void import("../services/tilawa-engine")
      .then(({ modelManager }) => {
        if (!live) return;
        const show = () => setLoaded(modelManager.info?.tier ?? "None");
        show();
        timer = setInterval(show, 1000);
      })
      .catch(() => {});
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  const [liveReport, setLiveReport] = useState<DiagnosticsReport>();
  const control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);
  const last = sessions.find((x) => x.diagnostics),
    latest = results.at(-1);
  async function run(both: boolean) {
    if (!file || control.current) return;
    const c = new AbortController();
    control.current = c;
    setBusy(true);
    setResults([]);
    setLiveReport(undefined);
    try {
      const passage = declared
        ? asDeclared({ first: displayWord(from), last: displayWord(to) })
        : undefined;
      if (declared && !passage) throw Error("Choose an ordered range.");
      const { runWav } = await import("../services/test-audio");
      for (const t of both ? (["lite", "full"] as const) : [tier]) {
        const result = await runWav(
          file,
          t,
          passage,
          paced,
          c.signal,
          setMessage,
          nextWord,
          setLiveReport,
          threads,
          inspectVowels,
          state.aiCapture,
        );
        setResults((old) => [...old, result]);
        if (result.interrupted) {
          setMessage(result.interrupted);
          return;
        }
        if (c.signal.aborted) break;
      }
      setMessage("File test finished.");
    } catch (e) {
      setMessage(String(e));
    } finally {
      control.current = null;
      setBusy(false);
    }
  }
  async function exportReport() {
    try {
      const dest = await createExport();
      await dest.write(
        JSON.stringify(
          {
            version: 1,
            selectedTier: state.tier,
            lastSession: last
              ? {
                  id: last.id,
                  date: last.date,
                  mode: last.mode,
                  model: last.model,
                  recordedMs: last.wasRecorded ? last.audioMs : undefined,
                  evaluatedMs: last.evaluatedMs,
                  followedRanges: last.ranges,
                  hints: last.hints,
                  issues: last.issues.map((issue) => ({
                    ...issue,
                    addresses: issue.words.map((id) => locate(id)?.key),
                  })),
                  interrupted: last.interrupted,
                  passage: last.passage,
                  diagnostics: last.diagnostics,
                }
              : null,
            fileTests: results,
          },
          null,
          2,
        ),
      );
      setMessage("Saved " + dest.name);
    } catch (e) {
      setMessage(String(e));
    }
  }
  return (
    <ScrollView contentContainerStyle={shared.content}>
      <View style={shared.section}>
        <Label style={shared.kicker}>DEVICE DIAGNOSTICS</Label>
        <View style={shared.row}>
          <Label style={{ flex: 1 }}>
            Measure resources during microphone sessions
          </Label>
          <Switch
            value={state.diagnostics}
            onValueChange={(diagnostics) => update({ diagnostics })}
          />
        </View>
        <Label muted>
          Selected model · {state.tier}. Loaded model · {loaded}. Resource
          samples include process memory, CPU, battery and Android thermal
          status. Unavailable measurements appear as null.
        </Label>
        {Platform.OS === "android" && (
          <>
            <Label>Installed SDK · {sdk}</Label>
            <View style={shared.row}>
              <Label style={{ flex: 1 }}>
                Capture full AI diagnostics and inference audio locally
              </Label>
              <Switch
                value={state.aiCapture}
                onValueChange={(aiCapture) => update({ aiCapture })}
              />
            </View>
            <Label muted>
              Applies to subsequent Listen, AI practice and WAV sessions. Finish
              the session to save a ZIP. It includes your voice.
            </Label>
            {bundles.map((id) => (
              <View key={id}>
                <Label>{id}</Label>
                <Action
                  secondary
                  disabled={busy}
                  onPress={async () => {
                    setBusy(true);
                    try {
                      const { exportDiagnostic } =
                        await import("../services/android-diagnostic-files");
                      setMessage("Saved " + (await exportDiagnostic(id)));
                    } catch (e) {
                      setMessage(String(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Export AI diagnostics
                </Action>
              </View>
            ))}
          </>
        )}
        {last?.diagnostics && (
          <>
            <Label>Last microphone session · {last.name}</Label>
            <DiagnosticReadings data={last.diagnostics} />
          </>
        )}
      </View>
      <View style={shared.section}>
        <Label style={shared.kicker}>AI FILE TEST</Label>
        <Action
          secondary
          disabled={busy}
          onPress={async () => {
            try {
              const pick = await File.pickFileAsync({
                mimeTypes: ["audio/*", "application/octet-stream"],
              });
              if (!pick.canceled) {
                setFile(pick.result);
                setResults([]);
                setMessage("");
              }
            } catch (e) {
              setMessage(String(e));
            }
          }}
        >
          {file ? file.name : "Choose a local WAV"}
        </Action>
        <View style={shared.row}>
          {(["lite", "full"] as const).map((t) => (
            <Action
              key={t}
              secondary={tier !== t}
              disabled={busy}
              onPress={() => setTier(t)}
            >
              {t}
            </Action>
          ))}
        </View>
        <Label>CPU threads for file comparison</Label>
        <View style={shared.row}>
          {[1, 2, 4].map((n) => (
            <Action
              key={n}
              disabled={busy}
              secondary={threads !== n}
              onPress={() => setThreads(n)}
            >
              {String(n)}
            </Action>
          ))}
        </View>
        {(
          [
            [
              "Include detailed vowel evidence in export",
              inspectVowels,
              setInspectVowels,
            ],
            ["Declared memorisation", declared, setDeclared],
            ["Real-time pacing", paced, setPaced],
            ["Test next-word confirmation", nextWord, setNextWord],
          ] as const
        ).map(([name, value, set]) => (
          <View key={name} style={shared.row}>
            <Label style={{ flex: 1 }}>{name}</Label>
            <Switch value={value} onValueChange={set} disabled={busy} />
          </View>
        ))}
        {declared && (
          <>
            <Label>First and last word · Surah:ayah:word</Label>
            <Field value={from} onChangeText={setFrom} />
            <Field value={to} onChangeText={setTo} />
          </>
        )}
        <Action disabled={!file || busy} onPress={() => void run(false)}>
          Run selected model
        </Action>
        <Action
          secondary
          disabled={!file || busy}
          onPress={() => void run(true)}
        >
          Compare Lite and Full
        </Action>
        {busy && (
          <Action secondary onPress={() => control.current?.abort()}>
            Stop test
          </Action>
        )}
        {!!message && <Label accessibilityLiveRegion="polite">{message}</Label>}
        {busy && liveReport && <DiagnosticReadings data={liveReport} />}
        {results.map((r) => (
          <View key={r.metrics.tier} style={shared.section}>
            <Label>
              {r.metrics.tier} · {(r.elapsedMs / 1000).toFixed(1)} seconds ·
              last word {r.finalWord ? locate(r.finalWord)?.key : "unavailable"}
            </Label>
            <Label muted>
              {r.issues.filter((i) => i.state === "confirmed").length} confirmed
              · {r.followedWords} observed display words ·{" "}
              {r.totalCheckerEvents} checker updates
            </Label>
            {r.interrupted && <Label>Interrupted · {r.interrupted}</Label>}
            <DiagnosticReadings data={r.metrics} />
            {r.issues.slice(0, 30).map((i) => (
              <Label key={i.id}>
                {locate(i.words[0])?.key} · {i.kind.replaceAll("_", " ")} ·{" "}
                {i.state}
              </Label>
            ))}
          </View>
        ))}
        {(latest || last) && (
          <Action secondary disabled={busy} onPress={() => void exportReport()}>
            Save diagnostics JSON
          </Action>
        )}
      </View>
    </ScrollView>
  );
}
