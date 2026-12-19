"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { reconcileApplePayTransactions } from "@/lib/applePaySync";
import { getDefaultBudgets } from "@/lib/categories";
import { buildDemoDataset } from "@/lib/demoData";
import { currentMonthKey, normalizeOwner, todayISO, type ParsedCsvRow } from "@/lib/financeMath";
import { readEveryRow } from "@/lib/pagedRead";
import { syncPlaidBanks } from "@/lib/plaidBridge";
import { getWeekBounds, resolveActiveWeekPlan } from "@/lib/safeSpendEngine";
import {
  clearBrowserSupabaseConfig,
  getSupabaseClient,
  getSupabaseConfig,
  saveBrowserSupabaseConfig,
} from "@/lib/supabaseClient";
import type {
  Account,
  AppLang,
  BankConnection,
  Debt,
  FinAntsData,
  FinAntsPrefs,
  GoalMeta,
  GreenCardItem,
  GreenCardPhase,
  MerchantRule,
  Owner,
  OwnerLens,
  PendingPreview,
  Recurring,
  SavingsGoal,
  Transaction,
  WeekPlan,
} from "@/lib/types";

const PREFS_KEY = "finants-prefs-v2";

// ── Row Mappers (Supabase snake_case -> FinAnts camelCase) ────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */
function mapAccount(r: any): Account {
  return {
    id: r.id,
    name: r.name ?? "Account",
    owner: normalizeOwner(r.owner),
    last4: r.last4 ?? undefined,
    type: r.type ?? "checking",
    balance: Number(r.balance ?? 0),
    sortOrder: Number(r.sort_order ?? 0),
    connectionId: r.connection_id ?? undefined,
    providerAccountId: r.provider_account_id ?? undefined,
    pendingHold: r.pending_hold != null ? Number(r.pending_hold) : undefined,
    balanceSyncedAt: r.balance_synced_at ?? undefined,
    createdAt: r.created_at ?? new Date().toISOString(),
  };
}

function mapTransaction(r: any): Transaction {
  return {
    id: r.id,
    date: String(r.date ?? "").slice(0, 10),
    amount: Number(r.amount ?? 0),
    type: r.type === "income" ? "income" : "expense",
    categoryId: r.category_id ?? "other",
    description: r.description ?? "",
    rawDescription: r.raw_description ?? undefined,
    account: r.account ?? undefined,
    accountId: r.account_id ?? undefined,
    appliesTo: r.applies_to ?? undefined,
    flowOverride: r.flow_override ?? undefined,
    splits: Array.isArray(r.splits) && r.splits.length ? r.splits : undefined,
    pending: r.status === "pending",
    provider: r.provider ?? undefined,
    recordOnly: Boolean(r.record_only),
    needsReview: Boolean(r.needs_review),
    userCategorized: Boolean(r.user_categorized),
    createdAt: r.created_at ?? new Date().toISOString(),
  };
}

function mapDebt(r: any): Debt {
  return {
    id: r.id,
    name: r.name ?? "Debt",
    balance: Number(r.balance ?? 0),
    originalBalance: Number(r.original_balance ?? r.balance ?? 0),
    apr: r.apr != null ? Number(r.apr) : undefined,
    minPayment: r.min_payment != null ? Number(r.min_payment) : undefined,
    color: r.color ?? "#ef4444",
    providerAccountId: r.provider_account_id ?? undefined,
    trackPattern: r.track_pattern ?? undefined,
    trackedBaseline: r.tracked_baseline != null ? Number(r.tracked_baseline) : undefined,
    trackedSince: r.tracked_since ?? undefined,
    closedAt: r.closed_at ?? undefined,
    createdAt: r.created_at ?? new Date().toISOString(),
  };
}

function mapGoal(r: any): SavingsGoal {
  return {
    id: r.id,
    name: r.name ?? "Goal",
    saved: Number(r.saved ?? 0),
    target: Number(r.target ?? 0),
    icon: r.icon ?? "target",
    color: r.color ?? "#0f766e",
    createdAt: r.created_at ?? new Date().toISOString(),
  };
}

function mapRecurring(r: any): Recurring {
  return {
    id: r.id,
    name: r.name ?? "Bill",
    amount: Number(r.amount ?? 0),
    direction: r.direction ?? "out",
    cadence: r.cadence ?? "monthly",
    categoryId: r.category_id ?? undefined,
    accountId: r.account_id ?? undefined,
    toAccountId: r.to_account_id ?? undefined,
    owner: r.owner ?? undefined,
    active: r.active !== false,
    variable: Boolean(r.variable),
    note: r.note ?? undefined,
    dueDays: Array.isArray(r.due_days) ? r.due_days : undefined,
    anchorDate: r.anchor_date ?? undefined,
    startsOn: r.starts_on ?? undefined,
    endsOn: r.ends_on ?? undefined,
    knownAmount: r.known_amount != null ? Number(r.known_amount) : undefined,
    linkedDebtId: r.linked_debt_id ?? undefined,
    createdAt: r.created_at ?? new Date().toISOString(),
  };
}

function mapConnection(r: any): BankConnection {
  return {
    id: r.id,
    owner: r.owner ?? "Joint",
    provider: r.provider ?? "plaid",
    institution: r.institution ?? "Bank",
    itemId: r.item_id ?? undefined,
    status: r.status ?? "ok",
    lastSyncAt: r.last_sync_at ?? undefined,
    lastError: r.last_error ?? undefined,
    consecutiveFailures: Number(r.consecutive_failures ?? 0),
    createdAt: r.created_at ?? new Date().toISOString(),
  };
}

