import { useQuery } from "@tanstack/react-query";

export interface HealthPayload {
  status: string;
  service: string;
  version: string;
  environment: string;
}

export interface ReadyPayload {
  status: "ready" | "not_ready" | string;
  data_dir_ready: boolean;
  chroma_dir_ready: boolean;
  upload_dir_ready: boolean;
  llm_configured: boolean;
}

export type BackendConnectionState = "checking" | "ready" | "degraded" | "offline";

function parseJsonPayload<T extends { status: string }>(
  payload: unknown,
  label: string
): T {
  if (
    typeof payload !== "object" ||
    payload === null ||
    typeof (payload as { status?: unknown }).status !== "string"
  ) {
    throw new Error(`${label} returned invalid payload`);
  }
  return payload as T;
}

export async function fetchHealth(signal?: AbortSignal): Promise<HealthPayload> {
  const res = await fetch("/healthz", { signal });
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  const contentType = res.headers?.get?.("content-type") ?? "";
  if (contentType && !contentType.includes("application/json")) {
    throw new Error(`Health check returned unexpected content-type: ${contentType}`);
  }
  return parseJsonPayload<HealthPayload>(await res.json(), "Health check");
}

export async function fetchReady(signal?: AbortSignal): Promise<ReadyPayload> {
  const res = await fetch("/readyz", { signal });
  const contentType = res.headers?.get?.("content-type") ?? "";
  if (res.ok) {
    if (contentType && !contentType.includes("application/json")) {
      throw new Error(`Readiness check returned unexpected content-type: ${contentType}`);
    }
    return parseJsonPayload<ReadyPayload>(await res.json(), "Readiness check");
  }

  if (res.status === 503 && contentType.includes("application/json")) {
    return parseJsonPayload<ReadyPayload>(await res.json(), "Readiness check");
  }

  throw new Error(`Readiness check failed (${res.status})`);
}

export function deriveConnectionState(params: {
  healthLoading: boolean;
  readyLoading: boolean;
  healthError: boolean;
  readyError: boolean;
  health?: HealthPayload;
  ready?: ReadyPayload;
}): BackendConnectionState {
  const { healthLoading, readyLoading, healthError, readyError, health, ready } = params;

  if (healthLoading || readyLoading) {
    return "checking";
  }

  if (healthError || !health) {
    return "offline";
  }

  if (readyError || !ready || ready.status !== "ready") {
    return "degraded";
  }

  return "ready";
}

export function useBackendHealth() {
  const healthQuery = useQuery({
    queryKey: ["system", "healthz"],
    queryFn: ({ signal }) => fetchHealth(signal),
    retry: false,
    refetchInterval: 30_000,
  });

  const readyQuery = useQuery({
    queryKey: ["system", "readyz"],
    queryFn: ({ signal }) => fetchReady(signal),
    retry: false,
    refetchInterval: 30_000,
  });

  const connectionState = deriveConnectionState({
    healthLoading: healthQuery.isLoading,
    readyLoading: readyQuery.isLoading,
    healthError: healthQuery.isError,
    readyError: readyQuery.isError,
    health: healthQuery.data,
    ready: readyQuery.data,
  });

  return {
    healthQuery,
    readyQuery,
    connectionState,
    isRefreshing: healthQuery.isFetching || readyQuery.isFetching,
    refetchAll: () => {
      void healthQuery.refetch();
      void readyQuery.refetch();
    },
  };
}
