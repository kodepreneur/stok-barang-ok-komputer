"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Bell,
  Box,
  ChevronRight,
  ClipboardCheck,
  Cpu,
  HardDrive,
  Laptop,
  Layers,
  Monitor,
  User,
  XCircle,
} from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { BrandLogo } from "@/components/BrandMark";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { formatNumber } from "@/lib/client/format";
import { ProductWithStock } from "@/lib/types/inventory";

interface DashboardPayload {
  period: string;
  startDate: string;
  endDate: string;
  storeName: string;
  metrics: {
    totalActiveProducts: number;
    totalUnitsInStock: number;
    totalCategories: number;
    incomingInPeriod: number;
    outgoingInPeriod: number;
    lowStockCount: number;
    outOfStockCount: number;
  };
  todayStats?: {
    stockInTxCount: number;
    stockInUnits: number;
    stockOutTxCount: number;
    stockOutUnits: number;
    opnameCount: number;
  };
  chartSeries: Array<{ date: string; masuk: number; keluar: number }>;
  alertProducts: ProductWithStock[];
}

const DAY_NAMES_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

function getShortDayLabel(isoDate: string): string {
  const parts = isoDate.split("-");
  if (parts.length !== 3) return isoDate;
  const d = new Date(
    Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
  );
  return DAY_NAMES_ID[d.getUTCDay()] ?? isoDate.slice(5);
}

