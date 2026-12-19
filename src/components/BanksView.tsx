"use client";

import React, { useEffect, useMemo, useState } from "react";
import { usePlaidLink } from "react-plaid-link";
import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  CreditCard,
  Eye,
  EyeOff,
  Globe,
  Landmark,
  Link2,
  Pencil,
  Plus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Wallet,
  Wrench,
  X,
  Zap,
} from "lucide-react";
import { useFinAnts } from "@/context/FinAntsProvider";
import {
  computeApplePayBalanceAdjustments,
  fetchApplePayConfig,
  sendTestApplePayTap,
  type ApplePayVaultConfig,
} from "@/lib/applePaySync";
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
    deleteTransaction,
    setLang,
    setDeviceOwner,
    notify,
  } = useFinAnts();

  const lang = prefs.lang;

  // Instant Apple Pay Sync (iPhone Shortcuts Automation)
  const [tapOwner, setTapOwner] = useState<"Gino" | "Xinyan">(
    prefs.deviceOwner === "Xinyan" ? "Xinyan" : "Gino",
  );
  const [tapConfig, setTapConfig] = useState<ApplePayVaultConfig | null>(null);
  const [tapLoading, setTapLoading] = useState(false);
  const [tapError, setTapError] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [copiedField, setCopiedField] = useState<"url" | "token" | "body" | null>(null);
  const [showTapGuide, setShowTapGuide] = useState(true);
  const [sendingTestTap, setSendingTestTap] = useState(false);

  const MACRODROID_BODY = "TITLE: [not_title]\nBODY: [notification]\nAPP: [not_app_name]";

  useEffect(() => {
    if (mode !== "live") {
      setTapConfig(null);
      setTapError(null);
      return;
    }
    let cancelled = false;
    setTapLoading(true);
    setTapError(null);
    fetchApplePayConfig().then((res) => {
      if (cancelled) return;
      setTapLoading(false);
      if (res.ok && res.config) {
        setTapConfig(res.config);
      } else {
        setTapError(res.error || "Could not load Apple Pay sync config");
      }
    });
    return () => {
      cancelled = true;
    };
  }, [mode]);

  const apAdjustments = useMemo(
    () => computeApplePayBalanceAdjustments(data.accounts, data.transactions),
    [data.accounts, data.transactions],
  );

  const testTapTxns = useMemo(
    () =>
      data.transactions.filter(
        (tx) =>
          tx.provider === "apple_pay" &&
          (tx.rawDescription?.startsWith("FINANTS_TEST_TAP") ||
            tx.description === "Apple Pay Test Tap" ||
            tx.description === "Google Wallet Test Tap"),
      ),
    [data.transactions],
  );

  const copyText = async (value: string, field: "url" | "token" | "body") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      notify(
        field === "url"
          ? "Webhook URL copied!"
          : field === "body"
            ? "MacroDroid body template copied!"
            : `${tapOwner}'s tap token copied!`,
      );
      setTimeout(() => setCopiedField((prev) => (prev === field ? null : prev)), 2200);
    } catch {
      notify("Long-press the text to copy it", "info");
    }
  };

  const handleSendTestTap = async () => {
    if (mode !== "live") {
      onOpenVaultAuth();
      return;
    }
    setSendingTestTap(true);
    const res = await sendTestApplePayTap({ owner: tapOwner, amount: 1.0 });
    setSendingTestTap(false);
    if (res.ok) {
      notify(`Live $1.00 test tap sent for ${tapOwner}! Watch balances update now.`);
      await refreshLiveData();
    } else {
      notify(res.error || "Test tap failed", "error");
    }
  };

  const handleClearTestTaps = async () => {
    for (const tx of testTapTxns) {
      await deleteTransaction(tx.id);
    }
    notify("Test tap cleared", "info");
  };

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
    const checkingTapDelta = apAdjustments.checkingReductionByAccount.get(acc.id) ?? 0;
    const creditTapDelta = apAdjustments.creditIncreaseByAccount.get(acc.id) ?? 0;
    const liveAdjustedBalance = isDebt
      ? acc.balance + creditTapDelta
      : acc.balance - checkingTapDelta;
    const activeTapDelta = isDebt ? creditTapDelta : checkingTapDelta;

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
              {activeTapDelta > 0.004 && (
                <span className="ml-1 font-semibold text-teal-300">
                  · ⚡ {isDebt ? "+" : "-"}
                  {formatExactCurrency(activeTapDelta)} live tap
                </span>
              )}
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
                  {formatExactCurrency(liveAdjustedBalance)}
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

      {/* Instant Tap Sync (2-Second Real-Time Updates: Pixel Google Wallet/BofA + iPhone Apple Pay) */}
      <section className="rounded-3xl border border-teal-500/25 bg-gradient-to-br from-[#102629] via-[#131a20] to-[#131a20] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-500/20 text-teal-300 ring-1 ring-teal-400/30">
              <Zap className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <h3 className="text-sm font-extrabold text-white">
                  {lang === "zh" ? "2秒实时刷卡同步 (Pixel & iPhone)" : "Instant Tap Sync"}
                </h3>
                <span className="rounded-full bg-teal-500/15 px-2 py-0.5 text-[10px] font-bold text-teal-300 ring-1 ring-teal-500/25">
                  {apAdjustments.activeTapCount > 0
                    ? `${apAdjustments.activeTapCount} live`
                    : lang === "zh"
                      ? "免费 · 自动去重"
                      : "Pixel & iPhone · Auto-Merges"}
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                {lang === "zh"
                  ? "Google Wallet / Apple Pay 刷卡后2秒更新，银行到账自动合并"
                  : "Google Wallet + BofA alerts (Pixel) & Apple Pay (iPhone) · merges when BofA syncs"}
              </p>
            </div>
          </div>

          <div className="inline-flex rounded-xl bg-[#0d1318] p-0.5 text-[11px] font-bold ring-1 ring-white/10">
            {(
              [
                { id: "Gino", label: "Gino · Pixel" },
                { id: "Xinyan", label: "Xinyan · iPhone" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTapOwner(opt.id)}
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 transition ${
                  tapOwner === opt.id
                    ? "bg-teal-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                <Smartphone className="h-3 w-3" />
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {mode !== "live" ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/8 bg-[#0d1318] px-3.5 py-2.5 text-xs text-slate-300">
            <span>
              {lang === "zh"
                ? "请先登录家庭金库以获取您的私人手机同步密钥。"
                : "Sign in to your Live Vault to reveal your private Pixel & iPhone tap tokens."}
            </span>
            <button
              type="button"
              onClick={onOpenVaultAuth}
              className="rounded-xl bg-teal-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-teal-400"
            >
              Sign In
            </button>
          </div>
        ) : (
          <div className="mt-3 space-y-2.5">
            {tapError && (
              <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {tapError}
              </p>
            )}

            {/* 1-Tap Copy Webhook URL + Per-Phone Token */}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/8 bg-[#0d1318] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Webhook URL
                  </span>
                  <button
                    type="button"
                    disabled={!tapConfig}
                    onClick={() => tapConfig && void copyText(tapConfig.webhookUrl, "url")}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/8 px-2 py-0.5 text-[11px] font-bold text-teal-300 hover:bg-white/15 disabled:opacity-40"
                  >
                    {copiedField === "url" ? (
                      <>
                        <Check className="h-3 w-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Copy
                      </>
                    )}
                  </button>
                </div>
                <p className="mt-1 truncate font-mono text-[11px] text-slate-300">
                  {tapLoading
                    ? "Loading..."
                    : tapConfig?.webhookUrl ?? "https://.../functions/v1/apple-pay-tap"}
                </p>
              </div>

              <div className="rounded-2xl border border-white/8 bg-[#0d1318] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    {tapOwner}&apos;s Header Token (<code className="text-teal-400">x-tap-token</code>)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowToken((v) => !v)}
                      className="rounded-lg p-1 text-slate-400 hover:bg-white/8 hover:text-white"
                      aria-label={showToken ? "Hide token" : "Show token"}
                    >
                      {showToken ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    </button>
                    <button
                      type="button"
                      disabled={!tapConfig}
                      onClick={() =>
                        tapConfig && void copyText(tapConfig.tokens[tapOwner], "token")
                      }
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-500/15 px-2 py-0.5 text-[11px] font-bold text-teal-300 hover:bg-teal-500/25 disabled:opacity-40"
                    >
                      {copiedField === "token" ? (
                        <>
                          <Check className="h-3 w-3" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                </div>
                <p className="mt-1 truncate font-mono text-[11px] text-slate-300">
                  {tapLoading
                    ? "Loading..."
                    : tapConfig
                      ? showToken
                        ? tapConfig.tokens[tapOwner]
                        : `${tapConfig.tokens[tapOwner].slice(0, 7)}••••••••••••••••••••••••`
                      : "—"}
                </p>
              </div>
            </div>

            {/* Extra 1-Tap Copy Body Box for Pixel MacroDroid */}
            {tapOwner === "Gino" && (
              <div className="rounded-2xl border border-white/8 bg-[#0d1318] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                    Pixel MacroDroid Body (<code className="text-teal-400">text/plain</code>)
                  </span>
                  <button
                    type="button"
                    onClick={() => void copyText(MACRODROID_BODY, "body")}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/8 px-2 py-0.5 text-[11px] font-bold text-teal-300 hover:bg-white/15"
                  >
                    {copiedField === "body" ? (
                      <>
                        <Check className="h-3 w-3" /> Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Copy Body
                      </>
                    )}
                  </button>
                </div>
                <pre className="mt-1 overflow-x-auto font-mono text-[11px] leading-snug text-slate-300">
                  {MACRODROID_BODY}
                </pre>
              </div>
            )}

            {/* Test Tap + Collapsible Phone Setup Guide */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={sendingTestTap}
                  onClick={() => void handleSendTestTap()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500/15 px-3 py-1.5 text-xs font-bold text-teal-300 ring-1 ring-teal-500/30 hover:bg-teal-500/25 disabled:opacity-50"
                >
                  <Zap className="h-3.5 w-3.5" />
                  {sendingTestTap ? "Sending..." : `Send $1 Test Tap (${tapOwner})`}
                </button>
                {testTapTxns.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleClearTestTaps()}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-xs font-bold text-rose-300 hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3 w-3" />
                    Clear Test ({testTapTxns.length})
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowTapGuide((v) => !v)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-slate-300 hover:text-white"
              >
                {tapOwner === "Gino"
                  ? "60-Sec Pixel Setup (MacroDroid)"
                  : lang === "zh"
                    ? "iPhone 60秒设置步骤"
                    : "60-Sec iPhone Setup (Shortcuts)"}
                {showTapGuide ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>

            {showTapGuide &&
              (tapOwner === "Gino" ? (
                <ol className="space-y-1.5 rounded-2xl border border-white/8 bg-[#0d1318] p-3 text-xs leading-relaxed text-slate-300">
                  <li>
                    <strong className="text-teal-300">1.</strong> Install free{" "}
                    <strong className="text-white">MacroDroid</strong> from Google Play (free tier allows 5 macros) and grant Notification Access.
                  </li>
                  <li>
                    <strong className="text-teal-300">2.</strong> Tap{" "}
                    <strong className="text-white">Add Macro</strong> →{" "}
                    <strong className="text-white">Triggers (+)</strong> →{" "}
                    <strong className="text-white">Device Events → Notification → Notification Received</strong> → select{" "}
                    <strong className="text-white">Google Wallet</strong> (and optionally{" "}
                    <strong className="text-white">Bank of America</strong> to catch online &amp; physical swipes too!).
                  </li>
                  <li>
                    <strong className="text-teal-300">3.</strong> Tap{" "}
                    <strong className="text-white">Actions (+)</strong> →{" "}
                    <strong className="text-white">Web Interactions → HTTP Request</strong> → Method:{" "}
                    <strong className="text-white">POST</strong> → paste the{" "}
                    <strong className="text-white">Webhook URL</strong> above.
                  </li>
                  <li>
                    <strong className="text-teal-300">4.</strong> Under{" "}
                    <strong className="text-white">Header Params</strong>, add{" "}
                    <code className="text-teal-300">x-tap-token</code> = *(paste Gino&apos;s token)*. Under{" "}
                    <strong className="text-white">Content Body</strong>, pick{" "}
                    <code className="text-teal-300">text/plain</code> and paste the 3-line{" "}
                    <strong className="text-white">Pixel MacroDroid Body</strong> above → Save! FinAnts parses Google Wallet &amp; BofA alerts automatically and ignores non-purchases.
                  </li>
                </ol>
              ) : (
                <ol className="space-y-1.5 rounded-2xl border border-white/8 bg-[#0d1318] p-3 text-xs leading-relaxed text-slate-300">
                  <li>
                    <strong className="text-teal-300">1.</strong>{" "}
                    {lang === "zh"
                      ? "打开 iPhone「快捷指令」→ 底部「自动化」→ 点击右上角「+」→ 选择「交易 (Transaction)」。"
                      : "Open iPhone Shortcuts → Automation tab → tap + → choose Transaction."}
                  </li>
                  <li>
                    <strong className="text-teal-300">2.</strong>{" "}
                    {lang === "zh"
                      ? "勾选所有银行卡 → 选「立即运行 (Run Immediately)」→ 关闭「运行时通知」→ 点击下一步 →「新建空白自动化」。"
                      : "Select all your cards → choose Run Immediately (turn off Notify When Run) → Next → New Blank Automation."}
                  </li>
                  <li>
                    <strong className="text-teal-300">3.</strong>{" "}
                    {lang === "zh"
                      ? "添加操作「获取 URL 内容」→ 粘贴上方 Webhook URL → 展开箭头 → 方法选 POST → 标头 (Headers) 添加 x-tap-token 并粘贴上方密钥。"
                      : "Add action Get Contents of URL → paste Webhook URL → tap arrow > → Method: POST → under Headers add x-tap-token and paste Xinyan's token above."}
                  </li>
                  <li>
                    <strong className="text-teal-300">4.</strong>{" "}
                    {lang === "zh"
                      ? "请求体 (Request Body) 选 JSON，添加 3 个文本字段：amount → 快捷指令输入(金额 Amount)、merchant → 快捷指令输入(商户 Merchant)、card → 快捷指令输入(卡片 Card or Pass) → 完成！"
                      : "Under Request Body (JSON), add 3 text fields using Shortcut Input: amount → Amount, merchant → Merchant, card → Card or Pass → tap Done!"}
                  </li>
                </ol>
              ))}
          </div>
        )}
      </section>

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
