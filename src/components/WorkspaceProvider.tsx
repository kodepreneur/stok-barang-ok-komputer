"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";
import { AuthUser, UserIntegration } from "@/lib/types/inventory";

export type SyncState = "idle" | "syncing" | "synced" | "error";

interface WorkspaceContextValue {
  loading: boolean;
  authenticated: boolean;
  neonAuthEnabled: boolean;
  storeInitialized: boolean;
  storeName: string;
  user: AuthUser | null;
  integration: UserIntegration | null;
  syncState: SyncState;
  syncError: string | null;
  setSyncing: () => void;
  setSynced: (syncedAt?: string) => void;
  setSyncFailed: (message: string) => void;
  hydrateSession: (payload: {
    user: AuthUser;
    integration?: UserIntegration | null;
    storeName?: string;
  }) => void;
  refreshSession: () => Promise<boolean>;
  logout: () => Promise<void>;
  toast: { type: "success" | "error" | "info"; message: string } | null;
  showToast: (type: "success" | "error" | "info", message: string) => void;
  clearToast: () => void;
}

const WorkspaceContext = createContext<WorkspaceContextValue | null>(null);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [neonAuthEnabled, setNeonAuthEnabled] = useState(true);
  const [storeInitialized, setStoreInitialized] = useState(false);
  const [storeName, setStoreName] = useState("OK Computer");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [integration, setIntegration] = useState<UserIntegration | null>(null);
  const [syncState, setSyncState] = useState<SyncState>("idle");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    type: "success" | "error" | "info";
    message: string;
  } | null>(null);

  const showToast = useCallback(
    (type: "success" | "error" | "info", message: string) => {
      setToast({ type, message });
    },
    []
  );

  const clearToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(timer);
  }, [toast]);

  const hydrateSession = useCallback(
    (payload: {
      user: AuthUser;
      integration?: UserIntegration | null;
      storeName?: string;
    }) => {
      setAuthenticated(true);
      setStoreInitialized(true);
      setUser(payload.user);
      if (payload.integration !== undefined) {
        setIntegration(payload.integration);
      }
      if (payload.storeName) {
        setStoreName(payload.storeName);
      } else if (payload.integration?.spreadsheet_name) {
        setStoreName(payload.integration.spreadsheet_name);
      }
      setSyncState("synced");
      setLoading(false);
    },
    []
  );

  const refreshSession = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      const data = (await res.json()) as {
        authenticated: boolean;
        neonAuthEnabled?: boolean;
        storeInitialized?: boolean;
        storeName?: string;
        user?: AuthUser;
        integration?: UserIntegration;
      };
      setNeonAuthEnabled(data.neonAuthEnabled ?? true);
      setStoreInitialized(Boolean(data.storeInitialized));
      if (data.storeName) setStoreName(data.storeName);
      if (data.authenticated && data.user) {
        setAuthenticated(true);
        setUser(data.user);
        setIntegration(data.integration ?? null);
        setSyncState("synced");
        return true;
      } else {
        setAuthenticated(false);
        setUser(null);
        setIntegration(null);
        return false;
      }
    } catch {
      setAuthenticated(false);
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { cache: "no-store" })
      .then((res) => res.json())
      .then(
        (data: {
          authenticated: boolean;
          neonAuthEnabled?: boolean;
          storeInitialized?: boolean;
          storeName?: string;
          user?: AuthUser;
          integration?: UserIntegration;
        }) => {
          if (!active) return;
          setNeonAuthEnabled(data.neonAuthEnabled ?? true);
          setStoreInitialized(Boolean(data.storeInitialized));
          if (data.storeName) setStoreName(data.storeName);
          if (data.authenticated && data.user) {
            setAuthenticated(true);
            setUser(data.user);
            setIntegration(data.integration ?? null);
            setSyncState("synced");
          } else {
            setAuthenticated(false);
            setUser(null);
            setIntegration(null);
          }
        }
      )
      .catch(() => {
        if (active) setAuthenticated(false);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const setSyncing = useCallback(() => {
    setSyncState("syncing");
    setSyncError(null);
  }, []);

  const setSynced = useCallback((syncedAt?: string) => {
    setSyncState("synced");
    setSyncError(null);
    if (syncedAt) {
      setIntegration((prev) =>
        prev ? { ...prev, last_synced_at: syncedAt } : prev
      );
    }
  }, []);

  const setSyncFailed = useCallback((message: string) => {
    setSyncState("error");
    setSyncError(message);
  }, []);

  const logout = useCallback(async () => {
    try {
      await authClient.signOut();
    } catch {
      // Fallback to server logout
    }
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    setAuthenticated(false);
    setUser(null);
    setIntegration(null);
    router.replace("/masuk");
  }, [router]);

  return (
    <WorkspaceContext.Provider
      value={{
        loading,
        authenticated,
        neonAuthEnabled,
        storeInitialized,
        storeName: integration?.spreadsheet_name || storeName,
        user,
        integration,
        syncState,
        syncError,
        setSyncing,
        setSynced,
        setSyncFailed,
        hydrateSession,
        refreshSession,
        logout,
        toast,
        showToast,
        clearToast,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) throw new Error("useWorkspace harus digunakan di dalam WorkspaceProvider.");
  return ctx;
}
