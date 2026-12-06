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
  const address = (w?: import("@tilawa/core").WordRef | null) =>
    w ? [w.surah, w.ayah, w.word].join(":") : "Unavailable";
  const rows = [
    ["Hifdh", d.hifdh?.state ?? "acquiring"],
    [
      "Anchor / expected / heard",
      [d.hifdh?.anchor, d.hifdh?.next, d.hifdh?.observed]
        .map(address)
        .join(" / "),
    ],
    ["Audible onset to first lock", value(d.acquisitionMs, " ms")],
    ["First lock (audio clock)", value(d.firstLockAudioMs, " ms")],
    ["ONNX CPU threads", value(d.threads)],
    [
      "Confirmed deviations / vowel warnings",
      (d.deviations ?? 0) + " / " + (d.vowelWarnings ?? 0),
    ],
    ...["onnx", "features", "decode", "tracker", "checker"].map((k) => {
      const stage = d.stageMs?.[k];
      return [k + " mean", value(stage && stage.total / stage.count, " ms", 2)];
    }),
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
    ["Evidence to reader commit", value(d.evidenceToRenderCommitMs, " ms")],
    ["Event to reader commit", value(d.renderCommitMs, " ms")],
    [
      "Native dispatch / JS receive age",
      value(a?.nativeDispatchMs, " ms") + " / " + value(a?.receiveAgeMs, " ms"),
    ],
    ["Evidence to app event", value(d.highlightEventDelayMs, " ms")],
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
