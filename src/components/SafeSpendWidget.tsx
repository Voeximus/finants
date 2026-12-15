"use client";

import React, { useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Calculator,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { useFinAnts } from "@/context/FinAntsProvider";
import { formatCurrency } from "@/lib/financeMath";
import {
  computeSafeSpend,
  evaluatePurchaseWhatIf,
  VARIABLE_LINES,
} from "@/lib/safeSpendEngine";

export function SafeSpendWidget() {
  const { data, prefs, saveWeekPlan } = useFinAnts();
  const lang = prefs.lang;

  // Collapsible panels so Home stays compact & breathable
  const [showWhatIf, setShowWhatIf] = useState(false);
  const [showEditWeek, setShowEditWeek] = useState(false);

  // "Can I Buy This?" inputs
  const [amountDraft, setAmountDraft] = useState("75");
  const [method, setMethod] = useState<"cash" | "credit">("cash");
  const [bucket, setBucket] = useState<"variable" | "onetime">("variable");

  // Weekly plan editor drafts
  const [lineDrafts, setLineDrafts] = useState<Record<string, string>>({});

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

  const parsedAmount = Number(amountDraft);
  const whatIf = useMemo(() => {
    if (!showWhatIf || !Number.isFinite(parsedAmount) || parsedAmount <= 0) return null;
    return evaluatePurchaseWhatIf({
      amount: parsedAmount,
      method,
      bucket,
      safeSpend: safe,
      accounts: data.accounts,
      transactions: data.transactions,
      recurring: data.recurring,
      debts: data.debts,
      goals: data.goals,
    });
  }, [
    showWhatIf,
    parsedAmount,
    method,
    bucket,
    safe,
    data.accounts,
    data.transactions,
    data.recurring,
    data.debts,
    data.goals,
  ]);

  const openWeekEditor = () => {
    const initial: Record<string, string> = {};
    for (const l of safe.lines) initial[l.key] = String(l.budget);
    setLineDrafts(initial);
    setShowEditWeek(true);
    setShowWhatIf(false);
  };

  const handleSaveWeek = async () => {
    const next: Record<string, number> = {};
    for (const meta of VARIABLE_LINES) {
      const v = Number(lineDrafts[meta.key]);
      next[meta.key] = Number.isFinite(v) && v >= 0 ? Math.round(v) : meta.defaultWeekly;
    }
    await saveWeekPlan(safe.weekStart, next);
    setShowEditWeek(false);
  };

  const weekPct =
    safe.weekBudget > 0
      ? Math.min(100, Math.round((safe.weekSpent / safe.weekBudget) * 100))
      : 0;
  const weekOver = safe.weekRemaining < 0;

  return (
    <section className="rounded-3xl border border-white/8 bg-[#131a20] p-4">
      {/* Compact Top Strip: Daily Pace + Weekly Envelope + 35-Day Runway + What-If Trigger */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-wider text-teal-400">
              {lang === "zh" ? "今日可用节奏" : "Safe Today"}
            </p>
            <div className="flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-extrabold tabular-nums ${
                  safe.safePerDay <= 0
                    ? "text-rose-400"
                    : safe.cashConstrained
                      ? "text-amber-300"
                      : "text-white"
                }`}
              >
                {formatCurrency(safe.safePerDay)}
              </span>
              <span className="text-xs text-slate-400">/day</span>
            </div>
          </div>

          <div className="border-l border-white/10 pl-4">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              {lang === "zh" ? "本周剩余" : `Week Left (${safe.daysLeftInWeek}d)`}
            </p>
            <div className="flex items-baseline gap-1.5 text-sm tabular-nums">
              <strong className={weekOver ? "text-rose-400" : "text-slate-100"}>
                {formatCurrency(safe.weekRemaining)}
              </strong>
              <span className="text-xs text-slate-500">
                of {formatCurrency(safe.weekBudget)}
              </span>
            </div>
          </div>

          <div className="hidden border-l border-white/10 pl-4 sm:block">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
              35-Day Cash Floor
            </p>
            <div className="flex items-baseline gap-1.5 text-sm tabular-nums">
              <strong
                className={
                  safe.runway.lowestPoint.balance < 0
                    ? "text-rose-400"
                    : safe.runway.lowestPoint.balance < 400
                      ? "text-amber-300"
                      : "text-emerald-400"
                }
              >
                {formatCurrency(safe.runway.lowestPoint.balance)}
              </strong>
              <span className="text-xs text-slate-500">
                on {safe.runway.lowestPoint.label}
              </span>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (showEditWeek ? setShowEditWeek(false) : openWeekEditor())}
            className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-semibold text-slate-300 hover:bg-white/10 hover:text-white"
            title="Edit standing weekly budget"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Week Plan</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setShowWhatIf((v) => !v);
              setShowEditWeek(false);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              showWhatIf
                ? "bg-teal-500 text-slate-950"
                : "bg-teal-500/15 text-teal-300 ring-1 ring-teal-500/30 hover:bg-teal-500/25"
            }`}
          >
            <Calculator className="h-3.5 w-3.5" />
            Can I Buy This?
            {showWhatIf ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </div>

      {/* Slim Weekly Envelope Bar + 6 Compact Category Chips */}
      <div className="mt-3">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              weekOver ? "bg-rose-500" : weekPct >= 82 ? "bg-amber-400" : "bg-teal-400"
            }`}
            style={{ width: `${weekPct}%` }}
          />
        </div>
        <div className="no-scrollbar mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          {safe.lines.map((l) => {
            const over = l.remaining < 0;
            return (
              <div
                key={l.key}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] tabular-nums ${
                  over
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                    : "border-white/8 bg-[#0d1318] text-slate-300"
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: l.color }}
                />
                <span className="font-semibold">{lang === "zh" ? l.labelZh : l.label}</span>
                <span className={over ? "font-bold text-rose-300" : "text-slate-400"}>
                  {over
                    ? `-${formatCurrency(Math.abs(l.remaining))}`
                    : `${formatCurrency(l.remaining)} left`}
                </span>
              </div>
            );
          })}
          {safe.pendingVariableSpent > 0 && (
            <span className="shrink-0 text-[10px] text-slate-500">
              (incl. {formatCurrency(safe.pendingVariableSpent)} pending)
            </span>
          )}
        </div>
      </div>

      {/* Expandable 1: Standing Weekly Budget Editor (Syncs to Supabase week_plans!) */}
      {showEditWeek && (
        <div className="mt-3.5 rounded-2xl border border-white/10 bg-[#0d1318] p-3.5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-white">
              Standing Weekly Budget (Sun–Sat · syncs to both phones)
            </p>
            <span className="text-xs font-bold text-teal-300 tabular-nums">
              Total:{" "}
              {formatCurrency(
                VARIABLE_LINES.reduce((s, m) => s + (Number(lineDrafts[m.key]) || 0), 0),
              )}
              /wk
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {VARIABLE_LINES.map((meta) => (
              <label key={meta.key} className="block">
                <span className="mb-1 block text-[11px] font-semibold text-slate-400">
                  {meta.label}
                </span>
                <div className="relative">
                  <span className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-xs text-slate-500">
                    $
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={5}
                    value={lineDrafts[meta.key] ?? ""}
                    onChange={(e) =>
                      setLineDrafts((prev) => ({ ...prev, [meta.key]: e.target.value }))
                    }
                    className="w-full rounded-xl border border-white/10 bg-[#131a20] py-1.5 pr-2 pl-6 text-xs font-bold text-white tabular-nums focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </label>
            ))}
          </div>
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowEditWeek(false)}
              className="rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleSaveWeek()}
              className="inline-flex items-center gap-1 rounded-xl bg-teal-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-teal-400"
            >
              <Check className="h-3.5 w-3.5" />
              Save Weekly Plan
            </button>
          </div>
        </div>
      )}

      {/* Expandable 2: "Can I Buy This Today?" Instant Deterministic Simulator */}
      {showWhatIf && (
        <div className="mt-3.5 rounded-2xl border border-teal-500/25 bg-[#0d1318] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-32">
                <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-sm font-bold text-slate-400">
                  $
                </span>
                <input
                  type="number"
                  min={1}
                  step="any"
                  value={amountDraft}
                  onChange={(e) => setAmountDraft(e.target.value)}
                  placeholder="75"
                  aria-label="Purchase amount to test"
                  className="w-full rounded-xl border border-white/15 bg-[#131a20] py-2 pr-3 pl-7 text-sm font-extrabold text-white tabular-nums focus:border-teal-400 focus:outline-none"
                />
              </div>

              {/* Quick Test Chips */}
              <div className="flex items-center gap-1">
                {[35, 100, 625, 1700].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setAmountDraft(String(preset));
                      if (preset >= 500) setBucket("onetime");
                    }}
                    className="rounded-lg bg-white/6 px-2 py-1 text-[11px] font-bold text-slate-300 tabular-nums hover:bg-white/12 hover:text-white"
                  >
                    ${preset.toLocaleString()}
                  </button>
                ))}
              </div>
            </div>

            {/* Method + Bucket Switches */}
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
              <div className="inline-flex rounded-xl bg-[#131a20] p-0.5 ring-1 ring-white/10">
                <button
                  type="button"
                  onClick={() => setMethod("cash")}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    method === "cash" ? "bg-teal-600 text-white" : "text-slate-400 hover:text-white"
                  }`}
                >
                  Checking / Debit
                </button>
                <button
                  type="button"
                  onClick={() => setMethod("credit")}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    method === "credit"
                      ? "bg-rose-500/80 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Credit Card
                </button>
              </div>

              <div className="inline-flex rounded-xl bg-[#131a20] p-0.5 ring-1 ring-white/10">
                <button
                  type="button"
                  onClick={() => setBucket("variable")}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    bucket === "variable"
                      ? "bg-white/15 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  Everyday Spend
                </button>
                <button
                  type="button"
                  onClick={() => setBucket("onetime")}
                  className={`rounded-lg px-2.5 py-1 transition ${
                    bucket === "onetime"
                      ? "bg-white/15 text-white"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  One-Time / Goal
                </button>
              </div>
            </div>
          </div>

          {/* Instant Verdict & Ripple Effects */}
          {whatIf && (
            <div className="mt-3.5 space-y-3">
              <div
                className={`flex items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 ${
                  whatIf.verdict === "safe"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                    : whatIf.verdict === "breaks_bills"
                      ? "border-rose-500/35 bg-rose-500/15 text-rose-200"
                      : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                }`}
              >
                {whatIf.verdict === "safe" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : whatIf.verdict === "breaks_bills" ? (
                  <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                )}
                <div className="min-w-0 text-xs leading-relaxed">
                  <p className="font-extrabold">{whatIf.headline}</p>
                  <p className="mt-0.5 opacity-90">{whatIf.explanation}</p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl border border-white/8 bg-[#131a20] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-slate-500">This Week Left</p>
                  <p className="mt-0.5 font-extrabold tabular-nums">
                    <span className="text-slate-500 line-through">
                      {formatCurrency(whatIf.weekRemainingBefore)}
                    </span>{" "}
                    <span
                      className={
                        whatIf.weekRemainingAfter < 0 ? "text-rose-400" : "text-white"
                      }
                    >
                      {formatCurrency(whatIf.weekRemainingAfter)}
                    </span>
                  </p>
                </div>

                <div className="rounded-xl border border-white/8 bg-[#131a20] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-slate-500">
                    35-Day Low ({whatIf.lowestCashDateLabel})
                  </p>
                  <p
                    className={`mt-0.5 font-extrabold tabular-nums ${
                      whatIf.lowestCashAfter < 0
                        ? "text-rose-400"
                        : whatIf.lowestCashAfter < 400
                          ? "text-amber-300"
                          : "text-emerald-400"
                    }`}
                  >
                    {formatCurrency(whatIf.lowestCashAfter)}
                  </p>
                </div>

                <div className="rounded-xl border border-white/8 bg-[#131a20] px-3 py-2">
                  <p className="text-[10px] font-bold uppercase text-slate-500">Plan Delay</p>
                  <p className="mt-0.5 font-extrabold text-white tabular-nums">
                    {whatIf.planDelayDays === 0 ? (
                      <span className="text-emerald-400">0 days</span>
                    ) : (
                      `+${whatIf.planDelayDays}d`
                    )}
                    {whatIf.extraCardInterest > 0 && (
                      <span className="ml-1 text-[11px] font-semibold text-rose-400">
                        (+${whatIf.extraCardInterest} int)
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </div>
          )}

          {safe.runway.safeSweepToday > 0 && (
            <div className="mt-3 flex items-center justify-between border-t border-white/8 pt-2.5 text-[11px] text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-teal-400" />
                Safe lump-sum sweep today (keeping $750 floor across all upcoming bills):
              </span>
              <strong className="font-extrabold text-teal-300 tabular-nums">
                {formatCurrency(safe.runway.safeSweepToday)}
              </strong>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
