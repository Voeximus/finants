"use client";

import React, { useMemo } from "react";
import { Compass, ShieldCheck, Sparkles, TrendingUp } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useFinAnts } from "@/context/FinAntsProvider";
import { formatCurrency } from "@/lib/financeMath";
import { computeMasterPlan, computeSafeSpend } from "@/lib/safeSpendEngine";

export function LivePlanCard() {
  const { data } = useFinAnts();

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

  const plan = useMemo(
    () =>
      computeMasterPlan({
        recurring: data.recurring,
        debts: data.debts,
        goals: data.goals,
        weeklyBudget: safe.weekBudget,
        safeSweepToday: safe.runway.safeSweepToday,
      }),
    [data.recurring, data.debts, data.goals, safe.weekBudget, safe.runway.safeSweepToday],
  );

  // Sample every 2nd day for a crisp 18-point 35-day cash runway curve
  const runwaySeries = useMemo(
    () => safe.runway.days.filter((_, idx) => idx === 0 || idx % 2 === 0 || idx === safe.runway.days.length - 1),
    [safe.runway.days],
  );

  return (
    <section className="rounded-3xl border border-teal-500/20 bg-[#131a20] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Compass className="h-4 w-4 text-teal-400" />
          <h2 className="text-sm font-extrabold text-white">
            Live Auto-Updating Master Plan
          </h2>
          <span className="rounded-md bg-teal-500/15 px-2 py-0.5 text-[10px] font-bold text-teal-300">
            Deterministic · Live
          </span>
        </div>
        <div className="flex items-center gap-3 text-xs tabular-nums">
          <span className="text-slate-400">
            Safe Sweep Today:{" "}
            <strong className="text-teal-300">
              {formatCurrency(safe.runway.safeSweepToday)}
            </strong>
          </span>
          {safe.runway.nextPayday && (
            <span className="hidden text-slate-400 sm:inline">
              Next Payday:{" "}
              <strong className="text-emerald-400">
                {safe.runway.nextPayday.label} (+{formatCurrency(safe.runway.nextPayday.amount)})
              </strong>
            </span>
          )}
        </div>
      </div>

      {/* Real Monthly Equation Bar */}
      <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-white/6 bg-[#0d1318] p-3 text-xs sm:grid-cols-5">
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-500">Income Floor</p>
          <p className="mt-0.5 font-extrabold text-emerald-400 tabular-nums">
            {formatCurrency(plan.monthlyIncomeFloor)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-500">Fixed Bills</p>
          <p className="mt-0.5 font-extrabold text-slate-200 tabular-nums">
            -{formatCurrency(plan.monthlyFixedBills)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-500">Weekly Plan</p>
          <p className="mt-0.5 font-extrabold text-slate-200 tabular-nums">
            -{formatCurrency(plan.monthlyVariableBudget)}
          </p>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-500">Card Mins</p>
          <p className="mt-0.5 font-extrabold text-slate-200 tabular-nums">
            -{formatCurrency(plan.monthlyCardMinimums)}
          </p>
        </div>
        <div className="col-span-2 border-t border-white/8 pt-2 sm:col-span-1 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3">
          <p className="text-[10px] font-bold uppercase text-teal-400">Floor Firepower</p>
          <p className="mt-0.5 font-extrabold text-teal-300 tabular-nums">
            {formatCurrency(plan.monthlySurplusFloor)}/mo
          </p>
        </div>
      </div>

      {/* 2-Column Body: Ordered Priority Milestones + 35-Day Cash Runway Chart */}
      <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Ordered Priority Ladder */}
        <div className="space-y-2 lg:col-span-6">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1 font-bold text-slate-300">
              <Sparkles className="h-3.5 w-3.5 text-teal-400" />
              Exact Attack Order (Auto-Recalculates)
            </span>
            {plan.monthlyCardInterestBurn > 0 && (
              <span className="text-rose-400 tabular-nums">
                ~${plan.monthlyCardInterestBurn}/mo card interest
              </span>
            )}
          </div>

          {plan.milestones.map((m, idx) => (
            <div
              key={m.id}
              className="flex items-center justify-between gap-2 rounded-2xl border border-white/6 bg-[#182129] px-3 py-2"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-extrabold ${
                    m.kind === "goal"
                      ? "bg-teal-500/20 text-teal-300"
                      : m.kind === "high_apr_debt"
                        ? "bg-rose-500/20 text-rose-300"
                        : "bg-white/8 text-slate-300"
                  }`}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-white">{m.name}</p>
                  <p className="truncate text-[11px] text-slate-400">
                    {formatCurrency(m.remaining)} · {m.note}
                  </p>
                </div>
              </div>
              <span
                className={`shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                  m.estimatedDoneLabel === "Ready Now"
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-[#0d1318] text-slate-200 ring-1 ring-white/10"
                }`}
              >
                {m.estimatedDoneLabel}
              </span>
            </div>
          ))}
        </div>

        {/* 35-Day Day-by-Day Cash Runway Sparkline */}
        <div className="flex flex-col justify-between rounded-2xl border border-white/8 bg-[#0d1318] p-3.5 lg:col-span-6">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-white">
                <TrendingUp className="h-3.5 w-3.5 text-teal-400" />
                35-Day Cash Runway (Rent &amp; Bills Included)
              </p>
              <p className="text-[11px] text-slate-400">
                Lowest projected balance:{" "}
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
                </strong>{" "}
                on {safe.runway.lowestPoint.label} ({safe.runway.lowestPoint.reason})
              </p>
            </div>
            <ShieldCheck className="h-4 w-4 shrink-0 text-teal-400" />
          </div>

          <div className="mt-3 h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={runwaySeries}
                margin={{ top: 6, right: 6, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="finantsRunwayGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2dd4bf" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#2dd4bf" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#1e293b" />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: "#94a3b8" }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fontSize: 10, fill: "#64748b" }}
                  tickFormatter={(v) => `$${v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v}`}
                />
                <ReferenceLine y={750} stroke="#f59e0b" strokeDasharray="3 3" strokeOpacity={0.5} />
                <Tooltip
                  formatter={(val: unknown) => [formatCurrency(Number(val ?? 0)), "Projected Cash"]}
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
                  dataKey="balance"
                  stroke="#2dd4bf"
                  fill="url(#finantsRunwayGrad)"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
}
