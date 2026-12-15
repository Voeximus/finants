"use client";

import React, { useEffect, useMemo, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  Globe,
  Landmark,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Wallet,
  Wrench,
  X,
} from "lucide-react";
import { useFinAnts } from "@/context/FinAntsProvider";
import {
  accountMatchesLens,
  formatExactCurrency,
  isLiabilityAccount,
  isLiquidAccount,
} from "@/lib/financeMath";
import { t } from "@/lib/i18n";
import {
  completePlaidRepair,
  connectionNeedsRepair,
  createPlaidLinkToken,
  exchangePlaidPublicToken,
} from "@/lib/plaidBridge";
import type { BankConnection, Owner } from "@/lib/types";
import { AppUpdateCard } from "./UpdateWatcher";

function timeAgo(iso?: string): string {
  if (!iso) return "Never synced";
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 2) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  return `${days}d ago`;
}

function PlaidLinkRunner({
  token,
  owner,
  repairConnectionId,
  onFinished,
}: {
  token: string;
  owner: Owner;
  repairConnectionId?: string;
  onFinished: (message?: string, isError?: boolean) => void;
}) {
  const { open, ready } = usePlaidLink({
    token,
    onSuccess: async (publicToken, metadata) => {
      if (repairConnectionId) {
        const res = await completePlaidRepair(repairConnectionId);
        onFinished(
          res.ok ? "Bank login repaired & synced!" : res.error || "Repair failed",
          !res.ok,
        );
      } else {
        const res = await exchangePlaidPublicToken({
          publicToken,
          owner,
          institution: metadata?.institution?.name,
        });
        onFinished(
          res.ok
            ? `Connected ${metadata?.institution?.name || "bank"} (${res.accountsCount ?? "new"} accounts)!`
            : res.error || "Exchange failed",
          !res.ok,
        );
      }
    },
    onExit: () => {
      onFinished();
    },
  });

  useEffect(() => {
    if (ready) open();
  }, [ready, open]);

  return null;
}

