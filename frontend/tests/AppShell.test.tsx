import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../src/components/AppShell";

function mockHealthFetch(options: { ok: boolean }) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    if (!options.ok) {
      throw new Error("Network error");
    }

    if (url.endsWith("/healthz")) {
      return new Response(
        JSON.stringify({
          status: "ok",
          service: "gapfinder-api",
          version: "0.1.0",
          environment: "test",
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
          llm_configured: false,
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      );
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  });
}

function renderShell(initialEntry = "/") {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AppShell>
          <div>Shell body</div>
        </AppShell>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.restoreAllMocks();
});

afterEach(() => {
  cleanup();
});

describe("AppShell", () => {
  it("renders accessible landmarks, 6-step navigation links, and active aria-current", async () => {
    mockHealthFetch({ ok: true });
    renderShell("/topics");

    expect(screen.getByRole("complementary", { name: "Study workflow navigation" })).toBeTruthy();
    expect(screen.getByRole("navigation", { name: "Diagnostic study loop" })).toBeTruthy();
    expect(screen.getByRole("banner")).toBeTruthy();
    expect(screen.getByRole("main")).toBeTruthy();

    const activeLink = screen.getByRole("link", { name: /Topic Map/i });
    expect(activeLink.getAttribute("aria-current")).toBe("page");

    const overviewLink = screen.getByRole("link", { name: "Overview" });
    expect(overviewLink.getAttribute("aria-current")).toBeNull();

    await waitFor(() => {
      expect(screen.getByText(/API Ready · v0\.1\.0/)).toBeTruthy();
    });
  });

  it("displays Backend Offline when health probes fail", async () => {
    mockHealthFetch({ ok: false });
    renderShell("/");

    await waitFor(() => {
      expect(screen.getByText("Backend Offline")).toBeTruthy();
    });
  });

  it("opens and closes the RAG Separation explainer modal from top bar button", async () => {
    mockHealthFetch({ ok: true });
    const user = userEvent.setup();
    renderShell("/");

    await user.click(screen.getByRole("button", { name: /How RAG Separation Works/i }));
    expect(screen.getByRole("dialog")).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Got it" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("toggles mobile drawer state, manages focus, and closes on Escape", async () => {
    mockHealthFetch({ ok: true });
    const user = userEvent.setup();
    renderShell("/");

    const openBtn = screen.getByRole("button", { name: "Open navigation menu" });
    const closeBtn = screen.getByRole("button", { name: "Close navigation menu" });
    expect(openBtn.getAttribute("aria-expanded")).toBe("false");
    expect(openBtn.getAttribute("aria-controls")).toBe("study-workflow-sidebar");

    await user.click(openBtn);
    expect(openBtn.getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(closeBtn);

    await user.keyboard("{Escape}");
    expect(openBtn.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(openBtn);
  });

  it("renders View Not Found header for unmatched routes", async () => {
    mockHealthFetch({ ok: true });
    renderShell("/does-not-exist");

    expect(screen.getByRole("heading", { level: 1, name: "View Not Found" })).toBeTruthy();
  });
});
