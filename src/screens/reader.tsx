import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, Platform, Pressable, Switch, View } from "react-native";
import { useFocusEffect, router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp } from "@/state/app-state";
import { fonts } from "@/theme";
import { Icon, type IconName } from "@/components/icon";
import { Action, IconButton, Label, Sheet, shared } from "@/components/ui";
import { Field, Row } from "@/components/fields";
import { Pager } from "@/components/mushaf/pager";
import {
  adjoiningWord,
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
import { Practice, asDeclared } from "@/services/practice";
import type { Highlights } from "@/components/mushaf/page";
type Panel = "practice" | "listen" | "location" | "model" | null;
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
    [reveal, setReveal] = useState(0),
    [peek, setPeek] = useState(false),
    [current, setCurrent] = useState<number[]>([]),
    [issues, setIssues] = useState<Map<string, Issue>>(new Map()),
    [follow, setFollow] = useState(true),
    [nextMode, setNextMode] = useState<Mode>("free"),
    [cached, setCached] = useState(false);
  const lastReliable = useRef(0);
  const permissionRequest = useRef<AbortController | null>(null);
  const active = useRef<Practice | null>(null),
    live = useRef(true),
    focused = useRef(true),
    following = useRef(true),
    finishing = useRef(false),
    stateRef = useRef(state);
  useLayoutEffect(() => {
    stateRef.current = state;
    following.current = follow;
  }, [state, follow]);
  useEffect(() => {
    if (mode || status !== "Recitation stopped") return;
    const timer = setTimeout(() => setStatus(""), 3000);
    return () => clearTimeout(timer);
  }, [mode, status]);
  const idOnPage =
    locate(state.word)?.page === state.page
      ? state.word
      : pageRange(state.page).first;
  const verse = locate(idOnPage)!.verse,
    [s, a] = verse.split(":").map(Number),
    surah = surahs[s - 1];
  const shown = controls || !!mode;
  const stop = useCallback(
    async (summary: boolean) => {
      const p = active.current;
      if (!p || finishing.current) return;
      finishing.current = true;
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
          setMode(null);
          setRange(undefined);
          setCurrent([]);
          setIssues(new Map());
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
      if (v === "background") void stop(false);
    });
    return () => {
      live.current = false;
      permissionRequest.current?.abort();
      sub.remove();
      void stop(false);
    };
  }, [stop]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      return () => {
        focused.current = false;
        permissionRequest.current?.abort();
        void stop(false);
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
    if (active.current) setFollow(false);
    update({ page, word: pageRange(page).first });
  }
  function openPractice() {
    setError("");
    setScope("Page");
    setSurah(String(s));
    setFrom(String(a));
    setTo(String(a));
    setPanel("practice");
  }
  function selection(): Passage {
    if (scope === "Page") return pageRange(state.page);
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
    (ev: RecitationEvent) => {
      if (!live.current) return;
      if (ev.type === "checker") {
        setIssues((old) => {
          const next = new Map(old);
          if (ev.issue.state === "confirmed") next.set(ev.issue.id, ev.issue);
          else next.delete(ev.issue.id);
          return next;
        });
      }
      if (ev.type === "position") {
        setStatus(ev.status);
        if (!ev.words.length) return;
        setCurrent(ev.words);
        const id = ev.words[ev.words.length - 1];
        setReveal((prev) => Math.max(prev, id));
        lastReliable.current = id;
        const page = locate(id)!.page;
        if (following.current && page !== stateRef.current.page)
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
    setReveal(p.first - 1);
    setCurrent([]);
    setIssues(new Map());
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
      receive,
      (reason) => {
        setError(reason);
        void stop(false);
      },
      saveSession,
    );
    active.current = session;
    try {
      await session.start(state.saveAudio, (n, label) => {
        if (live.current)
          setStatus(label + " · " + (n / 1e6).toFixed(1) + " / 33.2 MB");
      });
      if (
        live.current &&
        focused.current &&
        active.current === session &&
        !finishing.current
      ) {
        setReady(true);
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
        throw Error(
          "For AI practice, choose a Surah or whole ayahs within one Surah. Manual practice supports the exact printed page.",
        );
      if (chosen === "free" || chosen === "memorization") {
        const store = await import("@/services/model-storage");
        const installed = store.installedBytes() === store.totalBytes;
        setCached(installed);
        setNextMode(chosen);
        setRange(p);
        setPanel("model");
      } else await start(chosen, p);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }
  function hint(whole: boolean) {
    if (!range) return;
    const next =
      reveal < range.first ? locate(range.first) : adjoiningWord(reveal, 1);
    if (!next || next.id > range.last) return;
    const entry = verses[next.verse];
    const end = whole ? Math.min(range.last, entry[0] + entry[1] - 1) : next.id;
    active.current?.hint(next.id);
    setReveal(end);
    update({ page: locate(end)!.page, word: end });
  }
  const paint = useMemo<Highlights>(
    () => ({
      passage: mode === "manual" || mode === "memorization" ? range : undefined,
      reveal,
      peek,
      current,
      issues: new Map(
        [...issues.values()].flatMap((i) =>
          i.words.map((w) => [w, i] as const),
        ),
      ),
    }),
    [mode, range, reveal, peek, current, issues],
  );
  function setPracticeForm() {
    setError("");
    setPanel("listen");
  }
  const practice = mode === "manual" || mode === "memorization";
  const loc = locate(selected);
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
              Juz {juzAt(idOnPage).id} · Surah {s}
            </Label>
          </Pressable>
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
                {status}
              </Label>
              {(mode === "free" || mode === "memorization") && (
                <IconButton
                  name="eye"
                  label={
                    follow ? "Pause automatic following" : "Resume following"
                  }
                  active={follow}
                  onPress={() => setFollow(!follow)}
                />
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
          panel === "practice"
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
        {panel === "practice" && (
          <>
            <View style={shared.row}>
              {["Page", "Surah", "Range"].map((v) => (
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
                ? "Your downloaded Lite model will listen on this device."
                : "Download Tilawa Lite (24.7 MB) and its Quran reference (8.5 MB) once. After setup, you can listen offline."}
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
