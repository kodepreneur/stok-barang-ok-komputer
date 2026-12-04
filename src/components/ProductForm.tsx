"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, ImagePlus, Trash2 } from "lucide-react";
import { BarcodeScannerModal } from "@/components/BarcodeScannerModal";
import { ProductImage } from "@/components/ProductImage";
import { useWorkspace } from "@/components/WorkspaceProvider";
import {
  CategoryRecord,
  PRODUCT_CONDITIONS,
  ProductCondition,
  ProductRecord,
  ProductSpecifications,
  UnitRecord,
  normalizeProductCondition,
} from "@/lib/types/inventory";

interface ProductFormProps {
  mode: "create" | "edit";
  initial?: ProductRecord;
  categories: CategoryRecord[];
  units: UnitRecord[];
  defaultMinStock?: number;
  defaultUnitId?: string;
  defaultTrackSerial?: boolean;
}

function parseSpecFields(raw: string | undefined): ProductSpecifications {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as ProductSpecifications;
    if (parsed && typeof parsed === "object") return parsed;
  } catch {
    return { other: raw };
  }
  return {};
}

export function ProductForm({
  mode,
  initial,
  categories,
  units,
  defaultMinStock = 3,
  defaultUnitId = "",
  defaultTrackSerial = false,
}: ProductFormProps) {
  const router = useRouter();
  const { setSyncing, setSynced, setSyncFailed, showToast } = useWorkspace();

  const initSpecs = parseSpecFields(initial?.specifications);

  const [sku, setSku] = useState(initial?.sku ?? "");
  const [barcode, setBarcode] = useState(initial?.barcode ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [categoryId, setCategoryId] = useState(
    initial?.category_id ?? categories[0]?.id ?? ""
  );
  const [unitId, setUnitId] = useState(
    initial?.unit_id ?? defaultUnitId ?? units[0]?.id ?? ""
  );
  const [brand, setBrand] = useState(initial?.brand ?? "");
  const [model, setModel] = useState(initial?.model ?? "");
  const [condition, setCondition] = useState<ProductCondition>(
    normalizeProductCondition(initial?.condition)
  );
  const [minimumStock, setMinimumStock] = useState(
    String(initial?.minimum_stock ?? defaultMinStock)
  );
  const [storageLocation, setStorageLocation] = useState(
    initial?.storage_location ?? ""
  );
  const [warrantyPeriod, setWarrantyPeriod] = useState(
    initial?.warranty_period ?? ""
  );
  const [trackSerial, setTrackSerial] = useState(
    initial?.track_serial_number ?? defaultTrackSerial
  );
  const [status, setStatus] = useState<"Active" | "Inactive">(
    initial?.status ?? "Active"
  );
  const [imageUrl, setImageUrl] = useState(initial?.image_url ?? "");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [description, setDescription] = useState(initial?.description ?? "");

  // Computer hardware specifications (optional)
  const [processor, setProcessor] = useState(initSpecs.processor ?? "");
  const [ram, setRam] = useState(initSpecs.ram ?? "");
  const [storage, setStorage] = useState(initSpecs.storage ?? "");
  const [gpu, setGpu] = useState(initSpecs.gpu ?? "");
  const [screen, setScreen] = useState(initSpecs.screen ?? "");
  const [connectivity, setConnectivity] = useState(initSpecs.connectivity ?? "");
  const [otherSpec, setOtherSpec] = useState(initSpecs.other ?? "");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setUploadingImage(true);
    setSyncing();
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (initial?.id) formData.append("entityId", initial.id);

      const res = await fetch("/api/storage/upload", {
        method: "POST",
        body: formData,
      });
      const json = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !json.url) {
        throw new Error(json.error || "Gagal mengunggah foto produk.");
      }
      setImageUrl(json.url);
      setSynced();
      showToast("success", "Foto produk berhasil diunggah ke Neon Object Storage.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal mengunggah foto.";
      setErrorMsg(msg);
      setSyncFailed(msg);
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const minStockNum = Number.parseInt(minimumStock || "0", 10);
    if (Number.isNaN(minStockNum) || minStockNum < 0) {
      setErrorMsg("Stok minimum harus berupa angka 0 atau lebih.");
      return;
    }

    const specsObj: ProductSpecifications = {};
    if (processor.trim()) specsObj.processor = processor.trim();
    if (ram.trim()) specsObj.ram = ram.trim();
    if (storage.trim()) specsObj.storage = storage.trim();
    if (gpu.trim()) specsObj.gpu = gpu.trim();
    if (screen.trim()) specsObj.screen = screen.trim();
    if (connectivity.trim()) specsObj.connectivity = connectivity.trim();
    if (otherSpec.trim()) specsObj.other = otherSpec.trim();

    setSubmitting(true);
    setSyncing();
    try {
      const endpoint =
        mode === "edit" && initial
          ? `/api/products/${initial.id}`
          : "/api/products";
      const method = mode === "edit" ? "PATCH" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: sku.trim(),
          barcode: barcode.trim(),
          name: name.trim(),
          category_id: categoryId,
          unit_id: unitId,
          brand: brand.trim(),
          model: model.trim(),
          condition,
          specifications:
            Object.keys(specsObj).length > 0 ? JSON.stringify(specsObj) : "",
          minimum_stock: minStockNum,
          storage_location: storageLocation.trim(),
          warranty_period: warrantyPeriod.trim(),
          track_serial_number: trackSerial,
          status,
          image_url: imageUrl.trim(),
          description: description.trim(),
        }),
      });

      const json = (await res.json()) as {
        product?: ProductRecord;
        syncedAt?: string;
        error?: string;
      };
      if (!res.ok) throw new Error(json.error || "Gagal menyimpan barang.");

      setSynced(json.syncedAt);
      showToast(
        "success",
        mode === "edit"
          ? "Perubahan data barang berhasil disimpan."
          : "Barang baru berhasil ditambahkan."
      );
      router.push(json.product ? `/barang/${json.product.id}` : "/barang");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gagal menyimpan data.";
      setErrorMsg(msg);
      setSyncFailed(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-6">
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {errorMsg}
        </div>
      )}

      {/* Primary Info */}
      <fieldset className="rounded-2xl border border-slate-200 bg-white p-5">
        <legend className="px-1 text-sm font-bold text-slate-900">
          Informasi Utama Barang
        </legend>

        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-700">
              Nama Barang <span className="text-red-600">*</span>
            </label>
            <input
              id="prod-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: ASUS TUF Gaming A15 FA506NF"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="prod-sku" className="block text-xs font-semibold text-slate-700">
              SKU / Kode Barang <span className="text-red-600">*</span>
            </label>
            <input
              id="prod-sku"
              type="text"
              required
              autoCorrect="off"
              autoCapitalize="characters"
              spellCheck={false}
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="Contoh: LPT-ASUS-A15"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="prod-barcode" className="block text-xs font-semibold text-slate-700">
              Barcode (EAN/UPC)
            </label>
            <div className="mt-1 flex gap-2">
              <input
                id="prod-barcode"
                type="text"
                inputMode="numeric"
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                placeholder="Pindai atau ketik barcode"
                className="touch-target min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 font-mono text-sm text-slate-900"
              />
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                aria-label="Pindai barcode"
                className="touch-target rounded-xl border border-slate-300 bg-slate-50 px-3 text-slate-700 hover:bg-slate-100"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div>
            <label htmlFor="prod-cat" className="block text-xs font-semibold text-slate-700">
              Kategori <span className="text-red-600">*</span>
            </label>
            <select
              id="prod-cat"
              required
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              {categories
                .filter((c) => c.status === "Active" || c.id === categoryId)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label htmlFor="prod-unit" className="block text-xs font-semibold text-slate-700">
              Satuan <span className="text-red-600">*</span>
            </label>
            <select
              id="prod-unit"
              required
              value={unitId}
              onChange={(e) => setUnitId(e.target.value)}
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            >
              {units
                .filter((u) => u.status === "Active" || u.id === unitId)
                .map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.symbol})
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label htmlFor="prod-brand" className="block text-xs font-semibold text-slate-700">
              Merek
            </label>
            <input
              id="prod-brand"
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="Contoh: ASUS, Lenovo, Intel, Kingston"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="prod-model" className="block text-xs font-semibold text-slate-700">
              Model / Part Number
            </label>
            <input
              id="prod-model"
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="Contoh: SNV2S/1000G"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>

          <div className="grid gap-4 sm:col-span-2 sm:grid-cols-3">
            <div>
              <label htmlFor="prod-condition" className="block text-xs font-semibold text-slate-700">
                Kondisi Barang <span className="text-red-600">*</span>
              </label>
              <select
                id="prod-condition"
                value={condition}
                onChange={(e) => setCondition(e.target.value as ProductCondition)}
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              >
                {PRODUCT_CONDITIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prod-min-stock" className="block text-xs font-semibold text-slate-700">
                Stok Minimum <span className="text-red-600">*</span>
              </label>
              <input
                id="prod-min-stock"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                required
                value={minimumStock}
                onChange={(e) => setMinimumStock(e.target.value.replace(/[^0-9]/g, ""))}
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900 tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="prod-status" className="block text-xs font-semibold text-slate-700">
                Status Barang
              </label>
              <select
                id="prod-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as "Active" | "Inactive")}
                className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
              >
                <option value="Active">Aktif</option>
                <option value="Inactive">Nonaktif</option>
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="prod-loc" className="block text-xs font-semibold text-slate-700">
              Lokasi Penyimpanan
            </label>
            <input
              id="prod-loc"
              type="text"
              value={storageLocation}
              onChange={(e) => setStorageLocation(e.target.value)}
              placeholder="Contoh: Rak A1, Lemari Kaca 2"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>

          <div>
            <label htmlFor="prod-warranty" className="block text-xs font-semibold text-slate-700">
              Informasi Garansi
            </label>
            <input
              id="prod-warranty"
              type="text"
              value={warrantyPeriod}
              onChange={(e) => setWarrantyPeriod(e.target.value)}
              placeholder="Contoh: 2 Tahun Garansi Resmi / 1 Bulan Toko"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-700">
              Foto Produk (Neon Object Storage)
            </label>
            <div className="mt-1.5 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
                <ProductImage
                  src={imageUrl}
                  alt={name || "Foto produk"}
                  className="h-full w-full object-cover"
                />
              </div>
              <div className="flex flex-1 flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="prod-image-upload"
                    className="touch-target inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100"
                  >
                    <ImagePlus className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
                    <span>
                      {uploadingImage
                        ? "Mengunggah..."
                        : imageUrl
                        ? "Ganti Foto"
                        : "Unggah Foto Produk"}
                    </span>
                  </label>
                  <input
                    id="prod-image-upload"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleImageUpload}
                    disabled={uploadingImage}
                    className="sr-only"
                  />
                  {imageUrl && (
                    <button
                      type="button"
                      onClick={() => setImageUrl("")}
                      className="touch-target inline-flex items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Hapus Foto</span>
                    </button>
                  )}
                </div>
                {!imageUrl && (
                  <p className="text-[11px] text-slate-500">
                    Menggunakan gambar default produk jika tidak mengunggah foto.
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="sm:col-span-2">
            <label className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-sm">
              <input
                type="checkbox"
                checked={trackSerial}
                onChange={(e) => setTrackSerial(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#2563EB]"
              />
              <div>
                <p className="font-semibold text-slate-900">
                  Aktifkan Pelacakan Nomor Seri (Serial Number)
                </p>
                <p className="text-xs text-slate-500">
                  Wajib mengisi nomor seri per unit saat barang masuk dan memilih nomor seri saat barang keluar. Cocok untuk laptop, monitor, VGA, dan printer.
                </p>
              </div>
            </label>
          </div>
        </div>
      </fieldset>

      {/* Computer Hardware Specifications (Optional) */}
      <fieldset className="rounded-2xl border border-slate-200 bg-white p-5">
        <legend className="px-1 text-sm font-bold text-slate-900">
          Spesifikasi Perangkat Komputer (Opsional)
        </legend>
        <p className="mt-1 text-xs text-slate-500">
          Isi hanya atribut yang relevan untuk jenis produk ini.
        </p>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="spec-cpu" className="block text-xs font-semibold text-slate-700">
              Prosesor
            </label>
            <input
              id="spec-cpu"
              type="text"
              value={processor}
              onChange={(e) => setProcessor(e.target.value)}
              placeholder="Contoh: Intel Core i5-13420H / Ryzen 5 7535HS"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="spec-ram" className="block text-xs font-semibold text-slate-700">
              RAM
            </label>
            <input
              id="spec-ram"
              type="text"
              value={ram}
              onChange={(e) => setRam(e.target.value)}
              placeholder="Contoh: 16GB DDR5 4800MHz"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="spec-storage" className="block text-xs font-semibold text-slate-700">
              Penyimpanan (SSD/HDD)
            </label>
            <input
              id="spec-storage"
              type="text"
              value={storage}
              onChange={(e) => setStorage(e.target.value)}
              placeholder="Contoh: 512GB NVMe PCIe 4.0"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="spec-gpu" className="block text-xs font-semibold text-slate-700">
              GPU / Grafis
            </label>
            <input
              id="spec-gpu"
              type="text"
              value={gpu}
              onChange={(e) => setGpu(e.target.value)}
              placeholder="Contoh: NVIDIA RTX 4060 8GB"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="spec-screen" className="block text-xs font-semibold text-slate-700">
              Ukuran &amp; Resolusi Layar
            </label>
            <input
              id="spec-screen"
              type="text"
              value={screen}
              onChange={(e) => setScreen(e.target.value)}
              placeholder='Contoh: 15.6" FHD IPS 144Hz'
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="spec-conn" className="block text-xs font-semibold text-slate-700">
              Konektivitas / Antarmuka
            </label>
            <input
              id="spec-conn"
              type="text"
              value={connectivity}
              onChange={(e) => setConnectivity(e.target.value)}
              placeholder="Contoh: Wi-Fi 6, USB-C, HDMI 2.1"
              className="touch-target mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-900"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="spec-other" className="block text-xs font-semibold text-slate-700">
              Spesifikasi Lainnya / Catatan Produk
            </label>
            <textarea
              id="spec-other"
              rows={2}
              value={otherSpec}
              onChange={(e) => setOtherSpec(e.target.value)}
              placeholder="Contoh: Daya PSU, panjang kabel, kompatibilitas socket, dll."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="prod-desc" className="block text-xs font-semibold text-slate-700">
              Catatan Tambahan
            </label>
            <textarea
              id="prod-desc"
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Keterangan internal toko..."
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900"
            />
          </div>
        </div>
      </fieldset>

      <div className="flex flex-wrap justify-end gap-2.5">
        <button
          type="button"
          onClick={() => router.back()}
          className="touch-target rounded-xl border border-slate-300 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
        >
          Batal
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="touch-target rounded-xl bg-[#2563EB] px-6 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60"
        >
          {submitting
            ? "Menyimpan..."
            : mode === "edit"
            ? "Simpan Perubahan"
            : "Simpan Barang"}
        </button>
      </div>
      </form>

      <BarcodeScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onDetected={(code) => setBarcode(code)}
        title="Pindai Barcode Barang"
      />
    </>
  );
}
