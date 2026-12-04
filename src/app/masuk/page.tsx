"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  Store,
  User,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandMark";
import { useWorkspace } from "@/components/WorkspaceProvider";
import { authClient } from "@/lib/auth/client";

type AuthViewMode = "signin" | "signup" | "forgot" | "reset";

function MasukContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const resetToken = searchParams.get("token") || "";
  const {
    authenticated,
    hydrateSession,
    refreshSession,
    loading,
    storeInitialized,
    storeName: activeStoreName,
  } = useWorkspace();

  const [mode, setMode] = useState<AuthViewMode>(resetToken ? "reset" : "signin");
  const [name, setName] = useState("");
  const [storeName, setStoreName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [withSampleData, setWithSampleData] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    searchParams.get("error")
  );
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    router.prefetch("/");
  }, [router]);

  useEffect(() => {
    if (!loading && authenticated) {
      router.replace("/");
    }
  }, [loading, authenticated, router]);

  const switchMode = (nextMode: AuthViewMode) => {
    setMode(nextMode);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);

    try {
      if (mode === "reset") {
        if (!resetToken) {
          throw new Error("Token reset password tidak ditemukan.");
        }
        if (password.length < 8) {
          throw new Error("Password baru minimal 8 karakter.");
        }
        if (password !== confirmPassword) {
          throw new Error("Konfirmasi password baru tidak cocok.");
        }
        const { error } = await authClient.resetPassword({
          newPassword: password,
          token: resetToken,
        });
        if (error) {
          throw new Error(error.message || "Gagal memperbarui password.");
        }
        setPassword("");
        setConfirmPassword("");
        setMode("signin");
        setInfoMsg("Password berhasil diperbarui. Silakan masuk dengan password baru Anda.");
        return;
      }

      const cleanEmail = email.trim().toLowerCase();
      if (!cleanEmail) {
        throw new Error("Masukkan email akun Anda.");
      }

      if (mode === "forgot") {
        const authWithReset = authClient as unknown as {
          requestPasswordReset?: (opts: {
            email: string;
            redirectTo?: string;
          }) => Promise<{ error?: { message?: string } | null }>;
        };
        if (typeof authWithReset.requestPasswordReset === "function") {
          const { error } = await authWithReset.requestPasswordReset({
            email: cleanEmail,
            redirectTo: `${window.location.origin}/masuk`,
          });
          if (error) {
            throw new Error(error.message || "Gagal mengirim tautan reset password.");
          }
        }
        setInfoMsg(
          `Jika email ${cleanEmail} terdaftar di Neon Auth, tautan pengaturan ulang kata sandi telah dikirim.`
        );
        return;
      }

      if (!password) {
        throw new Error("Masukkan password Anda.");
      }

      if (mode === "signup") {
        const cleanName = name.trim() || cleanEmail.split("@")[0];
        if (password.length < 8) {
          throw new Error("Password minimal 8 karakter.");
        }
        const { error } = await authClient.signUp.email({
          email: cleanEmail,
          password,
          name: cleanName,
        });
        if (error) {
          throw new Error(error.message || "Pendaftaran akun gagal.");
        }

        const bootRes = await fetch("/api/auth/bootstrap", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            storeName: !storeInitialized ? storeName.trim() || undefined : undefined,
            withSampleData: !storeInitialized ? withSampleData : false,
          }),
        });
        if (!bootRes.ok) {
          const bootErr = (await bootRes.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(
            bootErr.error || "Gagal menghubungkan akun ke inventaris toko."
          );
        }
        const bootData = (await bootRes.json().catch(() => null)) as {
          user?: { id: string; google_sub: string; email: string; name: string; avatar: string };
          integration?: {
            id: string;
            user_id: string;
            provider: string;
            spreadsheet_id: string;
            spreadsheet_name: string;
            storage_mode: "neon_postgres" | "google_sheets" | "demo_d1";
            last_synced_at: string | null;
          };
        } | null;

        if (bootData?.user) {
          hydrateSession({
            user: bootData.user,
            integration: bootData.integration ?? null,
          });
        } else {
          await refreshSession();
        }
        router.replace("/?setup=success");
        return;
      } else {
        const { data: signInData, error } = await authClient.signIn.email({
          email: cleanEmail,
          password,
        });
        if (error) {
          throw new Error(
            error.message || "Email atau password tidak valid."
          );
        }

        const signedUser = (
          signInData as { user?: { id?: string; email?: string; name?: string | null; image?: string | null } } | null
        )?.user;

        if (signedUser?.id && signedUser?.email) {
          hydrateSession({
            user: {
              id: signedUser.id,
              google_sub: signedUser.id,
              email: signedUser.email,
              name: signedUser.name || signedUser.email,
              avatar: signedUser.image || "",
            },
          });
          // Sync integration metadata in the background while navigating to dashboard
          void refreshSession();
        } else {
          await refreshSession();
        }
        router.replace("/");
        return;
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Autentikasi gagal.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#EEF3FC] sm:flex sm:items-center sm:justify-center sm:p-6">
      <div className="relative flex min-h-dvh w-full flex-col overflow-hidden bg-white sm:min-h-0 sm:max-w-[460px] sm:rounded-[32px] sm:border sm:border-slate-200/80 sm:shadow-[0_24px_60px_-20px_rgba(15,76,214,0.22)]">
        {/* Royal Blue Hero Header with Hardware Visual */}
        <header className="relative overflow-hidden bg-linear-to-br from-[#0A46CC] via-[#135CE4] to-[#1D72F3] px-6 pt-8 pb-16 text-white">
          {/* Background Hardware Illustration blended on right */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/images/hero-hardware.jpg"
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 right-0 h-full w-[72%] object-cover object-right opacity-90 mix-blend-lighten select-none"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-linear-to-r from-[#0A46CC] via-[#0E51D9]/85 to-transparent"
          />

          <div className="relative z-10 max-w-[78%]">
            <BrandLogo className="h-12 w-auto object-contain sm:h-14" />
            <h1 className="sr-only">OK Computer — Toko Komputer, Laptop &amp; Aksesoris</h1>
            <p className="mt-3 text-[13px] leading-snug font-medium text-blue-100">
              Sistem manajemen stok toko komputer
            </p>
          </div>

          {/* Smooth White Organic Wave Divider */}
          <svg
            viewBox="0 0 460 56"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none absolute right-0 -bottom-px left-0 h-11 w-full text-white"
          >
            <path
              d="M0 30C95 2 205 2 315 24C375 36 420 34 460 22V56H0V30Z"
              fill="currentColor"
            />
          </svg>
        </header>

        {/* Form Area */}
        <main className="relative z-10 flex flex-1 flex-col justify-between px-6 pt-2 pb-8">
          <div>
            {mode === "forgot" || mode === "reset" ? (
              <div className="mb-5">
                <button
                  type="button"
                  onClick={() => switchMode("signin")}
                  className="mb-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[#1562D8] hover:underline"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Kembali ke halaman masuk</span>
                </button>
                <h2 className="text-[22px] font-extrabold tracking-tight text-slate-900">
                  {mode === "reset" ? "Buat Password Baru" : "Reset Password"}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">
                  {mode === "reset"
                    ? "Masukkan password baru Anda (minimal 8 karakter)."
                    : "Masukkan email akun Neon Auth Anda untuk menerima tautan reset password."}
                </p>
              </div>
            ) : (
              <div className="mb-5">
                <h2 className="text-[23px] font-extrabold tracking-tight text-slate-900">
                  {mode === "signin"
                    ? "Masuk ke Akun Anda"
                    : "Daftar Akun Baru"}
                </h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-500">
                  {mode === "signin"
                    ? `Masuk untuk mengelola inventaris ${activeStoreName}.`
                    : storeInitialized
                      ? `Buat akun staf/admin untuk mengelola inventaris ${activeStoreName}.`
                      : "Inisialisasi awal inventaris toko komputer tunggal di Postgres."}
                </p>
              </div>
            )}

            {errorMsg && (
              <div
                role="alert"
                className="mb-4 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800"
              >
                {errorMsg}
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800"
              >
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "signup" && (
                <>
                  <div>
                    <label
                      htmlFor="auth-name"
                      className="block text-[13px] font-bold text-slate-800"
                    >
                      {storeInitialized ? "Nama Lengkap" : "Nama Pemilik / Admin"}
                    </label>
                    <div className="relative mt-1.5">
                      <User
                        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                      <input
                        id="auth-name"
                        name="name"
                        type="text"
                        required
                        autoComplete="name"
                        enterKeyHint="next"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder={
                          storeInitialized
                            ? "Masukkan nama lengkap"
                            : "Masukkan nama pemilik atau admin"
                        }
                        className="touch-target h-12 w-full rounded-xl border border-slate-200 bg-white pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1562D8] focus:outline-none"
                      />
                    </div>
                  </div>

                  {!storeInitialized ? (
                    <div>
                      <label
                        htmlFor="auth-store"
                        className="block text-[13px] font-bold text-slate-800"
                      >
                        Nama Toko Komputer (Opsional)
                      </label>
                      <div className="relative mt-1.5">
                        <Store
                          className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                          aria-hidden="true"
                        />
                        <input
                          id="auth-store"
                          name="organization"
                          type="text"
                          enterKeyHint="next"
                          value={storeName}
                          onChange={(e) => setStoreName(e.target.value)}
                          placeholder="Contoh: OK Computer"
                          className="touch-target h-12 w-full rounded-xl border border-slate-200 bg-white pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1562D8] focus:outline-none"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-xs text-slate-700">
                      <span className="font-semibold text-[#1562D8]">
                        Mode Toko Tunggal (1 Cabang):
                      </span>{" "}
                      Akun baru otomatis terhubung ke inventaris{" "}
                      <span className="font-semibold">{activeStoreName}</span>.
                    </div>
                  )}
                </>
              )}

              {mode !== "reset" && (
                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-[13px] font-bold text-slate-800"
                  >
                    Email / Username
                  </label>
                  <div className="relative mt-1.5">
                    {mode === "signin" ? (
                      <User
                        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                    ) : (
                      <Mail
                        className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                        aria-hidden="true"
                      />
                    )}
                    <input
                      id="auth-email"
                      name="email"
                      type="email"
                      required
                      spellCheck={false}
                      autoComplete="username"
                      enterKeyHint={mode === "forgot" ? "done" : "next"}
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Masukkan email akun"
                      className="touch-target h-12 w-full rounded-xl border border-slate-200 bg-white pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1562D8] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {mode !== "forgot" && (
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="auth-password"
                      className="block text-[13px] font-bold text-slate-800"
                    >
                      {mode === "reset" ? "Password Baru" : "Password"}
                    </label>
                    {mode === "signin" && (
                      <button
                        type="button"
                        onClick={() => switchMode("forgot")}
                        className="text-xs font-semibold text-[#1562D8] hover:underline"
                      >
                        Lupa password?
                      </button>
                    )}
                  </div>
                  <div className="relative mt-1.5">
                    <Lock
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={mode === "signup" || mode === "reset" ? 8 : 1}
                      autoComplete={
                        mode === "signup" || mode === "reset"
                          ? "new-password"
                          : "current-password"
                      }
                      enterKeyHint={mode === "reset" ? "next" : "done"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={
                        mode === "signup" || mode === "reset"
                          ? "Minimal 8 karakter"
                          : "Masukkan password"
                      }
                      className="touch-target h-12 w-full rounded-xl border border-slate-200 bg-white pr-11 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1562D8] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={
                        showPassword
                          ? "Sembunyikan password"
                          : "Tampilkan password"
                      }
                      aria-pressed={showPassword}
                      className="absolute top-1/2 right-2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              {mode === "reset" && (
                <div>
                  <label
                    htmlFor="auth-confirm-password"
                    className="block text-[13px] font-bold text-slate-800"
                  >
                    Konfirmasi Password Baru
                  </label>
                  <div className="relative mt-1.5">
                    <Lock
                      className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                      aria-hidden="true"
                    />
                    <input
                      id="auth-confirm-password"
                      name="confirmPassword"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      autoComplete="new-password"
                      enterKeyHint="done"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Ulangi password baru"
                      className="touch-target h-12 w-full rounded-xl border border-slate-200 bg-white pr-3.5 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1562D8] focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {mode === "signup" && !storeInitialized && (
                <label className="flex items-start gap-2.5 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    checked={withSampleData}
                    onChange={(e) => setWithSampleData(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#1562D8]"
                  />
                  <span>
                    Isi inventaris awal dengan data contoh toko komputer (laptop, SSD, RAM, VGA, monitor, mouse)
                  </span>
                </label>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="touch-target mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-linear-to-r from-[#1255CC] to-[#1A6CE8] px-4 text-sm font-bold text-white shadow-sm hover:from-[#0F49B3] hover:to-[#155DC9] disabled:opacity-60"
              >
                {mode === "signup" ? (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <LogIn className="h-4 w-4" aria-hidden="true" />
                )}
                <span>
                  {submitting
                    ? "Memproses..."
                    : mode === "reset"
                      ? "Simpan Password Baru"
                      : mode === "forgot"
                        ? "Kirim Tautan Reset"
                        : mode === "signup"
                          ? "Daftar & Masuk"
                          : "Masuk"}
                </span>
              </button>
            </form>
          </div>

          {/* Bottom Switch Mode */}
          <div className="mt-7">
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <div className="h-px flex-1 bg-slate-200" />
              {mode === "signin" ? (
                <p>
                  Belum punya akun?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("signup")}
                    className="font-bold text-[#1562D8] hover:underline"
                  >
                    Daftar Akun
                  </button>
                </p>
              ) : (
                <p>
                  Sudah punya akun?{" "}
                  <button
                    type="button"
                    onClick={() => switchMode("signin")}
                    className="font-bold text-[#1562D8] hover:underline"
                  >
                    Masuk Sekarang
                  </button>
                </p>
              )}
              <div className="h-px flex-1 bg-slate-200" />
            </div>
          </div>
        </main>

        {/* Subtle Bottom Wave Accent */}
        <svg
          viewBox="0 0 460 36"
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none h-7 w-full text-[#EEF4FF]"
        >
          <path
            d="M0 10C120 34 310 34 460 8V36H0V10Z"
            fill="currentColor"
          />
        </svg>
      </div>
    </div>
  );
}

export default function MasukPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-dvh items-center justify-center bg-[#EEF3FC] text-sm text-slate-600">
          Memuat halaman masuk...
        </div>
      }
    >
      <MasukContent />
    </Suspense>
  );
}
