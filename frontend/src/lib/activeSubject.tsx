import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useCurrentUser } from "./auth";
import { getActiveSubjectStorageKey, useSubjects, type SubjectOut } from "./subjects";

export interface ActiveSubjectContextValue {
  subjects: SubjectOut[];
  activeSubject: SubjectOut | null;
  activeSubjectId: string | null;
  setActiveSubjectId: (subjectId: string | null) => void;
  isLoading: boolean;
  isError: boolean;
  error: Error | null;
  refetchSubjects: () => void;
}

const ActiveSubjectContext = createContext<ActiveSubjectContextValue | null>(null);

function readStoredSubjectId(userId: string): string | null {
  try {
    return localStorage.getItem(getActiveSubjectStorageKey(userId));
  } catch {
    return null;
  }
}

function writeStoredSubjectId(userId: string, subjectId: string | null): void {
  try {
    const key = getActiveSubjectStorageKey(userId);
    if (subjectId) {
      localStorage.setItem(key, subjectId);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage unavailability in restricted browser contexts.
  }
}

export function ActiveSubjectProvider({ children }: { children: ReactNode }) {
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const userId = user?.id ?? null;

  const subjectsQuery = useSubjects(Boolean(userId));
  const subjects = subjectsQuery.data ?? [];

  const [selectedSubjectId, setSelectedSubjectId] = useState<string | null>(() =>
    userId ? readStoredSubjectId(userId) : null
  );

  useEffect(() => {
    if (!userId) {
      setSelectedSubjectId(null);
      return;
    }
    setSelectedSubjectId(readStoredSubjectId(userId));
  }, [userId]);

  const activeSubject = useMemo(() => {
    if (!userId || subjects.length === 0) {
      return null;
    }
    return subjects.find((subject) => subject.id === selectedSubjectId) ?? subjects[0] ?? null;
  }, [userId, subjects, selectedSubjectId]);

  const activeSubjectId = activeSubject?.id ?? null;

  useEffect(() => {
    if (!userId || subjectsQuery.isLoading || subjectsQuery.isFetching || subjectsQuery.isError) {
      return;
    }
    if (activeSubjectId !== selectedSubjectId) {
      setSelectedSubjectId(activeSubjectId);
      writeStoredSubjectId(userId, activeSubjectId);
    }
  }, [
    userId,
    subjectsQuery.isLoading,
    subjectsQuery.isFetching,
    subjectsQuery.isError,
    activeSubjectId,
    selectedSubjectId,
  ]);

  const setActiveSubjectId = useCallback(
    (subjectId: string | null) => {
      setSelectedSubjectId(subjectId);
      if (userId) {
        writeStoredSubjectId(userId, subjectId);
      }
    },
    [userId]
  );

  const refetchSubjects = useCallback(() => {
    void subjectsQuery.refetch();
  }, [subjectsQuery]);

  const isLoading = userLoading || (Boolean(userId) && subjectsQuery.isLoading);

  const value = useMemo<ActiveSubjectContextValue>(
    () => ({
      subjects,
      activeSubject,
      activeSubjectId,
      setActiveSubjectId,
      isLoading,
      isError: Boolean(userId) && subjectsQuery.isError,
      error: subjectsQuery.error instanceof Error ? subjectsQuery.error : null,
      refetchSubjects,
    }),
    [
      subjects,
      activeSubject,
      activeSubjectId,
      setActiveSubjectId,
      isLoading,
      userId,
      subjectsQuery.isError,
      subjectsQuery.error,
      refetchSubjects,
    ]
  );

  return <ActiveSubjectContext.Provider value={value}>{children}</ActiveSubjectContext.Provider>;
}

export function useActiveSubject(): ActiveSubjectContextValue {
  const ctx = useContext(ActiveSubjectContext);
  if (!ctx) {
    throw new Error("useActiveSubject must be used within an ActiveSubjectProvider");
  }
  return ctx;
}