export function BanksView({ onOpenVaultAuth }: { onOpenVaultAuth: () => void }) {
  const {
    mode,
    session,
    data,
    prefs,
    lens,
    syncing,
    triggerPlaidSync,
    refreshLiveData,
    updateAccountOwner,
    updateAccountBalance,
    addManualAccount,
    setLang,
    setDeviceOwner,
    notify,
  } = useFinAnts();

  const lang = prefs.lang;

  const [connectOwner, setConnectOwner] = useState<Owner>("Joint");
  const [plaidSession, setPlaidSession] = useState<{
    token: string;
    owner: Owner;
    repairConnectionId?: string;
  } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);

  const [editBalId, setEditBalId] = useState<string | null>(null);
  const [balDraft, setBalDraft] = useState("");

  const [showAddAcc, setShowAddAcc] = useState(false);
  const [accName, setAccName] = useState("");
  const [accType, setAccType] = useState("checking");
  const [accOwner, setAccOwner] = useState<Owner>("Joint");
  const [accBal, setAccBal] = useState("");
  const [accLast4, setAccLast4] = useState("");

  const scopedAccounts = useMemo(
    () => data.accounts.filter((a) => accountMatchesLens(a, lens)),
    [data.accounts, lens],
  );

  const liquidAccounts = useMemo(
    () => scopedAccounts.filter(isLiquidAccount),
    [scopedAccounts],
  );
  const liabilityAccounts = useMemo(
    () => scopedAccounts.filter(isLiabilityAccount),
    [scopedAccounts],
  );
  const otherAccounts = useMemo(
    () => scopedAccounts.filter((a) => !isLiquidAccount(a) && !isLiabilityAccount(a)),
    [scopedAccounts],
  );

  const startPlaidConnect = async (owner: Owner, repairConn?: BankConnection) => {
    if (mode !== "live") {
      notify("Sign in to your Live Vault first to connect or repair real banks!", "info");
      onOpenVaultAuth();
      return;
    }
    setLinkBusy(true);
    const res = await createPlaidLinkToken({
      owner,
      connectionId: repairConn?.id,
    });
    setLinkBusy(false);

    if (!res.token) {
      notify(res.error || "Could not start Plaid Link", "error");
      return;
    }
    setPlaidSession({
      token: res.token,
      owner,
      repairConnectionId: repairConn?.id,
    });
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = Number(accBal || 0);
    if (!accName.trim() || !Number.isFinite(num)) return;
    const ok = await addManualAccount({
      name: accName,
      owner: accOwner,
      type: accType,
      balance: num,
      last4: accLast4 || undefined,
    });
    if (ok) {
      setAccName("");
      setAccBal("");
      setAccLast4("");
      setShowAddAcc(false);
    }
  };

  const renderAccountCard = (acc: (typeof data.accounts)[number]) => {
    const isEditing = editBalId === acc.id;
    const isDebt = isLiabilityAccount(acc);

    return (
      <div
        key={acc.id}
        className="flex flex-col justify-between gap-3 rounded-2xl border border-white/8 bg-[#131a20] p-3.5 sm:flex-row sm:items-center"
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isDebt ? "bg-rose-500/15 text-rose-400" : "bg-teal-500/15 text-teal-300"
            }`}
          >
            {isDebt ? <CreditCard className="h-4 w-4" /> : <Landmark className="h-4 w-4" />}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h4 className="truncate text-sm font-extrabold text-white">{acc.name}</h4>
              {acc.last4 && (
                <span className="font-mono text-[11px] text-slate-500">•••• {acc.last4}</span>
              )}
              {acc.providerAccountId && (
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  Live Feed
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              {acc.type.charAt(0).toUpperCase() + acc.type.slice(1)}
              {acc.balanceSyncedAt ? ` · synced ${timeAgo(acc.balanceSyncedAt)}` : " · manual"}
              {acc.pendingHold && acc.pendingHold > 0.01
                ? ` · ${formatExactCurrency(acc.pendingHold)} pending`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
          <div className="inline-flex rounded-xl bg-[#0d1318] p-0.5 text-[11px] font-bold ring-1 ring-white/8">
            {(["Joint", "Gino", "Xinyan"] as Owner[]).map((ow) => (
              <button
                key={ow}
                type="button"
                onClick={() => void updateAccountOwner(acc.id, ow)}
                className={`rounded-lg px-2 py-1 transition ${
                  acc.owner === ow
                    ? "bg-white/12 text-white"
                    : "text-slate-500 hover:text-slate-300"
                }`}
              >
                {ow === "Joint" ? "Ours" : ow}
              </button>
            ))}
          </div>

          <div className="min-w-[105px] text-right">
            {isEditing ? (
              <div className="flex items-center justify-end gap-1">
                <input
                  type="number"
                  step="0.01"
                  value={balDraft}
                  onChange={(e) => setBalDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      const n = Number(balDraft);
                      if (Number.isFinite(n)) void updateAccountBalance(acc.id, n);
                      setEditBalId(null);
                    }
                    if (e.key === "Escape") setEditBalId(null);
                  }}
                  className="w-24 rounded-lg border border-teal-500 bg-[#0d1318] px-2 py-1 text-right text-xs font-bold text-white tabular-nums focus:outline-none"
                  autoFocus
                />
                <button
                  type="button"
                  onClick={() => {
                    const n = Number(balDraft);
                    if (Number.isFinite(n)) void updateAccountBalance(acc.id, n);
                    setEditBalId(null);
                  }}
                  className="rounded-lg bg-teal-500 p-1.5 text-slate-950"
                  aria-label="Save balance"
                >
                  <Check className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditBalId(acc.id);
                  setBalDraft(String(acc.balance));
                }}
                className="group inline-flex items-center gap-1.5 text-right"
              >
                <span
                  className={`text-base font-extrabold tabular-nums ${
                    isDebt ? "text-rose-400" : "text-white"
                  }`}
                >
                  {formatExactCurrency(acc.balance)}
                </span>
                <Pencil className="h-3 w-3 text-slate-600 transition group-hover:text-teal-400" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {plaidSession && (
        <PlaidLinkRunner
          token={plaidSession.token}
          owner={plaidSession.owner}
          repairConnectionId={plaidSession.repairConnectionId}
          onFinished={async (msg, isError) => {
            setPlaidSession(null);
            if (msg) notify(msg, isError ? "error" : "ok");
            if (!isError) await refreshLiveData();
          }}
        />
      )}

      {/* Compact Top Control Bar */}
      <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
        <div className="rounded-3xl border border-teal-500/20 bg-[#131a20] p-4 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/25">
                <Link2 className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-white">Connect Household Banks</h2>
                <p className="text-[11px] text-slate-400">Read-only Plaid Link · any US bank</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={linkBusy}
                onClick={() => void startPlaidConnect(connectOwner)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500 px-3.5 py-2 text-xs font-bold text-slate-950 hover:bg-teal-400 disabled:opacity-50"
              >
                <Plus className="h-3.5 w-3.5" />
                {linkBusy ? "Starting..." : t(lang, "connectBank")}
              </button>
              <button
                type="button"
                disabled={syncing}
                onClick={() => void triggerPlaidSync(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? t(lang, "syncing") : t(lang, "syncAll")}
              </button>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
            <span className="text-[11px] font-semibold text-slate-400">Tag new accounts as:</span>
            <div className="inline-flex rounded-xl bg-[#0d1318] p-0.5 text-xs font-bold ring-1 ring-white/8">
              {(["Joint", "Gino", "Xinyan"] as Owner[]).map((ow) => (
                <button
                  key={ow}
                  type="button"
                  onClick={() => setConnectOwner(ow)}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    connectOwner === ow
                      ? "bg-teal-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {ow === "Joint" ? "Ours" : ow}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-white/8 bg-[#131a20] p-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <ShieldCheck
                className={`h-4 w-4 shrink-0 ${mode === "live" ? "text-emerald-400" : "text-amber-400"}`}
              />
              <div className="min-w-0">
                <h3 className="truncate text-sm font-extrabold text-white">
                  {mode === "live" ? t(lang, "liveVault") : t(lang, "demoBanner")}
                </h3>
                <p className="truncate text-[11px] text-slate-400">
                  {mode === "live"
                    ? `${session?.user.email} · ${data.transactions.length.toLocaleString()} rows`
                    : `${data.transactions.length} sample entries · sign in for live data`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenVaultAuth}
              className="shrink-0 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/15"
            >
              {mode === "live" ? "Manage" : "Sign In"}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3">
            <div className="inline-flex rounded-xl bg-[#0d1318] p-0.5 text-[11px] font-bold ring-1 ring-white/8">
              {(["Gino", "Xinyan", "Joint"] as Owner[]).map((ow) => (
                <button
                  key={ow}
                  type="button"
                  onClick={() => setDeviceOwner(ow)}
                  className={`rounded-lg px-2 py-1 transition ${
                    prefs.deviceOwner === ow
                      ? "bg-white/12 text-white"
                      : "text-slate-500 hover:text-slate-300"
                  }`}
                >
                  {ow}
                </button>
              ))}
            </div>
            <div className="inline-flex items-center gap-1 rounded-xl bg-[#0d1318] p-0.5 text-[11px] font-bold ring-1 ring-white/8">
              <Globe className="ml-1.5 h-3 w-3 text-slate-500" />
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`rounded-lg px-2 py-1 transition ${
                  lang === "en" ? "bg-white/12 text-white" : "text-slate-500"
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => setLang("zh")}
                className={`rounded-lg px-2 py-1 transition ${
                  lang === "zh" ? "bg-white/12 text-white" : "text-slate-500"
                }`}
              >
                中文
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Connected Bank Institutions Health */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-slate-400" />
            <h3 className="text-sm font-extrabold text-white">
              Connected Institutions ({data.connections.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">In-place repair prevents duplicates</span>
        </div>

        {data.connections.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/12 bg-[#131a20] p-6 text-center text-sm text-slate-400">
            No bank feeds connected yet. Click <strong className="text-white">Connect a Bank</strong>{" "}
            above to link your first institution.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {data.connections.map((conn) => {
              const broken = connectionNeedsRepair(conn);
              return (
                <div
                  key={conn.id}
                  className={`flex items-center justify-between gap-3 rounded-2xl border p-3.5 ${
                    broken
                      ? "border-amber-500/35 bg-amber-500/10"
                      : "border-white/8 bg-[#131a20]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                        broken
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/15 text-emerald-400"
                      }`}
                    >
                      {broken ? (
                        <AlertTriangle className="h-4 w-4" />
                      ) : (
                        <CheckCircle2 className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h4 className="truncate text-sm font-extrabold text-white">
                          {conn.institution || "Connected Bank"}
                        </h4>
                        <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                          {conn.owner}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-slate-400">
                        {broken
                          ? conn.lastError || "Needs sign-in again"
                          : `Healthy · synced ${timeAgo(conn.lastSyncAt)}`}
                      </p>
                    </div>
                  </div>

                  {broken ? (
                    <button
                      type="button"
                      onClick={() =>
                        void startPlaidConnect(
                          (conn.owner === "Gino" || conn.owner === "Xinyan"
                            ? conn.owner
                            : "Joint") as Owner,
                          conn,
                        )
                      }
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-400"
                    >
                      <Wrench className="h-3.5 w-3.5" />
                      Repair
                    </button>
                  ) : (
                    <span className="shrink-0 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300">
                      Active
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Accounts Directory */}
      <section className="space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Wallet className="h-4 w-4 text-slate-400" />
            <h3 className="text-sm font-extrabold text-white">
              Accounts ({scopedAccounts.length})
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowAddAcc(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Manual Account
          </button>
        </div>

        {liquidAccounts.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Checking &amp; Savings
            </p>
            {liquidAccounts.map(renderAccountCard)}
          </div>
        )}

        {liabilityAccounts.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Credit Cards &amp; Loans
            </p>
            {liabilityAccounts.map(renderAccountCard)}
          </div>
        )}

        {otherAccounts.length > 0 && (
          <div className="space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Investments &amp; Other
            </p>
            {otherAccounts.map(renderAccountCard)}
          </div>
        )}
      </section>

      {/* Learned Merchant Rules Summary */}
      {data.merchantRules.length > 0 && (
        <section className="rounded-3xl border border-white/8 bg-[#131a20] p-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-400" />
            <h3 className="text-xs font-extrabold text-white">
              Learned Auto-Categorization Rules ({data.merchantRules.length})
            </h3>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {data.merchantRules.slice(0, 18).map((r) => (
              <span
                key={r.id}
                className="inline-flex items-center gap-1.5 rounded-xl border border-white/8 bg-[#0d1318] px-2.5 py-1 text-xs"
              >
                <span className="font-mono font-bold text-slate-200">{r.pattern}</span>
                <span className="text-slate-600">→</span>
                <span className="font-semibold text-teal-400">
                  {r.kind === "skip" ? "Transfer/Skip" : r.categoryId || r.billName || r.kind}
                </span>
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Hot-Update / Build Version Card */}
      <AppUpdateCard />

      {/* Manual Account Modal */}
      {showAddAcc && (
        <div className="safe-pt fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form
            onSubmit={handleManualAdd}
            className="safe-pb max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-t-3xl border border-white/10 bg-[#131a20] p-6 text-slate-100 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">Add Manual Account</h3>
              <button
                type="button"
                onClick={() => setShowAddAcc(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-white/8"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">
                  Account Name
                </label>
                <input
                  type="text"
                  required
                  value={accName}
                  onChange={(e) => setAccName(e.target.value)}
                  placeholder="Ally Savings, Cash Envelope, Fidelity Roth..."
                  className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">Type</label>
                  <select
                    value={accType}
                    onChange={(e) => setAccType(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white"
                  >
                    <option value="checking">Checking</option>
                    <option value="savings">Savings</option>
                    <option value="credit">Credit Card</option>
                    <option value="investment">Investment</option>
                    <option value="cash">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">Owner</label>
                  <select
                    value={accOwner}
                    onChange={(e) => setAccOwner(e.target.value as Owner)}
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white"
                  >
                    <option value="Joint">Ours (Joint)</option>
                    <option value="Gino">Gino</option>
                    <option value="Xinyan">Xinyan</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Current Balance ($)
                  </label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    value={accBal}
                    onChange={(e) => setAccBal(e.target.value)}
                    placeholder="1200.00"
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm font-bold text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Last 4 (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={4}
                    value={accLast4}
                    onChange={(e) => setAccLast4(e.target.value)}
                    placeholder="4812"
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 font-mono text-sm text-white"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              className="mt-5 w-full rounded-2xl bg-teal-500 py-3 text-sm font-bold text-slate-950 hover:bg-teal-400"
            >
              Add Account
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
