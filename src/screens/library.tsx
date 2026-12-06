import { useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { router } from "expo-router";
import { useApp } from "@/state/app-state";
import {
  surahs,
  juz,
  verses,
  locate,
  pageRange,
  pageCount,
} from "@/services/quran-repository";
import { Label, shared, Action } from "@/components/ui";
import { Row, Field } from "@/components/fields";
import { fonts } from "@/theme";
export default function Library() {
  const { colors, state, update } = useApp(),
    [tab, setTab] = useState("Surahs"),
    [search, setSearch] = useState(""),
    [jump, setJump] = useState(""),
    [error, setError] = useState("");
  function go(id: number) {
    const place = locate(id);
    if (!place) return;
    update({ page: place.page, word: id });
    router.dismissTo("/");
  }
  const items = useMemo(() => {
    if (tab === "Bookmarks")
      return state.bookmarks.map((id) => {
        const p = locate(id)!;
        return {
          title: surahs[Number(p.verse.split(":")[0]) - 1].name,
          detail: p.verse + " · Word " + p.position,
          id,
          page: p.page,
        };
      });
    if (tab === "Juz")
      return juz.map((j) => ({
        title: "Juz " + j.id,
        detail: "Begins at " + j.verse,
        id: verses[j.verse][0],
        page: j.page,
      }));
    const q = search.trim().toLowerCase();
    return surahs
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.arabic.includes(q) ||
          String(s.id) === q,
      )
      .map((s) => ({
        title: s.id + "   " + s.name,
        detail: s.arabic,
        id: verses[s.id + ":1"][0],
        page: s.page,
      }));
  }, [tab, state.bookmarks, search]);
  function navigate() {
    const input = jump.trim();
    if (/^\d+:\d+$/.test(input) && verses[input]) {
      go(verses[input][0]);
      return;
    }
    const p = Number(input);
    if (/^\d+$/.test(input) && p >= 1 && p <= pageCount) go(pageRange(p).first);
    else setError("Enter a page from 1 to 847 or a Surah:ayah, such as 2:255.");
  }
  return (
    <View style={[shared.content, { flex: 1 }]}>
      <View style={{ paddingVertical: 16, gap: 10 }}>
        <View style={shared.row}>
          <Field
            accessibilityLabel="Page or ayah"
            placeholder="Page or Surah:ayah"
            value={jump}
            onChangeText={(v) => {
              setJump(v);
              setError("");
            }}
            onSubmitEditing={navigate}
            style={{ flex: 1 }}
          />
          <Action secondary onPress={navigate}>
            Go
          </Action>
        </View>
        {!!error && <Label accessibilityRole="alert">{error}</Label>}
        <View style={[shared.row, { gap: 20, paddingVertical: 8 }]}>
          {["Surahs", "Juz", "Bookmarks"].map((t) => (
            <Pressable
              key={t}
              accessibilityRole="tab"
              accessibilityState={{ selected: t === tab }}
              onPress={() => setTab(t)}
              style={{
                minHeight: 40,
                justifyContent: "center",
                borderBottomWidth: 2,
                borderColor: t === tab ? colors.accent : "transparent",
              }}
            >
              <Label
                style={{
                  fontFamily: fonts.medium,
                  color: t === tab ? colors.accent : colors.muted,
                }}
              >
                {t}
              </Label>
            </Pressable>
          ))}
        </View>
        {tab === "Surahs" && (
          <Field
            accessibilityLabel="Search Surahs"
            placeholder="Search by name or number"
            value={search}
            onChangeText={setSearch}
          />
        )}
      </View>
      <FlatList
        keyboardShouldPersistTaps="handled"
        data={items}
        keyExtractor={(i) => String(i.id)}
        renderItem={({ item }) => (
          <Row
            title={item.title}
            detail={item.detail}
            end={"p. " + item.page}
            active={item.page === state.page}
            onPress={() => go(item.id)}
          />
        )}
        ListEmptyComponent={
          <Label muted>
            {tab === "Bookmarks"
              ? "Bookmark a word or page in the reader to find it here."
              : "No matching Surahs."}
          </Label>
        }
      />
    </View>
  );
}
