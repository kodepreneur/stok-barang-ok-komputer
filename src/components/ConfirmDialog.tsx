"use client";

import React, { useEffect, useId, useRef } from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: "primary" | "danger";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Konfirmasi",
  cancelLabel = "Batal",
  variant = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onCancel();
      }}
      className="m-auto w-[min(92dvw,28rem)] rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl"
    >
      <h1 id={titleId} className="text-lg font-semibold text-slate-900">
        {title}
      </h1>
      <p id={descId} className="mt-2 text-sm leading-relaxed text-slate-600">
        {description}
      </p>
      <div className="mt-6 flex flex-wrap justify-end gap-2.5">
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={onCancel}
          className="touch-target rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className={`touch-target rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 ${
            variant === "danger"
              ? "bg-red-600 hover:bg-red-700"
              : "bg-[#2563EB] hover:bg-blue-700"
          }`}
        >
          {busy ? "Memproses..." : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
