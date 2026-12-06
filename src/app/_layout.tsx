import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { ActivityIndicator, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppProvider, useApp } from "@/state/app-state";
import { useReducedMotion } from "@/components/reduced-motion";
import { palettes } from "@/theme";
function Navigation() {
  const { colors, ready, state } = useApp();
  const reduced = useReducedMotion();
  if (!ready)
    return <ActivityIndicator style={{ flex: 1 }} color={colors.accent} />;
  return (
    <View style={{ flex: 1, backgroundColor: colors.tint }}>
      <StatusBar style={state.theme === "dark" ? "light" : "dark"} />
      <View
        style={{
          flex: 1,
          width: "100%",
          maxWidth: 720,
          alignSelf: "center",
          backgroundColor: colors.background,
        }}
      >
        <Stack
          screenOptions={{
            contentStyle: { backgroundColor: colors.background },
            headerStyle: { backgroundColor: colors.background },
            headerTintColor: colors.ink,
            headerShadowVisible: false,
            animation: reduced ? "none" : "default",
            headerBackTitle: "Mushaf",
          }}
        >
          <Stack.Screen name="index" options={{ headerShown: false }} />
          <Stack.Screen
            name="library"
            options={{
              title: "Quran library",
              animation: reduced ? "none" : "slide_from_bottom",
            }}
          />
          <Stack.Screen name="activity" options={{ title: "Activity" }} />
          <Stack.Screen
            name="diagnostics"
            options={{ title: "Developer diagnostics" }}
          />
          <Stack.Screen name="settings" options={{ title: "Settings" }} />
          <Stack.Screen name="revision" options={{ title: "Revision" }} />
          <Stack.Screen
            name="session-summary"
            options={{ title: "Session summary" }}
          />
        </Stack>
      </View>
    </View>
  );
}
export default function Layout() {
  const [loaded, error] = useFonts({
    DMSans_400Regular: require("@expo-google-fonts/dm-sans/400Regular/DMSans_400Regular.ttf"),
    DMSans_500Medium: require("@expo-google-fonts/dm-sans/500Medium/DMSans_500Medium.ttf"),
    DMSans_700Bold: require("@expo-google-fonts/dm-sans/700Bold/DMSans_700Bold.ttf"),
    Lora_500Medium: require("@expo-google-fonts/lora/500Medium/Lora_500Medium.ttf"),
    IndoPak: require("../../assets/fonts/indopak-nastaleeq.ttf"),
  });
  if (error)
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 32 }}>
        <Text>
          The Mushaf font could not load. Please restart the app to preserve
          correct Quran rendering.
        </Text>
      </View>
    );
  if (!loaded)
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          backgroundColor: palettes.ivory.background,
        }}
      >
        <ActivityIndicator color={palettes.ivory.accent} />
      </View>
    );
  return (
    <SafeAreaProvider>
      <AppProvider>
        <Navigation />
      </AppProvider>
    </SafeAreaProvider>
  );
}
