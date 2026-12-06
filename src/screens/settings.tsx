import {
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Switch,
  View,
} from "react-native";
import { useEffect, useState } from "react";
import { router } from "expo-router";
import { Row } from "@/components/fields";
import { useApp } from "@/state/app-state";
import { Label, shared, Action, IconButton, Sheet } from "@/components/ui";
import { Icon } from "@/components/icon";
import { fonts, palettes, sizes, space, ThemeName } from "@/theme";
export default function Settings() {
  const { state, colors, update, storageError } = useApp();
  const [bytes, setBytes] = useState(0),
    [deleteOpen, setDelete] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (Platform.OS !== "web")
      void import("@/services/model-storage")
        .then((m) => setBytes(m.installedBytes()))
        .catch((e) => setError(String(e)));
  }, []);
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={shared.content}
    >
      {!!storageError && (
        <Label accessibilityRole="alert" style={{ color: colors.danger }}>
          {storageError}
        </Label>
      )}
      <View style={shared.section}>
        <Label style={[shared.kicker, { color: colors.muted }]}>
          APPEARANCE
        </Label>
        <View style={[shared.row, { gap: 12 }]}>
          {(["ivory", "white", "dark"] as ThemeName[]).map((theme) => (
            <Pressable
              accessibilityRole="radio"
              accessibilityState={{ checked: state.theme === theme }}
              accessibilityLabel={`${theme} theme`}
              key={theme}
              onPress={() => update({ theme })}
              style={{ flex: 1, gap: 12, alignItems: "center" }}
            >
              <View
                style={{
                  width: "100%",
                  height: 96,
                  padding: 12,
                  backgroundColor: palettes[theme].background,
                  borderWidth: 1,
                  borderColor:
                    state.theme === theme ? colors.accent : colors.line,
                  borderRadius: 16,
                  gap: 8,
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Icon
                  name={theme === "dark" ? "moon" : "sun"}
                  size={24}
                  color={palettes[theme].ink}
                />
                <View
                  style={{
                    width: "60%",
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: palettes[theme].ink,
                    opacity: 0.3,
                  }}
                />
                <View
                  style={{
                    width: "40%",
                    height: 3,
                    borderRadius: 2,
                    backgroundColor: palettes[theme].ink,
                    opacity: 0.2,
                  }}
                />
              </View>
              <Label
                style={{
                  fontSize: sizes.small,
                  fontFamily:
                    state.theme === theme ? fonts.bold : fonts.regular,
                }}
              >
                {theme === "ivory"
                  ? "Ivory"
                  : theme === "white"
                    ? "White"
                    : "Dark"}
              </Label>
            </Pressable>
          ))}
        </View>
      </View>
      <View style={[shared.divider, { backgroundColor: colors.line }]} />
      <View style={shared.section}>
        <Label style={[shared.kicker, { color: colors.muted }]}>MUSHAF</Label>
        <View style={shared.row}>
          <View style={{ flex: 1, gap: 6 }}>
            <Label style={{ fontFamily: fonts.medium }}>
              IndoPak · 13 lines
            </Label>
            <Label muted style={{ fontSize: sizes.small }}>
              Taj Company edition · Hafs
            </Label>
          </View>
          <Icon name="check" color={colors.accent} />
        </View>
        <View style={[shared.row, { marginTop: 12 }]}>
          <View style={{ flex: 1, gap: 5 }}>
            <Label>Roomier reading</Label>
            <Label muted style={{ fontSize: sizes.small }}>
              More space between lines. Scroll to read.
            </Label>
          </View>
          <Switch
            accessibilityLabel="Roomier reading"
            value={state.largeText}
            onValueChange={(largeText) => update({ largeText })}
          />
        </View>
      </View>
      <View style={[shared.divider, { backgroundColor: colors.line }]} />
      <View style={shared.section}>
        <Label style={[shared.kicker, { color: colors.muted }]}>
          DAILY GOAL
        </Label>
        <View style={shared.row}>
          <Label style={{ flex: 1 }}>Recording goal</Label>
          <Label style={{ color: colors.accent, fontFamily: fonts.medium }}>
            {state.goal} minutes
          </Label>
        </View>
        <View style={shared.row}>
          <IconButton
            name="minus"
            label="Decrease daily goal"
            disabled={state.goal <= 5}
            onPress={() => update({ goal: state.goal - 5 })}
          />
          <IconButton
            name="plus"
            label="Increase daily goal"
            disabled={state.goal >= 60}
            onPress={() => update({ goal: state.goal + 5 })}
          />
        </View>
        <Label muted style={{ fontSize: sizes.small, lineHeight: 21 }}>
          Recorded recitation time counts toward this goal.
        </Label>
      </View>
      <View style={[shared.divider, { backgroundColor: colors.line }]} />
      <View style={shared.section}>
        <Label style={shared.kicker}>RECITATION</Label>
        <View style={shared.row}>
          <Label style={{ flex: 1 }}>Automatically follow recitation</Label>
          <Switch
            accessibilityLabel="Automatic recitation following"
            value={state.autoFollow}
            onValueChange={(autoFollow) => update({ autoFollow })}
          />
        </View>
        <View style={shared.row}>
          <Label style={{ flex: 1 }}>Save audio during AI sessions</Label>
          <Switch
            accessibilityLabel="Save a local recording"
            value={state.saveAudio}
            onValueChange={(saveAudio) => update({ saveAudio })}
          />
        </View>
        {Platform.OS !== "web" && (
          <>
            <Label>
              Tilawa Lite ·{" "}
              {bytes
                ? (bytes / 1e6).toFixed(1) + " MB stored"
                : "Download on first use"}
            </Label>
            {bytes > 0 && (
              <Action secondary onPress={() => setDelete(true)}>
                Remove downloaded model
              </Action>
            )}
          </>
        )}
        <Row
          title="Manage recordings"
          detail="Replay, rename or delete saved audio."
          icon="listen"
          onPress={() => router.push("/activity")}
        />
      </View>
      <Sheet
        open={deleteOpen}
        title="Remove downloaded model?"
        close={() => setDelete(false)}
      >
        <Label>Listening will require another download.</Label>
        <Action
          onPress={async () => {
            try {
              const m = await import("@/services/model-storage");
              m.removeModel();
              setBytes(0);
            } catch (e) {
              setError(String(e));
            }
            setDelete(false);
          }}
        >
          Remove model and reference
        </Action>
      </Sheet>
      {!!error && <Label accessibilityRole="alert">{error}</Label>}
      <View style={shared.section}>
        <Label style={[shared.kicker, { color: colors.muted }]}>SOURCES</Label>
        <Label style={{ fontFamily: fonts.display, fontSize: sizes.heading }}>
          Quran text and layout
        </Label>
        <Label muted style={{ lineHeight: 24 }}>
          The Taj Company line positions and IndoPak words come from Tarteel’s
          Quranic Universal Library. The reader uses the matching QuranWBW font.
        </Label>
        <Pressable
          accessibilityRole="link"
          onPress={() =>
            void Linking.openURL(
              "https://qul.tarteel.ai/resources/mushaf-layout/313",
            )
          }
          style={[shared.row, { paddingVertical: 8 }]}
        >
          <Label style={{ color: colors.accent, flex: 1 }}>
            Explore the source on QUL
          </Label>
          <Icon name="arrow" size={18} color={colors.accent} />
        </Pressable>
        <Label muted style={{ fontSize: sizes.caption, lineHeight: 19 }}>
          IndoPak text and font: Ayman Siddiqui and R. Siddiqua for QuranWBW.com
          and Quran.com. Provided for Sadaqa-e-Jaria. Do not sell, manipulate,
          distribute without credits, or tamper with these assets.
        </Label>
      </View>
      <View style={shared.section}>
        <Label style={{ fontFamily: fonts.display, fontSize: sizes.heading }}>
          Recitation engine
        </Label>
        <Label muted>
          Tilawa (tilawa.dev), SDK 2.0.2 under MIT. Tilawa v2 model weights
          under CC BY 4.0. Hafs reference from Tanzil (tanzil.net), phonemised
          by quran-transcript.
        </Label>
        <Row
          title="Model credits and training sources"
          onPress={() =>
            void Linking.openURL(
              "https://github.com/YusufYacoobali/tilawa-ai/blob/9ac9e4a01c4424718578d11804b57647273afbb3/NOTICE.md",
            )
          }
        />
      </View>
      <View style={{ paddingVertical: space.xl, gap: 8 }}>
        <Label
          style={{
            fontFamily: fonts.display,
            color: colors.accent,
            textAlign: "center",
            fontSize: sizes.heading,
          }}
        >
          Tilawah: Quran AI
        </Label>
        <Label muted style={{ fontSize: sizes.caption, textAlign: "center" }}>
          Version 0.1.0
        </Label>
        <Label muted style={{ fontSize: sizes.caption, textAlign: "center" }}>
          Independent app · Not affiliated with Tarteel
        </Label>
      </View>
    </ScrollView>
  );
}
