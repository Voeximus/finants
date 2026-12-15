"use client";

import React from "react";
import {
  Briefcase,
  Car,
  FileCheck,
  Fuel,
  Gift,
  GraduationCap,
  Heart,
  Home,
  Monitor,
  PawPrint,
  Percent,
  PiggyBank,
  Plane,
  PlusCircle,
  Receipt,
  Repeat,
  RotateCcw,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Tag,
  Target,
  Users,
  Utensils,
  Wallet,
  Zap,
} from "lucide-react";

const ICONS: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  "shopping-cart": ShoppingCart,
  utensils: Utensils,
  fuel: Fuel,
  home: Home,
  zap: Zap,
  "shopping-bag": ShoppingBag,
  repeat: Repeat,
  sparkles: Sparkles,
  "paw-print": PawPrint,
  users: Users,
  plane: Plane,
  "graduation-cap": GraduationCap,
  receipt: Receipt,
  tag: Tag,
  car: Car,
  monitor: Monitor,
  percent: Percent,
  wallet: Wallet,
  briefcase: Briefcase,
  gift: Gift,
  "rotate-ccw": RotateCcw,
  "plus-circle": PlusCircle,
  shield: Shield,
  "file-check": FileCheck,
  "piggy-bank": PiggyBank,
  target: Target,
  heart: Heart,
};

export function CategoryIcon({
  icon,
  color,
  size = "md",
}: {
  icon: string;
  color: string;
  size?: "sm" | "md" | "lg";
}) {
  const IconComp = ICONS[icon];
  const boxCls =
    size === "sm"
      ? "h-8 w-8 rounded-xl"
      : size === "lg"
        ? "h-11 w-11 rounded-2xl"
        : "h-9 w-9 rounded-xl";
  const iconCls = size === "sm" ? "h-4 w-4" : size === "lg" ? "h-5 w-5" : "h-4 w-4";

  // Existing Supabase savings_goals may store an emoji (like "💰" or "✈️")
  if (!IconComp) {
    return (
      <div
        className={`${boxCls} flex shrink-0 items-center justify-center text-base`}
        style={{ backgroundColor: `${color}24` }}
      >
        <span role="img" aria-hidden="true">
          {icon || "🎯"}
        </span>
      </div>
    );
  }

  return (
    <div
      className={`${boxCls} flex shrink-0 items-center justify-center`}
      style={{ backgroundColor: `${color}24`, color }}
    >
      <IconComp className={iconCls} />
    </div>
  );
}
