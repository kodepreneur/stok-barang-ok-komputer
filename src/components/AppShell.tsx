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
  ChevronUp,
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
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);
  const txDialogRef = useRef<HTMLDialogElement>(null);
  const moreDialogRef = useRef<HTMLDialogElement>(null);
  const userMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const userMenuGroupRef = useRef<HTMLDivElement>(null);
  const enterOnOpenRef = useRef(false);
  const keyboardOpenTargetRef = useRef<"first" | "last">("first");
  const pointerOpenedRef = useRef(false);
  const txHeadingId = useId();
  const moreHeadingId = useId();
  const userMenuTriggerId = useId();
  const userMenuId = useId();
  const userMenuAnchor = `--user-menu-${userMenuId.replace(/[^a-zA-Z0-9_-]/g, "")}`;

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

  const getUserMenuItems = () => {
    const group = userMenuGroupRef.current;
    if (!group) return [] as HTMLElement[];
    return Array.from(
      group.querySelectorAll<HTMLElement>("a[href], button:not(:disabled)")
    );
  };

  const positionUserMenuFallback = (force = false) => {
    const trigger = userMenuTriggerRef.current;
    const menu = userMenuRef.current;
    if (!trigger || !menu) return;
    const supportsAnchorPos =
      typeof CSS !== "undefined" &&
      CSS.supports("position-area: block-start") &&
      CSS.supports("anchor-name: --a");
    if (!force && supportsAnchorPos) {
      return;
    }
    const triggerRect = trigger.getBoundingClientRect();
    const menuRect = menu.getBoundingClientRect();
    const gap = 8;
    const viewportPad = 8;
    const fitsAbove = triggerRect.top - menuRect.height - gap >= viewportPad;
    const preferredTop = fitsAbove
      ? triggerRect.top - menuRect.height - gap
      : triggerRect.bottom + gap;
    const maxTop = Math.max(
      viewportPad,
      window.innerHeight - menuRect.height - viewportPad
    );
    const clampedTop = Math.min(Math.max(viewportPad, preferredTop), maxTop);
    const maxLeft = Math.max(
      viewportPad,
      window.innerWidth - menuRect.width - viewportPad
    );
    const clampedLeft = Math.min(Math.max(viewportPad, triggerRect.left), maxLeft);

    menu.style.position = "fixed";
    menu.style.inset = "auto";
    menu.style.margin = "0";
    menu.style.left = `${clampedLeft}px`;
    menu.style.top = `${clampedTop}px`;
    menu.style.minWidth = `${triggerRect.width}px`;
  };

  const closeUserMenu = (restoreFocus: boolean) => {
    const menu = userMenuRef.current;
    if (menu && typeof menu.hidePopover === "function") {
      if (menu.matches(":popover-open")) {
        menu.hidePopover();
      }
    } else {
      setUserMenuOpen(false);
    }
    if (restoreFocus) {
      userMenuTriggerRef.current?.focus({ preventScroll: true });
    }
  };

  // Focusgroup fallback: assign ARIA menu roles in browsers without native focusgroup
  useEffect(() => {
    const group = userMenuGroupRef.current;
    if (!group || "focusGroup" in HTMLElement.prototype) return;
    group.setAttribute("role", "menu");
    group.querySelectorAll("a[href], button").forEach((item) => {
      if (!item.hasAttribute("role")) {
        item.setAttribute("role", "menuitem");
      }
    });
  }, [loading, authenticated]);

  // Native popover toggle lifecycle: explicit anchor binding, fallback positioning, and keyboard entry
  useEffect(() => {
    const menu = userMenuRef.current;
    const trigger = userMenuTriggerRef.current;
    if (!menu || !trigger) return;

    trigger.style.setProperty("anchor-name", userMenuAnchor);
    menu.style.setProperty("position-anchor", userMenuAnchor);

    const handleToggle = (event: Event) => {
      const toggleEvent = event as ToggleEvent;
      const isOpen = toggleEvent.newState === "open";
      setUserMenuOpen(isOpen);

      if (isOpen) {
        positionUserMenuFallback();
        requestAnimationFrame(() => {
          const triggerRect = trigger.getBoundingClientRect();
          const menuRect = menu.getBoundingClientRect();
          if (
            triggerRect.top > 100 &&
            menuRect.top <= 8 &&
            menuRect.left <= 8
          ) {
            positionUserMenuFallback(true);
          }
        });
        if (enterOnOpenRef.current) {
          enterOnOpenRef.current = false;
          const items = getUserMenuItems();
          const target =
            keyboardOpenTargetRef.current === "last"
              ? items[items.length - 1]
              : items[0];
          target?.focus({ preventScroll: true });
        } else if (pointerOpenedRef.current) {
          pointerOpenedRef.current = false;
          userMenuTriggerRef.current?.focus({ preventScroll: true });
        }
      } else {
        enterOnOpenRef.current = false;
        pointerOpenedRef.current = false;
      }
    };

    menu.addEventListener("toggle", handleToggle);
    return () => menu.removeEventListener("toggle", handleToggle);
  }, [loading, authenticated, userMenuAnchor]);

  // Close menu when focus moves outside trigger & popover, or on outside click in non-popover fallback
  useEffect(() => {
    if (!userMenuOpen) return;

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        userMenuRef.current?.contains(target) ||
        userMenuTriggerRef.current?.contains(target)
      ) {
        return;
      }
      closeUserMenu(false);
    };

    const handlePointerDown = (event: PointerEvent) => {
      if (typeof userMenuRef.current?.showPopover === "function") return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (
        userMenuRef.current?.contains(target) ||
        userMenuTriggerRef.current?.contains(target)
      ) {
        return;
      }
      setUserMenuOpen(false);
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [userMenuOpen]);

  const handleUserMenuTriggerClick = () => {
    const supportsInvoker =
      typeof HTMLButtonElement !== "undefined" &&
      "commandForElement" in HTMLButtonElement.prototype;
    if (supportsInvoker) return;

    const menu = userMenuRef.current;
    const trigger = userMenuTriggerRef.current;
    if (!menu) return;

    if (typeof menu.togglePopover === "function") {
      try {
        (
          menu as HTMLDivElement & {
            togglePopover: (options?: { source?: HTMLElement }) => boolean;
          }
        ).togglePopover({ source: trigger ?? undefined });
      } catch {
        menu.togglePopover();
      }
      return;
    }

    setUserMenuOpen((prev) => {
      const next = !prev;
      if (next) {
        requestAnimationFrame(() => {
          positionUserMenuFallback();
          if (enterOnOpenRef.current) {
            enterOnOpenRef.current = false;
            const items = getUserMenuItems();
            const target =
              keyboardOpenTargetRef.current === "last"
                ? items[items.length - 1]
                : items[0];
            target?.focus({ preventScroll: true });
          }
        });
      }
      return next;
    });
  };

  const handleUserMenuTriggerKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>
  ) => {
    if (event.key === "Enter" || event.key === " ") {
      enterOnOpenRef.current = true;
      keyboardOpenTargetRef.current = "first";
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      keyboardOpenTargetRef.current =
        event.key === "ArrowUp" ? "last" : "first";

      const menu = userMenuRef.current;
      const isAlreadyOpen =
        menu && typeof menu.showPopover === "function"
          ? menu.matches(":popover-open")
          : userMenuOpen;

      if (isAlreadyOpen) {
        const items = getUserMenuItems();
        const target =
          keyboardOpenTargetRef.current === "last"
            ? items[items.length - 1]
            : items[0];
        target?.focus({ preventScroll: true });
        return;
      }

      enterOnOpenRef.current = true;
      userMenuTriggerRef.current?.click();
    }
  };

  const handleUserMenuKeyDown = (
    event: React.KeyboardEvent<HTMLDivElement>
  ) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeUserMenu(true);
      return;
    }

    if (event.key === "Tab") {
      closeUserMenu(false);
      return;
    }

    const items = getUserMenuItems();
    if (items.length === 0) return;

    if (event.key === "Home") {
      event.preventDefault();
      items[0]?.focus({ preventScroll: true });
      return;
    }

    if (event.key === "End") {
      event.preventDefault();
      items[items.length - 1]?.focus({ preventScroll: true });
      return;
    }

    const supportsFocusGroup =
      typeof HTMLElement !== "undefined" &&
      "focusGroup" in HTMLElement.prototype;
    if (
      !supportsFocusGroup &&
      (event.key === "ArrowDown" || event.key === "ArrowUp")
    ) {
      event.preventDefault();
      const active = document.activeElement as HTMLElement | null;
      const currentIdx = active ? items.indexOf(active) : -1;
      const delta = event.key === "ArrowUp" ? -1 : 1;
      const nextIdx =
        currentIdx < 0
          ? event.key === "ArrowUp"
            ? items.length - 1
            : 0
          : (currentIdx + delta + items.length) % items.length;
      items[nextIdx]?.focus({ preventScroll: true });
    }
  };

  const userInitial =
    (user?.name || user?.email || "U").trim().slice(0, 1).toUpperCase() || "U";
  const showUserAvatarImg = Boolean(
    user?.avatar && failedAvatarUrl !== user.avatar
  );

  const matchesRoutePrefix = (path: string, prefix: string) =>
    path === prefix || path.startsWith(`${prefix}/`);

  const isNavActive = (item: NavItem) => {
    if (item.href === "/") return pathname === "/";
    return (
      pathname === item.href ||
        (item.matchPrefix?.some((p) => matchesRoutePrefix(pathname, p)) ?? false)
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

  const isBarangActive = matchesRoutePrefix(pathname, "/barang");
  const isOpnameActive = matchesRoutePrefix(pathname, "/stok-opname");

  const isTransaksiActive =
  matchesRoutePrefix(pathname, "/barang-masuk") ||
    matchesRoutePrefix(pathname, "/barang-keluar") ||
    matchesRoutePrefix(pathname, "/riwayat-stok");

  const isLainnyaActive =
  matchesRoutePrefix(pathname, "/kategori") ||
    matchesRoutePrefix(pathname, "/satuan") ||
    matchesRoutePrefix(pathname, "/backup") ||
    matchesRoutePrefix(pathname, "/pengaturan");

  return (
    <div className="min-h-dvh bg-[#F4F7FC] lg:grid lg:grid-cols-[260px_1fr]">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden border-r border-slate-200 bg-white lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col">
        <div className="shrink-0 border-b border-slate-100 px-4 py-3.5">
          <Link href="/" className="block rounded-xl focus-visible:outline-none">
            <BrandLogo className="h-11 w-auto max-w-full object-contain" />
          </Link>
        </div>

        <nav aria-label="Navigasi utama" className="min-h-0 flex-1 overflow-y-auto px-3 py-4">
          <ul className="space-y-1">
            {DESKTOP_NAV.map((item) => {
              const Icon = item.icon;
              const active = isNavActive(item);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${active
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

        <div className="sticky bottom-0 z-10 shrink-0 border-t border-slate-100 bg-white p-4">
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

          <div className="relative">
            <button
              ref={userMenuTriggerRef}
              id={userMenuTriggerId}
              type="button"
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              onPointerDown={() => {
                enterOnOpenRef.current = false;
                pointerOpenedRef.current = true;
              }}
              onKeyDown={handleUserMenuTriggerKeyDown}
              onClick={handleUserMenuTriggerClick}
              {...({
                commandfor: userMenuId,
                command: "toggle-popover",
              } as Record<string, string>)}
              className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${userMenuOpen
                  ? "border-[#1562D8]/40 bg-[#EEF4FF]/60"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                }`}
            >
              {showUserAvatarImg && user?.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={user.avatar}
                  alt=""
                  onError={() => setFailedAvatarUrl(user.avatar)}
                  className="h-9 w-9 shrink-0 rounded-full border border-slate-200 object-cover"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#EEF4FF] text-xs font-bold text-[#1562D8] ring-1 ring-blue-100"
                >
                  {userInitial}
                </span>
              )}

              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900">
                  {user?.name || "Pengguna"}
                </p>
                <p className="truncate text-[11px] text-slate-500">
                  {user?.email}
                </p>
              </div>

              <ChevronUp
                className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-150 ${userMenuOpen ? "rotate-180 text-[#1562D8]" : ""
                  }`}
                aria-hidden="true"
              />
            </button>

            <div
              ref={userMenuRef}
              id={userMenuId}
              popover="auto"
              data-open={userMenuOpen ? "true" : undefined}
              className="user-menu-popover rounded-xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)]"
            >
              <div
                ref={userMenuGroupRef}
                aria-labelledby={userMenuTriggerId}
                onKeyDown={handleUserMenuKeyDown}
                {...({ focusgroup: "menu nomemory" } as Record<string, string>)}
                className="flex flex-col gap-0.5"
              >
                <Link
                  href="/pengaturan"
                  onClick={() => closeUserMenu(false)}
                  onPointerMove={(e) =>
                    e.currentTarget.focus({ preventScroll: true })
                  }
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 focus:bg-slate-100 focus:text-slate-900 focus-visible:-outline-offset-2"
                >
                  <Settings
                    className="h-4 w-4 shrink-0 text-slate-500"
                    aria-hidden="true"
                  />
                  <span>Pengaturan</span>
                </Link>
                <hr className="my-1 border-slate-100" />
                <button
                  type="button"
                  onClick={() => {
                    closeUserMenu(false);
                    void logout();
                  }}
                  onPointerMove={(e) =>
                    e.currentTarget.focus({ preventScroll: true })
                  }
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-red-600 transition-colors hover:bg-red-50 hover:text-red-700 focus:bg-red-50 focus:text-red-700 focus-visible:-outline-offset-2"
                >
                  <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Keluar</span>
                </button>
              </div>
            </div>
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
              className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm shadow-lg ${toast.type === "error"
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
              className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] transition-colors ${pathname === "/"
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
              aria-current={isBarangActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] transition-colors ${isBarangActive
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
              className={`flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] transition-colors ${isTransaksiActive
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
              aria-current={isOpnameActive ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] transition-colors ${isOpnameActive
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
              className={`flex h-full w-full flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] transition-colors ${isLainnyaActive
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
