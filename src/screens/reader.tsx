import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  Vibration,
  AppState,
  Platform,
  Pressable,
  Switch,
  View,
} from "react-native";
import { useFocusEffect, useLocalSearchParams, router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp } from "@/state/app-state";
import { fonts } from "@/theme";
import { Icon, type IconName } from "@/components/icon";
import { Action, IconButton, Label, Sheet, shared } from "@/components/ui";
import { Field, Row } from "@/components/fields";
import { DiagnosticReadings } from "@/components/diagnostic-readings";
import type { DiagnosticsReport } from "@/services/diagnostics";
import { Pager } from "@/components/mushaf/pager";
import {
  adjoiningWord,
  juz,
  displayWord,
  juzAt,
  locate,
  pageCount,
  pageRange,
  surahs,
  verses,
} from "@/services/quran-repository";
import type {
  Mode,
  Passage,
  Issue,
  RecitationEvent,
} from "@/services/recitation-engine";
import { issueLabel } from "@/services/recitation-engine";
import { Practice, asDeclared } from "@/services/practice";
import {
  emptyMemory,
  remember,
  hintWords,
  visible,
} from "@/services/memorisation";
import { downloadSize } from "@/services/model-registry";
import type { Highlights } from "@/components/mushaf/page";
type Panel =
  | "practice"
  | "listen"
  | "location"
  | "model"
  | "diagnostics"
  | null;
