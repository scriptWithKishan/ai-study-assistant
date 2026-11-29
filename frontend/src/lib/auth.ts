import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, api } from "./api";
import { documentKeys } from "./documents";
import { clearStoredActiveSubjectId, subjectKeys } from "./subjects";

export interface UserOut {
  id: string;
  email: string;
  full_name: string;
  is_demo: boolean;
  created_at: string;
}

export interface AuthResponse {
  user: UserOut;
}

export interface LoginInput {
  email: string;
  password: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  full_name: string;
}

export interface DemoResetResponse {
  ok: boolean;
  subject_id: string;
}

export const authKeys = {
  me: ["auth", "me"] as const,
};

// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_PATTERN = /[\x00-\x1f\x7f]/;

function isAuthLoopPath(pathPart: string): boolean {
  const normalized = (pathPart.length > 1 ? pathPart.replace(/\/+$/, "") : pathPart).toLowerCase();
  return normalized === "/login" || normalized === "/register";
}

export function sanitizeRedirectPath(rawPath: string | null | undefined): string {
  if (typeof rawPath !== "string") {
    return "/";
  }

  const value = rawPath.trim();
  if (!value || !value.startsWith("/") || CONTROL_CHAR_PATTERN.test(value)) {
    return "/";
  }

  if (value.startsWith("//") || value.startsWith("/\\")) {
    return "/";
  }

  const pathOnly = value.split(/[?#]/)[0] ?? "";
  if (pathOnly.includes(":") || pathOnly.includes("\\") || isAuthLoopPath(pathOnly)) {
    return "/";
  }

  try {
    const decoded = decodeURIComponent(value);
    const decodedPathOnly = decoded.split(/[?#]/)[0] ?? "";
    if (
      CONTROL_CHAR_PATTERN.test(decoded) ||
      decoded.startsWith("//") ||
      decoded.startsWith("/\\") ||
      decodedPathOnly.includes(":") ||
      decodedPathOnly.includes("\\") ||
      isAuthLoopPath(decodedPathOnly)
    ) {
      return "/";
    }
  } catch {
    return "/";
  }

  return value;
}

export function getSafeRedirectPath(search: string): string {
  const params = new URLSearchParams(search);
  return sanitizeRedirectPath(params.get("redirect"));
}

export function useCurrentUser() {
  return useQuery<UserOut | null>({
    queryKey: authKeys.me,
    queryFn: async ({ signal }) => {
      try {
        const data = await api.get<AuthResponse>("/api/v1/auth/me", { signal });
        return data.user;
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          return null;
        }
        throw err;
      }
    },
    retry: false,
    staleTime: 5 * 60_000,
    networkMode: "always",
  });
}

export function useLogin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: LoginInput) => {
      const data = await api.post<AuthResponse>("/api/v1/auth/login", input);
      return data.user;
    },
    onSuccess: (user) => {
      queryClient.removeQueries({ queryKey: subjectKeys.all });
      queryClient.removeQueries({ queryKey: documentKeys.all });
      queryClient.removeQueries({ queryKey: ["job"] });
      queryClient.setQueryData(authKeys.me, user);
    },
  });
}

export function useRegister() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: RegisterInput) => {
      const data = await api.post<AuthResponse>("/api/v1/auth/register", input);
      return data.user;
    },
    onSuccess: (user) => {
      queryClient.removeQueries({ queryKey: subjectKeys.all });
      queryClient.removeQueries({ queryKey: documentKeys.all });
      queryClient.removeQueries({ queryKey: ["job"] });
      queryClient.setQueryData(authKeys.me, user);
    },
  });
}

export function useDemoLogin() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const data = await api.post<AuthResponse>("/api/v1/auth/demo");
      return data.user;
    },
    onSuccess: (user) => {
      queryClient.removeQueries({ queryKey: subjectKeys.all });
      queryClient.removeQueries({ queryKey: documentKeys.all });
      queryClient.removeQueries({ queryKey: ["job"] });
      queryClient.setQueryData(authKeys.me, user);
    },
  });
}

export function useLogout() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const currentUser = queryClient.getQueryData<UserOut | null>(authKeys.me);
      try {
        return await api.post<{ ok: boolean }>("/api/v1/auth/logout");
      } finally {
        if (currentUser?.id) {
          clearStoredActiveSubjectId(currentUser.id);
        }
        queryClient.setQueryData(authKeys.me, null);
        queryClient.removeQueries({ queryKey: subjectKeys.all });
        queryClient.removeQueries({ queryKey: documentKeys.all });
        queryClient.removeQueries({ queryKey: ["job"] });
      }
    },
  });
}

export function useDemoReset() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      return api.post<DemoResetResponse>("/api/v1/auth/demo/reset");
    },
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey: documentKeys.all });
      queryClient.removeQueries({ queryKey: ["job"] });
      await queryClient.invalidateQueries({ queryKey: subjectKeys.all });
    },
  });
}
