export class ApiError extends Error {
  status: number;
  detail: string;
  code?: string;

  constructor(status: number, detail: string, code?: string) {
    super(detail);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.code = code;
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  skipAuthRefresh?: boolean;
}

const REFRESH_EXCLUDED_PATHS = new Set([
  "/api/v1/auth/login",
  "/api/v1/auth/register",
  "/api/v1/auth/refresh",
  "/api/v1/auth/demo",
  "/api/v1/auth/logout",
]);

let activeRefreshPromise: Promise<boolean> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

function getPathname(path: string): string {
  const queryIndex = path.indexOf("?");
  const hashIndex = path.indexOf("#");
  let end = path.length;
  if (queryIndex !== -1 && queryIndex < end) end = queryIndex;
  if (hashIndex !== -1 && hashIndex < end) end = hashIndex;
  const raw = path.slice(0, end);
  return raw.length > 1 ? raw.replace(/\/+$/, "") : raw;
}

function isRefreshExcluded(path: string): boolean {
  return REFRESH_EXCLUDED_PATHS.has(getPathname(path));
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  let detail = `Request failed (${res.status})`;
  let code: string | undefined;

  try {
    const contentType = res.headers?.get?.("content-type") ?? "";
    if (!contentType || contentType.includes("json")) {
      const payload = (await res.json()) as {
        detail?: unknown;
        message?: unknown;
        code?: unknown;
      };
      if (typeof payload.code === "string") {
        code = payload.code;
      }
      if (typeof payload.detail === "string" && payload.detail.trim()) {
        detail = payload.detail;
      } else if (Array.isArray(payload.detail) && payload.detail.length > 0) {
        const formattedMessages = payload.detail
          .map((item) => {
            if (typeof item !== "object" || item === null || !("msg" in item)) {
              return null;
            }
            const msg = String((item as { msg: unknown }).msg);
            const locRaw = "loc" in item ? (item as { loc: unknown }).loc : undefined;
            if (Array.isArray(locRaw)) {
              const locParts = locRaw
                .map(String)
                .filter((part) => part !== "body" && part !== "query" && part !== "path");
              if (locParts.length > 0) {
                return `${locParts.join(".")}: ${msg}`;
              }
            }
            return msg;
          })
          .filter(Boolean)
          .join("; ");
        if (formattedMessages) {
          detail = formattedMessages;
        }
      } else if (typeof payload.message === "string" && payload.message.trim()) {
        detail = payload.message;
      }
    }
  } catch {
    // Fallback to HTTP status detail when response body is empty or non-JSON.
  }

  return new ApiError(res.status, detail, code);
}

async function parseSuccessResponse<T>(res: Response): Promise<T> {
  if (res.status === 204) {
    return undefined as T;
  }
  const text = await res.text();
  if (!text) {
    return undefined as T;
  }
  return JSON.parse(text) as T;
}

async function performSingleFlightRefresh(): Promise<boolean> {
  if (!activeRefreshPromise) {
    activeRefreshPromise = (async () => {
      try {
        const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        const timeoutId = controller ? setTimeout(() => controller.abort(), 5000) : null;
        try {
          const res = await fetch("/api/v1/auth/refresh", {
            method: "POST",
            credentials: "include",
            headers: {
              "Content-Type": "application/json",
            },
            signal: controller?.signal,
          });
          return res.ok;
        } finally {
          if (timeoutId) clearTimeout(timeoutId);
        }
      } catch {
        return false;
      } finally {
        activeRefreshPromise = null;
      }
    })();
  }

  return activeRefreshPromise;
}

function buildFetchInit(options: ApiRequestOptions): RequestInit {
  const { body, headers: customHeaders, skipAuthRefresh: _skip, ...rest } = options;
  const headers = new Headers(customHeaders);

  const isFormData = typeof FormData !== "undefined" && body instanceof FormData;
  if (!isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let serializedBody: BodyInit | undefined;
  if (body !== undefined) {
    if (isFormData || typeof body === "string") {
      serializedBody = body as BodyInit;
    } else {
      serializedBody = JSON.stringify(body);
    }
  }

  return {
    ...rest,
    credentials: "include",
    headers,
    body: serializedBody,
  };
}

export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const { skipAuthRefresh = false } = options;
  const init = buildFetchInit(options);

  const response = await fetch(path, init);

  if (response.status === 401 && !skipAuthRefresh && !isRefreshExcluded(path)) {
    const refreshed = await performSingleFlightRefresh();
    if (refreshed) {
      const retryResponse = await fetch(path, buildFetchInit({ ...options, skipAuthRefresh: true }));
      if (retryResponse.ok) {
        return parseSuccessResponse<T>(retryResponse);
      }
      const retryError = await parseErrorResponse(retryResponse);
      if (retryResponse.status === 401) {
        unauthorizedHandler?.();
      }
      throw retryError;
    }

    unauthorizedHandler?.();
    throw await parseErrorResponse(response);
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return parseSuccessResponse<T>(response);
}

export const api = {
  get: <T>(path: string, options?: Omit<ApiRequestOptions, "method" | "body">) =>
    apiFetch<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">) =>
    apiFetch<T>(path, { ...options, method: "POST", body }),
  put: <T>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">) =>
    apiFetch<T>(path, { ...options, method: "PUT", body }),
  patch: <T>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">) =>
    apiFetch<T>(path, { ...options, method: "PATCH", body }),
  delete: <T>(path: string, options?: Omit<ApiRequestOptions, "method" | "body">) =>
    apiFetch<T>(path, { ...options, method: "DELETE" }),
};
