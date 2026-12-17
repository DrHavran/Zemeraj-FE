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

// Cell styles for the original layout (bold headers, centered numbers).
const STYLE_HEADER = { font: { bold: true }, alignment: { horizontal: "center", vertical: "center", wrapText: true } };
const STYLE_CENTER = { alignment: { horizontal: "center", vertical: "center" } };
const STYLE_NAME = { font: { bold: true } };
const STYLE_SUM = { font: { bold: true } };
const STYLE_NUMBER = { alignment: { horizontal: "center", vertical: "center" } };

function styledCell(cell, style) {
  if (cell && style) {
    cell.s = style;
  }
  return cell;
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

// --- Original (AV-style) layout export ---

function numberCellPlain(value) {
  const numeric = toFiniteNumber(value);
  if (numeric === null) {
    return { t: "z" };
  }
  return { t: "n", v: numeric };
}

function moneyOrBlank(value) {
  const numeric = toFiniteNumber(value);
  if (numeric === null || numeric === 0) {
    return { t: "z" };
  }
  return { t: "n", v: numeric, z: MONEY_FORMAT };
}

function hoursOrBlank(value) {
  const numeric = toFiniteNumber(value);
  if (numeric === null || numeric === 0) {
    return { t: "z" };
  }
  return { t: "n", v: numeric, z: MONEY_FORMAT };
}

function buildOriginalSheetRows(group, year) {
  const rows = [];
  // Row 1
  rows.push([
    styledCell(textCell(group.name), STYLE_NAME),
    { t: "z" },
    textCell("DPP"),
    integerCell(year),
  ]);
  // Row 2 empty
  rows.push([]);
  // Row 3
  rows.push([
    { t: "z" }, { t: "z" }, { t: "z" }, { t: "z" }, { t: "z" }, { t: "z" },
    styledCell(textCell("práce víkend z hodin"), STYLE_HEADER), { t: "z" }, { t: "z" }, { t: "z" }, { t: "z" }, { t: "z" },
    styledCell(textCell("proplacené"), STYLE_HEADER), { t: "z" }, styledCell(textCell("celkem"), STYLE_HEADER),
  ]);
  // Row 4
  rows.push([
    { t: "z" },
    styledCell(textCell("M"), STYLE_HEADER),
    styledCell(textCell("hodiny"), STYLE_HEADER),
    styledCell(textCell("Kč/hod"), STYLE_HEADER),
    styledCell(textCell("součet"), STYLE_HEADER),
    { t: "z" },
    styledCell(textCell("hodiny"), STYLE_HEADER),
    styledCell(textCell("Kč/hod"), STYLE_HEADER),
    styledCell(textCell("součet"), STYLE_HEADER),
    { t: "z" },
    styledCell(textCell("mzda"), STYLE_HEADER),
    styledCell(textCell("průměr/hod"), STYLE_HEADER),
    styledCell(textCell("dovolená"), STYLE_HEADER),
    styledCell(textCell("odměny"), STYLE_HEADER),
    styledCell(textCell("za sazbu"), STYLE_HEADER),
    styledCell(textCell("daň"), STYLE_HEADER),
  ]);
  // Row 5 empty
  rows.push([]);

  const byEmployee = new Map();
  for (const record of group.records) {
    const employee = record.employee ?? {};
    const key = employee.id ?? `name:${getEmployeeName(employee)}`;
    if (!byEmployee.has(key)) {
      byEmployee.set(key, { employee, records: [] });
    }
    byEmployee.get(key).records.push(record);
  }

  const employees = Array.from(byEmployee.values());
  // keep order from group.records (already sorted)

  employees.forEach((entry, employeeIndex) => {
    const employeeName = getEmployeeName(entry.employee);
    const startRowIndex = rows.length; // 0-based
    const dataRowNumbers = [];

    entry.records.forEach((record, recordIndex) => {
      const worked = toFiniteNumber(record.worked_hours) ?? 0;
      const weekend = toFiniteNumber(record.weekend_hours) ?? 0;
      const secondary = toFiniteNumber(record.secondary_worked_hours) ?? 0;
      const rate = toFiniteNumber(record.hourly_rate);
      const weekendSupplement = toFiniteNumber(record.weekend_hourly_supplement);
      const secondaryRate = toFiniteNumber(record.secondary_hourly_rate);
      const vacation = toFiniteNumber(record.vacation_pay) ?? 0;
      const bonus = toFiniteNumber(record.bonus) ?? 0;
      const tax = toFiniteNumber(record.tax) ?? 0;
      const weekendRate = rate === null && weekendSupplement === null ? null : (rate ?? 0) + (weekendSupplement ?? 0);

      // Primary row
      const primaryRowNumber = rows.length + 1; // 1-based Excel row
      dataRowNumbers.push(primaryRowNumber);
      const primary = [];
      primary[0] = recordIndex === 0 ? styledCell(textCell(employeeName), STYLE_NAME) : { t: "z" }; // A
      primary[1] = integerCell(record.month); // B
      primary[2] = hoursOrBlank(worked); // C
      primary[3] = moneyOrBlank(rate); // D
      primary[4] = { t: "n", f: `C${primaryRowNumber}*D${primaryRowNumber}`, z: MONEY_FORMAT }; // E
      primary[5] = { t: "z" }; // F
      primary[6] = hoursOrBlank(weekend); // G
      primary[7] = weekend > 0 ? moneyOrBlank(weekendRate) : { t: "z" }; // H
      primary[8] = { t: "n", f: `G${primaryRowNumber}*H${primaryRowNumber}`, z: MONEY_FORMAT }; // I
      primary[9] = { t: "z" }; // J
      primary[10] = { t: "n", f: `E${primaryRowNumber}+I${primaryRowNumber}`, z: MONEY_FORMAT }; // K
      primary[11] = { t: "n", f: `IFERROR(K${primaryRowNumber}/C${primaryRowNumber},0)`, z: MONEY_FORMAT }; // L
      primary[12] = moneyOrBlank(vacation); // M
      primary[13] = moneyOrBlank(bonus); // N
      primary[14] = { t: "n", f: `K${primaryRowNumber}+M${primaryRowNumber}+N${primaryRowNumber}`, z: MONEY_FORMAT }; // O
      primary[15] = moneyOrBlank(tax); // P
      rows.push(primary);

      // Secondary row (separate rate line, like AV layout)
      if (secondary > 0 || secondaryRate !== null) {
        const secondaryRowNumber = rows.length + 1;
        dataRowNumbers.push(secondaryRowNumber);
        const sec = [];
        sec[0] = { t: "z" };
        sec[1] = { t: "z" }; // month omitted on secondary line like AV
        sec[2] = hoursOrBlank(secondary);
        sec[3] = moneyOrBlank(secondaryRate);
        sec[4] = { t: "n", f: `C${secondaryRowNumber}*D${secondaryRowNumber}`, z: MONEY_FORMAT };
        sec[5] = { t: "z" };
        sec[6] = { t: "z" };
        sec[7] = { t: "z" };
        sec[8] = { t: "n", f: `G${secondaryRowNumber}*H${secondaryRowNumber}`, z: MONEY_FORMAT };
        sec[9] = { t: "z" };
        sec[10] = { t: "n", f: `E${secondaryRowNumber}+I${secondaryRowNumber}`, z: MONEY_FORMAT };
        sec[11] = { t: "n", f: `IFERROR(K${secondaryRowNumber}/C${secondaryRowNumber},0)`, z: MONEY_FORMAT };
        sec[12] = { t: "z" };
        sec[13] = { t: "z" };
        sec[14] = { t: "n", f: `K${secondaryRowNumber}+M${secondaryRowNumber}+N${secondaryRowNumber}`, z: MONEY_FORMAT };
        sec[15] = { t: "z" };
        rows.push(sec);
      }
    });

    // Sum row
    if (dataRowNumbers.length > 0) {
      const sumRowNumber = rows.length + 1;
      const first = dataRowNumbers[0];
      const last = dataRowNumbers[dataRowNumbers.length - 1];
      const sumRow = [];
      sumRow[0] = styledCell(textCell("součet"), STYLE_SUM);
      sumRow[1] = { t: "z" };
      sumRow[2] = { t: "n", f: `SUM(C${first}:C${last})`, z: MONEY_FORMAT };
      sumRow[3] = { t: "z" };
      sumRow[4] = { t: "n", f: `SUM(E${first}:E${last})`, z: MONEY_FORMAT };
      sumRow[5] = { t: "z" };
      sumRow[6] = { t: "n", f: `SUM(G${first}:G${last})`, z: MONEY_FORMAT };
      sumRow[7] = { t: "z" };
      sumRow[8] = { t: "n", f: `SUM(I${first}:I${last})`, z: MONEY_FORMAT };
      sumRow[9] = { t: "z" };
      sumRow[10] = { t: "n", f: `SUM(K${first}:K${last})`, z: MONEY_FORMAT };
      sumRow[11] = { t: "n", f: `IFERROR(K${sumRowNumber}/C${sumRowNumber},0)`, z: MONEY_FORMAT };
      sumRow[12] = { t: "n", f: `SUM(M${first}:M${last})`, z: MONEY_FORMAT };
      sumRow[13] = { t: "n", f: `SUM(N${first}:N${last})`, z: MONEY_FORMAT };
      sumRow[14] = { t: "n", f: `SUM(O${first}:O${last})`, z: MONEY_FORMAT };
      sumRow[15] = { t: "n", f: `SUM(P${first}:P${last})`, z: MONEY_FORMAT };
      rows.push(sumRow);
    }

    // Blank row between employees
    if (employeeIndex < employees.length - 1) {
      rows.push([]);
    }
  });

  // Center numeric cells in data and sum rows (skip header rows 1-4 which are styled already).
  for (let r = 5; r < rows.length; r += 1) {
    const row = rows[r];
    if (!row) {
      continue;
    }
    const isSumRow = row.some((cell) => cell && cell.t === "s" && cell.v === "součet");
    for (const cell of row) {
      if (!cell) {
        continue;
      }
      if (cell.t === "n") {
        cell.s = STYLE_NUMBER;
      }
      if (isSumRow && cell.t === "n") {
        cell.s = { ...STYLE_NUMBER, font: { bold: true } };
      }
    }
  }

  return rows;
}

function createOriginalWorksheet(group, year) {
  const rows = buildOriginalSheetRows(group, year);
  const worksheet = XLSX.utils.aoa_to_sheet(rows);
  worksheet["!cols"] = [
    { wch: 20 }, // A name
    { wch: 4 },  // B month
    { wch: 8 },  // C hours
    { wch: 9 },  // D rate
    { wch: 10 }, // E sum
    { wch: 2 },  // F gap
    { wch: 8 },  // G weekend hours
    { wch: 9 },  // H weekend rate
    { wch: 10 }, // I weekend sum
    { wch: 2 },  // J gap
    { wch: 10 }, // K wage
    { wch: 10 }, // L avg
    { wch: 10 }, // M vacation
    { wch: 10 }, // N bonus
    { wch: 10 }, // O total
    { wch: 10 }, // P tax
  ];
  return worksheet;
}

export function createOriginalPayrollWorkbook(groups, year) {
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set();

  for (const group of groups) {
    const name = getUniqueSheetName(group.name, usedNames);
    const worksheet = createOriginalWorksheet(group, year);
    XLSX.utils.book_append_sheet(workbook, worksheet, name);
  }

  return workbook;
}

export function downloadOriginalPayrollWorkbook(groups, year, fileName) {
  const workbook = createOriginalPayrollWorkbook(groups, year);
  XLSX.writeFile(workbook, fileName, { bookType: "xlsx", compression: true });
}
