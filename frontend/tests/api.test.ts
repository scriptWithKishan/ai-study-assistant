import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, setUnauthorizedHandler } from "../src/lib/api";

beforeEach(() => {
  vi.restoreAllMocks();
  setUnauthorizedHandler(null);
});

afterEach(() => {
  setUnauthorizedHandler(null);
});

describe("api client", () => {
  it("sends credentials: include and Content-Type: application/json", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ subjects: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );

    const result = await api.get<{ subjects: unknown[] }>("/api/v1/subjects");
    expect(result).toEqual({ subjects: [] });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0]!;
    expect(init?.credentials).toBe("include");
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
  });

  it("deduplicates concurrent 401 responses into a single-flight refresh and retries requests", async () => {
    let subjectsCalls = 0;
    let meCalls = 0;
    let refreshCalls = 0;

    let resolveRefresh!: () => void;
    const refreshGate = new Promise<void>((resolve) => {
      resolveRefresh = resolve;
    });

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();

      if (url === "/api/v1/auth/refresh") {
        refreshCalls += 1;
        await refreshGate;
        return new Response(JSON.stringify({ user: { id: "u1" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }

      if (url === "/api/v1/subjects") {
        subjectsCalls += 1;
        if (subjectsCalls === 1) {
          return new Response(JSON.stringify({ detail: "Expired" }), { status: 401 });
        }
        return new Response(JSON.stringify({ subjects: [{ id: "s1" }] }), { status: 200 });
      }

      if (url === "/api/v1/auth/me") {
        meCalls += 1;
        if (meCalls === 1) {
          return new Response(JSON.stringify({ detail: "Expired" }), { status: 401 });
        }
        return new Response(JSON.stringify({ user: { id: "u1" } }), { status: 200 });
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const p1 = api.get<{ subjects: Array<{ id: string }> }>("/api/v1/subjects");
    const p2 = api.get<{ user: { id: string } }>("/api/v1/auth/me");

    // Allow initial requests to settle into waiting on refresh
    await vi.waitFor(() => {
      expect(refreshCalls).toBe(1);
    });

    resolveRefresh();

    const [res1, res2] = await Promise.all([p1, p2]);
    expect(res1.subjects[0]?.id).toBe("s1");
    expect(res2.user.id).toBe("u1");
    expect(refreshCalls).toBe(1);
    expect(subjectsCalls).toBe(2);
    expect(meCalls).toBe(2);
  });

  it("rejects cleanly and invokes unauthorized handler when refresh fails", async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    let refreshCalls = 0;
    let subjectsCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/v1/subjects") {
        subjectsCalls += 1;
        return new Response(JSON.stringify({ detail: "Session expired" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "/api/v1/auth/refresh") {
        refreshCalls += 1;
        return new Response(JSON.stringify({ detail: "Invalid refresh token" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    await expect(api.get("/api/v1/subjects")).rejects.toMatchObject({
      name: "ApiError",
      status: 401,
      detail: "Session expired",
    });

    expect(refreshCalls).toBe(1);
    expect(subjectsCalls).toBe(1);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("does not loop refresh when retried request still returns 401", async () => {
    const onUnauthorized = vi.fn();
    setUnauthorizedHandler(onUnauthorized);

    let refreshCalls = 0;
    let subjectsCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = typeof input === "string" ? input : input.toString();
      if (url === "/api/v1/subjects") {
        subjectsCalls += 1;
        return new Response(JSON.stringify({ detail: "Still unauthorized" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        });
      }
      if (url === "/api/v1/auth/refresh") {
        refreshCalls += 1;
        return new Response(JSON.stringify({ user: { id: "u1" } }), { status: 200 });
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    await expect(api.get("/api/v1/subjects")).rejects.toBeInstanceOf(ApiError);
    expect(refreshCalls).toBe(1);
    expect(subjectsCalls).toBe(2);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("does not trigger refresh on excluded auth endpoints", async () => {
    const excludedPaths = [
      "/api/v1/auth/login",
      "/api/v1/auth/register",
      "/api/v1/auth/refresh",
      "/api/v1/auth/demo",
      "/api/v1/auth/logout",
    ];

    for (const path of excludedPaths) {
      const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ detail: "Invalid credentials" }), {
          status: 401,
          headers: { "content-type": "application/json" },
        })
      );

      await expect(api.post(path, {})).rejects.toMatchObject({
        status: 401,
        detail: "Invalid credentials",
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      vi.restoreAllMocks();
    }
  });

  it("formats FastAPI 422 validation error arrays with field names and handles 204 responses", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            detail: [
              {
                type: "less_than_equal",
                loc: ["body", "daily_study_minutes"],
                msg: "Input should be less than or equal to 720",
              },
            ],
          }),
          { status: 422, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(new Response(null, { status: 204 }));

    await expect(api.post("/api/v1/subjects", { title: "X" })).rejects.toMatchObject({
      status: 422,
      detail: "daily_study_minutes: Input should be less than or equal to 720",
    });

    await expect(api.delete("/api/v1/subjects/s1")).resolves.toBeUndefined();
  });

  it("retries FormData uploads after 401 single-flight refresh without forcing Content-Type", async () => {
    let uploadCalls = 0;
    let refreshCalls = 0;
    const seenHeaders: Array<string | null> = [];
    const seenDocTypes: Array<FormDataEntryValue | null> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = typeof input === "string" ? input : input.toString();

      if (url === "/api/v1/auth/refresh") {
        refreshCalls += 1;
        return new Response(JSON.stringify({ user: { id: "u1" } }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }

      if (url === "/api/v1/subjects/s1/documents") {
        uploadCalls += 1;
        seenHeaders.push(new Headers(init?.headers).get("Content-Type"));
        seenDocTypes.push(init?.body instanceof FormData ? init.body.get("doc_type") : null);
        if (uploadCalls === 1) {
          return new Response(JSON.stringify({ detail: "Access token expired" }), {
            status: 401,
            headers: { "content-type": "application/json" },
          });
        }
        return new Response(JSON.stringify({ document: { id: "d1" }, job: { id: "j1" } }), {
          status: 202,
          headers: { "content-type": "application/json" },
        });
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const formData = new FormData();
    formData.append("file", new File(["notes"], "notes.txt", { type: "text/plain" }));
    formData.append("doc_type", "notes");

    const res = await api.post<{ document: { id: string } }>(
      "/api/v1/subjects/s1/documents",
      formData
    );

    expect(res.document.id).toBe("d1");
    expect(refreshCalls).toBe(1);
    expect(uploadCalls).toBe(2);
    expect(seenHeaders).toEqual([null, null]);
    expect(seenDocTypes).toEqual(["notes", "notes"]);
  });
});
