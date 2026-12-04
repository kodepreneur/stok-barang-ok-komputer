import React from "react";
import { ProductCondition, normalizeProductCondition } from "@/lib/types/inventory";

interface ProductConditionBadgeProps {
  condition?: ProductCondition | string;
  className?: string;
}

export function ProductConditionBadge({
  condition,
  className = "",
}: ProductConditionBadgeProps) {
  const normalized = normalizeProductCondition(condition);
  const style =
    normalized === "Second"
      ? "bg-amber-50 text-amber-800 ring-amber-600/20"
      : "bg-sky-50 text-sky-700 ring-sky-600/15";

  return (
    <span
      className={`inline-flex items-center rounded px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${style} ${className}`.trim()}
    >
      {normalized}
    </span>
  );
}
