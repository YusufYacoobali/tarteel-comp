import { useEffect, useState } from "react";
import { ScrollView, View } from "react-native";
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
  const [seconds, setSeconds] = useState("");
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
        <Field
          accessibilityLabel="Seek to seconds"
          placeholder="Seconds"
          value={seconds}
          keyboardType="decimal-pad"
          onChangeText={setSeconds}
          style={{ flex: 1 }}
        />
        <Action
          secondary
          onPress={() => {
            const n = Number(seconds);
            if (Number.isFinite(n))
              void player.seekTo(Math.max(0, Math.min(n, status.duration)));
          }}
        >
          Seek
        </Action>
      </View>
    </View>
  );
}
export default function Summary() {
  const params = useLocalSearchParams<{ id: string; at?: string }>(),
    { sessions, saveSession, update } = useApp();
  const session = sessions.find((s) => s.id === params.id);
  const [at, seek] = useState({ time: Number(params.at) || 0 }),
    [name, setName] = useState(""),
    [sheet, setSheet] = useState<"rename" | "delete" | null>(null),
    [error, setError] = useState("");
  if (!session)
    return (
      <Label muted style={{ padding: 24 }}>
        Session unavailable.
      </Label>
    );
  const s = session,
    confirmed = s.issues.filter((i) => i.state === "confirmed"),
    corrected = s.issues.filter((i) => i.state === "resolved");
  let uri: string | undefined;
  if (s.recording) {
    try {
      const file = recordingFile(s.recording);
      if (file.exists) uri = file.uri;
    } catch {}
  }
  const open = (id: number) => {
    update({ page: locate(id)!.page, word: id });
    router.dismissTo("/");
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
    <ScrollView
      contentContainerStyle={[shared.content, { gap: 15, paddingTop: 18 }]}
    >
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
      {!!corrected.length && (
        <Label>
          {corrected.length}{" "}
          {corrected.length === 1 ? "resolved issue" : "resolved issues"} ·
          self-corrections and recovered skips
        </Label>
      )}
      {s.model && (
        <Label muted>
          {s.model} · {s.reference}
        </Label>
      )}
      {s.ranges.length > 0 && (
        <Label muted>
          Followed passages ·{" "}
          {s.ranges.map((r) => passageName(r.first, r.last)).join(", ")}
        </Label>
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
      {confirmed.map((i) => (
        <View key={i.id}>
          <Row
            title={i.kind.replaceAll("_", " ")}
            detail={locate(i.words[0])!.verse + " · " + duration(i.timeMs)}
            onPress={() => open(i.words[0])}
          />
          {uri && (
            <Action secondary onPress={() => seek({ time: i.timeMs })}>
              Listen at {duration(i.timeMs)}
            </Action>
          )}
        </View>
      ))}
      {!!s.hints.length && (
        <Label muted>
          Hints · {s.hints.map((h) => locate(h.word)?.key).join(", ")}
        </Label>
      )}
      {!!error && <Label accessibilityRole="alert">{error}</Label>}
      <Sheet
        open={sheet !== null}
        title={sheet === "rename" ? "Rename recording" : "Delete recording?"}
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
              The audio will be deleted from this device. Your practice summary
              will stay in Activity.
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
    </ScrollView>
  );
}
