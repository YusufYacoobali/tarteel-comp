import { useMemo } from "react";
import { FlatList, View } from "react-native";
import { router } from "expo-router";
import { useApp } from "@/state/app-state";
import { revisionItems } from "@/services/activity";
import { locate, surahs } from "@/services/quran-repository";
import { Action, Label, shared } from "@/components/ui";
import { Row } from "@/components/fields";
export default function Revision() {
  const { sessions, state, update, setPracticeRequest } = useApp(),
    items = useMemo(
      () => revisionItems(sessions, state.revised),
      [sessions, state.revised],
    );
  return (
    <FlatList
      contentContainerStyle={shared.content}
      data={items}
      keyExtractor={(v) => v.verse}
      ListEmptyComponent={
        <Label muted style={{ paddingTop: 24 }}>
          Confirmed memorisation mistakes appear here for revision.
        </Label>
      }
      renderItem={({ item: v }) => (
        <View style={shared.section}>
          <Row
            title={
              surahs[Number(v.verse.split(":")[0]) - 1].name + " · " + v.verse
            }
            detail={
              v.count + " confirmed " + (v.count === 1 ? "mistake" : "mistakes")
            }
            onPress={() => {
              update({ page: locate(v.id)!.page, word: v.id });
              setPracticeRequest(v.verse);
              router.dismissTo("/");
            }}
          />
          <Row
            title="Review session"
            icon="listen"
            onPress={() =>
              router.push({
                pathname: "/session-summary",
                params: { id: v.session, at: String(v.timeMs) },
              })
            }
          />
          <Action
            secondary
            onPress={() =>
              update({ revised: { ...state.revised, [v.verse]: Date.now() } })
            }
          >
            Mark revised
          </Action>
        </View>
      )}
    />
  );
}
