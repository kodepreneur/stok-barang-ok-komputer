"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Camera, X } from "lucide-react";

interface BarcodeScannerModalProps {
  open: boolean;
  onDetected: (code: string) => void;
  onClose: () => void;
  title?: string;
}

export function BarcodeScannerModal({
  open,
  onDetected,
  onClose,
  title = "Pindai Barcode / Nomor Seri",
}: BarcodeScannerModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const titleId = useId();
  const [manualCode, setManualCode] = useState("");
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [detectorSupported, setDetectorSupported] = useState(true);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let cancelled = false;

    const startCamera = async () => {
      setCameraError(null);
      const hasDetector = typeof window !== "undefined" && "BarcodeDetector" in window;
      setDetectorSupported(hasDetector);

      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Kamera tidak tersedia pada browser ini. Masukkan kode secara manual.");
        return;
      }

      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment" },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }

        if (hasDetector) {
          const DetectorCtor = (
            window as unknown as {
              BarcodeDetector: new (opts?: { formats?: string[] }) => {
                detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
              };
            }
          ).BarcodeDetector;
          const detector = new DetectorCtor({
            formats: [
              "ean_13",
              "ean_8",
              "upc_a",
              "upc_e",
              "code_128",
              "code_39",
              "qr_code",
            ],
          });

          const scanLoop = async () => {
            if (cancelled || !videoRef.current) return;
            try {
              if (videoRef.current.readyState >= 2) {
                const codes = await detector.detect(videoRef.current);
                if (codes.length > 0 && codes[0].rawValue) {
                  onDetected(codes[0].rawValue);
                  onClose();
                  return;
                }
              }
            } catch {
              // Ignore single frame errors
            }
            rafId = requestAnimationFrame(scanLoop);
          };
          rafId = requestAnimationFrame(scanLoop);
        }
      } catch {
        setCameraError(
          "Akses kamera ditolak atau tidak tersedia. Gunakan kolom input manual di bawah."
        );
      }
    };

    void startCamera();

    return () => {
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open, onClose, onDetected]);

  const handleManualSubmit = () => {
    const trimmed = manualCode.trim();
    if (!trimmed) return;
    onDetected(trimmed);
    setManualCode("");
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(94dvw,28rem)] rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl"
    >
      <div className="flex items-center justify-between gap-3">
        <h1 id={titleId} className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <Camera className="h-5 w-5 text-[#2563EB]" aria-hidden="true" />
          <span>{title}</span>
        </h1>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup pemindai"
          className="touch-target inline-flex items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="mt-4 overflow-hidden rounded-xl border border-slate-200 bg-slate-950">
        {cameraError ? (
          <div className="flex h-44 items-center justify-center p-4 text-center text-xs text-slate-300">
            {cameraError}
          </div>
        ) : (
          <div className="relative h-48 w-full">
            <video
              ref={videoRef}
              playsInline
              muted
              className="h-full w-full object-cover"
            />
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-blue-500/80" />
          </div>
        )}
      </div>

      {!detectorSupported && !cameraError && (
        <p className="mt-2 text-xs text-amber-700">
          Deteksi otomatis BarcodeDetector belum didukung browser ini. Ketik atau tempel kode pada kolom di bawah.
        </p>
      )}

      <div className="mt-4 flex gap-2">
        <label htmlFor="manual-barcode-input" className="sr-only">
          Kode barcode atau nomor seri manual
        </label>
        <input
          id="manual-barcode-input"
          type="text"
          value={manualCode}
          onChange={(e) => setManualCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleManualSubmit();
            }
          }}
          placeholder="Ketik atau pindai kode di sini..."
          autoFocus
          className="touch-target min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400"
        />
        <button
          type="button"
          onClick={handleManualSubmit}
          className="touch-target rounded-xl bg-[#2563EB] px-4 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Gunakan
        </button>
      </div>
    </dialog>
  );
}
