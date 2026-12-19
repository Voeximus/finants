"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowLeftRight,
  Check,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  Filter,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { useFinAnts } from "@/context/FinAntsProvider";
import { getCategory, getExpenseCategories, getIncomeCategories } from "@/lib/categories";
import {
  computeMonthlySummary,
  currentMonthKey,
  daysInMonth,
  formatCurrency,
  formatExactCurrency,
  formatMonthLabel,
  isExcludedFromCashflow,
  isIncomeTransaction,
  isSpendTransaction,
  parseCsvTransactions,
  shiftMonthKey,
  todayISO,
  txnMatchesLens,
  txnOwner,
  type ParsedCsvRow,
} from "@/lib/financeMath";
import { t } from "@/lib/i18n";
import type { Transaction } from "@/lib/types";
import { CategoryIcon } from "./CategoryIcon";

type LedgerFilter = "all" | "spending" | "income" | "review" | "transfers";

export function SpendingView({
  initialCategoryFilter,
  onClearCategoryFilter,
  openAddSignal,
}: {
  initialCategoryFilter: string | null;
  onClearCategoryFilter: () => void;
  openAddSignal: number;
}) {
  const {
    data,
    prefs,
    lens,
    monthKey,
    setMonthKey,
    setBudget,
    addTransaction,
    updateTransactionCategory,
    toggleTransactionTransfer,
    setTransactionNote,
    deleteTransaction,
    importCsvRows,
  } = useFinAnts();

  const lang = prefs.lang;
  const [search, setSearch] = useState("");
  const [filterMode, setFilterMode] = useState<LedgerFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string | null>(initialCategoryFilter);
  const [editingBudgetCat, setEditingBudgetCat] = useState<string | null>(null);
  const [budgetDraft, setBudgetDraft] = useState("");
  const [selectedTxn, setSelectedTxn] = useState<Transaction | null>(null);
  const [ruleChecked, setRuleChecked] = useState(false);
  const [rulePattern, setRulePattern] = useState("");
  const [noteDraft, setNoteDraft] = useState("");

  // Add entry modal
  const [showAdd, setShowAdd] = useState(false);
  const [addType, setAddType] = useState<"expense" | "income">("expense");
  const [addDate, setAddDate] = useState(todayISO());
  const [addDesc, setAddDesc] = useState("");
  const [addAmount, setAddAmount] = useState("");
  const [addCat, setAddCat] = useState("groceries");
  const [addAccountId, setAddAccountId] = useState(data.accounts[0]?.id ?? "");
  const [addTransfer, setAddTransfer] = useState(false);
  const [addNote, setAddNote] = useState("");

  // CSV importer modal
  const [showCsv, setShowCsv] = useState(false);
  const [csvAccountId, setCsvAccountId] = useState(data.accounts[0]?.id ?? "");
  const [csvPreview, setCsvPreview] = useState<ParsedCsvRow[]>([]);
  const [csvRawText, setCsvRawText] = useState("");

  React.useEffect(() => {
    if (initialCategoryFilter) setCategoryFilter(initialCategoryFilter);
  }, [initialCategoryFilter]);

  React.useEffect(() => {
    if (openAddSignal > 0) setShowAdd(true);
  }, [openAddSignal]);

  const accountsById = useMemo(
    () => new Map(data.accounts.map((a) => [a.id, a])),
    [data.accounts],
  );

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

  const paceInfo = useMemo(() => {
    const totalDays = daysInMonth(monthKey);
    const isCurrent = monthKey === currentMonthKey();
    const dayOfMonth = isCurrent ? new Date().getDate() : totalDays;
    const monthPct = Math.round((dayOfMonth / totalDays) * 100);
    const spentPct =
      summary.totalBudget > 0
        ? Math.round((summary.budgetedSpending / summary.totalBudget) * 100)
        : 0;
    return { totalDays, dayOfMonth, isCurrent, monthPct, spentPct };
  }, [monthKey, summary.totalBudget, summary.budgetedSpending]);

  const filteredTxns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.transactions.filter((tx) => {
      if (!tx.date.startsWith(monthKey)) return false;
      if (!txnMatchesLens(tx, lens, accountsById)) return false;

      if (categoryFilter) {
        const matchesCat =
          tx.categoryId === categoryFilter ||
          Boolean(tx.splits?.some((s) => s.categoryId === categoryFilter));
        if (!matchesCat) return false;
      }

      if (filterMode === "spending" && !isSpendTransaction(tx)) return false;
      if (filterMode === "income" && !isIncomeTransaction(tx)) return false;
      if (filterMode === "review" && !(tx.needsReview && !tx.userCategorized)) return false;
      if (filterMode === "transfers" && !isExcludedFromCashflow(tx)) return false;

      if (q) {
        const cat = getCategory(tx.categoryId);
        const note = prefs.txnNotes[tx.id] ?? "";
        const hay = `${tx.description} ${tx.rawDescription ?? ""} ${cat.name} ${cat.nameZh} ${note} ${tx.account ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [data.transactions, monthKey, lens, accountsById, categoryFilter, filterMode, search, prefs.txnNotes]);

  const openInspector = (tx: Transaction) => {
    setSelectedTxn(tx);
    setRuleChecked(false);
    const cleaned = tx.description
      .replace(/[^a-zA-Z0-9\s'&-]/g, "")
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .join(" ");
    setRulePattern(cleaned || tx.description);
    setNoteDraft(prefs.txnNotes[tx.id] ?? "");
  };

  const handleSaveBudget = (catId: string) => {
    const val = Number(budgetDraft);
    if (Number.isFinite(val) && val >= 0) {
      setBudget(catId, val);
    }
    setEditingBudgetCat(null);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Number(addAmount);
    if (!addDesc.trim() || !Number.isFinite(amt) || amt <= 0) return;
    const ok = await addTransaction({
      date: addDate,
      description: addDesc,
      amount: amt,
      type: addType,
      categoryId: addCat,
      accountId: addAccountId || undefined,
      isTransfer: addTransfer,
      note: addNote,
    });
    if (ok) {
      setAddDesc("");
      setAddAmount("");
      setAddNote("");
      setAddTransfer(false);
      setShowAdd(false);
    }
  };

  const handleCsvFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const txt = String(reader.result ?? "");
      setCsvRawText(txt);
      setCsvPreview(parseCsvTransactions(txt, data.merchantRules));
    };
    reader.readAsText(file);
  };

  const expenseCats = useMemo(() => getExpenseCategories(), []);
  const incomeCats = useMemo(() => getIncomeCategories(), []);

  return (
    <div className="space-y-4">
      {/* Top Month & Quick Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-white/8 bg-[#131a20] px-3.5 py-2.5">
        <div className="flex items-center gap-3">
          <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0d1318] p-0.5">
            <button
              type="button"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, -1))}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white"
              aria-label="Previous month"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-[128px] text-center text-sm font-bold text-white">
              {formatMonthLabel(monthKey, lang)}
            </span>
            <button
              type="button"
              onClick={() => setMonthKey(shiftMonthKey(monthKey, 1))}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-white/8 hover:text-white"
              aria-label="Next month"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          <div className="hidden text-xs text-slate-400 sm:block">
            {paceInfo.isCurrent ? (
              <span>
                Day <strong className="text-slate-200">{paceInfo.dayOfMonth}</strong> of{" "}
                {paceInfo.totalDays} ({paceInfo.monthPct}% of month)
              </span>
            ) : (
              <span>Full month view</span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCsv(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-teal-400" />
            {t(lang, "importCsv")}
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-1 rounded-xl bg-teal-500 px-3 py-1.5 text-xs font-bold text-slate-950 hover:bg-teal-400"
          >
            <Plus className="h-3.5 w-3.5" />
            {t(lang, "addTransaction")}
          </button>
        </div>
      </div>

      {/* Main Split: Budgets + Ledger */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Monthly Category Budgets */}
        <div className="rounded-3xl border border-white/8 bg-[#131a20] p-4 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-extrabold text-white">{t(lang, "monthlyBudgets")}</h2>
            {categoryFilter && (
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter(null);
                  onClearCategoryFilter();
                }}
                className="rounded-lg bg-teal-500/15 px-2 py-0.5 text-[11px] font-semibold text-teal-300 hover:bg-teal-500/25"
              >
                Clear filter
              </button>
            )}
          </div>

          {summary.totalBudget > 0 && (
            <div className="mt-3 rounded-2xl border border-white/6 bg-[#182129] px-3 py-2.5">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-slate-400">
                  {summary.budgetedSpending <= summary.totalBudget
                    ? t(lang, "leftToSpend")
                    : t(lang, "overBudget")}
                </span>
                <span
                  className={`text-base font-extrabold tabular-nums ${
                    summary.budgetedSpending <= summary.totalBudget
                      ? "text-teal-300"
                      : "text-rose-400"
                  }`}
                >
                  {formatCurrency(Math.abs(summary.totalBudget - summary.budgetedSpending))}
                </span>
              </div>
              <div className="relative mt-1.5 h-2 w-full overflow-hidden rounded-full bg-white/8">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    paceInfo.spentPct >= 100
                      ? "bg-rose-500"
                      : paceInfo.spentPct > paceInfo.monthPct + 12
                        ? "bg-amber-400"
                        : "bg-teal-400"
                  }`}
                  style={{ width: `${Math.min(100, paceInfo.spentPct)}%` }}
                />
                {paceInfo.isCurrent && (
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white/70"
                    style={{ left: `${paceInfo.monthPct}%` }}
                    title={`Month pace: ${paceInfo.monthPct}%`}
                  />
                )}
              </div>
              <div className="mt-1 flex justify-between text-[11px] text-slate-400 tabular-nums">
                <span>Spent {formatCurrency(summary.budgetedSpending)}</span>
                <span>Target {formatCurrency(summary.totalBudget)}</span>
              </div>
            </div>
          )}

          <div className="mt-3 space-y-1.5">
            {summary.byCategory.map((row) => {
              const active = categoryFilter === row.categoryId;
              const pct =
                row.budget > 0 ? Math.min(100, Math.round((row.spent / row.budget) * 100)) : 0;
              const over = row.budget > 0 && row.spent > row.budget;
              const isEditing = editingBudgetCat === row.categoryId;

              return (
                <div
                  key={row.categoryId}
                  className={`rounded-2xl border px-2.5 py-2 transition ${
                    active
                      ? "border-teal-500/50 bg-teal-500/10"
                      : "border-white/6 bg-[#172028]/60 hover:border-white/12"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setCategoryFilter(active ? null : row.categoryId)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: row.color }}
                      />
                      <span className="truncate text-xs font-bold text-slate-100">
                        {lang === "zh" ? row.nameZh : row.name}
                      </span>
                      {row.outsideBudget && (
                        <span className="shrink-0 rounded bg-white/8 px-1 py-0.5 text-[10px] font-semibold text-slate-400">
                          Carve-out
                        </span>
                      )}
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <span
                        className={`text-xs font-extrabold tabular-nums ${
                          over ? "text-rose-400" : "text-white"
                        }`}
                      >
                        {formatCurrency(row.spent)}
                      </span>
                      {!row.outsideBudget &&
                        (isEditing ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={0}
                              step={10}
                              value={budgetDraft}
                              onChange={(e) => setBudgetDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") handleSaveBudget(row.categoryId);
                                if (e.key === "Escape") setEditingBudgetCat(null);
                              }}
                              className="w-16 rounded-md border border-teal-500 bg-[#0d1318] px-1.5 py-0.5 text-right text-xs font-semibold text-white tabular-nums focus:outline-none"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveBudget(row.categoryId)}
                              className="rounded-md bg-teal-500 p-1 text-slate-950"
                              aria-label="Save budget"
                            >
                              <Check className="h-3 w-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBudgetCat(row.categoryId);
                              setBudgetDraft(String(row.budget || 0));
                            }}
                            className="inline-flex items-center gap-0.5 text-[11px] font-medium text-slate-500 hover:text-teal-300 tabular-nums"
                          >
                            / {row.budget > 0 ? formatCurrency(row.budget) : "set"}
                            <Pencil className="h-2.5 w-2.5" />
                          </button>
                        ))}
                    </div>
                  </div>

                  {row.budget > 0 && !row.outsideBudget && (
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: over ? "#fb7185" : pct >= 85 ? "#fbbf24" : row.color,
                        }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Transaction Ledger */}
        <div className="rounded-3xl border border-white/8 bg-[#131a20] p-4 lg:col-span-7">
          <div className="flex flex-col gap-3">
            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-500" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t(lang, "searchMerchants")}
                className="w-full rounded-2xl border border-white/10 bg-[#0d1318] py-2.5 pr-9 pl-10 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="absolute top-1/2 right-3 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                  aria-label="Clear search"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "spending", label: "Spending" },
                  { id: "income", label: "Income" },
                  {
                    id: "review",
                    label:
                      summary.needsReviewCount > 0
                        ? `Needs Review (${summary.needsReviewCount})`
                        : "Needs Review",
                  },
                  {
                    id: "transfers",
                    label:
                      summary.excludedCount > 0
                        ? `Transfers (${summary.excludedCount})`
                        : "Transfers",
                  },
                ] as { id: LedgerFilter; label: string }[]
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setFilterMode(pill.id)}
                  className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                    filterMode === pill.id
                      ? "bg-teal-600 text-white"
                      : "bg-white/6 text-slate-400 hover:bg-white/10 hover:text-slate-200"
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3.5 flex items-center justify-between border-b border-white/8 pb-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5" />
              {filteredTxns.length} {filteredTxns.length === 1 ? "transaction" : "transactions"}
              {categoryFilter && (
                <span className="rounded-md bg-teal-500/15 px-1.5 py-0.5 font-semibold text-teal-300">
                  {getCategory(categoryFilter).name}
                </span>
              )}
            </span>
            <span>Tap row to edit or learn rule</span>
          </div>

          {filteredTxns.length === 0 ? (
            <div className="py-14 text-center text-sm text-slate-500">
              No transactions match this filter for {formatMonthLabel(monthKey, lang)}.
            </div>
          ) : (
            <div className="mt-1 divide-y divide-white/6">
              {filteredTxns.map((tx) => {
                const cat = getCategory(tx.categoryId);
                const owner = txnOwner(tx, accountsById);
                const acc = tx.accountId ? accountsById.get(tx.accountId) : undefined;
                const excluded = isExcludedFromCashflow(tx);
                const note = prefs.txnNotes[tx.id];
                const signed = tx.type === "income" ? tx.amount : -tx.amount;

                return (
                  <button
                    key={tx.id}
                    type="button"
                    onClick={() => openInspector(tx)}
                    className="flex w-full items-center justify-between gap-2.5 rounded-xl px-2 py-2 text-left transition hover:bg-white/5"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <CategoryIcon icon={cat.icon} color={cat.color} size="sm" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-xs font-bold text-slate-100 sm:text-sm">
                            {tx.description || "Transaction"}
                          </span>
                          {tx.provider === "apple_pay" ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-bold text-teal-300 ring-1 ring-teal-500/25">
                              <Zap className="h-2.5 w-2.5" />
                              {lang === "zh" ? "实时刷卡" : "Live Tap"}
                            </span>
                          ) : tx.pending ? (
                            <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                              Pending
                            </span>
                          ) : null}
                          {!tx.pending && excluded && (
                            <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] font-semibold text-slate-400">
                              Excluded
                            </span>
                          )}
                          {tx.needsReview && !tx.userCategorized && (
                            <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                              Review
                            </span>
                          )}
                          {tx.splits && tx.splits.length > 0 && (
                            <span className="rounded bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-teal-300">
                              Split
                            </span>
                          )}
                        </div>
                        <p className="truncate text-[11px] text-slate-500">
                          {tx.date.slice(5)} · {lang === "zh" ? cat.nameZh : cat.name} ·{" "}
                          {acc?.name ?? tx.account ?? owner}
                        </p>
                        {note && (
                          <p className="truncate text-[11px] font-medium text-teal-400">
                            Note: {note}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className={`text-xs font-extrabold tabular-nums sm:text-sm ${
                          excluded
                            ? "text-slate-400 line-through"
                            : tx.type === "income"
                              ? "text-emerald-400"
                              : "text-slate-100"
                        }`}
                      >
                        {formatExactCurrency(signed)}
                      </p>
                      <p className="text-[10px] font-semibold text-slate-500">{owner}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Transaction Inspector Modal */}
      {selectedTxn && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-[#131a20] p-6 text-slate-100 shadow-2xl sm:rounded-3xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-slate-500">{selectedTxn.date}</p>
                <h3 className="text-lg font-extrabold text-white">{selectedTxn.description}</h3>
                {selectedTxn.rawDescription &&
                  selectedTxn.rawDescription !== selectedTxn.description && (
                    <p className="mt-1 rounded-lg bg-[#0d1318] px-2.5 py-1 font-mono text-[11px] text-slate-400">
                      Bank raw: {selectedTxn.rawDescription}
                    </p>
                  )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedTxn(null)}
                className="rounded-xl p-2 text-slate-400 hover:bg-white/8 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex items-center justify-between rounded-2xl bg-[#182129] px-4 py-3">
              <span className="text-xs font-semibold text-slate-400">Amount</span>
              <span
                className={`text-2xl font-extrabold tabular-nums ${
                  selectedTxn.type === "income" ? "text-emerald-400" : "text-white"
                }`}
              >
                {formatExactCurrency(
                  selectedTxn.type === "income" ? selectedTxn.amount : -selectedTxn.amount,
                )}
              </span>
            </div>

            {selectedTxn.provider === "apple_pay" && (
              <div className="mt-3 flex items-center gap-2 rounded-2xl border border-teal-500/25 bg-teal-500/10 px-3.5 py-2 text-[11px] font-medium text-teal-200">
                <Zap className="h-3.5 w-3.5 shrink-0 text-teal-300" />
                <span>
                  {lang === "zh"
                    ? "手机实时刷卡记录 — 银行同步后会自动合并，不会重复扣款。"
                    : "Captured live from Google Wallet / Apple Pay — auto-merges with zero duplicates when Bank of America syncs."}
                </span>
              </div>
            )}

            {/* Transfer / Exclude toggle */}
            <div className="mt-4 flex items-center justify-between rounded-2xl border border-white/10 bg-[#182129]/60 p-3.5">
              <div className="flex items-center gap-2.5">
                <ArrowLeftRight className="h-4 w-4 text-slate-400" />
                <div>
                  <p className="text-xs font-bold text-slate-100">
                    Transfer or Credit Card Payment
                  </p>
                  <p className="text-[11px] text-slate-400">
                    Exclude from spending so transfers never double-count
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const next = !isExcludedFromCashflow(selectedTxn);
                  await toggleTransactionTransfer(selectedTxn.id, next);
                  setSelectedTxn((prev) =>
                    prev ? { ...prev, appliesTo: next ? { kind: "transfer" } : undefined } : null,
                  );
                }}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                  isExcludedFromCashflow(selectedTxn)
                    ? "bg-teal-600 text-white"
                    : "bg-white/8 text-slate-200 hover:bg-white/12"
                }`}
              >
                {isExcludedFromCashflow(selectedTxn) ? "Excluded" : "Mark Transfer"}
              </button>
            </div>

            {/* Category Picker + Remember Rule */}
            <div className="mt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-300">Category</span>
                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-teal-300">
                  <input
                    type="checkbox"
                    checked={ruleChecked}
                    onChange={(e) => setRuleChecked(e.target.checked)}
                    className="rounded border-white/20 bg-[#0d1318] accent-teal-500"
                  />
                  <Sparkles className="h-3.5 w-3.5" />
                  Always remember merchant
                </label>
              </div>

              {ruleChecked && (
                <div className="mt-2">
                  <input
                    type="text"
                    value={rulePattern}
                    onChange={(e) => setRulePattern(e.target.value)}
                    placeholder="Merchant match keyword (e.g. TRADER JOE)"
                    className="w-full rounded-xl border border-teal-500/40 bg-teal-500/10 px-3 py-2 text-xs font-semibold text-white focus:border-teal-400 focus:outline-none"
                  />
                </div>
              )}

              <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                {(selectedTxn.type === "income" ? incomeCats : expenseCats).map((c) => {
                  const isCurrent = selectedTxn.categoryId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={async () => {
                        await updateTransactionCategory(
                          selectedTxn.id,
                          c.id,
                          ruleChecked ? rulePattern : undefined,
                        );
                        setSelectedTxn((prev) =>
                          prev ? { ...prev, categoryId: c.id, userCategorized: true } : null,
                        );
                      }}
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-xs font-semibold transition ${
                        isCurrent
                          ? "border-teal-500 bg-teal-500/15 text-teal-200"
                          : "border-white/8 bg-[#182129]/60 text-slate-300 hover:bg-white/8"
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: c.color }}
                      />
                      <span className="truncate">{lang === "zh" ? c.nameZh : c.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Household Note */}
            <div className="mt-4">
              <label className="mb-1 block text-xs font-bold text-slate-300">
                Shared Household Note
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={noteDraft}
                  onChange={(e) => setNoteDraft(e.target.value)}
                  placeholder="e.g., Birthday gift, reimbursable work expense..."
                  className="flex-1 rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setTransactionNote(selectedTxn.id, noteDraft)}
                  className="rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/15"
                >
                  Save Note
                </button>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-white/8 pt-4">
              <button
                type="button"
                onClick={async () => {
                  await deleteTransaction(selectedTxn.id);
                  setSelectedTxn(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-400 hover:bg-rose-500/10"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Entry
              </button>
              <button
                type="button"
                onClick={() => setSelectedTxn(null)}
                className="rounded-xl bg-teal-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-teal-400"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Manual Transaction Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <form
            onSubmit={handleAddSubmit}
            className="w-full max-w-md rounded-t-3xl border border-white/10 bg-[#131a20] p-6 text-slate-100 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-white">Add Transaction</h3>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-white/8"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 rounded-2xl bg-[#0d1318] p-1 ring-1 ring-white/8">
              <button
                type="button"
                onClick={() => {
                  setAddType("expense");
                  setAddCat("groceries");
                }}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  addType === "expense" ? "bg-white/12 text-white" : "text-slate-500"
                }`}
              >
                Expense
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddType("income");
                  setAddCat("salary");
                }}
                className={`rounded-xl py-2 text-xs font-bold transition ${
                  addType === "income" ? "bg-emerald-500/20 text-emerald-300" : "text-slate-500"
                }`}
              >
                Income
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">
                    Amount ($)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={addAmount}
                    onChange={(e) => setAddAmount(e.target.value)}
                    placeholder="48.50"
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm font-bold text-white tabular-nums focus:border-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">Date</label>
                  <input
                    type="date"
                    required
                    value={addDate}
                    onChange={(e) => setAddDate(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white focus:border-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">
                  Merchant / Description
                </label>
                <input
                  type="text"
                  required
                  value={addDesc}
                  onChange={(e) => setAddDesc(e.target.value)}
                  placeholder="Trader Joe's, Cash haircut, Paycheck..."
                  className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">Category</label>
                  <select
                    value={addCat}
                    onChange={(e) => setAddCat(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white focus:border-teal-500 focus:outline-none"
                  >
                    {(addType === "income" ? incomeCats : expenseCats).map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-400">Account</label>
                  <select
                    value={addAccountId}
                    onChange={(e) => setAddAccountId(e.target.value)}
                    className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white focus:border-teal-500 focus:outline-none"
                  >
                    <option value="">Cash / Unassigned</option>
                    {data.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name} ({a.owner})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">
                  Note (optional)
                </label>
                <input
                  type="text"
                  value={addNote}
                  onChange={(e) => setAddNote(e.target.value)}
                  placeholder="Optional note"
                  className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-teal-500 focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs font-medium text-slate-400">
                <input
                  type="checkbox"
                  checked={addTransfer}
                  onChange={(e) => setAddTransfer(e.target.checked)}
                  className="accent-teal-500"
                />
                Exclude from monthly spending (internal transfer or card payment)
              </label>
            </div>

            <button
              type="submit"
              className="mt-5 w-full rounded-2xl bg-teal-500 py-3 text-sm font-bold text-slate-950 hover:bg-teal-400"
            >
              Save Transaction
            </button>
          </form>
        </div>
      )}

      {/* Smart CSV Statement Importer Modal */}
      {showCsv && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-xs sm:items-center sm:p-4">
          <div className="max-h-[88vh] w-full max-w-xl overflow-y-auto rounded-t-3xl border border-white/10 bg-[#131a20] p-6 text-slate-100 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-extrabold text-white">Import Bank CSV</h3>
                <p className="text-xs text-slate-400">
                  Chase, BofA, Amex, Capital One &amp; Ally exports — duplicates auto-skipped
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCsv(false)}
                className="rounded-xl p-2 text-slate-400 hover:bg-white/8"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">
                  Target Account
                </label>
                <select
                  value={csvAccountId}
                  onChange={(e) => setCsvAccountId(e.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-[#0d1318] px-3 py-2 text-sm text-white"
                >
                  <option value="">Unassigned</option>
                  {data.accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.owner})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-400">
                  Upload .CSV file (or paste CSV below)
                </label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleCsvFile(f);
                  }}
                  className="block w-full text-xs text-slate-400 file:mr-3 file:rounded-xl file:border-0 file:bg-teal-500/15 file:px-3.5 file:py-2 file:text-xs file:font-bold file:text-teal-300 hover:file:bg-teal-500/25"
                />
              </div>

              <textarea
                rows={4}
                value={csvRawText}
                onChange={(e) => {
                  setCsvRawText(e.target.value);
                  setCsvPreview(parseCsvTransactions(e.target.value, data.merchantRules));
                }}
                placeholder={"Date,Description,Amount\n2026-12-10,TRADER JOE'S #142,-84.20\n2026-12-12,SHELL OIL FUEL,-41.15"}
                className="w-full rounded-xl border border-white/10 bg-[#0d1318] p-3 font-mono text-xs text-slate-200 placeholder:text-slate-600 focus:border-teal-500 focus:outline-none"
              />

              {csvPreview.length > 0 && (
                <div className="rounded-2xl border border-white/8 bg-[#0d1318] p-3">
                  <p className="text-xs font-bold text-slate-300">
                    Ready to import {csvPreview.length} rows (auto-categorized):
                  </p>
                  <div className="mt-2 max-h-44 space-y-1.5 overflow-y-auto">
                    {csvPreview.slice(0, 12).map((r, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between rounded-lg bg-[#182129] px-2.5 py-1.5 text-xs"
                      >
                        <div className="min-w-0 truncate">
                          <span className="text-slate-500">{r.date}</span>{" "}
                          <span className="font-semibold text-slate-200">{r.description}</span>{" "}
                          <span className="rounded bg-white/8 px-1.5 py-0.5 text-[10px] text-slate-400">
                            {r.isTransfer ? "Transfer" : getCategory(r.categoryId).name}
                          </span>
                        </div>
                        <span className="ml-2 shrink-0 font-bold text-white tabular-nums">
                          {formatExactCurrency(r.type === "income" ? r.amount : -r.amount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCsv(false)}
                className="rounded-xl border border-white/10 px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={csvPreview.length === 0}
                onClick={async () => {
                  const count = await importCsvRows(csvPreview, csvAccountId || undefined);
                  if (count >= 0) {
                    setCsvRawText("");
                    setCsvPreview([]);
                    setShowCsv(false);
                  }
                }}
                className="rounded-xl bg-teal-500 px-5 py-2 text-xs font-bold text-slate-950 hover:bg-teal-400 disabled:opacity-40"
              >
                Import {csvPreview.length} Entries
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
