import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type TextProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "@/state/app-state";
import { fonts, sizes, space } from "@/theme";
import { Icon, IconName } from "./icon";
import { useReducedMotion } from "./reduced-motion";
import type { ReactNode } from "react";
export function Label({
  style,
  muted = false,
  ...props
}: TextProps & { muted?: boolean }) {
  const { colors } = useApp();
  return (
    <Text
      {...props}
      style={[
        {
          fontFamily: fonts.regular,
          fontSize: sizes.body,
          color: muted ? colors.muted : colors.text,
        },
        style,
      ]}
    />
  );
}
export function IconButton({
  name,
  label,
  onPress,
  active = false,
  disabled = false,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
  active?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled, selected: active }}
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.iconButton,
        {
          backgroundColor: active ? colors.tint : "transparent",
          opacity: disabled ? 0.3 : pressed ? 0.5 : 1,
        },
      ]}
    >
      <Icon
        name={name}
        color={colors.ink}
        filled={active && name === "bookmark"}
      />
    </Pressable>
  );
}
export function Action({
  children,
  onPress,
  secondary = false,
  disabled = false,
}: {
  children: ReactNode;
  onPress: () => void;
  secondary?: boolean;
  disabled?: boolean;
}) {
  const { colors } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        {
          backgroundColor: secondary ? colors.tint : colors.ink,
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
      ]}
    >
      <Label
        style={{
          color: secondary ? colors.ink : colors.background,
          fontFamily: fonts.medium,
          textAlign: "center",
        }}
      >
        {children}
      </Label>
    </Pressable>
  );
}
export function Sheet({
  open,
  close,
  title,
  children,
}: {
  open: boolean;
  close: () => void;
  title: string;
  children: ReactNode;
}) {
  const { colors } = useApp();
  const { width, height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();

  return (
    <Modal
      transparent
      visible={open}
      animationType={reduced ? "none" : "fade"}
      onRequestClose={close}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "flex-end",
          alignItems: "center",
          backgroundColor: "#101E1B55",
        }}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          accessibilityLabel="Dismiss"
          onPress={close}
        />
        <View
          accessibilityViewIsModal
          style={{
            width: Math.min(width, 540),
            maxHeight: height * 0.84,
            padding: 20,
            paddingBottom: Math.max(20, insets.bottom),
            backgroundColor: colors.background,
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
          }}
        >
          <View style={styles.row}>
            <Label
              accessibilityRole="header"
              style={{ flex: 1, fontSize: 24, fontFamily: fonts.display }}
            >
              {title}
            </Label>
            <IconButton label="Close sheet" name="close" onPress={close} />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 14, paddingVertical: 12 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
export function PageHeading({
  title,
  detail,
  trailing,
}: {
  title: string;
  detail?: string;
  trailing?: ReactNode;
}) {
  return (
    <View
      style={{ paddingTop: space.lg, paddingBottom: space.lg, gap: space.sm }}
    >
      <View style={styles.row}>
        <Label
          accessibilityRole="header"
          style={{ fontFamily: fonts.medium, fontSize: sizes.heading, flex: 1 }}
        >
          {title}
        </Label>
        {trailing}
      </View>
      {detail && (
        <Label muted style={{ lineHeight: 22 }}>
          {detail}
        </Label>
      )}
    </View>
  );
}
export const shared = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.md },
  screen: { flex: 1 },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxl },
  section: { gap: space.lg, marginVertical: space.lg },
  kicker: {
    fontSize: sizes.caption,
    letterSpacing: 1.6,
    fontFamily: fonts.bold,
  },
  divider: { height: 1, marginVertical: space.lg },
});
const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 22,
  },
  action: {
    minHeight: 50,
    padding: space.lg,
    borderRadius: 16,
    borderCurve: "continuous",
    justifyContent: "center",
  },
});
