import { Pressable, TextInput, View, type TextInputProps } from "react-native";
import { Icon, type IconName } from "./icon";
import { Label, shared } from "./ui";
import { useApp } from "@/state/app-state";
import { fonts } from "@/theme";
export function Field(props: TextInputProps) {
  const { colors } = useApp();
  return (
    <TextInput
      {...props}
      placeholderTextColor={colors.muted}
      style={[
        {
          minHeight: 46,
          backgroundColor: colors.tint,
          borderRadius: 10,
          paddingHorizontal: 14,
          color: colors.ink,
          fontSize: 16,
          fontFamily: fonts.regular,
        },
        props.style,
      ]}
    />
  );
}
export function Row({
  title,
  detail,
  end,
  onPress,
  icon,
  active = false,
}: {
  title: string;
  detail?: string;
  end?: string;
  onPress: () => void;
  icon?: IconName;
  active?: boolean;
}) {
  const { colors } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        shared.row,
        { paddingVertical: 12, minHeight: 52, opacity: pressed ? 0.6 : 1 },
      ]}
    >
      {icon && <Icon name={icon} color={colors.accent} />}
      <View style={{ flex: 1, gap: 3 }}>
        <Label
          style={{
            fontFamily: active ? fonts.bold : fonts.medium,
            color: active ? colors.accent : colors.ink,
          }}
        >
          {title}
        </Label>
        {detail && (
          <Label muted style={{ fontSize: 13 }}>
            {detail}
          </Label>
        )}
      </View>
      {end && <Label muted>{end}</Label>}
      <Icon name="arrow" size={16} color={colors.muted} />
    </Pressable>
  );
}
