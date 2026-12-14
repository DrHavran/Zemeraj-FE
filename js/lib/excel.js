// Excel workbook generation for payroll export.
// Uses the vendored SheetJS Community Edition build (Apache-2.0).

import * as XLSX from "../vendor/xlsx-0.20.3.mjs";

const EXPORT_HEADERS = [
  "Zaměstnanec",
  "Rok",
  "Měsíc",
  "Odpracované hodiny celkem",
  "Hodiny při základní sazbě (mimo víkend)",
  "Hodinová sazba (Kč/h)",
  "Víkendové hodiny",
  "Víkendový příplatek (Kč/h)",
  "Hodiny při druhé sazbě",
  "Druhá hodinová sazba (Kč/h)",
  "Dovolená (Kč)",
  "Odměna (Kč)",
  "Daň (Kč)",
];

const MONEY_FORMAT = "0.00";

function toFiniteNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function numberCell(value) {
  const numeric = toFiniteNumber(value);
  if (numeric === null) {
    return { t: "z" };
  }

  return { t: "n", v: numeric, z: MONEY_FORMAT };
}

function integerCell(value) {
  const numeric = toFiniteNumber(value);
  if (numeric === null) {
    return { t: "z" };
  }

  return { t: "n", v: numeric, z: "0" };
}

function textCell(value) {
  return { t: "s", v: String(value ?? "") };
}

function getTotalHours(record) {
  const worked = toFiniteNumber(record.worked_hours) ?? 0;
  const weekend = toFiniteNumber(record.weekend_hours) ?? 0;
  const secondary = toFiniteNumber(record.secondary_worked_hours) ?? 0;
  return Math.round((worked + weekend + secondary) * 100) / 100;
}

function getEmployeeName(employee) {
  return [employee?.first_name, employee?.last_name].filter(Boolean).join(" ") || "Neznámý zaměstnanec";
}

export function buildExportRows(records) {
  return records.map((record) => {
    const employee = record.employee ?? {};
    return [
      textCell(getEmployeeName(employee)),
      integerCell(record.year),
      integerCell(record.month),
      numberCell(getTotalHours(record)),
      numberCell(record.worked_hours),
      numberCell(record.hourly_rate),
      numberCell(record.weekend_hours),
      numberCell(record.weekend_hourly_supplement),
      numberCell(record.secondary_worked_hours),
      numberCell(record.secondary_hourly_rate),
      numberCell(record.vacation_pay),
      numberCell(record.bonus),
      numberCell(record.tax),
    ];
  });
}

function sanitizeSheetName(name) {
  const cleaned = String(name ?? "")
    .replace(/[\\/?*\[\]:]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || "List").slice(0, 31).trim() || "List";
}

export function getUniqueSheetName(name, usedNames) {
  const base = sanitizeSheetName(name);

  if (!usedNames.has(base)) {
    usedNames.add(base);
    return base;
  }

  let index = 2;
  while (index < 1000) {
    const suffix = ` (${index})`;
    const truncated = base.slice(0, 31 - suffix.length).trim() || "List";
    const candidate = `${truncated}${suffix}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    index += 1;
  }

  const fallback = `List ${usedNames.size + 1}`.slice(0, 31);
  usedNames.add(fallback);
  return fallback;
}

function columnWidths(rows) {
  const widths = EXPORT_HEADERS.map((header) => header.length);
  for (const row of rows) {
    row.forEach((cell, index) => {
      const text = cell?.v === undefined || cell?.v === null ? "" : String(cell.v);
      widths[index] = Math.max(widths[index] ?? 0, text.length);
    });
  }

  return widths.map((length) => ({ wch: Math.min(Math.max(length + 2, 10), 34) }));
}

export function createWorksheet(records) {
  const rows = [EXPORT_HEADERS.map((header) => textCell(header)), ...buildExportRows(records)];
  const worksheet = XLSX.utils.aoa_to_sheet(rows);

  worksheet["!cols"] = columnWidths(rows);
  worksheet["!autofilter"] = {
    ref: XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: rows.length - 1, c: EXPORT_HEADERS.length - 1 },
    }),
  };

  return worksheet;
}

export function createPayrollWorkbook(groups) {
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set();

  for (const group of groups) {
    const name = getUniqueSheetName(group.name, usedNames);
    const worksheet = createWorksheet(group.records);
    XLSX.utils.book_append_sheet(workbook, worksheet, name);
  }

  return workbook;
}

export function downloadPayrollWorkbook(groups, fileName) {
  const workbook = createPayrollWorkbook(groups);
  XLSX.writeFile(workbook, fileName, { bookType: "xlsx", compression: true });
}

export const EXPORT_COLUMN_HEADERS = EXPORT_HEADERS;
