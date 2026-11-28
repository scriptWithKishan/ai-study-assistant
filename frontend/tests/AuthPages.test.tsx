import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sanitizeRedirectPath } from "../src/lib/auth";
import { LoginPage } from "../src/pages/LoginPage";
import { RegisterPage } from "../src/pages/RegisterPage";

function LocationDisplay() {
  const loc = useLocation();
  return <div data-testid="navigated-location">{`${loc.pathname}${loc.search}`}</div>;
}

function renderAuthRoute(initialEntry: string) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="*" element={<LocationDisplay />} />
        </Routes>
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

describe("sanitizeRedirectPath", () => {
  it("accepts safe relative workspace paths", () => {
    expect(sanitizeRedirectPath("/")).toBe("/");
    expect(sanitizeRedirectPath("/subjects")).toBe("/subjects");
    expect(sanitizeRedirectPath("/gap-report?topic=carnot#summary")).toBe(
      "/gap-report?topic=carnot#summary"
    );
  });

  it("rejects open redirects, protocol schemes, encoded slashes/control chars, and auth route loops", () => {
    expect(sanitizeRedirectPath(null)).toBe("/");
    expect(sanitizeRedirectPath("")).toBe("/");
    expect(sanitizeRedirectPath("//evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/\\evil.com")).toBe("/");
    expect(sanitizeRedirectPath("https://evil.com/phish")).toBe("/");
    expect(sanitizeRedirectPath("javascript:alert(1)")).toBe("/");
    expect(sanitizeRedirectPath("data:text/html,<script>")).toBe("/");
    expect(sanitizeRedirectPath("/%2f/evil.com")).toBe("/");
    expect(sanitizeRedirectPath("/%0aevil")).toBe("/");
    expect(sanitizeRedirectPath("/%0d%0aSet-Cookie:a=b")).toBe("/");
    expect(sanitizeRedirectPath("/login")).toBe("/");
    expect(sanitizeRedirectPath("/Login")).toBe("/");
    expect(sanitizeRedirectPath("/REGISTER/")).toBe("/");
    expect(sanitizeRedirectPath("/%6c%6f%67%69%6e")).toBe("/");
    expect(sanitizeRedirectPath("/register?next=/")).toBe("/");
  });
});

describe("Auth layout", () => {
  it.each([
    ["/login", "Sign in form"],
    ["/register", "Create account form"],
  ])(
    "centers the brand header and form card on %s without the diagnostic showcase",
    (entry, formLabel) => {
      renderAuthRoute(entry);

      const main = screen.getByRole("main");
      expect(main.className).toContain("items-center");
      expect(main.className).toContain("justify-center");

      expect(screen.getByText("GapFinder AI")).toBeTruthy();
      expect(screen.getByText("Diagnostic Study Doctor")).toBeTruthy();
      expect(screen.getByRole("tablist", { name: "Authentication mode" })).toBeTruthy();
      expect(screen.getByRole("region", { name: formLabel })).toBeTruthy();
      expect(screen.getByText("Try Demo Student")).toBeTruthy();

      expect(
        screen.queryByRole("region", { name: "GapFinder AI diagnostic overview" })
      ).toBeNull();
      expect(screen.queryByText("Find exact weak spots before exam day.")).toBeNull();
      expect(screen.queryByText("Sample Diagnostic Snapshot")).toBeNull();
      expect(screen.queryByText("100% Grounded in Your Notes")).toBeNull();
      expect(screen.queryByText("HTTP-Only Session Cookies")).toBeNull();
    }
  );
});

describe("LoginPage", () => {
  it("validates email and password inline and toggles password visibility", async () => {
    const user = userEvent.setup();
    renderAuthRoute("/login");

    await user.click(screen.getByRole("button", { name: "Sign In" }));
    expect(screen.getByText("Email address is required.")).toBeTruthy();
    expect(screen.getByText("Password is required.")).toBeTruthy();

    const passwordInput = screen.getByLabelText("Password");
    expect(passwordInput.getAttribute("type")).toBe("password");

    const toggleBtn = screen.getByRole("button", { name: "Show password" });
    expect(toggleBtn.getAttribute("aria-pressed")).toBe("false");
    await user.click(toggleBtn);
    expect(passwordInput.getAttribute("type")).toBe("text");
    expect(screen.getByRole("button", { name: "Hide password" }).getAttribute("aria-pressed")).toBe(
      "true"
    );
  });

  it("displays server error banner on invalid credentials and navigates safely on valid login", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "Invalid email or password." }), {
          status: 401,
          headers: { "content-type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            user: {
              id: "u1",
              email: "aarav@uni.edu",
              full_name: "Aarav Patel",
              is_demo: false,
              created_at: "2026-11-01T00:00:00Z",
            },
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const user = userEvent.setup();
    renderAuthRoute("/login?redirect=%2Fsubjects");

    await user.type(screen.getByLabelText("Email address"), "aarav@uni.edu");
    await user.type(screen.getByLabelText("Password"), "wrongpass");
    await user.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("Invalid email or password.");
    });

    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "correcthorse");
    await user.click(screen.getByRole("button", { name: "Sign In" }));

    await waitFor(() => {
      expect(screen.getByTestId("navigated-location").textContent).toBe("/subjects");
    });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("sanitizes unsafe ?redirect= on Try Demo Student launch", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: {
            id: "u-demo",
            email: "student@demo.com",
            full_name: "Demo Student",
            is_demo: true,
            created_at: "2026-11-01T00:00:00Z",
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } }
      )
    );

    const user = userEvent.setup();
    renderAuthRoute("/login?redirect=%2F%2Fevil.com");

    await user.click(screen.getByRole("button", { name: "Launch Demo Workspace" }));

    await waitFor(() => {
      expect(screen.getByTestId("navigated-location").textContent).toBe("/");
    });
  });
});

describe("RegisterPage", () => {
  it("validates full name, email, and 8+ character password before submitting", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          user: {
            id: "u2",
            email: "priya@uni.edu",
            full_name: "Priya Nair",
            is_demo: false,
            created_at: "2026-11-01T00:00:00Z",
          },
        }),
        { status: 201, headers: { "content-type": "application/json" } }
      )
    );

    const user = userEvent.setup();
    renderAuthRoute("/register?redirect=%2Fmaterials");

    await user.type(screen.getByLabelText("Full name"), "P");
    await user.type(screen.getByLabelText("Email address"), "bad-email");
    await user.type(screen.getByLabelText("Password"), "short");
    await user.click(screen.getByRole("button", { name: "Create Account" }));

    expect(screen.getByText("Full name must be at least 2 characters.")).toBeTruthy();
    expect(screen.getByText("Enter a valid email address.")).toBeTruthy();
    expect(screen.getByText("Password must be at least 8 characters.")).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText("Full name"));
    await user.type(screen.getByLabelText("Full name"), "Priya Nair");
    await user.clear(screen.getByLabelText("Email address"));
    await user.type(screen.getByLabelText("Email address"), "priya@uni.edu");
    await user.clear(screen.getByLabelText("Password"));
    await user.type(screen.getByLabelText("Password"), "securepass123");
    await user.click(screen.getByRole("button", { name: "Create Account" }));

    await waitFor(() => {
      expect(screen.getByTestId("navigated-location").textContent).toBe("/materials");
    });
    expect(fetchSpy).toHaveBeenCalledWith(
      "/api/v1/auth/register",
      expect.objectContaining({ method: "POST", credentials: "include" })
    );
  });
});
