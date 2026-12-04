import { zipSync, strToU8 } from "fflate";
import { computeProductBalances } from "@/lib/server/inventory-engine";
import { WorkbookData } from "@/lib/types/inventory";

type Cell = string | number | boolean;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function columnLetter(index: number): string {
  let col = "";
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    col = String.fromCharCode(65 + rem) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function buildWorksheetXml(rows: Cell[][]): string {
  const rowXml = rows
    .map((row, rowIdx) => {
      const cellsXml = row
        .map((val, colIdx) => {
          const ref = `${columnLetter(colIdx)}${rowIdx + 1}`;
          const style = rowIdx === 0 ? ` s="1"` : "";
          if (typeof val === "number" && Number.isFinite(val)) {
            return `<c r="${ref}"${style}><v>${val}</v></c>`;
          }
          const str = typeof val === "boolean" ? (val ? "Ya" : "Tidak") : String(val ?? "");
          return `<c r="${ref}" t="inlineStr"${style}><is><t xml:space="preserve">${escapeXml(
            str
          )}</t></is></c>`;
        })
        .join("");
      return `<row r="${rowIdx + 1}">${cellsXml}</row>`;
    })
    .join("");

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
  <sheetData>${rowXml}</sheetData>
</worksheet>`;
}

export function generateWorkbookXlsx(workbook: WorkbookData): Uint8Array {
  const enriched = computeProductBalances(workbook);
  const categoryNameById = new Map(workbook.categories.map((c) => [c.id, c.name]));
  const unitNameById = new Map(workbook.units.map((u) => [u.id, u.name]));
  const productNameById = new Map(workbook.products.map((p) => [p.id, `${p.sku} - ${p.name}`]));

  const sheets: Array<{ name: string; rows: Cell[][] }> = [
    {
      name: "Ringkasan",
      rows: [
        ["Informasi Workspace", "Nilai"],
        ["Nama Toko", workbook.config.store_name],
        ["Email Pemilik", workbook.config.owner_email],
        ["Versi Skema", workbook.config.schema_version],
        ["Zona Waktu", workbook.config.timezone],
        ["Total Barang Aktif", enriched.filter((p) => p.status === "Active" && !p.deleted_at).length],
        ["Total Unit Tersedia", enriched.reduce((acc, p) => acc + Math.max(0, p.current_stock), 0)],
        ["Total Kategori", workbook.categories.length],
        ["Diekspor Pada", new Date().toISOString()],
      ],
    },
    {
      name: "Data Barang",
      rows: [
        [
          "ID",
          "SKU",
          "Barcode",
          "Nama Barang",
          "Kategori",
          "Merek",
          "Model",
          "Kondisi",
          "Satuan",
          "Stok Tersedia",
          "Stok Minimum",
          "Status Stok",
          "Lokasi Simpan",
          "Lacak Serial",
          "Garansi",
          "Status",
        ],
        ...enriched
          .filter((p) => !p.deleted_at)
          .map((p) => [
            p.id,
            p.sku,
            p.barcode,
            p.name,
            p.category_name,
            p.brand,
            p.model,
            p.condition,
            p.unit_name,
            p.current_stock,
            p.minimum_stock,
            p.stock_status,
            p.storage_location,
            p.track_serial_number,
            p.warranty_period,
            p.status,
          ]),
      ],
    },
    {
      name: "Kategori",
      rows: [
        ["ID", "Nama Kategori", "Deskripsi", "Status"],
        ...workbook.categories.map((c) => [c.id, c.name, c.description, c.status]),
      ],
    },
    {
      name: "Satuan",
      rows: [
        ["ID", "Nama Satuan", "Simbol", "Status"],
        ...workbook.units.map((u) => [u.id, u.name, u.symbol, u.status]),
      ],
    },
    {
      name: "Nomor Seri",
      rows: [
        ["ID", "Barang", "Nomor Seri", "Status", "Ref Masuk", "Ref Keluar", "Catatan"],
        ...workbook.product_serials.map((s) => [
          s.id,
          productNameById.get(s.product_id) ?? s.product_id,
          s.serial_number,
          s.status,
          s.stock_in_id,
          s.stock_out_id,
          s.notes,
        ]),
      ],
    },
    {
      name: "Barang Masuk",
      rows: [
        ["Nomor Transaksi", "Tanggal", "Supplier", "Nomor Referensi", "Status", "Barang", "Jumlah", "Harga Satuan", "Catatan"],
        ...workbook.stock_in_items.map((item) => {
          const header = workbook.stock_in.find((h) => h.id === item.stock_in_id);
          return [
            header?.transaction_number ?? item.stock_in_id,
            header?.transaction_date ?? "",
            header?.supplier_name ?? "",
            header?.reference_number ?? "",
            header?.status ?? "",
            productNameById.get(item.product_id) ?? item.product_id,
            item.quantity,
            item.unit_cost,
            item.notes || header?.notes || "",
          ];
        }),
      ],
    },
    {
      name: "Barang Keluar",
      rows: [
        ["Nomor Transaksi", "Tanggal", "Jenis Keluar", "Penerima", "Nomor Referensi", "Status", "Barang", "Jumlah", "Catatan"],
        ...workbook.stock_out_items.map((item) => {
          const header = workbook.stock_out.find((h) => h.id === item.stock_out_id);
          return [
            header?.transaction_number ?? item.stock_out_id,
            header?.transaction_date ?? "",
            header?.outgoing_type ?? "",
            header?.recipient ?? "",
            header?.reference_number ?? "",
            header?.status ?? "",
            productNameById.get(item.product_id) ?? item.product_id,
            item.quantity,
            item.notes || header?.notes || "",
          ];
        }),
      ],
    },
    {
      name: "Stok Opname",
      rows: [
        ["Nomor Opname", "Nama Sesi", "Tanggal", "Status", "Barang", "Stok Sistem", "Stok Fisik", "Selisih", "Catatan"],
        ...workbook.stock_opname_items.map((item) => {
          const header = workbook.stock_opname.find((h) => h.id === item.opname_id);
          return [
            header?.opname_number ?? item.opname_id,
            header?.opname_name ?? "",
            header?.opname_date ?? "",
            header?.status ?? "",
            productNameById.get(item.product_id) ?? item.product_id,
            item.system_quantity,
            item.physical_quantity,
            item.difference,
            item.notes,
          ];
        }),
      ],
    },
    {
      name: "Riwayat Stok",
      rows: [
        ["Tanggal", "Barang", "Tipe Mutasi", "Nomor Referensi", "Masuk", "Keluar", "Saldo Akhir", "Catatan", "Oleh"],
        ...workbook.stock_movements.map((m) => [
          m.transaction_date,
          productNameById.get(m.product_id) ?? m.product_id,
          m.movement_type,
          m.reference_number,
          m.quantity_in,
          m.quantity_out,
          m.balance_after,
          m.notes,
          m.created_by,
        ]),
      ],
    },
  ];

  // Keep unused map warnings clean
  void categoryNameById;
  void unitNameById;

  const files: Record<string, Uint8Array> = {};

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
  ${sheets
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    )
    .join("\n  ")}
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbookXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    ${sheets
      .map(
        (s, i) =>
          `<sheet name="${escapeXml(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`
      )
      .join("\n    ")}
  </sheets>
</workbook>`;

  const workbookRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  ${sheets
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
    )
    .join("\n  ")}
  <Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2">
    <font><sz val="11"/><name val="Calibri"/></font>
    <font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>
  </fonts>
  <fills count="3">
    <fill><patternFill patternType="none"/></fill>
    <fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF2563EB"/></patternFill></fill>
  </fills>
  <borders count="1">
    <border><left/><right/><top/><bottom/><diagonal/></border>
  </borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="2">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  </cellXfs>
</styleSheet>`;

  files["[Content_Types].xml"] = strToU8(contentTypes);
  files["_rels/.rels"] = strToU8(rootRels);
  files["xl/workbook.xml"] = strToU8(workbookXml);
  files["xl/_rels/workbook.xml.rels"] = strToU8(workbookRels);
  files["xl/styles.xml"] = strToU8(stylesXml);

  sheets.forEach((sheet, idx) => {
    files[`xl/worksheets/sheet${idx + 1}.xml`] = strToU8(buildWorksheetXml(sheet.rows));
  });

  return zipSync(files, { level: 6 });
}
