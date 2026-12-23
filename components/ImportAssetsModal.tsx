"use client";

import { useRef, useState, useTransition } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { importAssets, type ImportResult, type ImportRow } from "@/app/actions/assets";
import { Badge, btn, cn, inputClass } from "@/components/ui";
import { useToast } from "@/components/Toast";
import type { Option } from "@/app/(app)/assets/AssetsClient";

const TEMPLATE_HEADER = [
  "Name",
  "Category",
  "Site",
  "Manufacturer",
  "Model",
  "Serial",
  "MAC",
  "IMEI",
  "Status",
  "Condition",
  "Custodian email",
  "Purchase date",
  "Warranty expiry",
  "Cost",
  "Currency",
  "Seats",
  "Renewal date",
  "Notes",
];

const TEMPLATE_ROWS = [
  [
    "Dell Latitude 7440",
    "Laptop",
    "Ikoyi HQ",
    "Dell",
    "Latitude 7440",
    "SN-12345",
    "",
    "",
    "Available",
    "Excellent",
    "",
    "2026-01-15",
    "2029-01-15",
    "1850000",
    "NGN",
    "",
    "",
    "Delivered with dock",
  ],
  [
    "Microsoft 365 E3",
    "Microsoft 365",
    "Ikoyi HQ",
    "Microsoft",
    "E3",
    "",
    "",
    "",
    "Available",
    "Excellent",
    "",
    "2026-02-01",
    "",
    "45000",
    "NGN",
    "25",
    "2027-02-01",
    "Annual renewal",
  ],
];

