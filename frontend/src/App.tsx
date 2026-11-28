import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { Stethoscope } from "lucide-react";
import { BrowserRouter, Route, Routes } from "react-router";

const queryClient = new QueryClient();

interface HealthPayload {
  status: string;
  service: string;
  version: string;
  environment: string;
}

async function fetchHealth(): Promise<HealthPayload> {
  const res = await fetch("/healthz");
  if (!res.ok) {
    throw new Error(`Health check failed (${res.status})`);
  }
  return (await res.json()) as HealthPayload;
}

function Home() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ["healthz"],
    queryFn: fetchHealth,
    retry: false,
  });

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Stethoscope className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">GapFinder AI</h1>
            <p className="text-xs text-slate-500">
              Diagnostic Study Assistant — Phase 0 Bootstrap
            </p>
          </div>
        </div>

        <p className="mt-4 text-sm text-slate-600">
          Upload &rarr; Test &rarr; Find weak spots &rarr; Plan &rarr; Re-test &rarr; Plan updates
        </p>

        <div className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-700">Backend `/healthz`</span>
            {isLoading ? (
              <span className="font-medium text-slate-500">Checking...</span>
            ) : isError ? (
              <span className="font-semibold text-amber-600">Backend offline</span>
            ) : (
              <span className="font-semibold text-emerald-600">
                {data?.status} ({data?.version})
              </span>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