function mapPendingPreview(r: any): PendingPreview {
  return {
    id: r.id,
    connectionId: r.connection_id ?? undefined,
    accountId: r.account_id ?? undefined,
    date: r.date ? String(r.date).slice(0, 10) : undefined,
    amount: Number(r.amount ?? 0),
    description: r.description ?? undefined,
    categoryId: r.category_id ?? undefined,
    owner: r.owner ?? undefined,
  };
}

function mapRule(r: any): MerchantRule {
  return {
    id: r.id,
    pattern: r.pattern ?? "",
    kind: r.kind ?? "variable",
    categoryId: r.category_id ?? undefined,
    billName: r.bill_name ?? undefined,
    createdAt: r.created_at ?? new Date().toISOString(),
  };
}

function mapWeekPlan(r: any): WeekPlan {
  const lines: Record<string, number> = {};
  for (const [k, v] of Object.entries(r.lines ?? {})) {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) lines[k] = n;
  }
  return {
    id: r.id,
    weekStart: String(r.week_start ?? "").slice(0, 10),
    lines,
    setBy: r.set_by ?? undefined,
  };
}

function mapGreenCardItem(r: any): GreenCardItem {
  const phase: GreenCardPhase =
    r.phase === "step1_i130" ||
    r.phase === "step2_aos" ||
    r.phase === "step2_i864" ||
    r.phase === "post_filing"
      ? r.phase
      : "step1_i130";
  const owner: GreenCardItem["owner"] =
    r.owner === "Gino" || r.owner === "Xinyan" ? r.owner : "Both";
  return {
    id: String(r.id),
    phase,
    title: String(r.title ?? ""),
    titleZh: r.title_zh ?? undefined,
    detail: r.detail ?? undefined,
    detailZh: r.detail_zh ?? undefined,
    urgent: Boolean(r.urgent),
    done: Boolean(r.done),
    owner,
    fee: Number(r.fee ?? 0),
    edition: r.edition ?? undefined,
    fileHint: r.file_hint ?? undefined,
    sortOrder: Number(r.sort_order ?? 100),
    completedAt: r.completed_at ?? undefined,
    updatedAt: r.updated_at ?? new Date().toISOString(),
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface ToastItem {
  id: string;
  message: string;
  tone: "ok" | "error" | "info";
}

interface FinAntsContextValue {
  mode: "demo" | "live";
  session: Session | null;
  vaultConfigured: boolean;
  loading: boolean;
  syncing: boolean;
  error: string | null;
  data: FinAntsData;
  prefs: FinAntsPrefs;
  lens: OwnerLens;
  setLens: (l: OwnerLens) => void;
  monthKey: string;
  setMonthKey: (mk: string) => void;
  setLang: (lang: AppLang) => void;
  setDeviceOwner: (owner: Owner) => void;
  toast: ToastItem | null;
  notify: (message: string, tone?: ToastItem["tone"]) => void;

  // Vault connection & auth
  configureVault: (url: string, publishableKey: string) => void;
  disconnectVaultConfig: () => void;
  signIn: (email: string, password: string) => Promise<{ error?: string }>;
  signOut: () => Promise<void>;
  refreshLiveData: () => Promise<void>;
  triggerPlaidSync: (force?: boolean) => Promise<void>;

  // Transactions & Budgets
  setBudget: (categoryId: string, amount: number) => void;
  saveWeekPlan: (weekStart: string, lines: Record<string, number>) => Promise<void>;
  addTransaction: (input: {
    date: string;
    description: string;
    amount: number;
    type: "income" | "expense";
    categoryId: string;
    accountId?: string;
    isTransfer?: boolean;
    note?: string;
  }) => Promise<boolean>;
  updateTransactionCategory: (
    txnId: string,
    categoryId: string,
    saveRulePattern?: string,
  ) => Promise<void>;
  toggleTransactionTransfer: (txnId: string, markAsTransfer: boolean) => Promise<void>;
  setTransactionNote: (txnId: string, note: string) => void;
  deleteTransaction: (txnId: string) => Promise<void>;
  importCsvRows: (rows: ParsedCsvRow[], accountId?: string) => Promise<number>;

  // Accounts
  updateAccountOwner: (accountId: string, owner: Owner) => Promise<void>;
  updateAccountBalance: (accountId: string, balance: number) => Promise<void>;
  addManualAccount: (input: {
    name: string;
    owner: Owner;
    type: string;
    balance: number;
    last4?: string;
  }) => Promise<boolean>;

  // Goals & Debts
  addGoal: (input: {
    name: string;
    target: number;
    saved: number;
    icon: string;
    color: string;
    meta?: GoalMeta;
  }) => Promise<boolean>;
  contributeGoal: (goalId: string, delta: number) => Promise<void>;
  updateGoalMeta: (goalId: string, meta: GoalMeta) => void;
  deleteGoal: (goalId: string) => Promise<void>;
  addDebt: (input: {
    name: string;
    balance: number;
    originalBalance?: number;
    apr?: number;
    minPayment?: number;
    color: string;
  }) => Promise<boolean>;
  updateDebtBalance: (debtId: string, newBalance: number) => Promise<void>;

  // Green Card Plan Checklist (shared live across both phones)
  toggleGreenCardItem: (itemId: string) => Promise<void>;
  addGreenCardItem: (input: {
    phase: GreenCardPhase;
    title: string;
    detail?: string;
    owner?: "Gino" | "Xinyan" | "Both";
    fee?: number;
    edition?: string;
  }) => Promise<boolean>;
  deleteGreenCardItem: (itemId: string) => Promise<void>;
}

const FinAntsContext = createContext<FinAntsContextValue | null>(null);

function loadInitialPrefs(defaultGoalMeta: Record<string, GoalMeta>): FinAntsPrefs {
  const fallback: FinAntsPrefs = {
    budgets: {}, // empty = auto-derived live from Supabase week_plans + recurring bills!
    goalMeta: defaultGoalMeta,
    txnNotes: {},
    lang: "en",
    deviceOwner: "Gino",
  };
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<FinAntsPrefs>;
    return {
      budgets: parsed.budgets ?? {},
      goalMeta: { ...defaultGoalMeta, ...(parsed.goalMeta ?? {}) },
      txnNotes: parsed.txnNotes ?? {},
      lang: parsed.lang === "zh" ? "zh" : "en",
      deviceOwner:
        parsed.deviceOwner === "Xinyan" || parsed.deviceOwner === "Joint"
          ? parsed.deviceOwner
          : "Gino",
    };
  } catch {
    return fallback;
  }
}

export function FinAntsProvider({ children }: { children: React.ReactNode }) {
  const demoSeed = useMemo(() => buildDemoDataset(), []);
  const [vaultVersion, setVaultVersion] = useState(0);
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [data, setData] = useState<FinAntsData>(demoSeed.data);
  const [prefs, setPrefs] = useState<FinAntsPrefs>(() => loadInitialPrefs(demoSeed.goalMeta));
  const [lens, setLens] = useState<OwnerLens>("All");
  const [monthKey, setMonthKey] = useState<string>(() => currentMonthKey());
  const [toast, setToast] = useState<ToastItem | null>(null);
  const cleaningTapIdsRef = useRef<Set<string>>(new Set());

  const vaultConfigured = useMemo(() => {
    void vaultVersion;
    return getSupabaseConfig().source !== "none";
  }, [vaultVersion]);

  const mode: "demo" | "live" = session && vaultConfigured ? "live" : "demo";

  const notify = useCallback((message: string, tone: ToastItem["tone"] = "ok") => {
    const id = `${Date.now()}-${Math.random()}`;
    setToast({ id, message, tone });
    setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 3600);
  }, []);

  // Persist prefs
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota errors
    }
  }, [prefs]);

  // Listen for Supabase auth state when configured
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) {
      setSession(null);
      setData(demoSeed.data);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    client.auth.getSession().then(({ data: res }) => {
      if (cancelled) return;
      setSession(res.session);
      if (!res.session) {
        setData(demoSeed.data);
        setLoading(false);
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_ev, s) => {
      if (cancelled) return;
      setSession(s);
      if (!s) {
        setData(demoSeed.data);
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [vaultVersion, demoSeed.data]);

  // Load ALL live data from Supabase (using safe 500-row paged reads!)
  const refreshLiveData = useCallback(async () => {
    const client = getSupabaseClient();
    if (!client || !session) return;

    setLoading(true);
    setError(null);
    try {
      const [
        rawTxns,
        rawAccounts,
        rawDebts,
        rawGoals,
        rawRecurring,
        rawConns,
        rawPending,
        rawRules,
        rawWeekPlans,
        rawGreenCard,
      ] = await Promise.all([
        readEveryRow(client, "transactions", [
          { column: "date", ascending: false },
          { column: "created_at", ascending: false },
        ]),
        client.from("accounts").select("*").order("sort_order", { ascending: true }).then((r) => r.data ?? []),
        client.from("debts").select("*").order("created_at", { ascending: true }).then((r) => r.data ?? []),
        client.from("savings_goals").select("*").order("created_at", { ascending: true }).then((r) => r.data ?? []),
        client.from("recurring").select("*").order("name", { ascending: true }).then((r) => r.data ?? []),
        client.from("bank_connections").select("*").order("created_at", { ascending: true }).then((r) => r.data ?? []),
        client.from("pending_preview").select("*").then((r) => r.data ?? []),
        client.from("merchant_rules").select("*").order("created_at", { ascending: false }).then((r) => r.data ?? []),
        client.from("week_plans").select("*").order("week_start", { ascending: false }).then((r) => r.data ?? []),
        client.from("greencard_items").select("*").order("sort_order", { ascending: true }).then((r) => r.data ?? []),
      ]);

      const mappedTxns = rawTxns.map(mapTransaction);
      const mappedAccounts = rawAccounts.map(mapAccount);
      const reconciled = reconcileApplePayTransactions(mappedTxns, mappedAccounts);

      setData({
        transactions: reconciled.visibleTransactions,
        accounts: mappedAccounts,
        debts: rawDebts.map(mapDebt),
        goals: rawGoals.map(mapGoal),
        recurring: rawRecurring.map(mapRecurring),
        connections: rawConns.map(mapConnection),
        pendingPreviews: rawPending.map(mapPendingPreview),
        merchantRules: rawRules.map(mapRule),
        weekPlans: rawWeekPlans.map(mapWeekPlan),
        greenCardItems: rawGreenCard.map(mapGreenCardItem),
      });

      // Silently clean up any Apple Pay tap rows that Plaid has now caught up with (or aged >7d)
      const toDelete = [
        ...reconciled.supersededPairs.map((p) => p.applePay.id),
        ...reconciled.staleApplePayIds,
      ].filter((id) => !cleaningTapIdsRef.current.has(id));

      if (toDelete.length > 0) {
        for (const id of toDelete) cleaningTapIdsRef.current.add(id);
        void (async () => {
          try {
            for (const pair of reconciled.supersededPairs) {
              if (pair.applePay.userCategorized && !pair.plaid.userCategorized) {
                await client
                  .from("transactions")
                  .update({
                    category_id: pair.applePay.categoryId,
                    user_categorized: true,
                    needs_review: false,
                  })
                  .eq("id", pair.plaid.id);
              }
            }
            await client
              .from("transactions")
              .delete()
              .in("id", toDelete)
              .eq("provider", "apple_pay");
          } catch {
            // Non-blocking cleanup; next sync will retry safely
          }
        })();
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Failed to load household vault";
      setError(msg);
      notify(msg, "error");
    } finally {
      setLoading(false);
    }
  }, [session, notify]);

  // Initial fetch + realtime subscription when signed into Live Vault
  useEffect(() => {
    if (mode !== "live") return;
    void refreshLiveData();

    const client = getSupabaseClient();
    if (!client) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        void refreshLiveData();
      }, 450);
    };

    const channel = client
      .channel("finants-live-household")
      .on("postgres_changes", { event: "*", schema: "public", table: "transactions" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "accounts" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "debts" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "savings_goals" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "bank_connections" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "week_plans" }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "greencard_items" }, scheduleRefresh)
      .subscribe();

    // Zero-touch auto-refresh when returning to the app on phone/desktop (throttled to 2 min)
    let lastAutoRefresh = Date.now();
    const handleVisibility = () => {
      if (document.visibilityState === "visible" && Date.now() - lastAutoRefresh > 120_000) {
        lastAutoRefresh = Date.now();
        void refreshLiveData();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
      void client.removeChannel(channel);
    };
  }, [mode, refreshLiveData]);

  // Auto-derive live monthly category budgets directly from Supabase week_plans + active recurring bills
  // so both phones always stay 100% synced without manual budget entry.
  const effectivePrefs: FinAntsPrefs = useMemo(() => {
    const derived: Record<string, number> = { ...getDefaultBudgets() };
    const bounds = getWeekBounds(todayISO());
    const wp = resolveActiveWeekPlan(data.weekPlans, bounds.weekStart);

    // Variable lines derived directly from standing weekly plan (x 52 / 12)
    derived.groceries = Math.round((wp.groceries * 52) / 12);
    derived.shopping = Math.round((wp.household * 52) / 12);
    derived.dining = Math.round((wp.dining * 52) / 12);
    derived.transport = Math.round((wp.gas * 52) / 12);
    derived.pets = Math.round((wp.pets * 52) / 12);
    const miscMonthly = Math.round((wp.misc * 52) / 12);
    derived.entertainment = Math.round(miscMonthly / 2);
    derived.other = miscMonthly - derived.entertainment;

    // Fixed monthly lines derived from active recurring bills in the selected month
    const fixedBuckets: Record<string, number> = {
      housing: 0,
      utilities: 0,
      subscriptions: 0,
      bills: 0,
      car: 0,
    };
    const monthStart = `${monthKey}-01`;
    const monthEnd = `${monthKey}-31`;
    for (const r of data.recurring) {
      if (!r.active || r.direction !== "out") continue;
      if (r.startsOn && r.startsOn > monthEnd) continue;
      if (r.endsOn && r.endsOn < monthStart) continue;
      if (r.cadence === "yearly" || r.cadence === "semiannual" || r.cadence === "quarterly") continue;
      const cat = r.categoryId ?? "bills";
      if (cat in fixedBuckets) {
        fixedBuckets[cat] += r.knownAmount != null ? r.knownAmount : r.amount;
      }
    }
    for (const [k, v] of Object.entries(fixedBuckets)) {
      if (v > 0) derived[k] = Math.round(v);
    }

    return {
      ...prefs,
      budgets: { ...derived, ...prefs.budgets },
    };
  }, [data.weekPlans, data.recurring, monthKey, prefs]);

  // ── Auth & Vault actions ────────────────────────────────────────────────────

  const configureVault = useCallback(
    (url: string, publishableKey: string) => {
      saveBrowserSupabaseConfig(url, publishableKey);
      setVaultVersion((v) => v + 1);
      notify("Vault settings saved. Sign in with your household account.");
    },
    [notify],
  );

  const disconnectVaultConfig = useCallback(() => {
    clearBrowserSupabaseConfig();
    setSession(null);
    setData(demoSeed.data);
    setVaultVersion((v) => v + 1);
    notify("Switched back to Demo Preview", "info");
  }, [demoSeed.data, notify]);

  const signIn = useCallback(async (email: string, password: string) => {
    const client = getSupabaseClient();
    if (!client) return { error: "Configure your Supabase key first." };
    const { error: authErr } = await client.auth.signInWithPassword({ email, password });
    if (authErr) return { error: authErr.message };
    notify("Welcome back to your live household vault!");
    return {};
  }, [notify]);

  const signOut = useCallback(async () => {
    const client = getSupabaseClient();
    if (client) await client.auth.signOut();
    setSession(null);
    setData(demoSeed.data);
    notify("Signed out — showing Demo Preview", "info");
  }, [demoSeed.data, notify]);

  const triggerPlaidSync = useCallback(
    async (force = false) => {
      if (mode === "demo") {
        setSyncing(true);
        setTimeout(() => {
          setData((prev) => ({
            ...prev,
            connections: prev.connections.map((c) =>
              c.status === "ok" ? { ...c, lastSyncAt: new Date().toISOString() } : c,
            ),
          }));
          setSyncing(false);
          notify("Demo sync complete — sign in to your live vault to pull real banks", "info");
        }, 700);
        return;
      }

      setSyncing(true);
      try {
        const res = await syncPlaidBanks(force);
        if (!res.ok) {
          notify(res.error || "Bank sync failed", "error");
        } else {
          notify(res.summary || "Banks synced!");
          await refreshLiveData();
        }
      } finally {
        setSyncing(false);
      }
    },
    [mode, notify, refreshLiveData],
  );

  // ── Preferences ─────────────────────────────────────────────────────────────

  const setLang = useCallback((lang: AppLang) => {
    setPrefs((p) => ({ ...p, lang }));
  }, []);

  const setDeviceOwner = useCallback((deviceOwner: Owner) => {
    setPrefs((p) => ({ ...p, deviceOwner }));
  }, []);

  const setBudget = useCallback((categoryId: string, amount: number) => {
    setPrefs((p) => ({
      ...p,
      budgets: { ...p.budgets, [categoryId]: Math.max(0, Math.round(amount)) },
    }));
  }, []);

  const saveWeekPlan = useCallback(
    async (weekStart: string, lines: Record<string, number>) => {
      const cleaned: Record<string, number> = {};
      for (const [k, v] of Object.entries(lines)) {
        cleaned[k] = Math.max(0, Math.round(Number(v) || 0));
      }
      const nextRow: WeekPlan = {
        id: `wp-${weekStart}`,
        weekStart,
        lines: cleaned,
        setBy: prefs.deviceOwner === "Xinyan" ? "xinyan" : "gino",
      };
      setData((prev) => ({
        ...prev,
        weekPlans: [nextRow, ...prev.weekPlans.filter((w) => w.weekStart !== weekStart)].sort(
          (a, b) => b.weekStart.localeCompare(a.weekStart),
        ),
      }));

      if (mode === "demo") {
        notify("Weekly spending plan updated");
        return;
      }

      const client = getSupabaseClient();
      if (!client) return;
      const { error: err } = await client
        .from("week_plans")
        .upsert(
          {
            week_start: weekStart,
            lines: cleaned,
            set_by: nextRow.setBy,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "week_start" },
        );
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
      } else {
        notify("Weekly plan synced to both phones!");
      }
    },
    [mode, prefs.deviceOwner, notify, refreshLiveData],
  );

  const setTransactionNote = useCallback((txnId: string, note: string) => {
    setPrefs((p) => {
      const next = { ...p.txnNotes };
      if (!note.trim()) delete next[txnId];
      else next[txnId] = note.trim();
      return { ...p, txnNotes: next };
    });
  }, []);

  const updateGoalMeta = useCallback((goalId: string, meta: GoalMeta) => {
    setPrefs((p) => ({
      ...p,
      goalMeta: { ...p.goalMeta, [goalId]: { ...(p.goalMeta[goalId] ?? {}), ...meta } },
    }));
  }, []);

  // ── Transactions CRUD ───────────────────────────────────────────────────────

  const addTransaction: FinAntsContextValue["addTransaction"] = useCallback(
    async (input) => {
      const acc = data.accounts.find((a) => a.id === input.accountId);
      const appliesTo = input.isTransfer ? { kind: "transfer" as const } : undefined;
      if (mode === "demo") {
        const id = `demo-txn-${Date.now()}`;
        const row: Transaction = {
          id,
          date: input.date,
          amount: Math.abs(input.amount),
          type: input.type,
          categoryId: input.categoryId,
          description: input.description.trim(),
          accountId: acc?.id,
          account: acc?.name,
          appliesTo,
          userCategorized: true,
          createdAt: new Date().toISOString(),
        };
        setData((prev) => ({
          ...prev,
          transactions: [row, ...prev.transactions].sort((a, b) => b.date.localeCompare(a.date)),
        }));
        if (input.note?.trim()) setTransactionNote(id, input.note);
        notify("Entry added");
        return true;
      }

      const client = getSupabaseClient();
      if (!client) return false;
      const { data: inserted, error: err } = await client
        .from("transactions")
        .insert({
          date: input.date,
          amount: Math.abs(input.amount),
          type: input.type,
          category_id: input.categoryId,
          description: input.description.trim(),
          account_id: acc?.id ?? null,
          account: acc?.name ?? null,
          applies_to: appliesTo ?? null,
          user_categorized: true,
          status: "posted",
        })
        .select("*")
        .single();

      if (err || !inserted) {
        notify(err?.message || "Could not save transaction", "error");
        return false;
      }
      if (input.note?.trim()) setTransactionNote(inserted.id, input.note);
      await refreshLiveData();
      notify("Saved to household ledger");
      return true;
    },
    [mode, data.accounts, notify, refreshLiveData, setTransactionNote],
  );

  const updateTransactionCategory = useCallback(
    async (txnId: string, categoryId: string, saveRulePattern?: string) => {
      // Optimistic update
      setData((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txnId ? { ...t, categoryId, userCategorized: true, needsReview: false } : t,
        ),
      }));

      if (mode === "demo") {
        if (saveRulePattern?.trim()) {
          const pat = saveRulePattern.trim();
          setData((prev) => ({
            ...prev,
            merchantRules: [
              {
                id: `demo-rule-${Date.now()}`,
                pattern: pat,
                kind: "variable",
                categoryId,
                createdAt: new Date().toISOString(),
              },
              ...prev.merchantRules,
            ],
            transactions: prev.transactions.map((t) =>
              `${t.description} ${t.rawDescription ?? ""}`.toUpperCase().includes(pat.toUpperCase())
                ? { ...t, categoryId, userCategorized: true, needsReview: false }
                : t,
            ),
          }));
          notify(`Category updated & rule saved for "${pat}"`);
        } else {
          notify("Category updated");
        }
        return;
      }

      const client = getSupabaseClient();
      if (!client) return;
      const { error: err } = await client
        .from("transactions")
        .update({ category_id: categoryId, user_categorized: true, needs_review: false })
        .eq("id", txnId);

      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
        return;
      }

      if (saveRulePattern?.trim()) {
        await client.from("merchant_rules").insert({
          pattern: saveRulePattern.trim().toUpperCase(),
          kind: "variable",
          category_id: categoryId,
        });
        notify(`Saved category & merchant rule for "${saveRulePattern.trim()}"`);
      } else {
        notify("Category saved");
      }
      await refreshLiveData();
    },
    [mode, notify, refreshLiveData],
  );

  const toggleTransactionTransfer = useCallback(
    async (txnId: string, markAsTransfer: boolean) => {
      const nextApplies = markAsTransfer ? { kind: "transfer" as const } : undefined;
      setData((prev) => ({
        ...prev,
        transactions: prev.transactions.map((t) =>
          t.id === txnId ? { ...t, appliesTo: nextApplies } : t,
        ),
      }));

      if (mode === "demo") {
        notify(markAsTransfer ? "Excluded from spending (transfer)" : "Included in spending");
        return;
      }

      const client = getSupabaseClient();
      if (!client) return;
      const { error: err } = await client
        .from("transactions")
        .update({ applies_to: nextApplies ?? null })
        .eq("id", txnId);
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
        return;
      }
      notify(markAsTransfer ? "Marked as transfer (excluded from spending)" : "Restored to spending");
    },
    [mode, notify, refreshLiveData],
  );

  const deleteTransaction = useCallback(
    async (txnId: string) => {
      setData((prev) => ({
        ...prev,
        transactions: prev.transactions.filter((t) => t.id !== txnId),
      }));
      if (mode === "demo") {
        notify("Entry removed", "info");
        return;
      }
      const client = getSupabaseClient();
      if (!client) return;
      const { error: err } = await client.from("transactions").delete().eq("id", txnId);
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
      } else {
        notify("Transaction deleted", "info");
      }
    },
    [mode, notify, refreshLiveData],
  );

  const importCsvRows = useCallback(
    async (rows: ParsedCsvRow[], accountId?: string): Promise<number> => {
      const acc = data.accounts.find((a) => a.id === accountId);
      // Simple duplicate signature guard (date + amount + normalized description)
      const existingSig = new Set(
        data.transactions.map(
          (t) => `${t.date}|${t.amount.toFixed(2)}|${t.description.trim().toLowerCase().slice(0, 24)}`,
        ),
      );
      const unique = rows.filter((r) => {
        const sig = `${r.date}|${r.amount.toFixed(2)}|${r.description.trim().toLowerCase().slice(0, 24)}`;
        if (existingSig.has(sig)) return false;
        existingSig.add(sig);
        return true;
      });
      if (unique.length === 0) {
        notify("All CSV rows already exist in your ledger", "info");
        return 0;
      }

      if (mode === "demo") {
        const now = new Date().toISOString();
        const created: Transaction[] = unique.map((r, i) => ({
          id: `demo-csv-${Date.now()}-${i}`,
          date: r.date,
          amount: r.amount,
          type: r.type,
          categoryId: r.categoryId,
          description: r.description,
          rawDescription: r.description,
          accountId: acc?.id,
          account: acc?.name,
          appliesTo: r.isTransfer ? { kind: "transfer" } : undefined,
          recordOnly: true,
          createdAt: now,
        }));
        setData((prev) => ({
          ...prev,
          transactions: [...created, ...prev.transactions].sort((a, b) =>
            b.date.localeCompare(a.date),
          ),
        }));
        notify(`Imported ${created.length} transactions from CSV`);
        return created.length;
      }

      const client = getSupabaseClient();
      if (!client) return 0;
      const payload = unique.map((r) => ({
        date: r.date,
        amount: r.amount,
        type: r.type,
        category_id: r.categoryId,
        description: r.description,
        raw_description: r.description,
        account_id: acc?.id ?? null,
        account: acc?.name ?? null,
        applies_to: r.isTransfer ? { kind: "transfer" } : null,
        record_only: true,
        status: "posted",
      }));
      const { error: err } = await client.from("transactions").insert(payload);
      if (err) {
        notify(err.message, "error");
        return 0;
      }
      await refreshLiveData();
      notify(`Imported ${payload.length} transactions to your live vault`);
      return payload.length;
    },
    [mode, data.accounts, data.transactions, notify, refreshLiveData],
  );

  // ── Accounts ────────────────────────────────────────────────────────────────

  const updateAccountOwner = useCallback(
    async (accountId: string, owner: Owner) => {
      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === accountId ? { ...a, owner } : a)),
      }));
      if (mode === "demo") {
        notify(`Account assigned to ${owner}`);
        return;
      }
      const client = getSupabaseClient();
      if (!client) return;
      const { error: err } = await client.from("accounts").update({ owner }).eq("id", accountId);
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
      } else {
        notify(`Updated owner to ${owner}`);
      }
    },
    [mode, notify, refreshLiveData],
  );

  const updateAccountBalance = useCallback(
    async (accountId: string, balance: number) => {
      setData((prev) => ({
        ...prev,
        accounts: prev.accounts.map((a) => (a.id === accountId ? { ...a, balance } : a)),
      }));
      if (mode === "demo") {
        notify("Balance updated");
        return;
      }
      const client = getSupabaseClient();
      if (!client) return;
      const { error: err } = await client.from("accounts").update({ balance }).eq("id", accountId);
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
      } else {
        notify("Account balance reconciled");
      }
    },
    [mode, notify, refreshLiveData],
  );

  const addManualAccount: FinAntsContextValue["addManualAccount"] = useCallback(
    async (input) => {
      if (mode === "demo") {
        const acc: Account = {
          id: `demo-acc-${Date.now()}`,
          name: input.name.trim(),
          owner: input.owner,
          type: input.type,
          balance: input.balance,
          last4: input.last4?.trim() || undefined,
          sortOrder: data.accounts.length + 1,
          createdAt: new Date().toISOString(),
        };
        setData((prev) => ({ ...prev, accounts: [...prev.accounts, acc] }));
        notify(`Added ${acc.name}`);
        return true;
      }

      const client = getSupabaseClient();
      if (!client) return false;
      const { error: err } = await client.from("accounts").insert({
        name: input.name.trim(),
        owner: input.owner,
        type: input.type,
        balance: input.balance,
        last4: input.last4?.trim() || null,
        sort_order: data.accounts.length + 1,
      });
      if (err) {
        notify(err.message, "error");
        return false;
      }
      await refreshLiveData();
      notify(`Added ${input.name.trim()}`);
      return true;
    },
    [mode, data.accounts.length, notify, refreshLiveData],
  );

  // ── Goals & Debts ───────────────────────────────────────────────────────────

  const addGoal: FinAntsContextValue["addGoal"] = useCallback(
    async (input) => {
      if (mode === "demo") {
        const id = `demo-goal-${Date.now()}`;
        const g: SavingsGoal = {
          id,
          name: input.name.trim(),
          saved: Math.max(0, input.saved),
          target: Math.max(1, input.target),
          icon: input.icon,
          color: input.color,
          createdAt: new Date().toISOString(),
        };
        setData((prev) => ({ ...prev, goals: [...prev.goals, g] }));
        if (input.meta) updateGoalMeta(id, input.meta);
        notify(`Goal "${g.name}" created!`);
        return true;
      }

      const client = getSupabaseClient();
      if (!client) return false;
      const { data: inserted, error: err } = await client
        .from("savings_goals")
        .insert({
          name: input.name.trim(),
          saved: Math.max(0, input.saved),
          target: Math.max(1, input.target),
          icon: input.icon,
          color: input.color,
        })
        .select("*")
        .single();
      if (err || !inserted) {
        notify(err?.message || "Could not create goal", "error");
        return false;
      }
      if (input.meta) updateGoalMeta(inserted.id, input.meta);
      await refreshLiveData();
      notify(`Goal "${input.name.trim()}" created!`);
      return true;
    },
    [mode, notify, refreshLiveData, updateGoalMeta],
  );

  const contributeGoal = useCallback(
    async (goalId: string, delta: number) => {
      const target = data.goals.find((g) => g.id === goalId);
      if (!target) return;
      const nextSaved = Math.max(0, Math.round((target.saved + delta) * 100) / 100);

      setData((prev) => ({
        ...prev,
        goals: prev.goals.map((g) => (g.id === goalId ? { ...g, saved: nextSaved } : g)),
      }));

      if (mode === "demo") {
        notify(delta >= 0 ? `Added $${delta.toFixed(0)} toward ${target.name}!` : `Updated ${target.name}`);
        return;
      }

      const client = getSupabaseClient();
      if (!client) return;
      const { error: err } = await client
        .from("savings_goals")
        .update({ saved: nextSaved })
        .eq("id", goalId);
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
      } else {
        notify(`Updated ${target.name}!`);
      }
    },
    [mode, data.goals, notify, refreshLiveData],
  );

  const deleteGoal = useCallback(
    async (goalId: string) => {
      setData((prev) => ({ ...prev, goals: prev.goals.filter((g) => g.id !== goalId) }));
      if (mode === "demo") {
        notify("Goal removed", "info");
        return;
      }
      const client = getSupabaseClient();
      if (!client) return;
      const { error: err } = await client.from("savings_goals").delete().eq("id", goalId);
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
      } else {
        notify("Goal deleted", "info");
      }
    },
    [mode, notify, refreshLiveData],
  );

  const addDebt: FinAntsContextValue["addDebt"] = useCallback(
    async (input) => {
      const orig = Math.max(input.balance, input.originalBalance ?? input.balance);
      if (mode === "demo") {
        const d: Debt = {
          id: `demo-debt-${Date.now()}`,
          name: input.name.trim(),
          balance: Math.max(0, input.balance),
          originalBalance: orig,
          apr: input.apr,
          minPayment: input.minPayment,
          color: input.color,
          createdAt: new Date().toISOString(),
        };
        setData((prev) => ({ ...prev, debts: [...prev.debts, d] }));
        notify(`Tracking debt "${d.name}"`);
        return true;
      }

      const client = getSupabaseClient();
      if (!client) return false;
      const { error: err } = await client.from("debts").insert({
        name: input.name.trim(),
        balance: Math.max(0, input.balance),
        original_balance: orig,
        apr: input.apr ?? null,
        min_payment: input.minPayment ?? null,
        color: input.color,
      });
      if (err) {
        notify(err.message, "error");
        return false;
      }
      await refreshLiveData();
      notify(`Tracking debt "${input.name.trim()}"`);
      return true;
    },
    [mode, notify, refreshLiveData],
  );

  const updateDebtBalance = useCallback(
    async (debtId: string, newBalance: number) => {
      const clamped = Math.max(0, Math.round(newBalance * 100) / 100);
      const closedAt = clamped <= 0.005 ? todayISO() : undefined;
      setData((prev) => ({
        ...prev,
        debts: prev.debts.map((d) =>
          d.id === debtId ? { ...d, balance: clamped, closedAt } : d,
        ),
      }));

      if (mode === "demo") {
        notify(clamped === 0 ? "Debt paid off! Celebration time!" : "Debt balance updated");
        return;
      }
      const client = getSupabaseClient();
      if (!client) return;
      const payload: Record<string, unknown> = { balance: clamped };
      if (closedAt) payload.closed_at = closedAt;
      const { error: err } = await client.from("debts").update(payload).eq("id", debtId);
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
      } else {
        notify(clamped === 0 ? "Debt marked paid off!" : "Debt balance saved");
      }
    },
    [mode, notify, refreshLiveData],
  );

  // ── Green Card Plan Checklist CRUD ──────────────────────────────────────────

  const toggleGreenCardItem = useCallback(
    async (itemId: string) => {
      const target = data.greenCardItems.find((i) => i.id === itemId);
      if (!target) return;
      const nextDone = !target.done;
      const nowIso = new Date().toISOString();

      setData((prev) => ({
        ...prev,
        greenCardItems: prev.greenCardItems.map((i) =>
          i.id === itemId
            ? { ...i, done: nextDone, completedAt: nextDone ? nowIso : undefined, updatedAt: nowIso }
            : i,
        ),
      }));

      if (mode === "demo") return;
      const client = getSupabaseClient();
      if (!client) return;
      const { error: err } = await client
        .from("greencard_items")
        .update({
          done: nextDone,
          completed_at: nextDone ? nowIso : null,
          updated_at: nowIso,
        })
        .eq("id", itemId);
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
      }
    },
    [mode, data.greenCardItems, notify, refreshLiveData],
  );

  const addGreenCardItem: FinAntsContextValue["addGreenCardItem"] = useCallback(
    async (input) => {
      const title = input.title.trim();
      if (!title) return false;
      const nowIso = new Date().toISOString();
      const id = `custom-${Date.now()}`;
      const maxSort = data.greenCardItems
        .filter((i) => i.phase === input.phase)
        .reduce((m, i) => Math.max(m, i.sortOrder), 90);
      const row: GreenCardItem = {
        id,
        phase: input.phase,
        title,
        detail: input.detail?.trim() || undefined,
        urgent: false,
        done: false,
        owner: input.owner ?? "Both",
        fee: Math.max(0, Number(input.fee ?? 0)),
        edition: input.edition?.trim() || undefined,
        sortOrder: maxSort + 10,
        updatedAt: nowIso,
      };

      setData((prev) => ({
        ...prev,
        greenCardItems: [...prev.greenCardItems, row],
      }));

      if (mode === "demo") {
        notify("Added to GreenCard checklist");
        return true;
      }

      const client = getSupabaseClient();
      if (!client) return false;
      const { error: err } = await client.from("greencard_items").insert({
        id: row.id,
        phase: row.phase,
        title: row.title,
        detail: row.detail ?? null,
        urgent: false,
        done: false,
        owner: row.owner,
        fee: row.fee,
        edition: row.edition ?? null,
        sort_order: row.sortOrder,
        updated_at: nowIso,
      });
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
        return false;
      }
      notify("Synced checklist item to both phones!");
      return true;
    },
    [mode, data.greenCardItems, notify, refreshLiveData],
  );

  const deleteGreenCardItem = useCallback(
    async (itemId: string) => {
      setData((prev) => ({
        ...prev,
        greenCardItems: prev.greenCardItems.filter((i) => i.id !== itemId),
      }));
      if (mode === "demo") {
        notify("Item removed", "info");
        return;
      }
      const client = getSupabaseClient();
      if (!client) return;
      const { error: err } = await client.from("greencard_items").delete().eq("id", itemId);
      if (err) {
        notify(err.message, "error");
        await refreshLiveData();
      } else {
        notify("Checklist item removed", "info");
      }
    },
    [mode, notify, refreshLiveData],
  );

  const value: FinAntsContextValue = {
    mode,
    session,
    vaultConfigured,
    loading,
    syncing,
    error,
    data,
    prefs: effectivePrefs,
    lens,
    setLens,
    monthKey,
    setMonthKey,
    setLang,
    setDeviceOwner,
    toast,
    notify,
    configureVault,
    disconnectVaultConfig,
    signIn,
    signOut,
    refreshLiveData,
    triggerPlaidSync,
    setBudget,
    saveWeekPlan,
    addTransaction,
    updateTransactionCategory,
    toggleTransactionTransfer,
    setTransactionNote,
    deleteTransaction,
    importCsvRows,
    updateAccountOwner,
    updateAccountBalance,
    addManualAccount,
    addGoal,
    contributeGoal,
    updateGoalMeta,
    deleteGoal,
    addDebt,
    updateDebtBalance,
    toggleGreenCardItem,
    addGreenCardItem,
    deleteGreenCardItem,
  };

  return <FinAntsContext.Provider value={value}>{children}</FinAntsContext.Provider>;
}

export function useFinAnts() {
  const ctx = useContext(FinAntsContext);
  if (!ctx) throw new Error("useFinAnts must be used inside FinAntsProvider");
  return ctx;
}
