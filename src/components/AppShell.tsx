"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Box,
  CheckCircle2,
  ClipboardCheck,
  Database,
  DatabaseBackup,
  Download,
  FolderTree,
  History,
  Home,
  LayoutGrid,
  LogOut,
  Package,
  RefreshCw,
  Ruler,
  Settings,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandMark";
import { usePwa } from "@/components/PwaManager";
import { useWorkspace } from "@/components/WorkspaceProvider";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPrefix?: string[];
}

const DESKTOP_NAV: NavItem[] = [
  { href: "/", label: "Beranda", icon: Home },
  {
    href: "/barang",
    label: "Data Barang",
    icon: Box,
    matchPrefix: ["/barang"],
  },
  {
    href: "/barang-masuk",
    label: "Barang Masuk",
    icon: ArrowDownLeft,
    matchPrefix: ["/barang-masuk"],
  },
  {
    href: "/barang-keluar",
    label: "Barang Keluar",
    icon: ArrowUpRight,
    matchPrefix: ["/barang-keluar"],
  },
  {
    href: "/stok-opname",
    label: "Stok Opname",
    icon: ClipboardCheck,
    matchPrefix: ["/stok-opname"],
  },
  {
    href: "/riwayat-stok",
    label: "Riwayat Stok",
    icon: History,
    matchPrefix: ["/riwayat-stok"],
  },
  {
    href: "/kategori",
    label: "Kategori Barang",
    icon: FolderTree,
    matchPrefix: ["/kategori"],
  },
  {
    href: "/satuan",
    label: "Satuan",
    icon: Ruler,
    matchPrefix: ["/satuan"],
  },
  {
    href: "/backup",
    label: "Backup & Restore",
    icon: DatabaseBackup,
    matchPrefix: ["/backup"],
  },
  {
    href: "/pengaturan",
    label: "Pengaturan",
    icon: Settings,
    matchPrefix: ["/pengaturan"],
  },
];

