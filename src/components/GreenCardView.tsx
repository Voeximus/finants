"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  Check,
  CheckCircle2,
  Circle,
  FileCheck2,
  FolderOpen,
  Landmark,
  Mail,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useFinAnts } from "@/context/FinAntsProvider";
import { formatCurrency } from "@/lib/financeMath";
import { computeSafeSpend } from "@/lib/safeSpendEngine";
import type { GreenCardPhase } from "@/lib/types";

interface PhaseMeta {
  id: GreenCardPhase;
  stepNum: string;
  title: string;
  titleZh: string;
  subtitle: string;
  subtitleZh: string;
  feeLabel: string;
  targetBadge: string;
  targetBadgeZh: string;
  accent: string;
}

const PHASES: PhaseMeta[] = [
  {
    id: "step1_i130",
    stepNum: "01",
    title: "Step 1 · Online I-130 Petition",
    titleZh: "第一步 · 在线提交 I-130 申请",
    subtitle: "File online on my.uscis.gov — saves $50 & gives instant I-797C Receipt PDF.",
    subtitleZh: "在 my.uscis.gov 在线提交——省 $50，立即获得 I-797C 收据 PDF。",
    feeLabel: "$625 online",
    targetBadge: "Ready This Month",
    targetBadgeZh: "本月可提交",
    accent: "teal",
  },
  {
    id: "step2_aos",
    stepNum: "02",
    title: "Step 2 · Paper I-485 & I-765 Work Permit",
    titleZh: "第二步 · 邮寄 I-485 绿卡与 I-765 工卡",
    subtitle: "Starts her Work Permit (EAD) & Green Card clock. Include sealed I-693 & I-130 receipt.",
    subtitleZh: "寄出后正式启动工卡（EAD）与绿卡审批倒计时，附密封体检与 I-130 收据。",
    feeLabel: "$1,700 (2× G-1650)",
    targetBadge: "Target Jan 15",
    targetBadgeZh: "目标 1月15日",
    accent: "emerald",
  },
  {
    id: "step2_i864",
    stepNum: "03",
    title: "Step 2 · Financial Sponsor (Form I-864)",
    titleZh: "第二步 · 经济担保书（I-864，放同一包裹）",
    subtitle: "Packs inside the Step 2 box ($0 USCIS fee). Sponsor income clears the 2026 $27,050 min.",
    subtitleZh: "与第二步同箱寄出（免费 $0）。担保收入远超 2026 年 $27,050 标准线。",
    feeLabel: "$0 fee",
    targetBadge: "Inside Jan 15 Box",
    targetBadgeZh: "同箱寄出",
    accent: "sky",
  },
  {
    id: "post_filing",
    stepNum: "04",
    title: "Post-Filing Roadmap · EAD & Green Card",
    titleZh: "寄出后路线图 · 打指纹、工卡与获批",
    subtitle: "Keep F-1 active until receipts arrive. Do NOT leave the U.S. without approved I-131.",
    subtitleZh: "收到收据前保持 F-1 身份；无获批 I-131 回美纸切勿离境。",
    feeLabel: "Milestones",
    targetBadge: "2027 Track",
    targetBadgeZh: "2027 追踪",
    accent: "violet",
  },
];