function ProductThumb({ item }: { item: ProductWithStock }) {
  if (item.image_url) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={item.image_url}
        alt={item.name}
        className="h-11 w-14 shrink-0 rounded-xl border border-slate-200 bg-white object-cover"
      />
    );
  }
  const catLower = item.category_name.toLowerCase();
  const Icon = catLower.includes("laptop")
    ? Laptop
    : catLower.includes("ssd") || catLower.includes("hdd")
    ? HardDrive
    : catLower.includes("monitor")
    ? Monitor
    : Cpu;

  return (
    <div className="flex h-11 w-14 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600">
      <Icon className="h-5 w-5" aria-hidden="true" />
    </div>
  );
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const { setSyncing, setSynced, setSyncFailed, showToast, authenticated } =
    useWorkspace();

  const [period, setPeriod] = useState("7d");
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loadingData, setLoadingData] = useState(true);

  useEffect(() => {
    if (searchParams.get("setup") === "success") {
      showToast(
        "success",
        "Inventaris toko tunggal berhasil disiapkan di Neon Postgres."
      );
    }
  }, [searchParams, showToast]);

  const loadDashboard = useCallback(async () => {
    if (!authenticated) return;
    setSyncing();
    setLoadingData(true);
    try {
      const qs = new URLSearchParams({ period });
      const res = await fetch(`/api/dashboard?${qs.toString()}`, {
        cache: "no-store",
      });
      const json = (await res.json()) as DashboardPayload & { error?: string };
      if (!res.ok) throw new Error(json.error || "Gagal memuat data beranda.");
      setData(json);
      setSynced();
    } catch (err) {
      setSyncFailed(err instanceof Error ? err.message : "Sinkronisasi gagal");
    } finally {
      setLoadingData(false);
    }
  }, [authenticated, period, setSyncing, setSynced, setSyncFailed]);

  useEffect(() => {
    const t = setTimeout(() => void loadDashboard(), 0);
    return () => clearTimeout(t);
  }, [loadDashboard]);

  const rawSeries = data?.chartSeries ?? [];
  const maxChartVal = Math.max(
    10,
    ...rawSeries.flatMap((c) => [c.masuk, c.keluar])
  );
  // Nice rounded upper axis ceiling (multiples of 20 or 10)
  const yCeiling = Math.ceil(maxChartVal / 20) * 20;
  const yTicks = [yCeiling, Math.round(yCeiling * 0.75), Math.round(yCeiling * 0.5), Math.round(yCeiling * 0.25), 0];

  const hasAlerts =
    (data?.metrics.lowStockCount ?? 0) + (data?.metrics.outOfStockCount ?? 0) > 0;

  return (
    <AppShell
      title="Beranda"
      hideHeader
      flushMain
      onRetrySync={loadDashboard}
    >
      {/* Top Curved Royal-Blue Hero Banner */}
      <section className="relative overflow-hidden bg-linear-to-br from-[#0A46CC] via-[#135CE4] to-[#1D72F3] px-4 pt-4 pb-14 text-white sm:px-6 lg:px-8">
        {/* Blended Computer Store Hardware Visual on Right */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/hero-hardware.jpg"
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 h-full w-[62%] object-cover object-right opacity-85 mix-blend-lighten select-none sm:w-[50%]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#0A46CC] via-[#0F52DA]/85 to-transparent"
        />

        <div className="relative z-10 mx-auto max-w-5xl">
          <h1 className="sr-only">Beranda — OK Computer</h1>
          {/* Top App Bar */}
          <div className="flex items-center justify-between gap-3 lg:justify-end">
            <BrandLogo className="h-10 w-auto object-contain sm:h-11 lg:hidden" />

            <div className="flex items-center gap-2.5">
              <a
                href="#barang-menipis"
                aria-label="Lihat peringatan barang menipis"
                className="relative flex h-10 w-10 items-center justify-center rounded-full bg-white/15 text-white backdrop-blur-xs transition-colors hover:bg-white/25"
              >
                <Bell className="h-5 w-5" aria-hidden="true" />
                {hasAlerts && (
                  <span className="absolute top-2 right-2.5 h-2 w-2 rounded-full bg-red-500 ring-2 ring-[#1460E5]" />
                )}
              </a>
              <Link
                href="/pengaturan"
                aria-label="Profil dan pengaturan toko"
                className="flex h-10 w-10 items-center justify-center rounded-full bg-white text-[#1562D8] shadow-xs transition-transform hover:scale-105"
              >
                <User className="h-5 w-5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>

        {/* Bottom Curve Transition */}
        <svg
          viewBox="0 0 1200 44"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute right-0 -bottom-px left-0 h-8 w-full text-[#F4F7FC]"
        >
          <path
            d="M0 16C340 42 860 42 1200 10V44H0V16Z"
            fill="currentColor"
          />
        </svg>
      </section>

      {/* Main Content Body */}
      <div className="relative z-10 mx-auto -mt-8 max-w-5xl space-y-4 px-4 pb-6 sm:px-6 lg:px-8">
        {loadingData && !data ? (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-24 animate-pulse rounded-2xl border border-slate-200 bg-white shadow-xs"
              />
            ))}
          </div>
        ) : data ? (
          <>
            {/* 4 KPI Summary Cards */}
            <section
              aria-label="Ringkasan metrik stok"
              className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3.5"
            >
              <Link
                href="/barang"
                className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3.5 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.12)] transition-transform hover:-translate-y-0.5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF1FF] text-[#1562D8]">
                  <Box className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg leading-tight font-extrabold text-slate-900 tabular-nums sm:text-xl">
                    {formatNumber(data.metrics.totalActiveProducts)}
                  </p>
                  <p className="truncate text-[11px] font-medium text-slate-500">
                    Total Barang
                  </p>
                </div>
              </Link>

              <Link
                href="/barang"
                className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3.5 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.12)] transition-transform hover:-translate-y-0.5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E7F8F0] text-[#159957]">
                  <Layers className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg leading-tight font-extrabold text-slate-900 tabular-nums sm:text-xl">
                    {formatNumber(data.metrics.totalUnitsInStock)}
                  </p>
                  <p className="truncate text-[11px] font-medium text-slate-500">
                    Total Stok
                  </p>
                </div>
              </Link>

              <Link
                href="/barang?stock_status=low"
                className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3.5 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.12)] transition-transform hover:-translate-y-0.5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF4E2] text-[#D9820B]">
                  <AlertTriangle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg leading-tight font-extrabold text-slate-900 tabular-nums sm:text-xl">
                    {formatNumber(data.metrics.lowStockCount)}
                  </p>
                  <p className="truncate text-[11px] font-medium text-slate-500">
                    Stok Menipis
                  </p>
                </div>
              </Link>

              <Link
                href="/barang?stock_status=out"
                className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-white p-3.5 shadow-[0_6px_18px_-8px_rgba(15,23,42,0.12)] transition-transform hover:-translate-y-0.5"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FEECEC] text-[#DC3545]">
                  <XCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-lg leading-tight font-extrabold text-slate-900 tabular-nums sm:text-xl">
                    {formatNumber(data.metrics.outOfStockCount)}
                  </p>
                  <p className="truncate text-[11px] font-medium text-slate-500">
                    Stok Habis
                  </p>
                </div>
              </Link>
            </section>

            {/* 4 Quick Action Cards */}
            <section
              aria-label="Aksi cepat inventaris"
              className="grid grid-cols-4 gap-2 sm:gap-3.5"
            >
              <Link
                href="/barang-masuk/tambah"
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-100 bg-white px-2 py-3.5 text-center shadow-[0_6px_18px_-8px_rgba(15,23,42,0.1)] transition-transform hover:-translate-y-0.5"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E7F8F0] text-[#159957]">
                  <ArrowDown className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-[11px] leading-tight font-bold text-slate-800 sm:text-xs">
                  Barang
                  <br className="sm:hidden" /> Masuk
                </span>
              </Link>

              <Link
                href="/barang-keluar/tambah"
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-100 bg-white px-2 py-3.5 text-center shadow-[0_6px_18px_-8px_rgba(15,23,42,0.1)] transition-transform hover:-translate-y-0.5"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FEECEC] text-[#DC3545]">
                  <ArrowUp className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-[11px] leading-tight font-bold text-slate-800 sm:text-xs">
                  Barang
                  <br className="sm:hidden" /> Keluar
                </span>
              </Link>

              <Link
                href="/stok-opname"
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-100 bg-white px-2 py-3.5 text-center shadow-[0_6px_18px_-8px_rgba(15,23,42,0.1)] transition-transform hover:-translate-y-0.5"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F2ECFF] text-[#6D3BE3]">
                  <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-[11px] leading-tight font-bold text-slate-800 sm:text-xs">
                  Stok
                  <br className="sm:hidden" /> Opname
                </span>
              </Link>

              <Link
                href="/barang"
                className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-slate-100 bg-white px-2 py-3.5 text-center shadow-[0_6px_18px_-8px_rgba(15,23,42,0.1)] transition-transform hover:-translate-y-0.5"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF1FF] text-[#1562D8]">
                  <Box className="h-5 w-5" aria-hidden="true" />
                </div>
                <span className="text-[11px] leading-tight font-bold text-slate-800 sm:text-xs">
                  Data
                  <br className="sm:hidden" /> Barang
                </span>
              </Link>
            </section>

            {/* Barang Menipis Section */}
            <section
              id="barang-menipis"
              className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_20px_-8px_rgba(15,23,42,0.1)] sm:p-5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-slate-900">
                  Barang Menipis
                </h2>
                <Link
                  href="/barang?stock_status=low"
                  className="inline-flex items-center gap-0.5 text-xs font-bold text-[#1562D8] hover:underline"
                >
                  <span>Lihat Semua</span>
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              {data.alertProducts.length === 0 ? (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs font-medium text-emerald-800">
                  Semua barang berada di atas batas stok minimum.
                </div>
              ) : (
                <ul className="mt-2.5 divide-y divide-slate-100">
                  {data.alertProducts.slice(0, 5).map((item) => (
                    <li key={item.id}>
                      <Link
                        href={`/barang/${item.id}`}
                        className="flex items-center justify-between gap-3 py-2.5 transition-colors hover:bg-slate-50/80"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <ProductThumb item={item} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900">
                              {item.name}
                            </p>
                            <p className="truncate text-[11px] font-medium text-slate-500">
                              SKU: {item.sku}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`rounded-full px-3 py-1 text-xs font-bold tabular-nums ${
                              item.stock_status === "Stok Habis"
                                ? "bg-[#FEECEC] text-[#C92A2A]"
                                : "bg-[#FFF3DC] text-[#A96400]"
                            }`}
                          >
                            Stok: {formatNumber(item.current_stock)}{" "}
                            {item.unit_name.toLowerCase()}
                          </span>
                          <ChevronRight
                            className="h-4 w-4 text-slate-400"
                            aria-hidden="true"
                          />
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {/* Bottom 2-Column Grid: Pergerakan Stok & Transaksi Hari Ini */}
            <div className="grid gap-4 md:grid-cols-[1.35fr_1fr]">
              {/* Pergerakan Stok Chart */}
              <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_20px_-8px_rgba(15,23,42,0.1)] sm:p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                    Pergerakan Stok{" "}
                    <span className="font-semibold text-slate-500">
                      ({period === "7d" ? "7 Hari Terakhir" : "Bulan Ini"})
                    </span>
                  </h2>
                  <div className="flex rounded-lg bg-slate-100 p-0.5 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setPeriod("7d")}
                      className={`rounded-md px-2.5 py-1 transition-colors ${
                        period === "7d"
                          ? "bg-white text-[#1562D8] shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      7 Hari
                    </button>
                    <button
                      type="button"
                      onClick={() => setPeriod("this_month")}
                      className={`rounded-md px-2.5 py-1 transition-colors ${
                        period === "this_month"
                          ? "bg-white text-[#1562D8] shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Bulan Ini
                    </button>
                  </div>
                </div>

                {rawSeries.length === 0 ? (
                  <div className="mt-4 flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-xs text-slate-500">
                    Belum ada pergerakan stok pada periode ini.
                  </div>
                ) : (
                  <div className="mt-4">
                    <div className="flex gap-2">
                      {/* Y-axis ticks */}
                      <div className="flex h-36 flex-col justify-between text-right text-[10px] font-medium text-slate-400 tabular-nums">
                        {yTicks.map((tick) => (
                          <span key={tick}>{tick}</span>
                        ))}
                      </div>

                      {/* Grouped Vertical Bars */}
                      <div className="relative flex flex-1 flex-col">
                        <div className="relative flex h-36 items-end justify-around gap-1.5 border-b border-slate-200 px-1">
                          {/* Dashed background horizontal gridlines */}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 flex flex-col justify-between"
                          >
                            {yTicks.slice(0, -1).map((tick) => (
                              <div
                                key={tick}
                                className="w-full border-t border-dashed border-slate-100"
                              />
                            ))}
                            <div />
                          </div>

                          {rawSeries.slice(-7).map((bucket) => {
                            const inPct = Math.max(
                              bucket.masuk > 0 ? 6 : 0,
                              Math.round((bucket.masuk / yCeiling) * 100)
                            );
                            const outPct = Math.max(
                              bucket.keluar > 0 ? 6 : 0,
                              Math.round((bucket.keluar / yCeiling) * 100)
                            );
                            return (
                              <div
                                key={bucket.date}
                                title={`${bucket.date}: Masuk ${bucket.masuk}, Keluar ${bucket.keluar}`}
                                className="relative z-10 flex h-full flex-1 items-end justify-center gap-1"
                              >
                                <div
                                  className="w-2.5 rounded-t-md bg-linear-to-t from-[#135CE4] to-[#2878F8] transition-all sm:w-3"
                                  style={{ height: `${inPct}%` }}
                                />
                                <div
                                  className="w-2.5 rounded-t-md bg-linear-to-t from-[#2DC986] to-[#5FE3A8] transition-all sm:w-3"
                                  style={{ height: `${outPct}%` }}
                                />
                              </div>
                            );
                          })}
                        </div>

                        {/* X-axis day labels */}
                        <div className="mt-1.5 flex justify-around gap-1.5 px-1">
                          {rawSeries.slice(-7).map((bucket) => (
                            <span
                              key={bucket.date}
                              className="flex-1 text-center text-[10px] font-medium text-slate-500"
                            >
                              {getShortDayLabel(bucket.date)}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Legend */}
                    <div className="mt-3 flex items-center justify-center gap-5 text-xs font-medium text-slate-700">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#1B66F3]" />
                        Barang Masuk
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2.5 w-2.5 rounded-full bg-[#43D495]" />
                        Barang Keluar
                      </span>
                    </div>
                  </div>
                )}
              </section>

              {/* Transaksi Hari Ini Card */}
              <section className="rounded-2xl border border-slate-100 bg-white p-4 shadow-[0_6px_20px_-8px_rgba(15,23,42,0.1)] sm:p-5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                    Transaksi Hari Ini
                  </h2>
                  <Link
                    href="/riwayat-stok"
                    className="text-xs font-bold text-[#1562D8] hover:underline"
                  >
                    Riwayat
                  </Link>
                </div>

                <ul className="mt-3 divide-y divide-slate-100">
                  <li className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7F8F0] text-[#159957]">
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900 sm:text-sm">
                          Barang Masuk
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatNumber(data.todayStats?.stockInTxCount ?? 0)} transaksi
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-[#159957] tabular-nums sm:text-sm">
                      +{formatNumber(data.todayStats?.stockInUnits ?? 0)} unit
                    </span>
                  </li>

                  <li className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FEECEC] text-[#DC3545]">
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900 sm:text-sm">
                          Barang Keluar
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatNumber(data.todayStats?.stockOutTxCount ?? 0)} transaksi
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-extrabold text-[#DC3545] tabular-nums sm:text-sm">
                      -{formatNumber(data.todayStats?.stockOutUnits ?? 0)} unit
                    </span>
                  </li>

                  <li className="flex items-center justify-between gap-3 py-2.5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F2ECFF] text-[#6D3BE3]">
                        <ClipboardCheck className="h-4 w-4" aria-hidden="true" />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-900 sm:text-sm">
                          Stok Opname
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatNumber(data.todayStats?.opnameCount ?? 0)} transaksi
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-slate-400 tabular-nums sm:text-sm">
                      {(data.todayStats?.opnameCount ?? 0) > 0
                        ? `${formatNumber(data.todayStats?.opnameCount ?? 0)} sesi`
                        : "—"}
                    </span>
                  </li>
                </ul>
              </section>
            </div>
          </>
        ) : null}
      </div>
    </AppShell>
  );
}

export default function BerandaPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[#F4F7FC] p-6 text-sm text-slate-500">
          Memuat beranda...
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
