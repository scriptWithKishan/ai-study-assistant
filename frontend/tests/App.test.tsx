import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/App";

function setupFetchMock() {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input.toString();

    if (url.endsWith("/healthz")) {
      return new Response(
        JSON.stringify({
          status: "ok",
          service: "gapfinder-api",
          version: "0.1.0",
          environment: "development",
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    if (url.endsWith("/readyz")) {
      return new Response(
        JSON.stringify({
          status: "ready",
          data_dir_ready: true,
          chroma_dir_ready: true,
          upload_dir_ready: true,
          llm_configured: true,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    throw new Error(`Unexpected API call: ${url}`);
  });
}

beforeEach(() => {
  vi.restoreAllMocks();
  window.history.pushState({}, "", "/");
});

afterEach(() => {
  cleanup();
});

describe("App", () => {
  it("renders diagnostic overview with Study Doctor workflow, tier previews, and live telemetry", async () => {
    const fetchSpy = setupFetchMock();
    render(<App />);

    expect(screen.getByText("GapFinder AI")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Diagnostic Workspace Overview" })).toBeTruthy();
    expect(screen.getByText(/Diagnose knowledge gaps/i)).toBeTruthy();

    expect(screen.getByText("WEAK")).toBeTruthy();
    expect(screen.getByText("MEDIUM")).toBeTruthy();
    expect(screen.getByText("STRONG")).toBeTruthy();
    expect(screen.getByText("UNATTEMPTED")).toBeTruthy();
    expect(screen.getAllByText(/Thermodynamics_Notes\.pdf/).length).toBeGreaterThan(0);

    await waitFor(() => {
      expect(screen.getByText("gapfinder-api")).toBeTruthy();
      expect(screen.getByText("Configured")).toBeTruthy();
    });

    const calledUrls = fetchSpy.mock.calls.map(([req]) => String(req));
    expect(calledUrls.some((url) => url.includes("/api/v1"))).toBe(false);
  });

  it("navigates across all 6 workflow routes without calling unimplemented /api/v1 endpoints", async () => {
    const fetchSpy = setupFetchMock();
    const user = userEvent.setup();
    render(<App />);

    const nav = screen.getByRole("navigation", { name: "Diagnostic study loop" });

    const routeChecks: Array<{ linkPattern: RegExp; expectedHeading: string }> = [
      { linkPattern: /Materials/i, expectedHeading: "Study Materials & Ingestion" },
      { linkPattern: /Topic Map/i, expectedHeading: "Syllabus Topic Map & Weightage" },
      { linkPattern: /Diagnostic Quiz/i, expectedHeading: "Grounded Diagnostic Quiz" },
      { linkPattern: /Gap Report/i, expectedHeading: "Diagnostic Gap Report" },
      { linkPattern: /Revision Plan/i, expectedHeading: "Adaptive Revision Plan" },
      { linkPattern: /Progress/i, expectedHeading: "Mastery & Progress Dashboard" },
    ];

    for (const { linkPattern, expectedHeading } of routeChecks) {
      const link = within(nav).getByRole("link", { name: linkPattern });
      await user.click(link);
      expect(screen.getByRole("heading", { level: 1, name: expectedHeading })).toBeTruthy();
      expect(link.getAttribute("aria-current")).toBe("page");
    }

    const calledUrls = fetchSpy.mock.calls.map(([req]) => String(req));
    expect(calledUrls.every((url) => url.endsWith("/healthz") || url.endsWith("/readyz"))).toBe(
      true
    );
  });
});
