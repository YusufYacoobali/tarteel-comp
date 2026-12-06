import { issueLabel } from "../services/recitation-engine";
import { useEffect, useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import { Action, Label, Sheet, shared } from "@/components/ui";
import { Row, Field } from "@/components/fields";
import { useApp } from "@/state/app-state";
import { fonts } from "@/theme";
import { locate } from "@/services/quran-repository";
import { duration, passageName, modeLabel } from "@/services/activity";
import type { PracticeSession } from "@/services/recitation-engine";
import { recordingFile } from "@/services/recordings";
function Playback({ uri, point }: { uri: string; point: { time: number } }) {
  const player = useAudioPlayer(uri),
    status = useAudioPlayerStatus(player);
  const [width, setWidth] = useState(1),
    [draft, setDraft] = useState<number | null>(null);
  const fraction = Math.max(
    0,
    Math.min(
      1,
      draft ?? (status.duration ? status.currentTime / status.duration : 0),
    ),
  );
  const pos = (x: number) => Math.max(0, Math.min(1, x / width));
  const seek = (fraction: number) =>
    void player.seekTo(fraction * status.duration);
  useEffect(() => {
    if (status.isLoaded) void player.seekTo(Math.max(0, point.time / 1000));
  }, [player, point, status.isLoaded]);
  return (
    <View style={{ gap: 10 }}>
      <Label>
        {duration(status.currentTime * 1000)} /{" "}
        {duration(status.duration * 1000)}
      </Label>
      <View style={shared.row}>
        <Action
          onPress={() => {
            if (status.playing) player.pause();
            else player.play();
          }}
        >
          {status.playing ? "Pause" : "Play"}
        </Action>
        <View
          accessibilityRole="adjustable"
          accessibilityLabel="Recording position"
          accessibilityValue={{
            min: 0,
            max: 100,
            now: Math.round(fraction * 100),
          }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) =>
            seek(
              Math.max(
                0,
                Math.min(
                  1,
                  fraction +
                    (e.nativeEvent.actionName === "increment" ? 0.05 : -0.05),
                ),
              ),
            )
          }
          onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))}
          onStartShouldSetResponder={() => true}
          onResponderGrant={(e) => setDraft(pos(e.nativeEvent.locationX))}
          onResponderMove={(e) => setDraft(pos(e.nativeEvent.locationX))}
          onResponderRelease={(e) => {
            seek(pos(e.nativeEvent.locationX));
            setDraft(null);
          }}
          onResponderTerminate={() => setDraft(null)}
          style={{ flex: 1, height: 44, justifyContent: "center" }}
        >
          <View
            pointerEvents="none"
            style={{ height: 5, backgroundColor: "#968977", borderRadius: 4 }}
          >
            <View
              style={{
                width: (fraction * 100 + "%") as `${number}%`,
                height: 5,
                backgroundColor: "#547866",
              }}
            />
          </View>
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              left: (fraction * 100 + "%") as `${number}%`,
              marginLeft: -7,
              width: 14,
              height: 14,
              borderRadius: 7,
              backgroundColor: "#547866",
            }}
          />
        </View>
      </View>
    </View>
  );
}
export default function Summary() {
  const params = useLocalSearchParams<{ id: string; at?: string }>(),
    { sessions, saveSession, update, setPracticeRequest } = useApp();
  const session = sessions.find((s) => s.id === params.id);
  const [at, seek] = useState({ time: Number(params.at) || 0 }),
    [shownRanges, setShownRanges] = useState(12),
    [name, setName] = useState(""),
    [sheet, setSheet] = useState<"rename" | "delete" | null>(null),
    [error, setError] = useState("");
  const groups = useMemo(() => {
    const groups = new Map<string, PracticeSession["issues"]>();
    for (const issue of session?.issues ?? []) {
      if (issue.state !== "confirmed" && issue.state !== "resolved") continue;
      const key =
        locate(issue.words[0])!.verse +
        " · " +
        issueLabel(issue) +
        " · " +
        issue.state;
      const list = groups.get(key) ?? [];
      list.push(issue);
      groups.set(key, list);
    }
    return [...groups]
      .sort((a, b) => a[1][0].words[0] - b[1][0].words[0])
      .flatMap(([group, items]) =>
        items.map((issue, i) => ({
          heading: i === 0 ? group : undefined,
          issue,
        })),
      );
  }, [session]);
  if (!session)
    return (
      <Label muted style={{ padding: 24 }}>
        Session unavailable.
      </Label>
    );
  const s = session,
    confirmed = s.issues.filter((i) => i.state === "confirmed"),
    corrected = s.issues.filter((i) => i.state === "resolved");
  const furthest = s.ranges.reduce(
    (last, range) => Math.max(last, range.last),
    0,
  );
  const incomplete =
    s.mode === "memorization" && furthest > 0 && furthest < s.passage.last;
  let uri: string | undefined;
  if (s.recording) {
    try {
      const file = recordingFile(s.recording);
      if (file.exists) uri = file.uri;
    } catch {}
  }
  const open = (id: number) => {
    update({ page: locate(id)!.page, word: id });
    router.dismissTo({ pathname: "/", params: { review: String(id) } });
  };
  async function change(next: PracticeSession) {
    try {
      await saveSession(next);
      setSheet(null);
    } catch (e) {
      setError(String(e));
    }
  }
  return (
    <FlatList
      data={groups}
      keyExtractor={(item) => item.issue.id}
      contentContainerStyle={[shared.content, { gap: 15, paddingTop: 18 }]}
      renderItem={({ item: { heading, issue: i } }) => (
        <View style={shared.section}>
          {heading && <Label style={shared.kicker}>{heading}</Label>}
          <Row
            title={"Word " + locate(i.words[0])!.key}
            detail={duration(i.timeMs) + " · Open in Mushaf"}
            onPress={() => open(i.words[0])}
          />
          <View style={shared.row}>
            {uri && (
              <Action secondary onPress={() => seek({ time: i.timeMs })}>
                Listen here
              </Action>
            )}
            <Action
              secondary
              onPress={() => {
                setPracticeRequest(locate(i.words[0])!.verse);
                open(i.words[0]);
              }}
            >
              Practise ayah
            </Action>
          </View>
        </View>
      )}
      ListHeaderComponent={
        <View style={shared.section}>
          <Label style={{ fontFamily: fonts.display, fontSize: 28 }}>
            {s.name}
          </Label>
          <Label muted>
            {new Date(s.date).toLocaleString()} · {modeLabel[s.mode]}
          </Label>
          <Row
            title={"Passage " + passageName(s.passage.first, s.passage.last)}
            detail="Open in Mushaf"
            onPress={() => open(s.passage.first)}
          />
          <Label>
            {duration(s.duration)} practice · {confirmed.length} confirmed{" "}
            {confirmed.length === 1 ? "mistake" : "mistakes"}
            {" · "}
            {s.hints.length} {s.hints.length === 1 ? "hint" : "hints"}
          </Label>
          {incomplete && (
            <Label muted>
              Recognition reached {locate(furthest)?.key} of the selected
              passage, ending at {locate(s.passage.last)?.key}.
            </Label>
          )}
          {!!corrected.length && (
            <Label>
              {corrected.length}{" "}
              {corrected.length === 1 ? "resolved issue" : "resolved issues"} ·
              self-corrections and recovered skips
            </Label>
          )}
          {!!s.interrupted && (
            <Label accessibilityRole="alert">
              Interrupted · {s.interrupted}
            </Label>
          )}
          {s.evaluatedMs !== undefined && (
            <Label muted>
              {duration(s.evaluatedMs)} evaluated
              {s.wasRecorded ? " · " + duration(s.audioMs) + " recorded" : ""}
            </Label>
          )}
          {!!s.diagnostics && (
            <Label muted>
              Time tracking was uncertain ·{" "}
              {duration(
                s.diagnostics.trackingMs.ambiguous +
                  s.diagnostics.trackingMs.lost +
                  s.diagnostics.trackingMs.acquiring,
              )}
            </Label>
          )}
          {s.model && (
            <Label muted>
              {s.model} · {s.reference}
            </Label>
          )}
          {s.ranges.length > 0 && (
            <View>
              <Label muted>
                Followed passages ·{" "}
                {s.ranges
                  .slice(0, shownRanges)
                  .map((r) => passageName(r.first, r.last))
                  .join(", ")}
              </Label>
              {shownRanges < s.ranges.length && (
                <Action secondary onPress={() => setShownRanges((n) => n + 12)}>
                  Show more followed passages
                </Action>
              )}
            </View>
          )}
          {uri && <Playback uri={uri} point={at} />}
          {s.recording && !uri && (
            <Label muted>The recording file is missing on this device.</Label>
          )}
          {s.recording && (
            <View style={shared.row}>
              <Action
                secondary
                onPress={() => {
                  setName(s.name);
                  setSheet("rename");
                }}
              >
                Rename
              </Action>
              <Action secondary onPress={() => setSheet("delete")}>
                Delete recording
              </Action>
            </View>
          )}
        </View>
      }
      ListFooterComponent={
        <View style={shared.section}>
          {!!s.hints.length && (
            <Label muted>
              Hints · {s.hints.map((h) => locate(h.word)?.key).join(", ")}
            </Label>
          )}
          {!!error && <Label accessibilityRole="alert">{error}</Label>}
          <Sheet
            open={sheet !== null}
            title={
              sheet === "rename" ? "Rename recording" : "Delete recording?"
            }
            close={() => setSheet(null)}
          >
            {sheet === "rename" ? (
              <>
                <Field
                  value={name}
                  onChangeText={setName}
                  accessibilityLabel="Recording name"
                  maxLength={100}
                />
                <Action
                  disabled={!name.trim()}
                  onPress={() => void change({ ...s, name: name.trim() })}
                >
                  Save name
                </Action>
              </>
            ) : (
              <>
                <Label>
                  The audio will be deleted from this device. Your practice
                  summary will stay in Activity.
                </Label>
                <Action
                  onPress={() => {
                    try {
                      if (s.recording) {
                        const f = recordingFile(s.recording);
                        if (f.exists) f.delete();
                      }
                      void change({ ...s, recording: undefined });
                    } catch (e) {
                      setError(String(e));
                    }
                  }}
                >
                  Delete audio
                </Action>
              </>
            )}
          </Sheet>
        </View>
      }
    />
  );
}
