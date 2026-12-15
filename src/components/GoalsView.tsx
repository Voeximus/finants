"use client";

import React, { useMemo, useState } from "react";
import {
  Award,
  Calendar,
  CheckCircle2,
  Flame,
  Plus,
  Sparkles,
  Target,
  Trash2,
  TrendingDown,
  X,
} from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useFinAnts } from "@/context/FinAntsProvider";
import {
  computeExpectedMonthlyIncome,
  computeGoalPace,
  computeMonthlySummary,
  formatCurrency,
  simulateDebtPayoff,
} from "@/lib/financeMath";
import { t } from "@/lib/i18n";
import type { Owner } from "@/lib/types";
import { CategoryIcon } from "./CategoryIcon";
import { LivePlanCard } from "./LivePlanCard";

const GOAL_ICON_OPTIONS = [
  { id: "shield", label: "Emergency" },
  { id: "plane", label: "Travel" },
  { id: "home", label: "Home" },
  { id: "car", label: "Car" },
  { id: "file-check", label: "Filing" },
  { id: "piggy-bank", label: "Savings" },
  { id: "heart", label: "Family" },
  { id: "sparkles", label: "Dream" },
];

const COLOR_OPTIONS = [
  "#14b8a6",
  "#3b82f6",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#10b981",
  "#f43f5e",
];

