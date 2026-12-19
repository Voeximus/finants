"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  Zap,
} from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useFinAnts } from "@/context/FinAntsProvider";
import { getCategory } from "@/lib/categories";
import {
  computeGoalPace,
  computeMonthlySummary,
  computeSixMonthTrend,
  currentMonthKey,
  formatCurrency,
  formatMonthLabel,
  getBillsForMonth,
  isExcludedFromCashflow,
  shiftMonthKey,
  txnMatchesLens,
  txnOwner,
} from "@/lib/financeMath";
import { t } from "@/lib/i18n";
import { connectionNeedsRepair } from "@/lib/plaidBridge";
import { computeSafeSpend } from "@/lib/safeSpendEngine";
import type { TabId } from "@/lib/types";
import { CategoryIcon } from "./CategoryIcon";
import { SafeSpendWidget } from "./SafeSpendWidget";

export function HomeView({
  onNavigate,
  onSelectCategory,
  onQuickAdd,
}: {
  onNavigate: (tab: TabId) => void;
  onSelectCategory: (categoryId: string) => void;
  onQuickAdd: () => void;
}) {
  const {
    data,
    prefs,
    lens,
    monthKey,
    setMonthKey,
    syncing,
    triggerPlaidSync,
    contributeGoal,
  } = useFinAnts();

  const lang = prefs.lang;
  const [spendTab, setSpendTab] = useState<"categories" | "trend">("categories");
  const [rightTab, setRightTab] = useState<"goals" | "bills">(
    data.goals.length === 0 ? "bills" : "goals",
  );

  // Auto-switch right panel to Bills if live vault loads with 0 goals yet
  React.useEffect(() => {
    if (data.goals.length === 0) setRightTab("bills");
  }, [data.goals.length]);

  const summary = useMemo(
    () =>
      computeMonthlySummary({
        transactions: data.transactions,
        accounts: data.accounts,
        debts: data.debts,
        budgets: prefs.budgets,
        monthKey,
        lens,
      }),
    [data.transactions, data.accounts, data.debts, prefs.budgets, monthKey, lens],
  );

  const trend = useMemo(
    () => computeSixMonthTrend(data.transactions, data.accounts, lens, monthKey),
    [data.transactions, data.accounts, lens, monthKey],
  );

  const bills = useMemo(
    () =>
      getBillsForMonth({
        recurring: data.recurring,
        debts: data.debts,
        transactions: data.transactions,
        monthKey,
        lens,
      }),
    [data.recurring, data.debts, data.transactions, monthKey, lens],
  );

  const accountsById = useMemo(
    () => new Map(data.accounts.map((a) => [a.id, a])),
    [data.accounts],
  );

  const recentTxns = useMemo(
    () =>
      data.transactions
        .filter((tx) => txnMatchesLens(tx, lens, accountsById))
        .slice(0, 5),
    [data.transactions, lens, accountsById],
  );

  const brokenConns = useMemo(
    () => data.connections.filter(connectionNeedsRepair),
    [data.connections],
  );

  const topCategories = useMemo(
    () => summary.byCategory.filter((c) => c.spent > 0).slice(0, 5),
    [summary.byCategory],
  );

  const unpaidBillsTotal = useMemo(
    () => bills.filter((b) => !b.paid).reduce((s, b) => s + b.amount, 0),
    [bills],
  );

  // Live 35-day cash runway (always reflects real bank cash, next payday & Jan 1 Rent!)
  const safe = useMemo(
    () =>
      computeSafeSpend({
        accounts: data.accounts,
        transactions: data.transactions,
        recurring: data.recurring,
        debts: data.debts,
        weekPlans: data.weekPlans,
      }),
    [data.accounts, data.transactions, data.recurring, data.debts, data.weekPlans],
  );

  const isCurrentMonth = monthKey === currentMonthKey();

  // Include pending paychecks already credited in checking (like today's direct deposit)
  // so mid-month "Received" reflects reality instead of showing a misleading red deficit.
  const pendingIncomeInMonth = useMemo(() => {
    let sum = 0;
    for (const tx of data.transactions) {
      if (!tx.pending || tx.type !== "income") continue;
      if (!tx.date.startsWith(monthKey)) continue;
      if (!txnMatchesLens(tx, lens, accountsById)) continue;
      if (/PENDING\s+PAYMENT/i.test(tx.description)) continue;
      sum += Number(tx.amount || 0);
    }
    return Math.round(sum * 100) / 100;
  }, [data.transactions, monthKey, lens, accountsById]);

  // Remaining scheduled paychecks still coming in the current month (e.g. Dec 25 + Dec 31)
  const remainingPaychecksInMonth = useMemo(() => {
    if (!isCurrentMonth) return 0;
    let sum = 0;
    for (const day of safe.runway.days) {
      if (!day.date.startsWith(monthKey)) continue;
      for (const ev of day.events) {
        if (!ev.startsWith("+")) continue;
        if (lens !== "All" && !ev.toLowerCase().includes(lens.toLowerCase())) continue;
        const m = ev.match(/\(\$([\d,]+)\)/);
        if (m) sum += Number(m[1].replace(/,/g, ""));
      }
    }
    return sum;
  }, [isCurrentMonth, safe.runway.days, monthKey, lens]);

  const receivedDisplay = Math.round((summary.income + pendingIncomeInMonth) * 100) / 100;

  // Honest total spending vs total monthly plan (no hidden mismatch between Out and the progress bar!)
  const totalSpendPct =
    summary.totalBudget > 0
      ? Math.min(100, Math.round((summary.spending / summary.totalBudget) * 100))
      : 0;

  return (
    <div className="space-y-4">
      {/* Slim 1-line bank repair pill (only if needed) */}
      {brokenConns.length > 0 && (
        <button
          type="button"
          onClick={() => onNavigate("banks")}
          className="flex w-full items-center justify-between gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2 text-left text-xs transition hover:bg-amber-500/15"
        >
          <span className="flex min-w-0 items-center gap-2 font-semibold text-amber-200">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <span className="truncate">
              {brokenConns.map((c) => c.institution || "Bank").join(", ")} needs re-login
            </span>
          </span>
          <span className="shrink-0 font-bold text-amber-300">{t(lang, "repairLogin")} →</span>
        </button>
      )}

      {/* Unified Compact Hero Cockpit: Real Cash + Next Payday + 35-Day Low + Clear Month Pulse */}
      <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#131a20]">
        <div className="bg-gradient-to-br from-[#0e3f3b] via-[#0c3534] to-[#11242b] px-5 py-4 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-200/80">
                {lang === "zh" ? "支票账户可用现金" : "Cash in Checking"}
              </p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <p className="text-3xl font-extrabold tracking-tight text-white tabular-nums sm:text-4xl">
                  {formatCurrency(summary.spendableCash)}
                </p>
                {summary.liveTapCount > 0 && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-teal-400/15 px-2 py-0.5 text-[10px] font-bold text-teal-200 ring-1 ring-teal-400/30">
                    <Zap className="h-2.5 w-2.5 text-teal-300" />
                    {lang === "zh"
                      ? `含 ${summary.liveTapCount} 笔实时刷卡`
                      : `${summary.liveTapCount} live ${summary.liveTapCount === 1 ? "tap" : "taps"}`}
                  </span>
                )}
                {safe.runway.nextPayday && lens === "All" && (
                  <span className="text-xs font-medium text-teal-200/85 tabular-nums">
                    {lang === "zh" ? "下次发薪" : "Next pay"}:{" "}
                    <strong className="text-emerald-300">
                      {safe.runway.nextPayday.label} (+{formatCurrency(safe.runway.nextPayday.amount)})
                    </strong>
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void triggerPlaidSync(true)}
                disabled={syncing}
                className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-white/10 px-3 py-1.5 text-xs font-semibold text-teal-100 ring-1 ring-white/15 transition hover:bg-white/15 disabled:opacity-60"
                title="Sync all banks"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? "animate-spin" : ""}`} />
                <span className="hidden sm:inline">
                  {syncing ? t(lang, "syncing") : t(lang, "syncAll")}
                </span>
              </button>
              <button
                type="button"
                onClick={onQuickAdd}
                className="inline-flex items-center gap-1 whitespace-nowrap rounded-xl bg-teal-500 px-3 py-1.5 text-xs font-bold text-slate-950 transition hover:bg-teal-400"
              >
                <Plus className="h-3.5 w-3.5" />
                {t(lang, "addTransaction")}
              </button>
            </div>
          </div>

          {/* Crystal-clear 3-number strip (visible on BOTH mobile & desktop!) */}
          <div className="mt-3.5 grid grid-cols-3 gap-1.5 border-t border-white/10 pt-3 text-xs sm:gap-2">
            <div className="min-w-0">
              <p className="truncate text-[10px] font-medium text-teal-200/75">
                {lang === "zh" ? "本月待付账单" : "Bills Left"}
              </p>
              <p className="text-[13px] font-bold text-white tabular-nums sm:text-base">
                {formatCurrency(unpaidBillsTotal)}
              </p>
            </div>
            <div className="min-w-0 border-x border-white/10 px-1.5 sm:px-3">
              <p className="truncate text-[10px] font-medium text-teal-200/75">
                {lang === "zh"
                  ? `35天最低 (${safe.runway.lowestPoint.label})`
                  : `Lowest Cash (${safe.runway.lowestPoint.label})`}
              </p>
              <p
                className={`text-[13px] font-bold tabular-nums sm:text-base ${
                  safe.runway.lowestPoint.balance < 0
                    ? "text-rose-300"
                    : safe.runway.lowestPoint.balance < 400
                      ? "text-amber-300"
                      : "text-emerald-300"
                }`}
              >
                {formatCurrency(safe.runway.lowestPoint.balance)}
              </p>
            </div>
            <div className="min-w-0 pl-1">
              <p className="truncate text-[10px] font-medium text-teal-200/75">
                {t(lang, "totalDebt")}
              </p>
              <p className="text-[13px] font-bold text-white tabular-nums sm:text-base">
                {formatCurrency(summary.totalDebt)}
              </p>
            </div>
          </div>
        </div>

        {/* Plain-English Month Tracker (no scary mid-month negative Net or confusing -100%!) */}
        <div className="px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0d1318] p-0.5">
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/8 hover:text-white"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <span className="px-2 text-xs font-bold text-slate-100">
                {formatMonthLabel(monthKey, lang)}
              </span>
              <button
                type="button"
                onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/8 hover:text-white"
                aria-label="Next month"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {isCurrentMonth && (
              <span className="text-[11px] font-semibold text-slate-400">
                {lang === "zh" ? "本月进行中" : "Month in progress"}
              </span>
            )}
          </div>

          {/* 3 Clear Self-Explanatory Columns */}
          <div className="mt-3 grid grid-cols-3 gap-2 rounded-2xl border border-white/6 bg-[#0d1318] px-3 py-2.5 text-xs tabular-nums">
            <div className="min-w-0">
              <p className="truncate text-[10px] font-semibold text-slate-500">
                {isCurrentMonth
                  ? lang === "zh"
                    ? "已到账收入"
                    : "Paid In So Far"
                  : lang === "zh"
                    ? "本月总收入"
                    : "Total Earned"}
              </p>
              <p className="mt-0.5 text-sm font-extrabold text-emerald-400">
                {formatCurrency(isCurrentMonth ? receivedDisplay : summary.income)}
              </p>
            </div>

            <div className="min-w-0 border-x border-white/8 px-2">
              <p className="truncate text-[10px] font-semibold text-slate-500">
                {isCurrentMonth
                  ? lang === "zh"
                    ? "待发工资"
                    : "Still Coming"
                  : lang === "zh"
                    ? "本月总支出"
                    : "Total Spent"}
              </p>
              {isCurrentMonth ? (
                <p className="mt-0.5 text-sm font-extrabold text-teal-300">
                  +{formatCurrency(remainingPaychecksInMonth)}
                </p>
              ) : (
                <p className="mt-0.5 text-sm font-extrabold text-slate-100">
                  {formatCurrency(summary.spending)}
                </p>
              )}
            </div>

            <div className="min-w-0 pl-1">
              <p className="truncate text-[10px] font-semibold text-slate-500">
                {isCurrentMonth
                  ? lang === "zh"
                    ? "已花总额"
                    : "Spent So Far"
                  : summary.surplus >= 0
                    ? lang === "zh"
                      ? "本月结余"
                      : "Saved"
                    : lang === "zh"
                      ? "超支"
                      : "Over By"}
              </p>
              {isCurrentMonth ? (
                <p className="mt-0.5 text-sm font-extrabold text-slate-100">
                  {formatCurrency(summary.spending)}
                </p>
              ) : (
                <p
                  className={`mt-0.5 text-sm font-extrabold ${
                    summary.surplus >= 0 ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {formatCurrency(Math.abs(summary.surplus))}
                </p>
              )}
            </div>
          </div>

          {summary.totalBudget > 0 && (
            <div className="mt-2.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] tabular-nums">
                <span className="text-slate-400">
                  {lang === "zh" ? "月度总计划进度" : "Monthly spending plan"}
                </span>
                <span className="font-bold text-slate-200">
                  {formatCurrency(summary.spending)}{" "}
                  <span className="font-normal text-slate-500">
                    of {formatCurrency(summary.totalBudget)} ({totalSpendPct}%)
                  </span>
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    totalSpendPct >= 100
                      ? "bg-rose-500"
                      : totalSpendPct >= 82
                        ? "bg-amber-400"
                        : "bg-teal-400"
                  }`}
                  style={{ width: `${totalSpendPct}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Real-Time Deterministic Safe-to-Spend & "Can I Buy This?" Simulator */}
      <SafeSpendWidget />

      {/* Main Compact 2-Column Row: Spending/Trend + Goals/Bills */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Left: Spending Breakdown OR 6-Mo Trend */}
        <div className="rounded-3xl border border-white/8 bg-[#131a20] p-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-[#0d1318] p-0.5 text-xs font-bold ring-1 ring-white/8">
              <button
                type="button"
                onClick={() => setSpendTab("categories")}
                className={`rounded-lg px-2.5 py-1 transition ${
                  spendTab === "categories"
                    ? "bg-white/12 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Top Spending
              </button>
              <button
                type="button"
                onClick={() => setSpendTab("trend")}
                className={`rounded-lg px-2.5 py-1 transition ${
                  spendTab === "trend"
                    ? "bg-white/12 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                6-Mo Trend
              </button>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("spending")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-400 hover:text-teal-300"
            >
              Budgets <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {spendTab === "categories" ? (
            topCategories.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No spending recorded for {formatMonthLabel(monthKey, lang)}.
              </p>
            ) : (
              <div className="mt-3.5 space-y-2.5">
                {topCategories.map((c) => {
                  const pct =
                    summary.spending > 0 ? Math.round((c.spent / summary.spending) * 100) : 0;
                  const barPct =
                    c.budget > 0
                      ? Math.min(100, Math.round((c.spent / c.budget) * 100))
                      : pct;
                  const over = c.budget > 0 && c.spent > c.budget;

                  return (
                    <button
                      key={c.categoryId}
                      type="button"
                      onClick={() => onSelectCategory(c.categoryId)}
                      className="block w-full rounded-xl px-2 py-1.5 text-left transition hover:bg-white/5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="flex min-w-0 items-center gap-2 font-semibold text-slate-200">
                          <span
                            className="h-2 w-2 shrink-0 rounded-full"
                            style={{ backgroundColor: c.color }}
                          />
                          <span className="truncate">{lang === "zh" ? c.nameZh : c.name}</span>
                        </span>
                        <span className="shrink-0 tabular-nums">
                          <strong className={over ? "text-rose-400" : "text-white"}>
                            {formatCurrency(c.spent)}
                          </strong>
                          {c.budget > 0 ? (
                            <span className="text-slate-500"> / {formatCurrency(c.budget)}</span>
                          ) : (
                            <span className="text-slate-500"> ({pct}%)</span>
                          )}
                        </span>
                      </div>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.max(4, barPct)}%`,
                            backgroundColor: over ? "#fb7185" : c.color,
                          }}
                        />
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : (
            <div className="mt-3 h-48 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trend} barGap={4} margin={{ top: 6, right: 4, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1e293b" />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 11, fill: "#94a3b8" }}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fill: "#64748b" }}
                    tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  />
                  <Tooltip
                    formatter={(val: unknown, name: unknown) => [
                      formatCurrency(Number(val ?? 0)),
                      String(name) === "income" ? "Income" : "Spending",
                    ]}
                    contentStyle={{
                      backgroundColor: "#131a20",
                      borderRadius: "12px",
                      border: "1px solid rgba(255,255,255,0.12)",
                      color: "#f1f5f9",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="income" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={20} />
                  <Bar dataKey="spending" fill="#64748b" radius={[5, 5, 0, 0]} maxBarSize={20} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Right: Household Goals OR Upcoming Bills */}
        <div className="rounded-3xl border border-white/8 bg-[#131a20] p-4 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl bg-[#0d1318] p-0.5 text-xs font-bold ring-1 ring-white/8">
              <button
                type="button"
                onClick={() => setRightTab("goals")}
                className={`rounded-lg px-2.5 py-1 transition ${
                  rightTab === "goals"
                    ? "bg-white/12 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Goals ({data.goals.length})
              </button>
              <button
                type="button"
                onClick={() => setRightTab("bills")}
                className={`rounded-lg px-2.5 py-1 transition ${
                  rightTab === "bills"
                    ? "bg-white/12 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Bills ({bills.filter((b) => !b.paid).length} left)
              </button>
            </div>
            <button
              type="button"
              onClick={() => onNavigate("goals")}
              className="inline-flex items-center gap-1 text-xs font-semibold text-teal-400 hover:text-teal-300"
            >
              Plan <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {rightTab === "goals" ? (
            data.goals.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-9 text-center">
                <p className="text-xs text-slate-400">
                  No shared savings goals yet — set your first milestone together.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate("goals")}
                  className="mt-3 rounded-xl bg-teal-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-teal-400"
                >
                  + Create First Goal
                </button>
              </div>
            ) : (
              <div className="mt-3.5 space-y-3">
                {data.goals.slice(0, 4).map((g) => {
                  const meta = prefs.goalMeta[g.id];
                  const pace = computeGoalPace(g.saved, g.target, meta?.targetDate);
                  return (
                    <div
                      key={g.id}
                      className="rounded-2xl border border-white/6 bg-[#182129] px-3 py-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <CategoryIcon icon={g.icon} color={g.color} size="sm" />
                          <div className="min-w-0">
                            <p className="truncate text-xs font-bold text-slate-100">{g.name}</p>
                            <p className="text-[11px] text-slate-400 tabular-nums">
                              {formatCurrency(g.saved)} / {formatCurrency(g.target)} · {pace.pct}%
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {/green\s*card/i.test(g.name) && (
                            <button
                              type="button"
                              onClick={() => onNavigate("greencard")}
                              className="rounded-lg bg-white/8 px-2 py-1 text-[11px] font-bold text-slate-200 hover:bg-white/15"
                            >
                              Checklist →
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void contributeGoal(g.id, 50)}
                            className="rounded-lg bg-teal-500/15 px-2 py-1 text-[11px] font-bold text-teal-300 ring-1 ring-teal-500/30 hover:bg-teal-500/25"
                          >
                            +$50
                          </button>
                        </div>
                      </div>
                      <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pace.pct}%`, backgroundColor: g.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : bills.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              No scheduled bills this month.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-white/6">
              {bills.slice(0, 6).map((b) => (
                <div key={b.id} className="flex items-center justify-between py-2 text-xs">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[10px] font-bold ${
                        b.paid
                          ? "bg-emerald-500/15 text-emerald-400"
                          : "bg-white/8 text-slate-300"
                      }`}
                    >
                      {b.paid ? <CheckCircle2 className="h-3.5 w-3.5" /> : b.dueDay}
                    </span>
                    <span
                      className={`truncate font-semibold ${
                        b.paid ? "text-slate-500 line-through" : "text-slate-200"
                      }`}
                    >
                      {b.name}
                    </span>
                  </div>
                  <span
                    className={`ml-2 shrink-0 font-bold tabular-nums ${
                      b.paid ? "text-slate-500" : "text-slate-100"
                    }`}
                  >
                    {formatCurrency(b.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Slim Recent Activity Card */}
      <section className="rounded-3xl border border-white/8 bg-[#131a20] px-4 py-3.5">
        <div className="mb-1.5 flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            {t(lang, "recentActivity")}
          </h2>
          <button
            type="button"
            onClick={() => onNavigate("spending")}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-400 hover:text-teal-300"
          >
            {t(lang, "viewAll")} <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="divide-y divide-white/6">
          {recentTxns.map((tx) => {
            const cat = getCategory(tx.categoryId);
            const owner = txnOwner(tx, accountsById);
            const excluded = isExcludedFromCashflow(tx);
            const signed = tx.type === "income" ? tx.amount : -tx.amount;
            return (
              <div key={tx.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: cat.color }}
                  />
                  <span className="truncate font-semibold text-slate-200">
                    {tx.description || "Transaction"}
                  </span>
                  {tx.provider === "apple_pay" ? (
                    <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-bold text-teal-300 ring-1 ring-teal-500/25">
                      <Zap className="h-2.5 w-2.5" />
                      {lang === "zh" ? "实时" : "Live Tap"}
                    </span>
                  ) : tx.pending ? (
                    <span className="shrink-0 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                      Pending
                    </span>
                  ) : null}
                  {!tx.pending && excluded && (
                    <span className="shrink-0 rounded bg-white/8 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                      Transfer
                    </span>
                  )}
                  <span className="hidden shrink-0 text-slate-500 sm:inline">
                    · {tx.date.slice(5)} · {owner}
                  </span>
                </div>
                <span
                  className={`shrink-0 font-bold tabular-nums ${
                    excluded
                      ? "text-slate-400"
                      : tx.type === "income"
                        ? "text-emerald-400"
                        : "text-slate-100"
                  }`}
                >
                  {formatCurrency(signed, true)}
                </span>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