/** Minimal RFC-4180-ish CSV parser: supports quoted fields, escaped quotes, CRLF. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (ch !== "\r") {
      field += ch;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

const HEADER_ALIASES: Record<keyof ImportRow, string[]> = {
  name: ["name", "asset name", "asset", "description", "item"],
  category: ["category", "asset category", "type"],
  site: ["site", "location", "branch", "site / branch"],
  manufacturer: ["manufacturer", "make", "brand"],
  model: ["model"],
  serial: ["serial", "serial number", "sn"],
  macAddress: ["mac", "mac address"],
  imei: ["imei"],
  status: ["status"],
  condition: ["condition"],
  custodian: ["custodian", "custodian email", "assigned to", "user"],
  purchaseDate: ["purchase date", "date purchased", "bought"],
  warrantyExpiry: ["warranty expiry", "warranty", "warranty end", "warranty expires"],
  cost: ["cost", "acquisition cost", "price", "unit cost"],
  currency: ["currency"],
  seats: ["seats", "licences", "licenses", "quantity"],
  renewalDate: ["renewal date", "renews", "renewal"],
  notes: ["notes", "note", "comments"],
};

function normalize(value: string): string {
  return value.toLowerCase().replace(/[_\s]+/g, " ").trim();
}

type ParsedRow = {
  row: ImportRow;
  error: string | null;
};

function mapRows(table: string[][], categories: Option[], sites: Option[]): ParsedRow[] {
  if (table.length < 2) return [];
  const header = table[0].map(normalize);
  const indexFor = (key: keyof ImportRow): number => {
    const aliases = HEADER_ALIASES[key];
    for (const alias of aliases) {
      const idx = header.indexOf(alias);
      if (idx !== -1) return idx;
    }
    return -1;
  };

  const map: Partial<Record<keyof ImportRow, number>> = {};
  (Object.keys(HEADER_ALIASES) as Array<keyof ImportRow>).forEach((key) => {
    const idx = indexFor(key);
    if (idx !== -1) map[key] = idx;
  });

  const categoryNames = new Set(categories.map((c) => c.label.toLowerCase()));
  const siteNames = new Set(
    sites.flatMap((s) => {
      // Site options look like "Ikoyi HQ · NG"; accept either form.
      const base = s.label.split(" · ")[0]?.toLowerCase() ?? s.label.toLowerCase();
      return [s.label.toLowerCase(), base];
    }),
  );

  return table.slice(1).map((cells, i) => {
    const read = (key: keyof ImportRow): string => {
      const idx = map[key];
      if (idx === undefined) return "";
      return (cells[idx] ?? "").trim();
    };

    const row: ImportRow = {
      name: read("name"),
      category: read("category"),
      site: read("site"),
      manufacturer: read("manufacturer") || undefined,
      model: read("model") || undefined,
      serial: read("serial") || undefined,
      macAddress: read("macAddress") || undefined,
      imei: read("imei") || undefined,
      status: read("status") || undefined,
      condition: read("condition") || undefined,
      custodian: read("custodian") || undefined,
      purchaseDate: read("purchaseDate") || undefined,
      warrantyExpiry: read("warrantyExpiry") || undefined,
      cost: read("cost") || undefined,
      currency: read("currency") || undefined,
      seats: read("seats") || undefined,
      renewalDate: read("renewalDate") || undefined,
      notes: read("notes") || undefined,
    };

    let error: string | null = null;
    if (!row.name) error = "Name is required";
    else if (!row.category) error = "Category is required";
    else if (!categoryNames.has(row.category.toLowerCase()))
      error = `Unknown category “${row.category}”`;
    else if (!row.site) error = "Site is required";
    else if (!siteNames.has(row.site.toLowerCase())) error = `Unknown site “${row.site}”`;

    return { row, error: error ? `Row ${i + 2}: ${error}` : null };
  });
}

function downloadTemplate() {
  const escape = (value: string) =>
    /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
  const lines = [TEMPLATE_HEADER, ...TEMPLATE_ROWS].map((row) => row.map(escape).join(","));
  const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "alphamead-asset-import-template.csv";
  a.click();
  URL.revokeObjectURL(url);
}

export function ImportAssetsModal({
  categories,
  sites,
  onClose,
}: {
  categories: Option[];
  sites: Option[];
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [pasted, setPasted] = useState("");
  const [parsed, setParsed] = useState<ParsedRow[]>([]);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pending, startTransition] = useTransition();
  const toast = useToast();

  function loadText(text: string, name: string) {
    setFileName(name);
    setResult(null);
    setParsed(mapRows(parseCsv(text), categories, sites));
  }

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (!/\.csv$/i.test(file.name)) {
      setFileName(file.name);
      setParsed([]);
      setResult({
        ok: false,
        imported: 0,
        skipped: 0,
        errors: ["Please choose a .csv file."],
      });
      return;
    }
    loadText(await file.text(), file.name);
  }

  function handlePaste() {
    if (!pasted.trim()) return;
    loadText(pasted, "pasted rows");
  }

  const validRows = parsed.filter((p) => !p.error).map((p) => p.row);
  const invalidCount = parsed.length - validRows.length;

  function runImport() {
    if (!validRows.length) return;
    startTransition(async () => {
      const res = await importAssets(validRows);
      setResult(res);
      if (res.imported > 0) {
        toast?.toast({
          title: "Import completed successfully",
          detail: `${res.imported} asset${res.imported === 1 ? "" : "s"} registered`,
        });
        setParsed([]);
        setFileName("");
        setPasted("");
      }
    });
  }

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto p-4 sm:p-8">
      <div className="fixed inset-0 bg-[#141414]/40 backdrop-blur-sm" onClick={onClose} />
      <div
        className="relative mx-auto flex min-h-full w-full max-w-4xl items-center justify-center"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="w-full rounded-2xl border border-border bg-surface shadow-xl shadow-[#141414]/10">
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-brand">
                Bulk intake
              </p>
              <h2 className="text-[15px] font-semibold text-foreground">Import assets from CSV</h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="grid h-8 w-8 place-items-center rounded-lg border border-border text-muted transition hover:bg-surface-raised"
              aria-label="Close import"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="space-y-4 p-5 scroll-thin">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-raised/60 px-3 py-2.5">
              <p className="text-[11px] leading-relaxed text-muted">
                Columns are matched by header name. <strong className="text-foreground">Name</strong>,{" "}
                <strong className="text-foreground">Category</strong> and{" "}
                <strong className="text-foreground">Site</strong> are required. Asset tags are generated
                automatically.
              </p>
              <button type="button" onClick={downloadTemplate} className={btn.secondary}>
                <Download /> Template
              </button>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void handleFile(e.dataTransfer.files?.[0]);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-7 text-center transition",
                dragging
                  ? "border-brand bg-brand/5"
                  : "border-border bg-surface-raised/40 hover:border-line-strong",
              )}
            >
              <span className="grid h-10 w-10 place-items-center rounded-xl border border-border bg-white text-brand">
                <FileSpreadsheet className="h-5 w-5" />
              </span>
              <p className="text-[12px] font-medium text-foreground">
                {fileName || "Drag a CSV here, or choose a file"}
              </p>
              <p className="text-[10px] text-muted-2">UTF-8 or Excel-exported CSV, up to a few thousand rows.</p>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => void handleFile(e.target.files?.[0])}
              />
              <button type="button" onClick={() => fileRef.current?.click()} className={btn.secondary}>
                <Upload /> Choose file
              </button>
            </div>

            <details className="rounded-xl border border-border bg-surface">
              <summary className="cursor-pointer list-none px-3 py-2 text-[11px] font-medium text-muted">
                Or paste rows from Excel / Google Sheets
              </summary>
              <div className="space-y-2 border-t border-border p-3">
                <textarea
                  value={pasted}
                  onChange={(e) => setPasted(e.target.value)}
                  rows={5}
                  placeholder={`${TEMPLATE_HEADER.join(",")}\nDell Latitude 7440,Laptop,Ikoyi HQ,Dell,...`}
                  className={cn(inputClass, "h-auto font-mono text-[11px] leading-relaxed")}
                />
                <button type="button" onClick={handlePaste} disabled={!pasted.trim()} className={btn.secondary}>
                  Preview pasted rows
                </button>
              </div>
            </details>

            {parsed.length > 0 && (
              <div className="overflow-hidden rounded-xl border border-border">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-raised px-3 py-2">
                  <span className="text-[11px] font-medium text-foreground">
                    {parsed.length} rows read
                  </span>
                  <span className="flex items-center gap-2">
                    <Badge tone="brand">{validRows.length} ready</Badge>
                    {invalidCount > 0 && <Badge tone="danger">{invalidCount} with errors</Badge>}
                  </span>
                </div>
                <div className="max-h-64 overflow-auto scroll-thin">
                  <table className="w-full min-w-[560px] text-left text-[11px]">
                    <thead>
                      <tr className="border-b border-border bg-surface-raised/60 text-[9px] uppercase tracking-wider text-muted-2">
                        <th className="px-3 py-2 font-medium">#</th>
                        <th className="px-3 py-2 font-medium">Name</th>
                        <th className="px-3 py-2 font-medium">Category</th>
                        <th className="px-3 py-2 font-medium">Site</th>
                        <th className="px-3 py-2 font-medium">Serial</th>
                        <th className="px-3 py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {parsed.slice(0, 25).map((entry, i) => (
                        <tr key={i} className={entry.error ? "bg-danger/5" : undefined}>
                          <td className="px-3 py-1.5 text-muted-2">{i + 2}</td>
                          <td className="px-3 py-1.5 font-medium text-foreground">
                            {entry.row.name || <span className="text-muted-2">—</span>}
                            {entry.error && (
                              <span className="mt-0.5 flex items-center gap-1 text-[10px] font-normal text-danger">
                                <AlertCircle className="h-3 w-3" /> {entry.error}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-1.5 text-muted">{entry.row.category || "—"}</td>
                          <td className="px-3 py-1.5 text-muted">{entry.row.site || "—"}</td>
                          <td className="px-3 py-1.5 text-muted">{entry.row.serial || "—"}</td>
                          <td className="px-3 py-1.5 text-muted">{entry.row.status || "Available"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {parsed.length > 25 && (
                  <p className="border-t border-border px-3 py-2 text-[10px] text-muted-2">
                    Showing the first 25 rows. All {validRows.length} valid rows will be imported.
                  </p>
                )}
              </div>
            )}

            {result && (
              <div
                className={cn(
                  "rounded-xl border px-3 py-2.5 text-[11px] leading-relaxed",
                  result.ok
                    ? "border-brand/30 bg-brand/10 text-foreground"
                    : "border-danger/30 bg-danger/10 text-danger",
                )}
              >
                <p className="flex items-center gap-1.5 font-medium">
                  {result.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-accent" />
                  ) : (
                    <AlertCircle className="h-3.5 w-3.5" />
                  )}
                  {result.imported} imported
                  {result.skipped > 0 ? ` · ${result.skipped} skipped` : ""}
                </p>
                {result.errors.length > 0 && (
                  <ul className="mt-1 list-inside list-disc text-[10px]">
                    {result.errors.slice(0, 8).map((error, i) => (
                      <li key={i}>{error}</li>
                    ))}
                    {result.errors.length > 8 && <li>…and {result.errors.length - 8} more.</li>}
                  </ul>
                )}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3">
            <span className="text-[10px] text-muted-2">
              Imported assets start as <span className="font-medium text-foreground">Available</span> unless a
              status column is supplied.
            </span>
            <div className="flex items-center gap-2">
              <button type="button" onClick={onClose} className={btn.secondary}>
                Close
              </button>
              <button
                type="button"
                onClick={runImport}
                disabled={!validRows.length || pending}
                className={btn.primary}
              >
                {pending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Importing…
                  </>
                ) : (
                  <>
                    <Upload className="h-4 w-4" /> Import {validRows.length || ""} assets
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
