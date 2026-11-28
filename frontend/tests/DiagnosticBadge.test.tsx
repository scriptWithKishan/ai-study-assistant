import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DiagnosticBadge, type DiagnosticTier } from "../src/components/DiagnosticBadge";

afterEach(() => {
  cleanup();
});

describe("DiagnosticBadge", () => {
  it.each<{ tier: DiagnosticTier; accuracyPct?: number; expectedClass: string }>([
    { tier: "WEAK", accuracyPct: 38, expectedClass: "text-weak" },
    { tier: "MEDIUM", accuracyPct: 67, expectedClass: "text-medium" },
    { tier: "STRONG", accuracyPct: 92, expectedClass: "text-strong" },
    { tier: "UNATTEMPTED", expectedClass: "text-unattempted" },
  ])("renders $tier badge with semantic styling", ({ tier, accuracyPct, expectedClass }) => {
    render(<DiagnosticBadge tier={tier} accuracyPct={accuracyPct} />);

    const label = screen.getByText(tier);
    const badge = label.closest("[data-tier]");
    expect(badge).toBeTruthy();
    expect(badge?.getAttribute("data-tier")).toBe(tier);
    expect(badge?.className).toContain(expectedClass);

    if (typeof accuracyPct === "number") {
      const pctElement = screen.getByText(`${accuracyPct}%`);
      expect(pctElement.className).toContain("tabular-nums");
    }
  });

  it("omits percentage readout when accuracyPct is null or undefined", () => {
    render(<DiagnosticBadge tier="UNATTEMPTED" accuracyPct={null} />);
    expect(screen.getByText("UNATTEMPTED")).toBeTruthy();
    expect(screen.queryByText(/%/)).toBeNull();
  });
});
