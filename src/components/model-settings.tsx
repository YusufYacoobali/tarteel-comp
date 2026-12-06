import { useCallback, useEffect, useRef, useState } from "react";
import { View, Switch } from "react-native";
import { router } from "expo-router";
import { Action, Label, shared } from "./ui";
import { Row } from "./fields";
import { useApp } from "../state/app-state";
import { downloadSize, models, type Tier } from "../services/model-registry";
import {
  installedBytes,
  removeModel,
  ensureFiles,
} from "../services/model-storage";
export function ModelSettings() {
  const { state, update } = useApp();
  const [sizes, setSizes] = useState(() => ({
      lite: installedBytes("lite"),
      full: installedBytes("full"),
    })),
    [busy, setBusy] = useState<Tier | null>(null),
    [message, setMessage] = useState("");
  const controller = useRef<AbortController | null>(null);
  const refresh = useCallback(
    () =>
      setSizes({ lite: installedBytes("lite"), full: installedBytes("full") }),
    [],
  );
  useEffect(() => {
    return () => controller.current?.abort();
  }, []);
  async function manage(
    tier: Tier,
    action: "select" | "download" | "delete" | "redownload",
  ) {
    if (controller.current) return;
    const c = new AbortController();
    controller.current = c;
    setBusy(tier);
    setMessage("");
    try {
      if (action !== "download") {
        const { modelManager } = await import("../services/tilawa-engine");
        await modelManager.releaseIdle(true);
      }
      if (action === "select") update({ tier });
      if (action === "delete" || action === "redownload") removeModel(tier);
      if (action === "download" || action === "redownload")
        await ensureFiles(
          c.signal,
          (bytes, stage) =>
            setMessage(
              stage +
                " · " +
                (bytes / 1e6).toFixed(1) +
                " / " +
                (downloadSize(tier) / 1e6).toFixed(1) +
                " MB",
            ),
          tier,
        );
    } catch (e) {
      setMessage(String(e));
    } finally {
      refresh();
      controller.current = null;
      setBusy(null);
    }
  }
  return (
    <View style={shared.section}>
      <Label style={shared.kicker}>AI MODEL</Label>
      {(["lite", "full"] as const).map((tier) => {
        const installed = sizes[tier] === downloadSize(tier);
        return (
          <View key={tier} style={shared.section}>
            <Label>
              {tier === "lite" ? "Lite" : "Full"} ·{" "}
              {state.tier === tier ? "Selected" : "Available"} ·{" "}
              {installed ? "Downloaded" : "Not downloaded"}
            </Label>
            <Label muted>
              {tier === "lite"
                ? "Recommended for most phones. Lower memory and processing requirements."
                : "Larger model with higher memory and processing requirements."}{" "}
              {(models[tier].bytes / 1e6).toFixed(1)} MB plus a shared 8.5 MB
              reference.
            </Label>
            {state.tier !== tier && (
              <Action
                secondary
                disabled={!!busy}
                onPress={() => void manage(tier, "select")}
              >
                Select {tier}
              </Action>
            )}
            <View style={shared.row}>
              <Action
                secondary
                disabled={!!busy}
                onPress={() =>
                  void manage(tier, installed ? "redownload" : "download")
                }
              >
                {installed ? "Redownload" : "Download"}
              </Action>
              {installed && (
                <Action
                  secondary
                  disabled={!!busy}
                  onPress={() => void manage(tier, "delete")}
                >
                  Delete
                </Action>
              )}
            </View>
          </View>
        );
      })}
      {!!message && <Label accessibilityLiveRegion="polite">{message}</Label>}
      {busy && (
        <Action secondary onPress={() => controller.current?.abort()}>
          Cancel setup
        </Action>
      )}
      <View style={shared.row}>
        <Label style={{ flex: 1 }}>Visual mistake warnings</Label>
        <Switch
          value={state.visualWarnings}
          onValueChange={(visualWarnings) => update({ visualWarnings })}
        />
      </View>
      <View style={shared.row}>
        <Label style={{ flex: 1 }}>Vibrate on confirmed mistakes</Label>
        <Switch
          value={state.vibrate}
          onValueChange={(vibrate) => update({ vibrate })}
        />
      </View>
      <Row
        title="Developer diagnostics"
        detail="Inspect sessions and compare models with a WAV file."
        onPress={() => router.push("/diagnostics")}
      />
    </View>
  );
}
