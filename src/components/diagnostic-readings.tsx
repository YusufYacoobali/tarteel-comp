import { View } from "react-native";
import { Label, shared } from "./ui";
import type { DiagnosticsReport } from "../services/diagnostics";
function value(n: number | null | undefined, unit = "", digits = 0) {
  return typeof n !== "number" || !Number.isFinite(n)
    ? "Unavailable"
    : n.toFixed(digits) + unit;
}
export function DiagnosticReadings({ data: d }: { data: DiagnosticsReport }) {
  const a = d.audio;
  const rows = [
    [
      "Selected / loaded tier",
      d.tier + " / " + (d.loadedTier ?? "Unavailable"),
    ],
    ["Model", d.model ?? "Unavailable"],
    [
      "SDK / reference",
      [d.sdk, d.reference].filter(Boolean).join(" / ") || "Unavailable",
    ],
    ["Execution provider", d.provider ?? "Unavailable"],
    [
      "Initialisation / warm-up",
      value(d.initMs, " ms") + " / " + value(d.warmMs, " ms"),
    ],
    [
      "Captured / processed",
      value(a && a.capturedMs / 1000, " s", 1) +
        " / " +
        value(a && a.processedMs / 1000, " s", 1),
    ],
    [
      "Queue / peak queue",
      value(a?.queueMs, " ms") + " / " + value(a?.peakQueueMs, " ms"),
    ],
    ["Inference real-time factor", value(a?.rtf, "", 2)],
    [
      "Mean / median / p95 block time",
      [a?.averageMs, a?.medianMs, a?.p95Ms]
        .map((x) => value(x, " ms"))
        .join(" / "),
    ],
    ["Capture to highlight event", value(d.highlightEventDelayMs, " ms")],
    ["Last confirmation delay", value(d.confirmedWarningDelayMs, " ms")],
    [
      "Accepted / processed / missing frames",
      [a?.acceptedFrames, a?.processedFrames, a?.missingFrames]
        .map((x) => value(x))
        .join(" / "),
    ],
    ["Tracker", d.tracking ?? "Unavailable"],
    [
      "Locked / ambiguous / lost / acquiring",
      [
        d.trackingMs.locked,
        d.trackingMs.ambiguous,
        d.trackingMs.lost,
        d.trackingMs.acquiring,
      ]
        .map((x) => value(x / 1000, " s", 1))
        .join(" / "),
    ],
    [
      "Peak process memory (PSS)",
      value(
        d.peakPssBytes == null ? null : d.peakPssBytes / 1048576,
        " MiB",
        1,
      ),
    ],
    ["CPU (one core = 100%)", value(d.cpuPercentOfOneCore, "%", 1)],
    [
      "Battery before / after",
      value(d.before?.batteryPercent, "%") +
        " / " +
        value(d.after?.batteryPercent, "%"),
    ],
    [
      "Android thermal status before / after",
      value(d.before?.thermalStatus) + " / " + value(d.after?.thermalStatus),
    ],
  ];
  return (
    <View style={shared.section}>
      {rows.map(([label, reading]) => (
        <View key={label}>
          <Label muted>{label}</Label>
          <Label selectable>{reading}</Label>
        </View>
      ))}
    </View>
  );
}
