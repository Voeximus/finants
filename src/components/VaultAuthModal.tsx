"use client";

import React, { useState } from "react";
import { CheckCircle2, KeyRound, Lock, ShieldCheck, X } from "lucide-react";
import { useFinAnts } from "@/context/FinAntsProvider";
import { DEFAULT_SUPABASE_URL, getSupabaseConfig } from "@/lib/supabaseClient";

export function VaultAuthModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    mode,
    session,
    vaultConfigured,
    configureVault,
    disconnectVaultConfig,
    signIn,
    signOut,
  } = useFinAnts();

  const cfg = getSupabaseConfig();
  const [url, setUrl] = useState(cfg.url || DEFAULT_SUPABASE_URL);
  const [pubKey, setPubKey] = useState(cfg.publishableKey || "");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showKeyEdit, setShowKeyEdit] = useState(!vaultConfigured);

  if (!open) return null;

  const handleSaveKey = (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!url.trim() || !pubKey.trim()) {
      setErr("Enter both your Supabase Project URL and Publishable Key.");
      return;
    }
    configureVault(url.trim(), pubKey.trim());
    setShowKeyEdit(false);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    const res = await signIn(email.trim(), password);
    setBusy(false);
    if (res.error) {
      setErr(res.error);
    } else {
      setPassword("");
      onClose();
    }
  };

  return (
    <div className="safe-pt fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4">
      <div className="safe-pb max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#131a20] p-6 text-slate-100 shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/25">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-white">Live Household Vault</h2>
              <p className="text-xs text-slate-400">
                Connect your real accounts, history &amp; Plaid feed
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-white/8 hover:text-white"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {mode === "live" && session ? (
          <div className="mt-5 space-y-4">
            <div className="rounded-2xl border border-emerald-500/25 bg-emerald-500/10 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                Signed in &amp; synced live
              </div>
              <p className="mt-1 text-xs text-emerald-200">{session.user.email}</p>
              <p className="mt-1 truncate text-[11px] text-emerald-300/70">{cfg.url}</p>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  onClose();
                }}
                className="flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/10"
              >
                Sign Out (Demo Preview)
              </button>
              {cfg.source === "browser" && (
                <button
                  type="button"
                  onClick={() => {
                    disconnectVaultConfig();
                    setShowKeyEdit(true);
                  }}
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                >
                  Clear Key
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="mt-5 space-y-5">
            {showKeyEdit ? (
              <form onSubmit={handleSaveKey} className="space-y-3">
                <div className="rounded-2xl bg-[#19222a] p-3.5 text-xs leading-relaxed text-slate-300">
                  <strong className="text-white">Step 1 of 2:</strong> Paste your Supabase{" "}
                  <span className="font-semibold text-teal-300">Publishable (anon) Key</span> once.
                  Your email login &amp; Row-Level Security protect all real data.
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Supabase Project URL
                  </label>
                  <input
                    type="url"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://ganzefaciiyibselizqi.supabase.co"
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3.5 py-2.5 text-sm text-white focus:border-teal-500 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Publishable (anon) Key
                  </label>
                  <input
                    type="text"
                    value={pubKey}
                    onChange={(e) => setPubKey(e.target.value)}
                    placeholder="sb_publishable_... or eyJhbGci..."
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3.5 py-2.5 font-mono text-xs text-white focus:border-teal-500 focus:outline-none"
                    required
                  />
                </div>
                {err && <p className="text-xs font-medium text-rose-400">{err}</p>}
                <button
                  type="submit"
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-500"
                >
                  <KeyRound className="h-4 w-4" />
                  Save Vault Connection
                </button>
              </form>
            ) : (
              <form onSubmit={handleSignIn} className="space-y-3.5">
                <div className="flex items-center justify-between rounded-xl bg-[#19222a] px-3.5 py-2.5 text-xs text-slate-400">
                  <span className="truncate">
                    Vault:{" "}
                    <strong className="text-slate-200">{cfg.url.replace("https://", "")}</strong>
                  </span>
                  {cfg.source !== "env" && (
                    <button
                      type="button"
                      onClick={() => setShowKeyEdit(true)}
                      className="ml-2 shrink-0 font-semibold text-teal-400 hover:underline"
                    >
                      Change
                    </button>
                  )}
                </div>

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Household Email
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-300">
                    Password
                  </label>
                  <input
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Your existing Homebase password"
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                    required
                  />
                </div>
                {err && <p className="text-xs font-medium text-rose-400">{err}</p>}
                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-500 disabled:opacity-50"
                >
                  <Lock className="h-4 w-4" />
                  {busy ? "Signing in..." : "Sign In to Live Vault"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
