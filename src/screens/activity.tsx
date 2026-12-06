import { useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { router } from "expo-router";
import { useApp } from "@/state/app-state";
import { Label, shared } from "@/components/ui";
import { Row } from "@/components/fields";
import { fonts } from "@/theme";
import {
  duration,
  revisionItems,
  statistics,
  modeLabel,
} from "@/services/activity";
export default function Activity() {
  const { state, colors, sessions } = useApp(),
    [recordings, filter] = useState(false);
  const { today, streak } = useMemo(() => statistics(sessions), [sessions]),
    revision = useMemo(
      () => revisionItems(sessions, state.revised),
      [sessions, state.revised],
    );
  return (
    <FlatList
      contentContainerStyle={shared.content}
      data={recordings ? sessions.filter((s) => s.recording) : sessions}
      keyExtractor={(s) => s.id}
      ListHeaderComponent={
        <View style={{ gap: 10, paddingTop: 20 }}>
          <Label muted>Today’s recorded recitation</Label>
          <Label
            style={{
              fontFamily: fonts.display,
              fontSize: 38,
              color: colors.ink,
            }}
          >
            {duration(today)}
          </Label>
          <View style={{ height: 4, backgroundColor: colors.tint }}>
            <View
              style={{
                height: 4,
                width: (Math.min(100, (today / (state.goal * 60000)) * 100) +
                  "%") as `${number}%`,
                backgroundColor: colors.accent,
              }}
            />
          </View>
          <Label muted>
            {state.goal}-minute goal · {streak}-day practice streak
          </Label>
          <Row
            title="Revision"
            detail={
              revision.length +
              (revision.length === 1 ? " ayah to revisit" : " ayahs to revisit")
            }
            icon="practice"
            onPress={() => router.push("/revision")}
          />
          <View style={[shared.row, { marginVertical: 8 }]}>
            {["Sessions", "Recordings"].map((v, i) => (
              <Pressable
                key={v}
                onPress={() => filter(!!i)}
                style={{ paddingVertical: 12, paddingHorizontal: 8 }}
              >
                <Label
                  style={{
                    fontFamily: !!i === recordings ? fonts.bold : fonts.regular,
                    color: !!i === recordings ? colors.accent : colors.muted,
                  }}
                >
                  {v}
                </Label>
              </Pressable>
            ))}
          </View>
        </View>
      }
      renderItem={({ item: s }) => (
        <Row
          title={s.name}
          detail={
            new Date(s.date).toLocaleDateString() + " · " + modeLabel[s.mode]
          }
          end={duration(s.duration)}
          onPress={() =>
            router.push({ pathname: "/session-summary", params: { id: s.id } })
          }
        />
      )}
      ListEmptyComponent={
        <Label muted>
          {recordings
            ? "Saved recordings appear here."
            : "Completed practice sessions appear here."}
        </Label>
      }
    />
  );
}