function Tool({
  name,
  title,
  onPress,
  selected = false,
}: {
  name: IconName;
  title: string;
  onPress: () => void;
  selected?: boolean;
}) {
  const { colors } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      onPress={onPress}
      style={{
        minWidth: 50,
        minHeight: 52,
        alignItems: "center",
        justifyContent: "center",
        gap: 3,
      }}
    >
      <Icon
        name={name}
        color={selected ? colors.accent : colors.ink}
        filled={selected}
      />
      <Label style={{ fontSize: 11, color: colors.muted }}>{title}</Label>
    </Pressable>
  );
}
export default function Reader() {
  const {
    state,
    colors,
    update,
    saveSession,
    practiceRequest,
    setPracticeRequest,
    storageError,
  } = useApp();
  const [panel, setPanel] = useState<Panel>(null),
    [controls, showControls] = useState(true),
    [status, setStatus] = useState(""),
    [error, setError] = useState(""),
    [selected, selectWord] = useState(state.word),
    [scope, setScope] = useState("Page"),
    [from, setFrom] = useState("1"),
    [to, setTo] = useState("1"),
    [surahInput, setSurah] = useState("1");
  const [mode, setMode] = useState<Mode | null>(null),
    [ready, setReady] = useState(false),
    [range, setRange] = useState<Passage>(),
    [memory, setMemory] = useState(emptyMemory),
    [peek, setPeek] = useState(false),
    [current, setCurrent] = useState<number[]>([]),
    [follow, setFollow] = useState(true),
    [nextMode, setNextMode] = useState<Mode>("free"),
    [cached, setCached] = useState(false);
  const review = Number(useLocalSearchParams<{ review?: string }>().review);
  const lastReliable = useRef(0),
    lastSave = useRef(0),
    lastTurn = useRef(0),
    warned = useRef(new Set<string>());
  const [delay, setDelay] = useState(false),
    [paused, setPaused] = useState(false),
    [guidance, setGuidance] = useState(""),
    [startWord, setStartWord] = useState("1:1:1"),
    [endWord, setEndWord] = useState("1:1:4"),
    [endPage, setEndPage] = useState("1"),
    [juzInput, setJuzInput] = useState("1");
  const [segmented, setSegmented] = useState(false),
    [nextPart, setNextPart] = useState<Passage>(),
    [readings, setReadings] = useState<DiagnosticsReport>();
  const permissionRequest = useRef<AbortController | null>(null);
  const active = useRef<Practice | null>(null),
    live = useRef(true),
    focused = useRef(true),
    following = useRef(true),
    finishing = useRef(false),
    stateRef = useRef(state);
  useEffect(() => {
    if (!ready || mode === "manual") return;
    const timer = setInterval(
      () => setDelay((active.current?.metrics?.queueMs ?? 0) > 1000),
      750,
    );
    return () => clearInterval(timer);
  }, [ready, mode]);
  useEffect(() => {
    if (panel !== "diagnostics" || !ready) return;
    const sample = () => {
      const p = active.current;
      if (p) setReadings(p.diagnostics.snapshot(p.metrics));
    };
    const timer = setInterval(sample, 1000);
    return () => clearInterval(timer);
  }, [panel, ready]);
  useLayoutEffect(() => {
    stateRef.current = state;
    following.current = follow;
  }, [state, follow]);
  useLayoutEffect(() => {
    const id = current.at(-1);
    if (id !== undefined && locate(id)?.page === state.page)
      active.current?.diagnostics.committed(id);
  }, [current, state.page]);
  useEffect(() => {
    if (mode || status !== "Recitation stopped") return;
    const timer = setTimeout(() => setStatus(""), 3000);
    return () => clearTimeout(timer);
  }, [mode, status]);
  const idOnPage =
    locate(state.word)?.page === state.page
      ? state.word
      : pageRange(state.page).first;
  const headingWord =
    follow && current.length && locate(current[0])?.page === state.page
      ? current[0]
      : idOnPage;
  const verse = locate(headingWord)!.verse,
    [s, a] = verse.split(":").map(Number),
    surah = surahs[s - 1];
  const shown = controls || !!mode;
  const stop = useCallback(
    async (summary: boolean, reason?: string) => {
      const p = active.current;
      if (!p || finishing.current) return;
      finishing.current = true;
      if (reason) p.markInterrupted(reason);
      if (live.current) setStatus("Finishing recitation…");
      let saved = p.active;
      try {
        await p.finish();
        saved = p.active;
      } catch (e) {
        if (live.current) setError(String(e));
        saved = false;
      } finally {
        active.current = null;
        finishing.current = false;
        if (live.current) {
          setReady(false);
          setNextPart(undefined);
          setPanel(null);
          setMode(null);
          setRange(undefined);
          setCurrent([]);
          setMemory(emptyMemory());
          setDelay(false);
          setPaused(false);
          setGuidance("");
          setPeek(false);
          setStatus("Recitation stopped");
        }
      }
      if (lastReliable.current && following.current) {
        const w = locate(lastReliable.current)!;
        update({ page: w.page, word: w.id });
      }
      lastReliable.current = 0;
      if (summary && saved && focused.current)
        router.push({ pathname: "/session-summary", params: { id: p.id } });
    },
    [update],
  );
  useEffect(() => {
    live.current = true;
    const sub = AppState.addEventListener("change", (v) => {
      if (v === "background") void stop(false, "App entered background");
    });
    return () => {
      live.current = false;
      permissionRequest.current?.abort();
      sub.remove();
      void stop(false, "Reader closed");
    };
  }, [stop]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        permissionRequest.current?.abort();
        void stop(false, "Left the reader");
      };
    }, [stop]),
  );
  useFocusEffect(
    useCallback(() => {
      if (practiceRequest) {
        const [chapter, ayah] = practiceRequest.split(":");
        setScope("Range");
        setSurah(chapter);
        setFrom(ayah);
        setTo(ayah);
        setPanel("practice");
        setPracticeRequest(null);
      }
    }, [practiceRequest, setPracticeRequest]),
  );
  const toggle = useCallback(() => showControls((old) => !old), []);
  const select = useCallback((id: number) => {
    selectWord(id);
    setPanel("location");
  }, []);
  function bookmark(id: number) {
    const list = state.bookmarks;
    update({
      bookmarks: list.includes(id)
        ? list.filter((n) => n !== id)
        : [...list, id],
    });
  }
  function turn(page: number) {
    if (page < 1 || page > pageCount) return;
    if (active.current) {
      following.current = false;
      setFollow(false);
    }
    update({ page, word: pageRange(page).first });
  }
  function openPractice() {
    setError("");
    setScope("Page");
    setStartWord(
      locate(idOnPage)!.marker
        ? locate(adjoiningWord(idOnPage, -1)!.id)!.key
        : locate(idOnPage)!.key,
    );
    setEndWord(locate(pageRange(state.page).last)!.key);
    setEndPage(String(state.page));
    setJuzInput(String(juzAt(idOnPage).id));
    setSurah(String(s));
    setFrom(String(a));
    setTo(String(a));
    setPanel("practice");
  }
  function selection(): Passage {
    if (scope === "Page") return pageRange(state.page);
    if (scope === "Pages") {
      const end = Number(endPage);
      if (!Number.isInteger(end) || end < state.page || end > pageCount)
        throw Error("Choose a last page from the current page through 847.");
      return { first: pageRange(state.page).first, last: pageRange(end).last };
    }
    if (scope === "Words") {
      const first = displayWord(startWord),
        last = displayWord(endWord);
      if (first > last) throw Error("The ending word precedes the start.");
      return { first, last };
    }
    if (scope === "Juz") {
      const j = Number(juzInput);
      if (!Number.isInteger(j) || !juz[j - 1])
        throw Error("Choose a Juz from 1 to 30.");
      return {
        first: verses[juz[j - 1].verse][0],
        last: juz[j]
          ? adjoiningWord(verses[juz[j].verse][0], -1)!.id
          : pageRange(847).last,
      };
    }
    const n = Number(surahInput);
    if (!Number.isInteger(n) || !surahs[n - 1])
      throw Error("Choose a Surah from 1 to 114.");
    const first = scope === "Surah" ? 1 : Number(from),
      last = scope === "Surah" ? surahs[n - 1].count : Number(to);
    const x = verses[n + ":" + first],
      y = verses[n + ":" + last];
    if (!x || !y || last < first)
      throw Error("Choose an ordered ayah range within this Surah.");
    return { first: x[0], last: y[0] + y[1] - 1 };
  }
  const receive = useCallback(
    (ev: RecitationEvent, chosen: Mode) => {
      if (ev.type === "checker")
        active.current?.diagnostics.bundle?.record(
          "events",
          "reader-received",
          {
            issue: ev.issue,
            mounted: live.current,
            visualWarnings: stateRef.current.visualWarnings,
            page: stateRef.current.page,
          },
        );
      if (!live.current) return;
      if (ev.type === "capabilities") return;
      if (chosen === "memorization" || ev.type === "checker")
        setMemory((old) => remember(old, ev));
      if (ev.type === "checker") {
        if (
          ev.issue.state === "confirmed" &&
          !warned.current.has(ev.issue.id)
        ) {
          active.current?.diagnostics.bundle?.record(
            "events",
            "warning-feedback",
            {
              id: ev.issue.id,
              vibrationRequested: stateRef.current.vibrate,
              visualWarnings: stateRef.current.visualWarnings,
            },
          );
          warned.current.add(ev.issue.id);
          if (stateRef.current.vibrate) Vibration.vibrate(45);
        }
        return;
      }
      if (!finishing.current) setStatus(ev.status);
      const display =
        chosen === "free" &&
        !ev.words.length &&
        ev.provisionalWords?.every(
          (w) => locate(w)?.page === stateRef.current.page,
        )
          ? ev.provisionalWords
          : ev.words;
      setCurrent((old) =>
        display.toString() === old.toString() ? old : display,
      );
      if (chosen === "memorization" && ev.evidence.expected) {
        const w = ev.evidence.hifdh?.next ?? ev.evidence.expected;
        setGuidance(w.surah + ":" + w.ayah + ":" + w.word);
      }
      if (!ev.words.length) return;
      const id = ev.words[ev.words.length - 1],
        page = locate(id)!.page,
        now = Date.now();
      lastReliable.current = id;
      if (
        following.current &&
        ((page !== stateRef.current.page && now - lastTurn.current >= 350) ||
          now - lastSave.current > 5000)
      ) {
        if (page !== stateRef.current.page) lastTurn.current = now;
        lastSave.current = now;
        update({ page, word: id });
      }
    },
    [update],
  );
  async function start(chosen: Mode, p: Passage) {
    if (active.current || permissionRequest.current) return;
    setError("");
    if (chosen !== "manual") {
      // Android briefly backgrounds the reader while its permission dialog is open.
      const request = new AbortController();
      permissionRequest.current = request;
      try {
        const { checkMicrophone } = await import("@/services/audio-capture");
        if (request.signal.aborted) return;
        await checkMicrophone(request.signal);
        if (request.signal.aborted || !live.current || !focused.current) return;
      } catch (e) {
        if (!request.signal.aborted && live.current && focused.current)
          setError(e instanceof Error ? e.message : String(e));
        return;
      } finally {
        permissionRequest.current = null;
      }
    }
    setPanel(null);
    setMode(chosen);
    setReady(false);
    setPeek(false);
    setMemory(emptyMemory());
    warned.current.clear();
    lastTurn.current = 0;
    lastSave.current = 0;
    setCurrent([]);

    following.current = state.autoFollow;
    setFollow(state.autoFollow);
    if (chosen === "manual" || chosen === "memorization") {
      setRange(p);
      update({ page: locate(p.first)!.page, word: p.first });
    }
    setStatus(chosen === "manual" ? "Manual practice" : "Preparing microphone");
    const session = new Practice(
      chosen,
      p,
      (ev) => receive(ev, chosen),
      (reason) => {
        setError(reason);
        void stop(false);
      },
      saveSession,
      state.tier,
      state.diagnostics,
      segmented,
      idOnPage,
      state.aiCapture,
    );
    active.current = session;
    try {
      await session.start(state.saveAudio, (n, label) => {
        if (live.current)
          setStatus(
            label +
              " · " +
              (n / 1e6).toFixed(1) +
              " / " +
              (downloadSize(state.tier) / 1e6).toFixed(1) +
              " MB",
          );
      });
      if (
        live.current &&
        focused.current &&
        active.current === session &&
        !finishing.current
      ) {
        setReady(true);
        setNextPart(session.nextPart);
        setStatus(
          chosen === "manual"
            ? "Manual practice"
            : chosen === "free"
              ? "Finding your place"
              : "Listening",
        );
      }
    } catch (e) {
      if (!finishing.current && active.current === session) {
        await stop(false);
        if (!live.current || !focused.current) return;
        setError(e instanceof Error ? e.message : String(e));
        if (chosen === "free" || chosen === "memorization") {
          setNextMode(chosen);
          setRange(p);
          setPanel("model");
        }
      }
    }
  }
  async function choose(chosen: Mode) {
    setError("");
    try {
      const p =
        chosen === "manual" || chosen === "memorization"
          ? selection()
          : pageRange(state.page);
      if (chosen === "memorization" && !asDeclared(p))
        throw Error("Choose an ordered range of spoken Quran words.");
      if (chosen === "free" || chosen === "memorization") {
        const store = await import("@/services/model-storage");
        const installed =
          store.installedBytes(state.tier) === downloadSize(state.tier);
        setCached(installed);
        setNextMode(chosen);
        setRange(p);
        setPanel("model");
      } else await start(chosen, p);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  const wordIssues = useMemo(() => {
    const result = new Map<number, Issue>();
    for (const issue of memory.issues.values())
      if (issue.state === "confirmed")
        for (const w of issue.words) {
          // A coincident insertion does not clear an outstanding omission at this word.
          if (!result.has(w) || issue.kind !== "added_word")
            result.set(w, issue);
        }
    return result;
  }, [memory.issues]);
  const previousDiagnosticPaint = useRef(new WeakMap<Issue, string>());
  useLayoutEffect(() => {
    const bundle = active.current?.diagnostics.bundle;
    if (!bundle) return;
    for (const issue of memory.issues.values()) {
      const painted =
        state.visualWarnings &&
        issue.words.some(
          (w) =>
            locate(w)?.page === state.page &&
            wordIssues.get(w)?.id === issue.id,
        );
      const reason = painted
        ? "word highlight"
        : issue.state !== "confirmed"
          ? issue.state
          : !state.visualWarnings
            ? "warnings disabled"
            : issue.words.every((w) => locate(w)?.page !== state.page)
              ? "off page"
              : "another issue at this word";
      const signature = state.page + "/" + issue.state + "/" + reason;
      if (previousDiagnosticPaint.current.get(issue) === signature) continue;
      previousDiagnosticPaint.current.set(issue, signature);
      bundle.record("events", "reader-commit", {
        id: issue.id,
        state: issue.state,
        page: state.page,
        painted,
        reason,
      });
    }
  }, [memory.issues, state.page, state.visualWarnings, wordIssues]);
  function hint(whole: boolean) {
    if (!range) return;
    let next = locate(range.first);
    while (
      next &&
      next.id <= range.last &&
      visible(memory, next.id, wordIssues.get(next.id))
    )
      next = adjoiningWord(next.id, 1);
    if (!next || next.id > range.last) return;
    const [first, count] = verses[next.verse],
      end = whole ? Math.min(range.last, first + count - 1) : next.id;
    const ids = Array.from(
      { length: end - next.id + 1 },
      (_, i) => next!.id + i,
    );
    active.current?.hint(next.id);
    setMemory((old) => hintWords(old, ids));
    update({ page: locate(end)!.page, word: end });
  }
  const paint = useMemo<Highlights>(
    () => ({
      passage: mode === "manual" || mode === "memorization" ? range : undefined,
      memory,
      peek,
      current: !mode && review === state.word ? [review] : current,
      issues: wordIssues,
      warnings: state.visualWarnings,
    }),
    [
      mode,
      range,
      memory,
      peek,
      current,
      wordIssues,
      state.visualWarnings,
      review,
      state.word,
    ],
  );
  function setPracticeForm() {
    setError("");
    setPanel("listen");
  }
  const practice = mode === "manual" || mode === "memorization";
  const loc = locate(selected);
  const repeatWord = [...memory.issues.values()].findLast(
    (i) =>
      i.kind === "short_vowel" &&
      i.state === "suspected" &&
      i.words.some((w) => current.includes(w)),
  );
  const selectedVowels = [...memory.issues.values()].filter(
    (i) =>
      i.kind === "short_vowel" &&
      i.words.includes(selected) &&
      (i.state === "confirmed" || i.state === "suspected"),
  );
  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: colors.background }}
      edges={["top", "bottom"]}
    >
      <View
        style={{
          height: 68,
          justifyContent: "center",
          paddingHorizontal: 18,
          opacity: shown ? 1 : 0,
        }}
        pointerEvents={shown ? "auto" : "none"}
      >
        <View style={shared.row}>
          <Pressable
            onPress={() => router.push("/library")}
            accessibilityRole="button"
            accessibilityLabel="Open Quran library"
            style={{ flex: 1, minHeight: 48, justifyContent: "center" }}
          >
            <View
              style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
            >
              <Label
                style={{
                  fontFamily: fonts.display,
                  fontSize: 23,
                  color: colors.ink,
                }}
              >
                {surah.name}
              </Label>
              <Icon name="down" size={16} color={colors.accent} />
            </View>
            <Label muted style={{ fontSize: 12 }}>
              Juz {juzAt(headingWord).id} · Surah {s}
            </Label>
          </Pressable>
          {ready &&
            state.diagnostics &&
            (mode === "memorization" || mode === "free") && (
              <IconButton
                name="activity"
                label="Live AI diagnostics"
                onPress={() => {
                  const p = active.current;
                  if (p) setReadings(p.diagnostics.snapshot(p.metrics));
                  setPanel("diagnostics");
                }}
              />
            )}
          <IconButton
            name="activity"
            label="Activity and recordings"
            onPress={() => router.push("/activity")}
          />
          <IconButton
            name="settings"
            label="Settings"
            onPress={() => router.push("/settings")}
          />
        </View>
      </View>
      <Pager
        page={state.page}
        theme={state.theme}
        roomy={state.largeText}
        paint={paint}
        select={select}
        toggle={toggle}
        turn={turn}
      />
      <View style={{ height: 112, backgroundColor: colors.background }}>
        <View
          style={{
            height: 48,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 10,
            opacity: shown ? 1 : 0,
          }}
          pointerEvents={shown ? "auto" : "none"}
        >
          {!mode && status === "Recitation stopped" && (
            <Label
              accessibilityLiveRegion="polite"
              muted
              style={{ position: "absolute", left: 10, fontSize: 11 }}
            >
              {status}
            </Label>
          )}
          {mode ? (
            <>
              <Label
                numberOfLines={1}
                style={{
                  paddingLeft: 16,
                  flex: 1,
                  color: colors.accent,
                  fontFamily: fonts.medium,
                }}
              >
                {delay && status !== "Finishing recitation…"
                  ? "Processing queued audio…"
                  : repeatWord
                    ? "Repeat this word to check its vowel"
                    : status}
                {guidance && !delay && status !== "Finishing recitation…"
                  ? " · Expected " + guidance
                  : ""}
              </Label>
              {(mode === "free" || mode === "memorization") && (
                <Pressable
                  accessibilityRole="button"
                  style={{ padding: 8 }}
                  onPress={() => {
                    following.current = !follow;
                    setFollow(!follow);
                    if (!follow && lastReliable.current) {
                      const w = locate(lastReliable.current)!;
                      update({ page: w.page, word: w.id });
                    }
                  }}
                >
                  <Label>{follow ? "Following" : "Resume following"}</Label>
                </Pressable>
              )}
              {ready && mode !== "manual" && (
                <Pressable
                  style={{ padding: 6 }}
                  onPress={async () => {
                    try {
                      await active.current?.pauseOrResume();
                      setPaused(active.current?.paused ?? false);
                    } catch (e) {
                      setError(String(e));
                    }
                  }}
                >
                  <Label>{paused ? "Resume" : "Pause"}</Label>
                </Pressable>
              )}
              <Pressable
                style={{ padding: 12 }}
                onPress={() => void stop(ready)}
              >
                <Label>{ready ? "Finish" : "Cancel"}</Label>
              </Pressable>
            </>
          ) : (
            <>
              <IconButton
                name="next"
                label="Next page"
                disabled={state.page === pageCount}
                onPress={() => turn(state.page + 1)}
              />
              <Pressable
                onPress={() => router.push("/library")}
                accessibilityLabel={"Page " + state.page + ", navigate"}
              >
                <Label
                  style={{ fontFamily: fonts.display, color: colors.gold }}
                >
                  {state.page} / 847
                </Label>
              </Pressable>
              <IconButton
                name="previous"
                label="Previous page"
                disabled={state.page === 1}
                onPress={() => turn(state.page - 1)}
              />
            </>
          )}
        </View>
        <View
          pointerEvents={shown ? "auto" : "none"}
          style={{
            flex: 1,
            opacity: shown ? 1 : 0,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-around",
            backgroundColor: colors.barBackground,
          }}
        >
          {nextPart && ready && (
            <Tool
              name="next"
              title="Next Surah"
              onPress={async () => {
                const p = active.current;
                if (!p) return;
                try {
                  await p.nextSurah();
                  if (p.paused && active.current === p) {
                    setPaused(true);
                    setNextPart(p.nextPart);
                    setGuidance("");
                    setStatus(
                      "Paused · resume at " + locate(nextPart.first)!.verse,
                    );
                    update({
                      page: locate(nextPart.first)!.page,
                      word: nextPart.first,
                    });
                  }
                } catch (e) {
                  setError(String(e));
                }
              }}
            />
          )}
          {practice && ready ? (
            <>
              <Tool name="next" title="Word" onPress={() => hint(false)} />
              <Tool name="book" title="Ayah" onPress={() => hint(true)} />
              <Tool
                name="eye"
                title={peek ? "Conceal" : "Peek"}
                onPress={() => {
                  if (!peek && range) active.current?.hint(range.first);
                  setPeek(!peek);
                }}
              />
              <Tool
                name="back"
                title="Reset"
                onPress={async () => {
                  if (!range || !mode || finishing.current) return;
                  await stop(false);
                  if (focused.current && live.current) await start(mode, range);
                }}
              />
            </>
          ) : mode ? (
            <Label muted>
              {ready
                ? mode === "recording"
                  ? "Recording on this device"
                  : "Listening on this device"
                : "Preparing session"}
            </Label>
          ) : (
            <>
              <Tool
                name="library"
                title="Library"
                onPress={() => router.push("/library")}
              />
              <Tool name="practice" title="Practise" onPress={openPractice} />
              <Tool name="mic" title="Listen" onPress={setPracticeForm} />
              <Tool
                name="bookmark"
                title="Bookmark"
                selected={state.bookmarks.includes(idOnPage)}
                onPress={() => bookmark(idOnPage)}
              />
            </>
          )}
        </View>
        {!!(error || storageError) && !panel && (
          <Pressable
            style={{
              position: "absolute",
              bottom: 108,
              left: 8,
              right: 8,
              padding: 10,
              backgroundColor: colors.background,
            }}
            onPress={() => setError("")}
          >
            <Label accessibilityRole="alert" style={{ color: colors.danger }}>
              {error || storageError}
            </Label>
          </Pressable>
        )}
      </View>
      <Sheet
        open={panel !== null}
        close={() => {
          permissionRequest.current?.abort();
          setPanel(null);
          setError("");
        }}
        title={
          panel === "diagnostics"
            ? "Live AI diagnostics"
            : panel === "practice"
              ? "Memorisation"
              : panel === "location"
                ? "Reading position"
                : panel === "model"
                  ? "On-device listening"
                  : "Recitation"
        }
      >
        {!!error && (
          <Label accessibilityRole="alert" style={{ color: colors.danger }}>
            {error}
          </Label>
        )}
        {panel === "diagnostics" && readings && (
          <DiagnosticReadings data={readings} />
        )}
        {panel === "practice" && (
          <>
            <View style={[shared.row, { flexWrap: "wrap" }]}>
              {["Page", "Pages", "Surah", "Range", "Juz", "Words"].map((v) => (
                <Pressable
                  key={v}
                  onPress={() => setScope(v)}
                  style={{
                    padding: 12,
                    backgroundColor: v === scope ? colors.tint : "transparent",
                    borderRadius: 12,
                  }}
                >
                  <Label>{v}</Label>
                </Pressable>
              ))}
            </View>
            {scope === "Page" ? (
              <Label muted>Page {state.page}</Label>
            ) : scope === "Pages" ? (
              <>
                <Label>From page {state.page} to page</Label>
                <Field
                  value={endPage}
                  onChangeText={setEndPage}
                  keyboardType="number-pad"
                />
              </>
            ) : scope === "Juz" ? (
              <>
                <Label>Juz number</Label>
                <Field
                  value={juzInput}
                  onChangeText={setJuzInput}
                  keyboardType="number-pad"
                />
              </>
            ) : scope === "Words" ? (
              <>
                <Label>First word · Surah:ayah:word</Label>
                <Field value={startWord} onChangeText={setStartWord} />
                <Label>Last word</Label>
                <Field value={endWord} onChangeText={setEndWord} />
              </>
            ) : (
              <>
                <Label>Surah number</Label>
                <Field
                  value={surahInput}
                  onChangeText={setSurah}
                  keyboardType="number-pad"
                  accessibilityLabel="Surah number"
                />
                {scope === "Range" && (
                  <View style={shared.row}>
                    <Field
                      accessibilityLabel="First ayah"
                      value={from}
                      onChangeText={setFrom}
                      keyboardType="number-pad"
                      style={{ flex: 1 }}
                    />
                    <Label>to</Label>
                    <Field
                      accessibilityLabel="Last ayah"
                      value={to}
                      onChangeText={setTo}
                      keyboardType="number-pad"
                      style={{ flex: 1 }}
                    />
                  </View>
                )}
              </>
            )}
            {Platform.OS !== "web" &&
              ["Page", "Pages", "Words", "Juz"].includes(scope) && (
                <View style={shared.row}>
                  <View style={{ flex: 1 }}>
                    <Label>Pause between Surahs</Label>
                    <Label muted>
                      Tap Next Surah at each boundary. Recite any unnumbered
                      Basmala while paused, then resume. One recording and
                      summary span all parts.
                    </Label>
                  </View>
                  <Switch
                    accessibilityLabel="Pause between Surahs"
                    value={segmented}
                    onValueChange={setSegmented}
                  />
                </View>
              )}
            <Action onPress={() => void choose("manual")}>
              Begin manual practice
            </Action>
            {Platform.OS !== "web" && (
              <Action secondary onPress={() => void choose("memorization")}>
                Practise with AI
              </Action>
            )}
          </>
        )}
        {panel === "listen" &&
          (Platform.OS === "web" ? (
            <Label>
              Microphone recording and live following are available in the
              Android and iOS apps.
            </Label>
          ) : (
            <>
              <Row
                title="Follow my recitation"
                detail="Begin anywhere in the Quran."
                icon="mic"
                onPress={() => void choose("free")}
              />
              <Row
                title="Record without AI"
                detail="Save a private recording on this device."
                icon="listen"
                onPress={() => void choose("recording")}
              />
            </>
          ))}
        {panel === "model" && (
          <>
            <Label>
              {cached
                ? "Your downloaded " +
                  state.tier +
                  " model will listen on this device."
                : "Set up Tilawa " +
                  state.tier +
                  " and its shared reference (" +
                  (downloadSize(state.tier) / 1e6).toFixed(1) +
                  " MB total). After setup, you can listen offline."}
            </Label>
            <View style={shared.row}>
              <Label style={{ flex: 1 }}>Save a local recording</Label>
              <Switch
                accessibilityLabel="Save a local recording"
                value={state.saveAudio}
                onValueChange={(saveAudio) => update({ saveAudio })}
              />
            </View>
            <Action
              onPress={() =>
                void start(nextMode, range ?? pageRange(state.page))
              }
            >
              {error
                ? "Retry setup"
                : cached
                  ? "Start listening"
                  : "Download and listen"}
            </Action>
          </>
        )}
        {panel === "location" && loc && (
          <>
            <Label>
              {surahs[Number(loc.verse.split(":")[0]) - 1].name} · {loc.verse} ·
              Word {loc.position}
            </Label>
            {selectedVowels.map((issue) => (
              <Label key={issue.id} accessibilityLiveRegion="polite">
                {issue.state === "confirmed"
                  ? issueLabel(issue)
                  : "Repeat this word to check its vowel"}
              </Label>
            ))}
            <Row
              title={
                state.bookmarks.includes(selected)
                  ? "Remove bookmark"
                  : "Bookmark this location"
              }
              icon="bookmark"
              onPress={() => {
                bookmark(selected);
                update({ word: selected });
                setPanel(null);
              }}
            />
            {practice &&
              range &&
              selected >= range.first &&
              selected <= range.last && (
                <Action
                  secondary
                  onPress={() => {
                    active.current?.hint(selected);
                    setMemory((old) => hintWords(old, [selected]));
                    setPanel(null);
                  }}
                >
                  Reveal this word
                </Action>
              )}
            <Row
              title="Practise this ayah"
              icon="practice"
              onPress={() => {
                const [n, v] = loc.verse.split(":");
                setScope("Range");
                setSurah(n);
                setFrom(v);
                setTo(v);
                setPanel("practice");
              }}
            />
          </>
        )}
      </Sheet>
    </SafeAreaView>
  );
}
