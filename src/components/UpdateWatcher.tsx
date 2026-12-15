"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Download, Loader2, RefreshCw } from "lucide-react";

export const CURRENT_APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "dev";

interface RemoteVersion {
  version: string;
  sha?: string;
  builtAt?: string;
}

async function fetchRemoteVersion(): Promise<RemoteVersion | null> {
  try {
    const res = await fetch(`./version.json?ts=${Date.now()}`, {
      cache: "no-store",
      headers: { "Cache-Control": "no-cache" },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as RemoteVersion;
    if (!data?.version) return null;
    return data;
  } catch {
    return null;
  }
}

/**
 * Cleanly hot-reloads the PWA without deleting the Home Screen icon or clearing
 * Supabase login (which lives in localStorage). Clears any stale Cache Storage
 * entries and navigates with a cache-busting query token that strips itself on load.
 */
export async function performHotReload(targetVersion?: string) {
  try {
    if ("caches" in window) {
      const names = await window.caches.keys();
      await Promise.all(names.map((n) => window.caches.delete(n)));
    }
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.update().catch(() => {})));
    }
  } catch {
    // ignore storage errors in restricted webviews
  }
  const url = new URL(window.location.href);
  url.searchParams.set("_v", targetVersion || String(Date.now()));
  window.location.replace(url.toString());
}

/**
 * Silently checks ./version.json on app open, on return from background on iPhone/Android,
 * and every 5 minutes. When a newer deploy is live, shows a 1-tap hot-update bar.
 */
export function UpdateWatcher() {
  const [availableVersion, setAvailableVersion] = useState<string | null>(null);
  const [updating, setUpdating] = useState(false);

  // Strip temporary ?_v= cache-buster token right after hot-reload so the URL stays spotless
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    if (url.searchParams.has("_v")) {
      url.searchParams.delete("_v");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
  }, []);

  const checkNow = useCallback(async () => {
    if (CURRENT_APP_VERSION === "dev") return;
    const remote = await fetchRemoteVersion();
    if (remote && remote.version !== CURRENT_APP_VERSION) {
      setAvailableVersion(remote.version);
    }
  }, []);

  useEffect(() => {
    void checkNow();

    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        void checkNow();
      }
    };
    const onFocus = () => void checkNow();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);
    const interval = setInterval(() => void checkNow(), 5 * 60 * 1000);

    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
      clearInterval(interval);
    };
  }, [checkNow]);

  if (!availableVersion) return null;

  return (
    <div className="mb-3">
      <button
        type="button"
        disabled={updating}
        onClick={() => {
          setUpdating(true);
          void performHotReload(availableVersion);
        }}
        className="flex w-full items-center justify-between gap-2 rounded-2xl border border-teal-400/35 bg-teal-500/15 px-3.5 py-2.5 text-left text-xs font-bold text-teal-100 shadow-lg transition hover:bg-teal-500/25 disabled:opacity-70"
      >
        <span className="flex items-center gap-2">
          {updating ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin text-teal-300" />
          ) : (
            <Download className="h-4 w-4 shrink-0 text-teal-300" />
          )}
          <span>
            {updating ? "Applying hot update..." : "New FinAnts update ready — tap to refresh"}
          </span>
        </span>
        <span className="shrink-0 rounded-lg bg-teal-500 px-2.5 py-1 text-[11px] font-extrabold text-slate-950">
          Update
        </span>
      </button>
    </div>
  );
}

/**
 * Manual "Check & Hot-Update" card placed inside Banks / App Settings so Gino or Xinyan
 * can pull the latest build in 1 tap anytime without uninstalling or clearing browser cache.
 */
export function AppUpdateCard() {
  const [checking, setChecking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleCheck = async () => {
    setChecking(true);
    setStatusMsg(null);
    const remote = await fetchRemoteVersion();
    if (!remote) {
      setStatusMsg("Could not reach update server — try again.");
      setChecking(false);
      return;
    }
    if (CURRENT_APP_VERSION !== "dev" && remote.version !== CURRENT_APP_VERSION) {
      setStatusMsg(`Updating to ${remote.version}...`);
      await performHotReload(remote.version);
      return;
    }
    setStatusMsg("Already on the latest build!");
    setChecking(false);
  };

  return (
    <section className="rounded-3xl border border-white/8 bg-[#131a20] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-extrabold text-white">App Updates (Hot Reload)</p>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Build{" "}
            <span className="font-mono font-bold text-slate-300">
              {CURRENT_APP_VERSION}
            </span>
            {statusMsg && (
              <span className="ml-2 inline-flex items-center gap-1 font-semibold text-teal-300">
                <CheckCircle2 className="h-3 w-3" />
                {statusMsg}
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleCheck()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500/15 px-3 py-1.5 text-xs font-bold text-teal-300 ring-1 ring-teal-500/30 transition hover:bg-teal-500/25 disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
            {checking ? "Checking..." : "Check for Update"}
          </button>
          <button
            type="button"
            onClick={() => void performHotReload()}
            className="rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
            title="Force fresh reload while keeping login"
          >
            Force Reload
          </button>
        </div>
      </div>
    </section>
  );
}
