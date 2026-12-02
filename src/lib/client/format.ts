export function formatNumber(n: number): string {
  return new Intl.NumberFormat("id-ID").format(n);
}

export function formatCurrency(n: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(n);
}

export function formatDateId(isoOrDate: string | null | undefined): string {
  if (!isoOrDate) return "-";
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(d);
}

export function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function parseSpecificationsText(raw: string): Array<{ label: string; value: string }> {
  if (!raw) return [];
  try {
    const obj = JSON.parse(raw) as Record<string, string>;
    if (obj && typeof obj === "object") {
      const labels: Record<string, string> = {
        processor: "Prosesor",
        ram: "RAM",
        storage: "Penyimpanan",
        gpu: "Grafis / GPU",
        screen: "Layar",
        connectivity: "Konektivitas",
        other: "Lainnya",
      };
      return Object.entries(obj)
        .filter(([, v]) => Boolean(v && String(v).trim()))
        .map(([k, v]) => ({ label: labels[k] ?? k, value: String(v) }));
    }
  } catch {
    // Plain text fallback
  }
  return [{ label: "Spesifikasi", value: raw }];
}