export function GreenCardView() {
  const { data, prefs, toggleGreenCardItem, addGreenCardItem, deleteGreenCardItem } = useFinAnts();
  const lang = prefs.lang;

  const [statusFilter, setStatusFilter] = useState<"all" | "todo" | "urgent" | "done">("all");
  const [ownerFilter, setOwnerFilter] = useState<"All" | "Gino" | "Xinyan">("All");
  const [showAdd, setShowAdd] = useState(false);

  // Quick-add draft state
  const [draftTitle, setDraftTitle] = useState("");
  const [draftDetail, setDraftDetail] = useState("");
  const [draftPhase, setDraftPhase] = useState<GreenCardPhase>("step2_aos");
  const [draftOwner, setDraftOwner] = useState<"Both" | "Gino" | "Xinyan">("Both");
  const [draftEdition, setDraftEdition] = useState("");

  // Live deterministic cash runway check (real bank balances, zero double-counting)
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

  const items = data.greenCardItems;

  const stats = useMemo(() => {
    const filingItems = items.filter((i) => i.phase !== "post_filing");
    const filingDone = filingItems.filter((i) => i.done).length;
    const totalDone = items.filter((i) => i.done).length;
    const urgentOpen = items.filter((i) => i.urgent && !i.done).length;
    const todoOpen = items.filter((i) => !i.done).length;

    const s1Items = items.filter((i) => i.phase === "step1_i130");
    const s1Done = s1Items.filter((i) => i.done).length;
    const s1Submitted = items.find((i) => i.id === "s1-submit-i130")?.done ?? false;

    const s2Items = items.filter((i) => i.phase === "step2_aos" || i.phase === "step2_i864");
    const s2Done = s2Items.filter((i) => i.done).length;
    const s2Mailed = items.find((i) => i.id === "s2-g1650-mail")?.done ?? false;

    const postItems = items.filter((i) => i.phase === "post_filing");
    const postDone = postItems.filter((i) => i.done).length;

    const pctFiling =
      filingItems.length > 0 ? Math.round((filingDone / filingItems.length) * 100) : 0;

    return {
      filingTotal: filingItems.length,
      filingDone,
      total: items.length,
      totalDone,
      urgentOpen,
      todoOpen,
      pctFiling,
      s1Total: s1Items.length,
      s1Done,
      s1Submitted,
      s2Total: s2Items.length,
      s2Done,
      s2Mailed,
      postTotal: postItems.length,
      postDone,
    };
  }, [items]);

  // Live cash check for Step 1 ($625) and Step 2 ($1,700)
  const lowBaseline = safe.runway.lowestPoint.balance;
  const lowAfterStep1 = Math.round(lowBaseline - 625);
  const lowAfterStep2Now = Math.round(lowBaseline - 1700);
  const step1CashReady = stats.s1Submitted || lowAfterStep1 >= 350;
  const step2CashReadyNow = stats.s2Mailed || lowAfterStep2Now >= 350;

  const filteredItems = useMemo(() => {
    return items.filter((item) => {
      if (statusFilter === "todo" && item.done) return false;
      if (statusFilter === "done" && !item.done) return false;
      if (statusFilter === "urgent" && (!item.urgent || item.done)) return false;
      if (ownerFilter !== "All" && item.owner !== ownerFilter && item.owner !== "Both") {
        return false;
      }
      return true;
    });
  }, [items, statusFilter, ownerFilter]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draftTitle.trim()) return;
    const ok = await addGreenCardItem({
      phase: draftPhase,
      title: draftTitle,
      detail: draftDetail || undefined,
      owner: draftOwner,
      edition: draftEdition || undefined,
    });
    if (ok) {
      setDraftTitle("");
      setDraftDetail("");
      setDraftEdition("");
      setShowAdd(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Hero Progress & Live Cash Readiness Cockpit */}
      <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#131a20]">
        <div className="bg-gradient-to-br from-[#0e3f3b] via-[#0c3534] to-[#11242b] px-5 py-4 text-white">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-teal-200/80">
                <FileCheck2 className="h-3.5 w-3.5 text-teal-300" />
                {lang === "zh"
                  ? "婚姻绿卡与工卡路线图 · 双手机实时同步"
                  : "Marriage Green Card & Work Permit · Live Sync"}
              </p>
              <div className="mt-1 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                <h2 className="text-2xl font-extrabold tracking-tight text-white tabular-nums sm:text-3xl">
                  {stats.filingDone} / {stats.filingTotal}{" "}
                  <span className="text-base font-bold text-teal-200">
                    {lang === "zh" ? "项申请材料就绪" : "filing items ready"}
                  </span>
                </h2>
                <span className="rounded-full bg-white/12 px-2.5 py-0.5 text-xs font-extrabold text-teal-200 tabular-nums">
                  {stats.pctFiling}%
                </span>
              </div>
            </div>

            {stats.urgentOpen > 0 && (
              <button
                type="button"
                onClick={() => setStatusFilter(statusFilter === "urgent" ? "all" : "urgent")}
                className="inline-flex items-center gap-1.5 rounded-2xl bg-amber-500/20 px-3 py-1.5 text-xs font-bold text-amber-200 ring-1 ring-amber-400/35 transition hover:bg-amber-500/30"
              >
                <AlertTriangle className="h-3.5 w-3.5 text-amber-300" />
                {stats.urgentOpen} {lang === "zh" ? "项必改/必签提醒" : "priority fix(es)"}
              </button>
            )}
          </div>

          {/* Progress Bar */}
          <div className="mt-3.5">
            <div className="h-2 w-full overflow-hidden rounded-full bg-black/30">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal-400 to-emerald-400 transition-all duration-500"
                style={{ width: `${Math.max(4, stats.pctFiling)}%` }}
              />
            </div>
          </div>

          {/* Live 2-Step Cash Funding Strip (wired directly to real BofA runway!) */}
          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {/* Step 1 Cash Card */}
            <div className="rounded-2xl border border-white/12 bg-black/25 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-teal-200">
                  {lang === "zh" ? "第一步 · I-130 网申" : "Step 1 · I-130 Online"}
                </span>
                <span className="font-extrabold text-white tabular-nums">$625</span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-200">
                <Banknote className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                {stats.s1Submitted ? (
                  <span className="font-bold text-emerald-300">
                    {lang === "zh" ? "已提交！收据已保存" : "Submitted! Receipt saved"}
                  </span>
                ) : step1CashReady ? (
                  <span>
                    <strong className="text-emerald-300">
                      {lang === "zh" ? "现款已就绪" : "Cash ready now"}
                    </strong>{" "}
                    ·{" "}
                    {lang === "zh"
                      ? `支付后 ${safe.runway.lowestPoint.label} 仍余 ${formatCurrency(lowAfterStep1)}`
                      : `keeps ${formatCurrency(lowAfterStep1)} on ${safe.runway.lowestPoint.label}`}
                  </span>
                ) : (
                  <span className="text-amber-200">
                    {lang === "zh"
                      ? `当前偏紧（低点 ${formatCurrency(lowAfterStep1)}）`
                      : `Tight right now (${formatCurrency(lowAfterStep1)} low)`}
                  </span>
                )}
              </p>
            </div>

            {/* Step 2 Cash Card */}
            <div className="rounded-2xl border border-white/12 bg-black/25 px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-teal-200">
                  {lang === "zh" ? "第二步 · I-485 + I-765 纸质" : "Step 2 · I-485 + I-765 Paper"}
                </span>
                <span className="font-extrabold text-white tabular-nums">$1,700</span>
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-200">
                <CalendarClock className="h-3.5 w-3.5 shrink-0 text-teal-300" />
                {stats.s2Mailed ? (
                  <span className="font-bold text-emerald-300">
                    {lang === "zh" ? "已寄出！工卡审批已启动" : "Mailed! Work Permit clock running"}
                  </span>
                ) : step2CashReadyNow ? (
                  <span className="font-bold text-emerald-300">
                    {lang === "zh"
                      ? `现款充足（低点 ${formatCurrency(lowAfterStep2Now)}）`
                      : `Cash ready now (${formatCurrency(lowAfterStep2Now)} low)`}
                  </span>
                ) : (
                  <span>
                    <strong className="text-teal-200">
                      {lang === "zh" ? "目标 1月15日全现金寄出" : "Target Jan 15 in 100% cash"}
                    </strong>{" "}
                    ·{" "}
                    {lang === "zh"
                      ? "$1,756节奏稳妥 · $1,400底线延至2月5日"
                      : "at $1,756/chk · Feb 5 backup at $1,400"}
                  </span>
                )}
              </p>
            </div>
          </div>
        </div>

        {/* Visual 4-Stage Roadmap Strip */}
        <div className="grid grid-cols-2 gap-2 px-4 py-3.5 sm:grid-cols-4">
          {[
            {
              n: "1",
              label: lang === "zh" ? "提交 I-130 网申" : "I-130 Online",
              sub: lang === "zh" ? "本月 · $625" : "Dec · $625",
              done: stats.s1Submitted,
              progress: `${stats.s1Done}/${stats.s1Total}`,
            },
            {
              n: "2",
              label: lang === "zh" ? "备齐表格与证明" : "Prep Step 2 Docs",
              sub: lang === "zh" ? "I-20 · 税单 · 表格" : "I-20 · IRS · Forms",
              done: stats.s2Done >= stats.s2Total - 1 && stats.s2Total > 0,
              progress: `${stats.s2Done}/${stats.s2Total}`,
            },
            {
              n: "3",
              label: lang === "zh" ? "寄出 I-485+工卡" : "Mail Box Jan 15",
              sub: lang === "zh" ? "$1,700 · 启动工卡" : "$1,700 · EAD Clock",
              done: stats.s2Mailed,
              progress: stats.s2Mailed ? "Sent" : "Jan 15",
            },
            {
              n: "4",
              label: lang === "zh" ? "工卡与绿卡获批" : "EAD & Green Card",
              sub: lang === "zh" ? "打指纹 -> 工卡 -> 绿卡" : "Bio -> EAD -> GC",
              done: stats.postTotal > 0 && stats.postDone === stats.postTotal,
              progress: `${stats.postDone}/${stats.postTotal}`,
            },
          ].map((stage) => (
            <div
              key={stage.n}
              className={`rounded-2xl border px-3 py-2 text-xs transition ${
                stage.done
                  ? "border-emerald-500/30 bg-emerald-500/10"
                  : "border-white/8 bg-[#0d1318]"
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-md text-[10px] font-extrabold ${
                    stage.done
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-teal-500/20 text-teal-300"
                  }`}
                >
                  {stage.done ? <Check className="h-3 w-3" /> : stage.n}
                </span>
                <span className="font-mono text-[10px] font-bold text-slate-400 tabular-nums">
                  {stage.progress}
                </span>
              </div>
              <p className="mt-1.5 truncate font-bold text-white">{stage.label}</p>
              <p className="truncate text-[10px] text-slate-400">{stage.sub}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Filter + Owner + Add Item Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-white/10 bg-[#131a20] p-0.5 text-xs font-bold">
            {(
              [
                { id: "all", label: lang === "zh" ? `全部 (${stats.total})` : `All (${stats.total})` },
                { id: "todo", label: lang === "zh" ? `待办 (${stats.todoOpen})` : `To Do (${stats.todoOpen})` },
                { id: "urgent", label: lang === "zh" ? `必改 (${stats.urgentOpen})` : `Fixes (${stats.urgentOpen})` },
                { id: "done", label: lang === "zh" ? `已就绪 (${stats.totalDone})` : `Ready (${stats.totalDone})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`rounded-lg px-2.5 py-1 transition ${
                  statusFilter === f.id
                    ? "bg-teal-600 text-white"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="inline-flex rounded-xl border border-white/10 bg-[#131a20] p-0.5 text-xs font-bold">
            {(["All", "Gino", "Xinyan"] as const).map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => setOwnerFilter(o)}
                className={`rounded-lg px-2.5 py-1 transition ${
                  ownerFilter === o
                    ? "bg-white/15 text-white"
                    : "text-slate-400 hover:text-slate-100"
                }`}
              >
                {o === "All" && lang === "zh" ? "全部人" : o}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowAdd((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-500/15 px-3 py-1.5 text-xs font-bold text-teal-300 ring-1 ring-teal-500/30 transition hover:bg-teal-500/25"
        >
          <Plus className="h-3.5 w-3.5" />
          {lang === "zh" ? "添加清单项" : "Add Item"}
        </button>
      </div>

      {/* Inline Add Custom Item Drawer */}
      {showAdd && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="rounded-3xl border border-teal-500/30 bg-[#131a20] p-4 space-y-3"
        >
          <p className="text-xs font-extrabold text-white">
            {lang === "zh" ? "新增绿卡待办（自动同步到双方手机）" : "Add Checklist Item (syncs live to both phones)"}
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <input
              type="text"
              required
              value={draftTitle}
              onChange={(e) => setDraftTitle(e.target.value)}
              placeholder={lang === "zh" ? "例如：打印最新联名水电账单" : "e.g., Print joint renters insurance declaration"}
              className="rounded-xl border border-white/12 bg-[#0d1318] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-teal-400 focus:outline-none"
            />
            <input
              type="text"
              value={draftDetail}
              onChange={(e) => setDraftDetail(e.target.value)}
              placeholder={lang === "zh" ? "备注（选填）" : "Note or folder location (optional)"}
              className="rounded-xl border border-white/12 bg-[#0d1318] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-teal-400 focus:outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                value={draftPhase}
                onChange={(e) => setDraftPhase(e.target.value as GreenCardPhase)}
                className="rounded-xl border border-white/12 bg-[#0d1318] px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:border-teal-400 focus:outline-none"
              >
                <option value="step1_i130">Step 1 · I-130 Online</option>
                <option value="step2_aos">Step 2 · I-485 &amp; I-765</option>
                <option value="step2_i864">Step 2 · I-864 Sponsor</option>
                <option value="post_filing">Post-Filing Milestone</option>
              </select>
              <select
                value={draftOwner}
                onChange={(e) => setDraftOwner(e.target.value as "Both" | "Gino" | "Xinyan")}
                className="rounded-xl border border-white/12 bg-[#0d1318] px-2.5 py-1.5 text-xs font-semibold text-slate-200 focus:border-teal-400 focus:outline-none"
              >
                <option value="Both">Both</option>
                <option value="Gino">Gino</option>
                <option value="Xinyan">Xinyan</option>
              </select>
              <input
                type="text"
                value={draftEdition}
                onChange={(e) => setDraftEdition(e.target.value)}
                placeholder="Edition (opt)"
                className="w-28 rounded-xl border border-white/12 bg-[#0d1318] px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-teal-400 focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-teal-500 px-3.5 py-1.5 text-xs font-bold text-slate-950 hover:bg-teal-400"
              >
                Save Item
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Grouped Interactive Checklist Sections */}
      <div className="space-y-4">
        {PHASES.map((phase) => {
          const phaseAll = items.filter((i) => i.phase === phase.id);
          const phaseDone = phaseAll.filter((i) => i.done).length;
          const phaseFiltered = filteredItems.filter((i) => i.phase === phase.id);
          if (phaseFiltered.length === 0 && statusFilter !== "all") return null;

          return (
            <section
              key={phase.id}
              className="rounded-3xl border border-white/8 bg-[#131a20] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-white/8">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-lg bg-teal-500/15 px-2 py-0.5 font-mono text-[10px] font-extrabold text-teal-300">
                      {phase.stepNum}
                    </span>
                    <h3 className="text-sm font-extrabold text-white">
                      {lang === "zh" ? phase.titleZh : phase.title}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {lang === "zh" ? phase.subtitleZh : phase.subtitle}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums">
                  <span className="rounded-lg bg-white/6 px-2 py-0.5 font-bold text-slate-300">
                    {phase.feeLabel}
                  </span>
                  <span
                    className={`rounded-lg px-2 py-0.5 font-extrabold ${
                      phaseDone === phaseAll.length && phaseAll.length > 0
                        ? "bg-emerald-500/20 text-emerald-300"
                        : "bg-teal-500/15 text-teal-300"
                    }`}
                  >
                    {phaseDone}/{phaseAll.length}
                  </span>
                </div>
              </div>

              {phaseFiltered.length === 0 ? (
                <p className="py-5 text-center text-xs text-slate-500">
                  {lang === "zh" ? "此筛选条件下暂无项目。" : "No items match this filter."}
                </p>
              ) : (
                <div className="mt-2.5 space-y-2">
                  {phaseFiltered.map((item) => {
                    const isCustom = item.id.startsWith("custom-");
                    const displayTitle = lang === "zh" && item.titleZh ? item.titleZh : item.title;
                    const displayDetail =
                      lang === "zh" && item.detailZh ? item.detailZh : item.detail;

                    return (
                      <div
                        key={item.id}
                        className={`group flex items-start gap-3 rounded-2xl border px-3.5 py-2.5 transition ${
                          item.done
                            ? "border-emerald-500/20 bg-emerald-500/5"
                            : item.urgent
                              ? "border-amber-500/35 bg-amber-500/8"
                              : "border-white/6 bg-[#182129] hover:border-white/15"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => void toggleGreenCardItem(item.id)}
                          className="mt-0.5 shrink-0 focus:outline-none"
                          aria-label={item.done ? "Mark incomplete" : "Mark complete"}
                        >
                          {item.done ? (
                            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                          ) : item.urgent ? (
                            <AlertTriangle className="h-5 w-5 text-amber-400" />
                          ) : (
                            <Circle className="h-5 w-5 text-slate-500 transition hover:text-teal-400" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() => void toggleGreenCardItem(item.id)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`text-xs font-bold leading-snug ${
                                item.done ? "text-slate-400 line-through" : "text-slate-100"
                              }`}
                            >
                              {displayTitle}
                            </span>
                            {item.urgent && !item.done && (
                              <span className="rounded bg-amber-500/25 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-200">
                                {lang === "zh" ? "必改" : "PRIORITY FIX"}
                              </span>
                            )}
                            {item.fee > 0 && (
                              <span className="rounded bg-teal-500/20 px-1.5 py-0.5 text-[10px] font-extrabold text-teal-200 tabular-nums">
                                {formatCurrency(item.fee)}
                              </span>
                            )}
                            {item.edition && (
                              <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 font-mono text-[10px] font-bold text-indigo-200">
                                Ed. {item.edition}
                              </span>
                            )}
                          </div>

                          {displayDetail && (
                            <p
                              className={`mt-1 text-[11px] leading-relaxed ${
                                item.done ? "text-slate-500" : "text-slate-400"
                              }`}
                            >
                              {displayDetail}
                            </p>
                          )}

                          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                            <span className="rounded bg-white/6 px-1.5 py-0.5 font-semibold text-slate-300">
                              {item.owner}
                            </span>
                            {item.fileHint && (
                              <span className="inline-flex min-w-0 items-center gap-1 truncate font-mono text-slate-400">
                                <FolderOpen className="h-3 w-3 shrink-0 text-slate-500" />
                                <span className="truncate">{item.fileHint}</span>
                              </span>
                            )}
                          </div>
                        </button>

                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => void deleteGreenCardItem(item.id)}
                            className="shrink-0 rounded-lg p-1 text-slate-500 opacity-70 transition hover:bg-rose-500/15 hover:text-rose-300 hover:opacity-100"
                            title="Delete custom item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      {/* Permanent 2026 USCIS Payment & Lockbox Guardrail Card */}
      <section className="rounded-3xl border border-white/8 bg-[#131a20] p-4">
        <div className="flex items-center gap-2 text-xs font-extrabold text-white">
          <Sparkles className="h-4 w-4 text-teal-400" />
          {lang === "zh"
            ? "2026 USCIS 付款与邮寄铁律（切勿踩坑）"
            : "2026 USCIS Payment & Phoenix Lockbox Guardrails"}
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
          <div className="rounded-2xl border border-rose-500/20 bg-rose-500/6 p-3">
            <p className="inline-flex items-center gap-1.5 font-bold text-rose-200">
              <ShieldAlert className="h-3.5 w-3.5 text-rose-400" />
              {lang === "zh" ? "不收支票/汇票 · 严禁合并扣款" : "No Paper Checks · Never Combine Fees"}
            </p>
            <p className="mt-1.5 leading-relaxed text-slate-300">
              {lang === "zh"
                ? "第二步包裹必须放两张独立的 Form G-1650（美国银行 ACH 扣款表）：一张 $1,440 放在 I-485 最上面，另一张 $260 放在 I-765 最上面。扣款失败不重试，整箱退回。"
                : "Put TWO separate Form G-1650 (U.S. bank ACH) forms in the Step 2 box: one for $1,440 on top of I-485 and a second for $260 on top of I-765. USCIS will not retry failed payments."}
            </p>
          </div>

          <div className="rounded-2xl border border-white/8 bg-[#0d1318] p-3">
            <p className="inline-flex items-center gap-1.5 font-bold text-teal-200">
              <Mail className="h-3.5 w-3.5 text-teal-400" />
              {lang === "zh" ? "亚利桑那邮寄地址（Phoenix Lockbox）" : "Arizona Mailing Address (Phoenix Lockbox)"}
            </p>
            <div className="mt-1.5 space-y-1 font-mono text-[11px] text-slate-300">
              <p>
                <strong className="text-slate-100">USPS:</strong> USCIS, Attn: AOS, P.O. Box 20500, Phoenix, AZ 85036-0500
              </p>
              <p>
                <strong className="text-slate-100">FedEx/UPS:</strong> USCIS, Attn: AOS (Box 20500), 2108 E. Elliot Rd., Tempe, AZ 85284-1806
              </p>
            </div>
            <p className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-slate-400">
              <Landmark className="h-3 w-3 text-slate-500" />
              {lang === "zh"
                ? "可选 I-131 回美纸（+$630）暂缓，可拿到 I-485 收据后单独补交。"
                : "Optional I-131 Travel Permit (+$630) skipped for now — can file later using I-485 receipt."}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
