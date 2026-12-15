"use client";

import React, { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  Home,
  Landmark,
  Loader2,
  Receipt,
  ShieldCheck,
  Sparkles,
  Target,
} from "lucide-react";
import { useFinAnts } from "@/context/FinAntsProvider";
import { lensLabel, t } from "@/lib/i18n";
import type { OwnerLens, TabId } from "@/lib/types";
import { BanksView } from "./BanksView";
import { GoalsView } from "./GoalsView";
import { GreenCardView } from "./GreenCardView";
import { HomeView } from "./HomeView";
import { PlaidOAuthHandler } from "./PlaidOAuthHandler";
import { SpendingView } from "./SpendingView";
import { UpdateWatcher } from "./UpdateWatcher";
import { VaultAuthModal } from "./VaultAuthModal";

const LENSES: OwnerLens[] = ["All", "Gino", "Xinyan"];

export function AppShell() {
  const { mode, loading, prefs, lens, setLens, setLang, toast, data } = useFinAnts();
  const lang = prefs.lang;

  const [tab, setTab] = useState<TabId>("home");
  const [vaultModalOpen, setVaultModalOpen] = useState(false);
  const [spendingCategoryFilter, setSpendingCategoryFilter] = useState<string | null>(null);
  const [quickAddSignal, setQuickAddSignal] = useState(0);

  const navItems: {
    id: TabId;
    label: string;
    mobileLabel?: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: "home", label: t(lang, "tabHome"), icon: Home },
    { id: "spending", label: t(lang, "tabSpending"), icon: Receipt },
    { id: "goals", label: t(lang, "tabGoals"), icon: Target },
    {
      id: "greencard",
      label: t(lang, "tabGreenCard"),
      mobileLabel: t(lang, "tabGreenCardShort"),
      icon: FileCheck2,
    },
    { id: "banks", label: t(lang, "tabBanks"), icon: Landmark },
  ];

  const handleSelectCategoryFromHome = (categoryId: string) => {
    setSpendingCategoryFilter(categoryId);
    setTab("spending");
  };

  const handleQuickAddFromHome = () => {
    setTab("spending");
    setQuickAddSignal((n) => n + 1);
  };

  return (
    <div className="min-h-screen bg-[#0b1014] text-slate-100">
      <PlaidOAuthHandler />

      {/* Desktop Left Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col justify-between border-r border-white/8 bg-[#0f151b] px-4 py-6 md:flex">
        <div>
          {/* Brand */}
          <div className="flex items-center gap-3 px-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="./icon.svg" alt="FinAnts" className="h-10 w-10 rounded-2xl ring-1 ring-white/10" />
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-white">
                {t(lang, "appName")}
              </h1>
              <p className="text-[11px] font-medium text-slate-400">{t(lang, "tagline")}</p>
            </div>
          </div>

          {/* Nav Links */}
          <nav className="mt-7 space-y-1.5" aria-label="Main navigation">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex w-full items-center gap-3 rounded-2xl px-3.5 py-2.5 text-sm font-bold transition ${
                    active
                      ? "bg-teal-600/20 text-teal-300 ring-1 ring-teal-500/30"
                      : "text-slate-400 hover:bg-white/5 hover:text-slate-100"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Vault Status Card */}
        <div className="space-y-3">
          <div className="rounded-2xl border border-white/8 bg-[#151e26] p-3.5">
            <div className="flex items-center gap-2">
              {mode === "live" ? (
                <ShieldCheck className="h-4 w-4 text-emerald-400" />
              ) : (
                <Sparkles className="h-4 w-4 text-amber-400" />
              )}
              <span className="text-xs font-bold text-slate-100">
                {mode === "live" ? t(lang, "liveVault") : t(lang, "demoBanner")}
              </span>
            </div>
            <p className="mt-1 text-[11px] text-slate-400">
              {mode === "live"
                ? `${data.transactions.length.toLocaleString()} live entries synced`
                : "Sample data — sign in for your live Supabase & Plaid feed"}
            </p>
            <button
              type="button"
              onClick={() => setVaultModalOpen(true)}
              className="mt-2.5 w-full rounded-xl bg-white/8 py-1.5 text-xs font-bold text-teal-300 ring-1 ring-white/10 transition hover:bg-white/12"
            >
              {mode === "live" ? "Vault Settings" : t(lang, "connectLiveVault")}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setLang(lang === "en" ? "zh" : "en")}
            className="w-full rounded-xl border border-white/8 py-1.5 text-xs font-semibold text-slate-400 hover:bg-white/5 hover:text-slate-200"
          >
            {lang === "en" ? "切换中文 (Chinese)" : "Switch to English"}
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="pb-28 md:pb-10 md:pl-60">
        {/* Sticky Top Header with iPhone Dynamic Island / Notch Safe-Area Padding */}
        <header className="safe-pt safe-px sticky top-0 z-20 border-b border-white/8 bg-[#0b1014]/92 backdrop-blur-md">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2.5 px-4 py-3 sm:px-6">
            {/* Mobile Brand */}
            <div className="flex items-center gap-2.5 md:hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="./icon.svg" alt="FinAnts" className="h-8 w-8 rounded-xl ring-1 ring-white/10" />
              <span className="text-base font-extrabold tracking-tight text-white">FinAnts</span>
            </div>

            {/* Desktop Page Heading */}
            <div className="hidden md:block">
              <h2 className="text-lg font-extrabold tracking-tight text-white">
                {navItems.find((n) => n.id === tab)?.label}
              </h2>
            </div>

            {/* Global Household Lens Pill Bar ("All | Ours | Gino | Xinyan") */}
            <div className="flex items-center gap-2">
              <div
                className="inline-flex rounded-2xl border border-white/10 bg-[#131a20] p-1"
                role="tablist"
                aria-label="Household scope filter"
              >
                {LENSES.map((item) => {
                  const active = lens === item;
                  return (
                    <button
                      key={item}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setLens(item)}
                      className={`rounded-xl px-3 py-1 text-xs font-bold transition ${
                        active
                          ? "bg-teal-600 text-white shadow-xs"
                          : "text-slate-400 hover:text-slate-100"
                      }`}
                    >
                      {lensLabel(lang, item)}
                    </button>
                  );
                })}
              </div>

              {/* Vault status button (always visible, compact) */}
              <button
                type="button"
                onClick={() => setVaultModalOpen(true)}
                className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-2xl px-2.5 py-1.5 text-xs font-bold transition sm:px-3 ${
                  mode === "live"
                    ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30 hover:bg-emerald-500/20"
                    : "bg-amber-500/15 text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/20"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                {mode === "live" ? (
                  "Live"
                ) : (
                  <>
                    <span className="sm:hidden">Sign In</span>
                    <span className="hidden sm:inline">Demo · Sign In</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </header>

        {/* Active View */}
        <main className="safe-px mx-auto max-w-5xl px-4 py-4 sm:px-6">
          <UpdateWatcher />
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24 text-slate-500">
              <Loader2 className="h-7 w-7 animate-spin text-teal-400" />
              <p className="mt-3 text-sm font-medium">Loading household vault...</p>
            </div>
          ) : (
            <>
              {tab === "home" && (
                <HomeView
                  onNavigate={setTab}
                  onSelectCategory={handleSelectCategoryFromHome}
                  onQuickAdd={handleQuickAddFromHome}
                />
              )}
              {tab === "spending" && (
                <SpendingView
                  initialCategoryFilter={spendingCategoryFilter}
                  onClearCategoryFilter={() => setSpendingCategoryFilter(null)}
                  openAddSignal={quickAddSignal}
                />
              )}
              {tab === "goals" && <GoalsView />}
              {tab === "greencard" && <GreenCardView />}
              {tab === "banks" && <BanksView onOpenVaultAuth={() => setVaultModalOpen(true)} />}
            </>
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className="safe-pb safe-px fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-[#0f151b]/95 backdrop-blur-md md:hidden"
        aria-label="Mobile navigation"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 px-1.5 pt-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-2xl py-1.5 text-[10px] font-bold transition ${
                  active ? "text-teal-300" : "text-slate-500 hover:text-slate-300"
                }`}
              >
                <span
                  className={`flex h-7 w-10 items-center justify-center rounded-full transition ${
                    active ? "bg-teal-500/20 text-teal-300" : ""
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="truncate">{item.mobileLabel ?? item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Vault Auth Modal */}
      <VaultAuthModal open={vaultModalOpen} onClose={() => setVaultModalOpen(false)} />

      {/* Toast Notification */}
      {toast && (
        <div className="fixed right-4 bottom-24 z-50 md:bottom-6">
          <div
            className={`flex items-center gap-2 rounded-2xl px-4 py-3 text-xs font-bold shadow-xl ring-1 ${
              toast.tone === "error"
                ? "bg-rose-950/95 text-rose-200 ring-rose-500/40"
                : toast.tone === "info"
                  ? "bg-slate-800/95 text-slate-100 ring-white/15"
                  : "bg-teal-950/95 text-teal-200 ring-teal-500/40"
            }`}
          >
            {toast.tone === "error" ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-teal-400" />
            )}
            <span>{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
