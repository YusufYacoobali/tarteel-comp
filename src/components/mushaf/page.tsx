import { memo, useMemo } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import type { MushafLine } from "@/data/mushaf-parser";
import type { Passage, Issue } from "@/services/recitation-engine";
import { basmala, readPage, surahs } from "@/services/quran-repository";
import { fitPageFont } from "@/services/reader-layout";
import { palettes, fonts, type ThemeName } from "@/theme";

import { emptyMemory, visible, type Memory } from "@/services/memorisation";
export interface Highlights {
  passage?: Passage;
  memory: Memory;
  warnings: boolean;
  peek: boolean;
  current: number[];
  issues: ReadonlyMap<number, Issue>;
}
export const noHighlights: Highlights = {
  memory: emptyMemory(),
  warnings: true,
  peek: false,
  current: [],
  issues: new Map(),
};
type Touch = { select: (id: number) => void; toggle: () => void };
const AyahRow = memo(
  function AyahRow({
    line,
    size,
    height,
    theme,
    paint,
    select,
    toggle,
  }: {
    line: MushafLine;
    size: number;
    height: number;
    theme: ThemeName;
    paint: Highlights;
  } & Touch) {
    const colors = palettes[theme];
    // Native text shapes every supplied word, including attached internal spaces and pause signs.
    return (
      <View
        testID={"mushaf-line-" + line.number}
        style={{
          height,
          direction: "ltr",
          flexDirection: "row-reverse",
          alignItems: "center",
          justifyContent: line.centered ? "center" : "space-between",
          columnGap: line.centered ? size * 0.18 : 0,
        }}
      >
        {line.words.map((w) => {
          const hidden =
            !w.marker &&
            paint.passage &&
            !paint.peek &&
            w.id >= paint.passage.first &&
            w.id <= paint.passage.last &&
            !visible(paint.memory, w.id, paint.issues.get(w.id));
          const issue = paint.warnings ? paint.issues.get(w.id) : undefined,
            current = paint.current.includes(w.id);
          return (
            <View key={w.key} style={{ flexShrink: 0 }}>
              <Text
                testID={"word-" + w.key}
                accessible={!hidden}
                importantForAccessibility={
                  hidden ? "no-hide-descendants" : "auto"
                }
                accessibilityElementsHidden={!!hidden}
                aria-hidden={!!hidden}
                accessibilityLabel={hidden ? "Hidden word" : w.text}
                allowFontScaling={false}
                numberOfLines={1}
                selectable={!hidden}
                onPress={toggle}
                onLongPress={() => select(w.id)}
                style={{
                  direction: "rtl",
                  fontSize: size,
                  fontFamily: fonts.arabic,
                  includeFontPadding: false,
                  color: hidden
                    ? "transparent"
                    : issue?.kind === "wrong_word"
                      ? colors.danger
                      : colors.ink,
                  backgroundColor: current ? colors.tint : "transparent",
                }}
              >
                {w.text}
              </Text>
              {issue && (
                <View
                  pointerEvents="none"
                  accessible={false}
                  style={[
                    {
                      position: "absolute",
                      backgroundColor: colors.danger,
                      bottom: 1,
                    },
                    issue.kind === "added_word"
                      ? {
                          left: 0,
                          top: "42%",
                          height: 5,
                          width: 5,
                          borderRadius: 3,
                        }
                      : {
                          left: 2,
                          right: 2,
                          height:
                            issue.kind === "omitted_word"
                              ? 2
                              : issue.kind === "skipped_passage"
                                ? 5
                                : 1,
                          width:
                            issue.kind === "skipped_passage" ? 7 : undefined,
                        },
                  ]}
                />
              )}
            </View>
          );
        })}
      </View>
    );
  },
  (before, after) => {
    if (
      before.paint.warnings !== after.paint.warnings ||
      before.line !== after.line ||
      before.theme !== after.theme ||
      before.size !== after.size ||
      before.height !== after.height ||
      before.select !== after.select ||
      before.toggle !== after.toggle
    )
      return false;
    if (before.paint === after.paint) return true;
    const hidden = (p: Highlights, id: number) =>
      !!p.passage &&
      !p.peek &&
      id >= p.passage.first &&
      id <= p.passage.last &&
      !visible(p.memory, id, p.issues.get(id));
    return before.line.words.every(
      (w) =>
        hidden(before.paint, w.id) === hidden(after.paint, w.id) &&
        before.paint.current.includes(w.id) ===
          after.paint.current.includes(w.id) &&
        before.paint.issues.get(w.id) === after.paint.issues.get(w.id),
    );
  },
);
export const Page = memo(function Page({
  number,
  width,
  height,
  theme,
  roomy,
  paint,
  select,
  toggle,
}: {
  number: number;
  width: number;
  height: number;
  theme: ThemeName;
  roomy: boolean;
  paint: Highlights;
} & Touch) {
  const colors = palettes[theme],
    page = readPage(number),
    inner = Math.max(1, width - 36);
  const rowHeight = roomy
    ? Math.max(60, height / 13)
    : Math.min(
        height / Math.max(page.lines.length, 9),
        (height / 13) * (page.lines.length < 10 ? 1.22 : 1),
      );
  const size = useMemo(
    () =>
      fitPageFont(
        inner * 0.98,
        rowHeight,
        page.lines
          .filter((l) => l.type === "ayah")
          .map((l) => ({ width: l.width, height: 160 })),
      ),
    [inner, rowHeight, page],
  );
  const content = (
    <View
      testID={"mushaf-page-" + number}
      style={{
        width,
        paddingHorizontal: 18,
        justifyContent: "center",
        minHeight: height,
      }}
    >
      <Pressable
        accessible={false}
        onPress={toggle}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      {page.lines.map((line) =>
        line.type === "ayah" ? (
          <AyahRow
            key={line.number}
            line={line}
            height={rowHeight}
            size={size}
            theme={theme}
            paint={
              line.words.some(
                (w) =>
                  paint.current.includes(w.id) ||
                  paint.issues.has(w.id) ||
                  (paint.passage &&
                    w.id >= paint.passage.first &&
                    w.id <= paint.passage.last),
              )
                ? paint
                : noHighlights
            }
            toggle={toggle}
            select={select}
          />
        ) : line.type === "surah_name" ? (
          <Pressable
            key={line.number}
            onPress={toggle}
            style={{
              height: rowHeight,
              alignItems: "center",
              justifyContent: "center",
              flexDirection: "row",
              gap: 14,
            }}
          >
            <View
              style={{
                height: 1,
                width: inner * 0.17,
                backgroundColor: colors.gold,
                opacity: 0.5,
              }}
            />
            <Text
              allowFontScaling={false}
              style={{
                fontFamily: fonts.arabic,
                color: colors.ink,
                fontSize: Math.min(rowHeight * 0.55, size * 1.12),
              }}
            >
              سورة {surahs[line.surah! - 1].arabic}
            </Text>
            <View
              style={{
                height: 1,
                width: inner * 0.17,
                backgroundColor: colors.gold,
                opacity: 0.5,
              }}
            />
          </Pressable>
        ) : (
          <Text
            key={line.number}
            allowFontScaling={false}
            onPress={toggle}
            style={{
              height: rowHeight,
              lineHeight: rowHeight,
              textAlign: "center",
              color: colors.ink,
              fontSize: size,
              fontFamily: fonts.arabic,
            }}
          >
            {basmala}
          </Text>
        ),
      )}
    </View>
  );
  return roomy ? (
    <ScrollView
      style={{ width, height }}
      contentContainerStyle={{ flexGrow: 1 }}
    >
      {content}
    </ScrollView>
  ) : (
    content
  );
});