export function AppShell({
  title,
  subtitle,
  headerAction,
  onRetrySync,
  hideHeader = false,
  flushMain = false,
  children,
}: {
  title: string;
  subtitle?: string;
  headerAction?: React.ReactNode;
  onRetrySync?: () => void;
  hideHeader?: boolean;
  flushMain?: boolean;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    loading,
    authenticated,
    user,
    integration,
    syncState,
    syncError,
    logout,
    toast,
    clearToast,
  } = useWorkspace();
  const { canInstall, promptInstall } = usePwa();

  const [txSheetOpen, setTxSheetOpen] = useState(false);
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  const txDialogRef = useRef<HTMLDialogElement>(null);
  const moreDialogRef = useRef<HTMLDialogElement>(null);
  const txHeadingId = useId();
  const moreHeadingId = useId();

  useEffect(() => {
    if (!loading && !authenticated) {
      router.replace("/masuk");
    }
  }, [loading, authenticated, router]);

  useEffect(() => {
    const dlg = txDialogRef.current;
    if (!dlg) return;
    if (txSheetOpen && !dlg.open) dlg.showModal();
    else if (!txSheetOpen && dlg.open) dlg.close();
  }, [txSheetOpen]);

  useEffect(() => {
    const dlg = moreDialogRef.current;
    if (!dlg) return;
    if (moreSheetOpen && !dlg.open) dlg.showModal();
    else if (!moreSheetOpen && dlg.open) dlg.close();
  }, [moreSheetOpen]);

  const isNavActive = (item: NavItem) => {
    if (item.href === "/") return pathname === "/";
    return (
      pathname === item.href ||
      (item.matchPrefix?.some((p) => pathname.startsWith(p)) ?? false)
    );
  };

  if (loading || !authenticated) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F4F7FC] p-6">
        <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
          <RefreshCw className="h-5 w-5 animate-spin text-[#1562D8]" aria-hidden="true" />
          <span className="text-sm font-medium text-slate-700">
            Menyinkronkan data...
          </span>
        </div>
      </div>
    );
  }

  const isTransaksiActive =
    pathname.startsWith("/barang-masuk") ||
    pathname.startsWith("/barang-keluar") ||
    pathname.startsWith("/riwayat-stok");

  const isLainnyaActive =
    pathname.startsWith("/kategori") ||
    pathname.startsWith("/satuan") ||
    pathname.startsWith("/backup") ||
    pathname.startsWith("/pengaturan");

  return (
    <div className="min-h-dvh bg-[#F4F7FC] lg:grid lg:grid-cols-[260px_1fr]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden border-r border-slate-200 bg-white lg:flex lg:flex-col lg:justify-between">
        <div>
          <div className="border-b border-slate-100 px-4 py-3.5">
            <Link href="/" className="block rounded-xl focus-visible:outline-none">
              <BrandLogo className="h-11 w-auto max-w-full object-contain" />
            </Link>
          </div>

          <nav aria-label="Navigasi utama" className="px-3 py-4">
            <ul className="space-y-1">
              {DESKTOP_NAV.map((item) => {
                const Icon = item.icon;
                const active = isNavActive(item);
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      aria-current={active ? "page" : undefined}
                      className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                        active
                          ? "bg-[#EEF4FF] font-semibold text-[#1562D8]"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span className="truncate">{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>

        <div className="border-t border-slate-100 p-4">
          {canInstall && (
            <button
              type="button"
              onClick={() => void promptInstall()}
              className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl border border-blue-200 bg-[#EEF4FF] px-3 py-2 text-xs font-semibold text-[#1562D8] transition-colors hover:bg-blue-100"
            >
              <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Install Aplikasi</span>
            </button>
          )}

          <Link
            href="/pengaturan"
            className="mb-3 flex w-full items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900 hover:bg-emerald-50"
          >
            <Database className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
            <div className="min-w-0">
              <p className="truncate font-semibold">Toko Tunggal · Neon Aktif</p>
              <p className="truncate text-[11px] text-emerald-700">
                {integration?.spreadsheet_name || "OK Computer"}
              </p>
            </div>
          </Link>

          <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-900">
                {user?.name}
              </p>
              <p className="truncate text-[11px] text-slate-500">{user?.email}</p>
            </div>
            <button
              type="button"
              onClick={logout}
              aria-label="Keluar dari akun"
              title="Keluar"
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-red-600"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-col pb-[calc(5.25rem+env(safe-area-inset-bottom,0px))] lg:pb-8">
        {/* Top Bar (hidden on Home where custom curved hero renders) */}
        {!hideHeader && (
          <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
            <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                    {title}
                  </h1>
                  {syncState === "syncing" && (
                    <span
                      role="status"
                      className="inline-flex items-center gap-1.5 rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-[#1562D8]"
                    >
                      <RefreshCw className="h-3 w-3 animate-spin" aria-hidden="true" />
                      <span>Menyinkronkan...</span>
                    </span>
                  )}
                  {syncState === "synced" && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                      <span>Tersinkron</span>
                    </span>
                  )}
                  {syncState === "error" && (
                    <span
                      role="alert"
                      className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700"
                    >
                      <AlertCircle className="h-3 w-3" aria-hidden="true" />
                      <span>{syncError || "Sinkronisasi gagal"}</span>
                      {onRetrySync && (
                        <button
                          type="button"
                          onClick={onRetrySync}
                          className="ml-1 underline hover:no-underline"
                        >
                          Coba Lagi
                        </button>
                      )}
                    </span>
                  )}
                </div>
                {subtitle && (
                  <p className="mt-0.5 truncate text-xs text-slate-500 sm:text-sm">
                    {subtitle}
                  </p>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">{headerAction}</div>
            </div>
          </header>
        )}

        {/* Global Toast */}
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="no-print fixed inset-x-4 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] z-40 mx-auto max-w-md lg:inset-x-auto lg:right-6 lg:bottom-6"
          >
            <div
              className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${
                toast.type === "error"
                  ? "border-red-200 bg-red-50 text-red-900"
                  : toast.type === "info"
                  ? "border-blue-200 bg-blue-50 text-blue-900"
                  : "border-emerald-200 bg-emerald-50 text-emerald-900"
              }`}
            >
              <span className="font-medium">{toast.message}</span>
              <button
                type="button"
                onClick={clearToast}
                aria-label="Tutup notifikasi"
                className="rounded p-0.5 opacity-70 hover:opacity-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        <main
          className={
            flushMain
              ? "w-full flex-1"
              : "mx-auto w-full max-w-6xl flex-1 px-4 py-5 sm:px-6"
          }
        >
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Navigasi seluler"
        className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/98 px-2 pt-1.5 backdrop-blur-sm lg:hidden"
        style={{
          paddingBottom: "max(0.5rem, env(safe-area-inset-bottom, 0px))",
        }}
      >
        <ul className="grid grid-cols-5 items-stretch gap-1">
          <li>
            <Link
              href="/"
              aria-current={pathname === "/" ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] transition-colors ${
                pathname === "/"
                  ? "bg-[#E9F1FF] font-bold text-[#1562D8]"
                  : "font-medium text-slate-500"
              }`}
            >
              <Home className="h-5 w-5" aria-hidden="true" />
              <span>Beranda</span>
            </Link>
          </li>
          <li>
            <Link
              href="/barang"
              aria-current={pathname.startsWith("/barang") ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] transition-colors ${
                pathname.startsWith("/barang")
                  ? "bg-[#E9F1FF] font-bold text-[#1562D8]"
                  : "font-medium text-slate-500"
              }`}
            >
              <Package className="h-5 w-5" aria-hidden="true" />
              <span>Barang</span>
            </Link>
          </li>
          <li>
            <button
              type="button"
              onClick={() => setTxSheetOpen(true)}
              className={`flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] transition-colors ${
                isTransaksiActive
                  ? "bg-[#E9F1FF] font-bold text-[#1562D8]"
                  : "font-medium text-slate-500"
              }`}
            >
              <ArrowLeftRight className="h-5 w-5" aria-hidden="true" />
              <span>Transaksi</span>
            </button>
          </li>
          <li>
            <Link
              href="/stok-opname"
              aria-current={pathname.startsWith("/stok-opname") ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] transition-colors ${
                pathname.startsWith("/stok-opname")
                  ? "bg-[#E9F1FF] font-bold text-[#1562D8]"
                  : "font-medium text-slate-500"
              }`}
            >
              <ClipboardCheck className="h-5 w-5" aria-hidden="true" />
              <span>Opname</span>
            </Link>
          </li>
          <li>
            <button
              type="button"
              onClick={() => setMoreSheetOpen(true)}
              className={`flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] transition-colors ${
                isLainnyaActive
                  ? "bg-[#E9F1FF] font-bold text-[#1562D8]"
                  : "font-medium text-slate-500"
              }`}
            >
              <LayoutGrid className="h-5 w-5" aria-hidden="true" />
              <span>Lainnya</span>
            </button>
          </li>
        </ul>
      </nav>

      {/* Mobile Transaksi Quick Action Sheet */}
      <dialog
        ref={txDialogRef}
        aria-labelledby={txHeadingId}
        onCancel={(e) => {
          e.preventDefault();
          setTxSheetOpen(false);
        }}
        onClick={(e) => {
          if (e.target === txDialogRef.current) setTxSheetOpen(false);
        }}
        className="mt-auto mb-0 w-full max-w-full rounded-t-2xl border-t border-slate-200 bg-white p-5 text-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h1 id={txHeadingId} className="text-base font-bold text-slate-900">
            Menu Transaksi
          </h1>
          <button
            type="button"
            onClick={() => setTxSheetOpen(false)}
            aria-label="Tutup menu transaksi"
            className="touch-target rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4 grid gap-2.5 pb-[env(safe-area-inset-bottom,0px)]">
          <Link
            href="/barang-masuk/tambah"
            onClick={() => setTxSheetOpen(false)}
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-blue-50"
          >
            <ArrowDownLeft className="h-5 w-5 text-emerald-600" aria-hidden="true" />
            <div>
              <p>Tambah Barang Masuk</p>
              <p className="text-xs font-normal text-slate-500">
                Catat pembelian supplier, stok awal, atau retur
              </p>
            </div>
          </Link>
          <Link
            href="/barang-keluar/tambah"
            onClick={() => setTxSheetOpen(false)}
            className="flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-900 hover:bg-blue-50"
          >
            <ArrowUpRight className="h-5 w-5 text-[#1562D8]" aria-hidden="true" />
            <div>
              <p>Tambah Barang Keluar</p>
              <p className="text-xs font-normal text-slate-500">
                Catat penjualan, pemakaian, barang rusak, atau retur
              </p>
            </div>
          </Link>
          <div className="grid grid-cols-2 gap-2.5">
            <Link
              href="/barang-masuk"
              onClick={() => setTxSheetOpen(false)}
              className="touch-target flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700"
            >
              Riwayat Masuk
            </Link>
            <Link
              href="/barang-keluar"
              onClick={() => setTxSheetOpen(false)}
              className="touch-target flex items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700"
            >
              Riwayat Keluar
            </Link>
          </div>
          <Link
            href="/riwayat-stok"
            onClick={() => setTxSheetOpen(false)}
            className="touch-target flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700"
          >
            <History className="h-4 w-4" aria-hidden="true" />
            <span>Lihat Buku Besar Mutasi (Riwayat Stok)</span>
          </Link>
        </div>
      </dialog>

      {/* Mobile Lainnya Sheet */}
      <dialog
        ref={moreDialogRef}
        aria-labelledby={moreHeadingId}
        onCancel={(e) => {
          e.preventDefault();
          setMoreSheetOpen(false);
        }}
        onClick={(e) => {
          if (e.target === moreDialogRef.current) setMoreSheetOpen(false);
        }}
        className="mt-auto mb-0 w-full max-w-full rounded-t-2xl border-t border-slate-200 bg-white p-5 text-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h1 id={moreHeadingId} className="text-base font-bold text-slate-900">
            Menu Lainnya
          </h1>
          <button
            type="button"
            onClick={() => setMoreSheetOpen(false)}
            aria-label="Tutup menu lainnya"
            className="touch-target rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <div className="mt-4 grid gap-2 pb-[env(safe-area-inset-bottom,0px)]">
          {[
            { href: "/kategori", label: "Kategori Barang", icon: FolderTree },
            { href: "/satuan", label: "Satuan", icon: Ruler },
            { href: "/riwayat-stok", label: "Riwayat Stok", icon: History },
            { href: "/backup", label: "Backup & Restore", icon: DatabaseBackup },
            { href: "/pengaturan", label: "Pengaturan", icon: Settings },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMoreSheetOpen(false)}
                className="touch-target flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm font-semibold text-slate-800"
              >
                <Icon className="h-4 w-4 text-[#1562D8]" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </dialog>
    </div>
  );
}