export function GoalsView() {
  const {
    data,
    prefs,
    lens,
    monthKey,
    addGoal,
    contributeGoal,
    updateGoalMeta,
    deleteGoal,
    addDebt,
    updateDebtBalance,
  } = useFinAnts();

  const lang = prefs.lang;

  const [extraMonthly, setExtraMonthly] = useState(200);
  const [strategy, setStrategy] = useState<"avalanche" | "snowball">("avalanche");

  const [customGoalId, setCustomGoalId] = useState<string | null>(null);
  const [customAmt, setCustomAmt] = useState("");

  const [showNewGoal, setShowNewGoal] = useState(false);
  const [gName, setGName] = useState("");
  const [gTarget, setGTarget] = useState("");
  const [gSaved, setGSaved] = useState("0");
  const [gDate, setGDate] = useState("");
  const [gIcon, setGIcon] = useState("shield");
  const [gColor, setGColor] = useState("#14b8a6");
  const [gOwner, setGOwner] = useState<Owner>("Joint");
  const [gNote, setGNote] = useState("");

  const [editDebtId, setEditDebtId] = useState<string | null>(null);
  const [debtBalDraft, setDebtBalDraft] = useState("");

  const [showNewDebt, setShowNewDebt] = useState(false);
  const [dName, setDName] = useState("");
  const [dBalance, setDBalance] = useState("");
  const [dOriginal, setDOriginal] = useState("");
  const [dApr, setDApr] = useState("");
  const [dMin, setDMin] = useState("");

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

  const expectedIncome = useMemo(
    () => computeExpectedMonthlyIncome(data.recurring, lens),
    [data.recurring, lens],
  );

  const visibleGoals = useMemo(() => {
    if (lens === "All") return data.goals;
    return data.goals.filter((g) => {
      const owner = prefs.goalMeta[g.id]?.owner ?? "Joint";
      return owner === lens;
    });
  }, [data.goals, prefs.goalMeta, lens]);

  const totalGoalSaved = useMemo(
    () => visibleGoals.reduce((s, g) => s + g.saved, 0),
    [visibleGoals],
  );
  const totalGoalTarget = useMemo(
    () => visibleGoals.reduce((s, g) => s + g.target, 0),
    [visibleGoals],
  );
  const totalMonthlyNeeded = useMemo(() => {
    let sum = 0;
    for (const g of visibleGoals) {
      const meta = prefs.goalMeta[g.id];
      const pace = computeGoalPace(g.saved, g.target, meta?.targetDate);
      sum += pace.monthlyNeeded ?? meta?.monthlyTarget ?? 0;
    }
    return sum;
  }, [visibleGoals, prefs.goalMeta]);

  const openDebts = useMemo(
    () => data.debts.filter((d) => !d.closedAt && d.balance > 0.01),
    [data.debts],
  );
  const closedDebts = useMemo(
    () => data.debts.filter((d) => Boolean(d.closedAt) || d.balance <= 0.01),
    [data.debts],
  );

  const totalOpenDebt = useMemo(
    () => openDebts.reduce((s, d) => s + d.balance, 0),
    [openDebts],
  );
  const totalDebtMin = useMemo(
    () => openDebts.reduce((s, d) => s + Number(d.minPayment ?? 0), 0),
    [openDebts],
  );

  const sim = useMemo(
    () => simulateDebtPayoff(openDebts, extraMonthly, strategy),
    [openDebts, extraMonthly, strategy],
  );

  const handleCreateGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNum = Number(gTarget);
    const savedNum = Number(gSaved || 0);
    if (!gName.trim() || !Number.isFinite(targetNum) || targetNum <= 0) return;

    const ok = await addGoal({
      name: gName,
      target: targetNum,
      saved: Math.max(0, savedNum),
      icon: gIcon,
      color: gColor,
      meta: {
        targetDate: gDate || undefined,
        owner: gOwner,
        note: gNote.trim() || undefined,
      },
    });
    if (ok) {
      setGName("");
      setGTarget("");
      setGSaved("0");
      setGDate("");
      setGNote("");
      setShowNewGoal(false);
    }
  };

  const handleCreateDebt = async (e: React.FormEvent) => {
    e.preventDefault();
    const bal = Number(dBalance);
    if (!dName.trim() || !Number.isFinite(bal) || bal <= 0) return;
    const ok = await addDebt({
      name: dName,
      balance: bal,
      originalBalance: dOriginal ? Number(dOriginal) : bal,
      apr: dApr ? Number(dApr) : undefined,
      minPayment: dMin ? Number(dMin) : undefined,
      color: "#f43f5e",
    });
    if (ok) {
      setDName("");
      setDBalance("");
      setDOriginal("");
      setDApr("");
      setDMin("");
      setShowNewDebt(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Compact 3-Metric Summary Strip */}
      <div className="grid grid-cols-3 gap-2.5 rounded-3xl border border-white/8 bg-[#131a20] p-3.5 sm:p-4">
        <div className="min-w-0">
          <p className="truncate text-[10px] font-bold uppercase tracking-wider text-teal-400">
            Saved
          </p>
          <p className="mt-0.5 truncate text-lg font-extrabold text-white tabular-nums sm:text-2xl">
            {formatCurrency(totalGoalSaved)}
          </p>
          <p className="truncate text-[11px] text-slate-500 tabular-nums">
            of {formatCurrency(totalGoalTarget)}
          </p>
        </div>

        <div className="min-w-0 border-x border-white/8 px-2.5 sm:px-4">
          <p className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Goal Pace
          </p>
          <p className="mt-0.5 truncate text-lg font-extrabold text-white tabular-nums sm:text-2xl">
            {formatCurrency(totalMonthlyNeeded)}
            <span className="text-xs font-medium text-slate-500">/mo</span>
          </p>
          <p className="truncate text-[11px] text-slate-400 tabular-nums">
            Surplus:{" "}
            <strong
              className={summary.surplus >= totalMonthlyNeeded ? "text-emerald-400" : "text-amber-400"}
            >
              {formatCurrency(summary.surplus, true)}
            </strong>
            {expectedIncome > 0 && (
              <span className="hidden sm:inline"> · floor {formatCurrency(expectedIncome)}</span>
            )}
          </p>
        </div>

        <div className="min-w-0 pl-1">
          <p className="truncate text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Debt Free
          </p>
          <p className="mt-0.5 truncate text-lg font-extrabold text-white tabular-nums sm:text-2xl">
            {sim.debtFreeDate}
          </p>
          <p className="truncate text-[11px] text-slate-500 tabular-nums">
            {openDebts.length === 0 ? "All paid off!" : `${formatCurrency(totalOpenDebt)} left`}
          </p>
        </div>
      </div>

      {/* Auto-Updating Deterministic Master Plan & 35-Day Cash Runway */}
      <LivePlanCard />

      {/* Section 1: Savings & Household Dreams */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-teal-400" />
            <h2 className="text-base font-extrabold text-white">{t(lang, "savingsGoals")}</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowNewGoal(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-teal-400"
          >
            <Plus className="h-3.5 w-3.5" />
            {t(lang, "newGoal")}
          </button>
        </div>

        {visibleGoals.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-white/15 bg-[#131a20] p-10 text-center">
            <Target className="mx-auto h-8 w-8 text-slate-600" />
            <p className="mt-2 text-sm font-semibold text-slate-400">
              No savings goals in this view yet
            </p>
            <button
              type="button"
              onClick={() => setShowNewGoal(true)}
              className="mt-3 rounded-xl bg-teal-500 px-4 py-2 text-xs font-bold text-slate-950"
            >
              Create Your First Goal
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {visibleGoals.map((g) => {
              const meta = prefs.goalMeta[g.id] ?? {};
              const pace = computeGoalPace(g.saved, g.target, meta.targetDate);
              const done = pace.remaining <= 0.01;

              return (
                <div
                  key={g.id}
                  className="flex flex-col justify-between rounded-3xl border border-white/8 bg-[#131a20] p-4 transition hover:border-white/15"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <CategoryIcon icon={g.icon} color={g.color} size="md" />
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate text-sm font-extrabold text-white">{g.name}</h3>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
                            <span className="rounded-md bg-white/8 px-1.5 py-0.5 font-semibold text-slate-300">
                              {meta.owner ?? "Joint"}
                            </span>
                            {meta.targetDate && (
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3 w-3" />
                                {meta.targetDate.slice(0, 7)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void deleteGoal(g.id)}
                        className="shrink-0 rounded-lg p-1.5 text-slate-600 hover:bg-rose-500/15 hover:text-rose-400"
                        aria-label="Delete goal"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {meta.note && (
                      <p className="mt-2 text-xs leading-relaxed text-slate-400">{meta.note}</p>
                    )}

                    <div className="mt-3.5">
                      <div className="flex items-baseline justify-between">
                        <span className="text-xl font-extrabold text-white tabular-nums">
                          {formatCurrency(g.saved)}
                        </span>
                        <span className="text-xs font-semibold text-slate-500 tabular-nums">
                          of {formatCurrency(g.target)} ({pace.pct}%)
                        </span>
                      </div>
                      <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/8">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pace.pct}%`, backgroundColor: g.color }}
                        />
                      </div>
                      <div className="mt-2 flex items-center justify-between text-xs">
                        {done ? (
                          <span className="inline-flex items-center gap-1 font-bold text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Goal Reached!
                          </span>
                        ) : (
                          <span className="text-slate-400 tabular-nums">
                            {formatCurrency(pace.remaining)} left
                          </span>
                        )}
                        {pace.monthlyNeeded && !done && (
                          <span className="rounded-lg bg-teal-500/15 px-2 py-0.5 text-[11px] font-bold text-teal-300 tabular-nums">
                            {formatCurrency(pace.monthlyNeeded)}/mo pace
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="mt-3.5 border-t border-white/8 pt-3">
                    {customGoalId === g.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          step="1"
                          value={customAmt}
                          onChange={(e) => setCustomAmt(e.target.value)}
                          placeholder="Amount (+ or -)"
                          className="w-full rounded-xl border border-teal-500 bg-[#0d1318] px-2.5 py-1.5 text-xs font-bold text-white tabular-nums focus:outline-none"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            const n = Number(customAmt);
                            if (Number.isFinite(n) && n !== 0) {
                              await contributeGoal(g.id, n);
                            }
                            setCustomGoalId(null);
                            setCustomAmt("");
                          }}
                          className="rounded-xl bg-teal-500 px-3 py-1.5 text-xs font-bold text-slate-950"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setCustomGoalId(null)}
                          className="rounded-xl p-1.5 text-slate-400 hover:bg-white/8"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void contributeGoal(g.id, 50)}
                            className="flex-1 rounded-xl bg-white/8 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-teal-500/20 hover:text-teal-300"
                          >
                            +$50
                          </button>
                          <button
                            type="button"
                            onClick={() => void contributeGoal(g.id, 100)}
                            className="flex-1 rounded-xl bg-white/8 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-teal-500/20 hover:text-teal-300"
                          >
                            +$100
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setCustomGoalId(g.id);
                              setCustomAmt("");
                            }}
                            className="flex-1 rounded-xl border border-white/10 px-2.5 py-1.5 text-xs font-semibold text-slate-400 hover:bg-white/8 hover:text-white"
                          >
                            Custom
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span>Target month</span>
                          <input
                            type="month"
                            value={meta.targetDate ? meta.targetDate.slice(0, 7) : ""}
                            onChange={(e) =>
                              updateGoalMeta(g.id, {
                                targetDate: e.target.value ? `${e.target.value}-01` : undefined,
                              })
                            }
                            aria-label={`Target month for ${g.name}`}
                            className="rounded-lg border border-white/10 bg-[#0d1318] px-2 py-0.5 text-[11px] font-semibold text-slate-300 focus:border-teal-500 focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 2: Interactive Debt Payoff Simulator */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Flame className="h-4 w-4 text-rose-400" />
            <h2 className="text-base font-extrabold text-white">{t(lang, "debtFreedom")}</h2>
          </div>
          <button
            type="button"
            onClick={() => setShowNewDebt(true)}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10"
          >
            <Plus className="h-3.5 w-3.5" />
            Track Debt
          </button>
        </div>

        {openDebts.length > 0 && (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Simulator Controls + Curve */}
            <div className="rounded-3xl border border-white/8 bg-[#131a20] p-5 lg:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-slate-400">
                    {t(lang, "extraPayment")} (above {formatCurrency(totalDebtMin)}/mo minimums)
                  </p>
                  <p className="mt-0.5 text-2xl font-extrabold text-teal-300 tabular-nums">
                    +{formatCurrency(extraMonthly)}
                    <span className="text-sm font-medium text-slate-500">/mo</span>
                  </p>
                </div>
                <div className="inline-flex rounded-xl bg-[#0d1318] p-1 text-xs font-bold ring-1 ring-white/8">
                  <button
                    type="button"
                    onClick={() => setStrategy("avalanche")}
                    className={`rounded-lg px-3 py-1.5 transition ${
                      strategy === "avalanche"
                        ? "bg-white/12 text-white"
                        : "text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    Avalanche (Save $)
                  </button>
                  <button
                    type="button"
                    onClick={() => setStrategy("snowball")}
                    className={`rounded-lg px-3 py-1.5 transition ${
                      strategy === "snowball"
                        ? "bg-white/12 text-white"
                        : "text-slate-500 hover:text-slate-300"
                    }`}
                  >
                    Snowball (Quick Wins)
                  </button>
                </div>
              </div>

              <input
                type="range"
                min={0}
                max={1000}
                step={25}
                value={extraMonthly}
                onChange={(e) => setExtraMonthly(Number(e.target.value))}
                className="mt-4 w-full accent-teal-400"
              />
              <div className="flex justify-between text-[11px] text-slate-500 tabular-nums">
                <span>$0 extra</span>
                <span>+$250</span>
                <span>+$500</span>
                <span>+$750</span>
                <span>+$1,000/mo</span>
              </div>

              {/* Impact Pills */}
              <div className="mt-4 grid grid-cols-3 gap-2.5">
                <div className="rounded-2xl border border-teal-500/20 bg-teal-500/10 p-3">
                  <p className="text-[11px] font-semibold text-teal-300">Debt-Free Target</p>
                  <p className="mt-0.5 text-base font-extrabold text-white">{sim.debtFreeDate}</p>
                </div>
                <div className="rounded-2xl border border-emerald-500/20 bg-emerald-500/10 p-3">
                  <p className="text-[11px] font-semibold text-emerald-300">Time Saved</p>
                  <p className="mt-0.5 text-base font-extrabold text-white tabular-nums">
                    {sim.monthsSaved} {sim.monthsSaved === 1 ? "mo" : "mos"} faster
                  </p>
                </div>
                <div className="rounded-2xl border border-amber-500/20 bg-amber-500/10 p-3">
                  <p className="text-[11px] font-semibold text-amber-300">Interest Saved</p>
                  <p className="mt-0.5 text-base font-extrabold text-white tabular-nums">
                    {formatCurrency(sim.interestSaved)}
                  </p>
                </div>
              </div>

              {/* Payoff Timeline Area Chart */}
              <div className="mt-4 h-52 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart
                    data={sim.timeline}
                    margin={{ top: 8, right: 8, left: -16, bottom: 0 }}
                  >
                    <defs>
                      <linearGradient id="finantsDebtGradDark" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.02} />
                      </linearGradient>
                    </defs>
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
                      tick={{ fontSize: 11, fill: "#64748b" }}
                      tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                    />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => [
                        formatCurrency(Number(val ?? 0)),
                        String(name) === "balance" ? "With Extra Payment" : "Minimums Only",
                      ]}
                      contentStyle={{
                        backgroundColor: "#131a20",
                        borderRadius: "12px",
                        border: "1px solid rgba(255,255,255,0.12)",
                        color: "#f1f5f9",
                        fontSize: "12px",
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="baselineBalance"
                      stroke="#475569"
                      strokeDasharray="4 4"
                      fill="none"
                      strokeWidth={2}
                    />
                    <Area
                      type="monotone"
                      dataKey="balance"
                      stroke="#2dd4bf"
                      fill="url(#finantsDebtGradDark)"
                      strokeWidth={2.5}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Individual Open Debt Cards */}
            <div className="space-y-3 lg:col-span-5">
              {openDebts.map((d) => {
                const paidPct =
                  d.originalBalance > 0
                    ? Math.max(
                        0,
                        Math.min(
                          100,
                          Math.round(((d.originalBalance - d.balance) / d.originalBalance) * 100),
                        ),
                      )
                    : 0;
                const isEditing = editDebtId === d.id;

                return (
                  <div
                    key={d.id}
                    className="rounded-3xl border border-white/8 bg-[#131a20] p-4"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: d.color }}
                          />
                          <h3 className="text-sm font-extrabold text-white">{d.name}</h3>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-400">
                          {d.apr != null ? `${d.apr}% APR` : "APR not set"}
                          {d.minPayment != null ? ` · Min ${formatCurrency(d.minPayment)}/mo` : ""}
                          {d.providerAccountId ? " · Bank-synced" : ""}
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="text-base font-extrabold text-white tabular-nums">
                          {formatCurrency(d.balance)}
                        </p>
                        <p className="text-[11px] font-semibold text-emerald-400 tabular-nums">
                          {paidPct}% paid off
                        </p>
                      </div>
                    </div>

                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/8">
                      <div
                        className="h-full rounded-full bg-emerald-400 transition-all duration-500"
                        style={{ width: `${paidPct}%` }}
                      />
                    </div>

                    <div className="mt-3 flex items-center justify-between text-xs">
                      <span className="text-slate-500 tabular-nums">
                        Started at {formatCurrency(d.originalBalance)}
                      </span>
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            value={debtBalDraft}
                            onChange={(e) => setDebtBalDraft(e.target.value)}
                            className="w-24 rounded-lg border border-teal-500 bg-[#0d1318] px-2 py-1 text-right text-xs font-bold text-white tabular-nums focus:outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={async () => {
                              const n = Number(debtBalDraft);
                              if (Number.isFinite(n) && n >= 0) {
                                await updateDebtBalance(d.id, n);
                              }
                              setEditDebtId(null);
                            }}
                            className="rounded-lg bg-teal-500 px-2.5 py-1 text-xs font-bold text-slate-950"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditDebtId(d.id);
                            setDebtBalDraft(String(d.balance));
                          }}
                          className="inline-flex items-center gap-1 font-semibold text-teal-400 hover:text-teal-300"
                        >
                          <TrendingDown className="h-3.5 w-3.5" />
                          Update Balance
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {closedDebts.length > 0 && (
                <div className="rounded-3xl border border-emerald-500/20 bg-emerald-500/10 p-4">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-300">
                    <Award className="h-4 w-4 text-emerald-400" />
                    Paid-Off Wins ({closedDebts.length})
                  </div>
                  <div className="mt-2 space-y-1.5">
                    {closedDebts.map((cd) => (
                      <div
                        key={cd.id}
                        className="flex items-center justify-between text-xs text-emerald-200/90"
                      >
                        <span className="font-semibold">{cd.name}</span>
                        <span className="tabular-nums">
                          {formatCurrency(cd.originalBalance)} crushed!
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Create Goal Modal */}
      {showNewGoal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form
            onSubmit={handleCreateGoal}
            className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#131a20] p-6 text-slate-100 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">Create Financial Goal</h3>
              <button
                type="button"
                onClick={() => setShowNewGoal(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-white/8"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">Goal Name</label>
                <input
                  type="text"
                  required
                  value={gName}
                  onChange={(e) => setGName(e.target.value)}
                  placeholder="Emergency Fund, Home Down Payment, Japan Trip..."
                  className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Target Amount ($)
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    value={gTarget}
                    onChange={(e) => setGTarget(e.target.value)}
                    placeholder="5000"
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm font-bold text-white tabular-nums focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Saved So Far ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={gSaved}
                    onChange={(e) => setGSaved(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm font-bold text-white tabular-nums focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Target Date (optional)
                  </label>
                  <input
                    type="date"
                    value={gDate}
                    onChange={(e) => setGDate(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2 text-sm text-white focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">Owner</label>
                  <select
                    value={gOwner}
                    onChange={(e) => setGOwner(e.target.value as Owner)}
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2 text-sm text-white"
                  >
                    <option value="Joint">Ours (Joint)</option>
                    <option value="Gino">Gino</option>
                    <option value="Xinyan">Xinyan</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-400">
                  Icon &amp; Color
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {GOAL_ICON_OPTIONS.map((ic) => (
                    <button
                      key={ic.id}
                      type="button"
                      onClick={() => setGIcon(ic.id)}
                      className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                        gIcon === ic.id
                          ? "bg-teal-500 text-slate-950"
                          : "bg-white/8 text-slate-300 hover:bg-white/12"
                      }`}
                    >
                      {ic.label}
                    </button>
                  ))}
                </div>
                <div className="mt-2.5 flex gap-2">
                  {COLOR_OPTIONS.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setGColor(col)}
                      className={`h-6 w-6 rounded-full transition ${
                        gColor === col ? "ring-2 ring-white ring-offset-2 ring-offset-[#131a20]" : ""
                      }`}
                      style={{ backgroundColor: col }}
                      aria-label={col}
                    />
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={gNote}
                  onChange={(e) => setGNote(e.target.value)}
                  placeholder="Why this goal matters to us..."
                  className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                />
              </div>
            </div>

            <button
              type="submit"
              className="mt-5 w-full rounded-2xl bg-teal-500 py-3 text-sm font-bold text-slate-950 hover:bg-teal-400"
            >
              Create Goal
            </button>
          </form>
        </div>
      )}

      {/* Track New Debt Modal */}
      {showNewDebt && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form
            onSubmit={handleCreateDebt}
            className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#131a20] p-6 text-slate-100 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">Track a Debt</h3>
              <button
                type="button"
                onClick={() => setShowNewDebt(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-white/8"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">Debt Name</label>
                <input
                  type="text"
                  required
                  value={dName}
                  onChange={(e) => setDName(e.target.value)}
                  placeholder="Chase Freedom, Auto Loan, Student Loan..."
                  className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white placeholder:text-slate-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Current Balance ($)
                  </label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="0.01"
                    value={dBalance}
                    onChange={(e) => setDBalance(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm font-bold text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Starting Balance ($)
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    value={dOriginal}
                    onChange={(e) => setDOriginal(e.target.value)}
                    placeholder="Optional"
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">APR (%)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={dApr}
                    onChange={(e) => setDApr(e.target.value)}
                    placeholder="19.99"
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Min Payment ($/mo)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={dMin}
                    onChange={(e) => setDMin(e.target.value)}
                    placeholder="45"
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white tabular-nums"
                  />
                </div>
              </div>
            </div>
            <button
              type="submit"
              className="mt-5 w-full rounded-2xl bg-teal-500 py-3 text-sm font-bold text-slate-950 hover:bg-teal-400"
            >
              Add to Payoff Plan
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
