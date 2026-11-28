import { Activity, AlertTriangle, CheckCircle2, CircleDashed } from "lucide-react";

export type DiagnosticTier = "WEAK" | "MEDIUM" | "STRONG" | "UNATTEMPTED";

export interface DiagnosticBadgeProps {
  tier: DiagnosticTier;
  accuracyPct?: number | null;
  size?: "sm" | "md";
  className?: string;
}

const TIER_CONFIG: Record<
  DiagnosticTier,
  {
    label: string;
    thresholdHint: string;
    classes: string;
    Icon: typeof AlertTriangle;
  }
> = {
  WEAK: {
    label: "WEAK",
    thresholdHint: "Below 50% accuracy",
    classes: "border-weak-border bg-weak-bg text-weak",
    Icon: AlertTriangle,
  },
  MEDIUM: {
    label: "MEDIUM",
    thresholdHint: "50% to 79% accuracy",
    classes: "border-medium-border bg-medium-bg text-medium",
    Icon: Activity,
  },
  STRONG: {
    label: "STRONG",
    thresholdHint: "80% or higher accuracy",
    classes: "border-strong-border bg-strong-bg text-strong",
    Icon: CheckCircle2,
  },
  UNATTEMPTED: {
    label: "UNATTEMPTED",
    thresholdHint: "Not yet assessed",
    classes: "border-unattempted-border bg-unattempted-bg text-unattempted",
    Icon: CircleDashed,
  },
};

export function DiagnosticBadge({
  tier,
  accuracyPct,
  size = "md",
  className = "",
}: DiagnosticBadgeProps) {
  const config = TIER_CONFIG[tier];
  const { Icon } = config;
  const sizeClasses =
    size === "sm" ? "px-2 py-0.5 text-[11px] gap-1" : "px-2.5 py-1 text-xs gap-1.5";
  const iconSize = size === "sm" ? "h-3 w-3" : "h-3.5 w-3.5";

  const hasAccuracy = typeof accuracyPct === "number" && Number.isFinite(accuracyPct);
  const formattedAccuracy = hasAccuracy ? `${Math.round(accuracyPct)}%` : null;

  return (
    <span
      className={`inline-flex items-center rounded-full border font-semibold tracking-wide ${config.classes} ${sizeClasses} ${className}`.trim()}
      title={
        formattedAccuracy
          ? `${config.label} (${formattedAccuracy} — ${config.thresholdHint})`
          : `${config.label} (${config.thresholdHint})`
      }
      data-tier={tier}
    >
      <Icon className={`${iconSize} shrink-0`} aria-hidden="true" />
      <span>{config.label}</span>
      {formattedAccuracy !== null && (
        <>
          <span aria-hidden="true" className="opacity-50">
            ·
          </span>
          <span className="tabular-nums font-bold">{formattedAccuracy}</span>
        </>
      )}
    </span>
  );
}
