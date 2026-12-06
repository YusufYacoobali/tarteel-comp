import { Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { palettes } from "@/theme";
import {
  initial,
  parse,
  preferences,
  readSession,
  type Preferences,
} from "@/services/storage";
import type { PracticeSession } from "@/services/recitation-engine";
const prefs = "tilawah:preferences",
  prefix = "tilawah:session:";
function useData() {
  const [state, set] = useState(initial),
    [ready, setReady] = useState(false),
    [sessions, setSessions] = useState<PracticeSession[]>([]),
    [storageError, setError] = useState("");
  const tail = useRef(Promise.resolve()),
    current = useRef(state);
  const [practiceRequest, setPracticeRequest] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const p = preferences(parse(await AsyncStorage.getItem(prefs)));
        if (live) {
          current.current = p;
          set(p);
        }
      } catch {
        if (live) setError("Reader preferences could not be loaded.");
      } finally {
        if (Platform.OS !== "web") {
          try {
            await (
              await import("@/services/session-journal")
            ).recoverSessions();
          } catch {
            if (live)
              setError(
                "An interrupted session could not be recovered. Its recovery data has been kept.",
              );
          }
        }
        if (live) setReady(true);
      }
      try {
        const keys = (await AsyncStorage.getAllKeys()).filter((k) =>
          k.startsWith(prefix),
        );
        const history: PracticeSession[] = [];
        for (let i = 0; i < keys.length; i += 80) {
          for (const [, value] of await AsyncStorage.multiGet(
            keys.slice(i, i + 80),
          )) {
            const s = readSession(parse(value));
            if (s) history.push(s);
          }
        }
        if (live)
          setSessions((previous) =>
            [
              ...new Map(
                [...history, ...previous].map((s) => [s.id, s]),
              ).values(),
            ].sort((a, b) => b.date - a.date),
          );
      } catch {
        if (live) setError("Session history could not be read.");
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  const write = useCallback((fn: () => Promise<void>) => {
    const work = tail.current.then(fn);
    tail.current = work.catch(() =>
      setError("Local storage could not save this change."),
    );
    return work;
  }, []);
  const update = useCallback(
    (patch: Partial<Preferences>) => {
      const next = { ...current.current, ...patch };
      current.current = next;
      set(next);
      void write(() => AsyncStorage.setItem(prefs, JSON.stringify(next))).catch(
        () => {},
      );
    },
    [write],
  );
  const saveSession = useCallback(
    async (s: PracticeSession) => {
      await write(() =>
        AsyncStorage.setItem(
          prefix + s.id,
          JSON.stringify({ version: 1, session: s }),
        ),
      );
      setSessions((prev) =>
        [s, ...prev.filter((i) => i.id !== s.id)].sort(
          (a, b) => b.date - a.date,
        ),
      );
    },
    [write],
  );
  return {
    state,
    ready,
    colors: palettes[state.theme],
    update,
    sessions,
    storageError,
    saveSession,
    practiceRequest,
    setPracticeRequest,
  };
}
const Context = createContext<ReturnType<typeof useData> | null>(null);
export function AppProvider({ children }: { children: ReactNode }) {
  const data = useData();
  return <Context.Provider value={data}>{children}</Context.Provider>;
}
export function useApp() {
  const data = useContext(Context);
  if (!data) throw Error("Missing AppProvider");
  return data;
}
