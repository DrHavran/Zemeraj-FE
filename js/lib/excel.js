// Excel workbook generation for payroll export.
// Uses the vendored SheetJS Community Edition build (Apache-2.0).

import * as XLSX from "../vendor/xlsx-js-style-1.2.0.mjs";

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
const STYLE_SUM_NUMBER = { font: { bold: true }, alignment: { horizontal: "center", vertical: "center" } };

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
  XLSX.writeFile(workbook, fileName, { bookType: "xlsx", compression: true, cellStyles: true });
}

export const EXPORT_COLUMN_HEADERS = EXPORT_HEADERS;

// --- Original (AV-style) layout export ---

function zeroCell() {
  return { t: "n", v: 0, z: MONEY_FORMAT };
}

function numCell(value) {
  const numeric = toFiniteNumber(value) ?? 0;
  return { t: "n", v: numeric, z: MONEY_FORMAT };
}

function formulaCell(formula) {
  return { t: "n", f: formula, z: MONEY_FORMAT };
}

function buildOriginalSheetRows(group, year) {
  const rows = [];
  // Row 1
  rows.push([
    styledCell(textCell(group.name), STYLE_NAME),
    { t: "z" },
    textCell("DPP"),
    styledCell(integerCell(year), STYLE_NUMBER),
  ]);
  // Row 2 empty
  rows.push([]);
  // Row 3
  rows.push([
    { t: "z" }, { t: "z" }, { t: "z" }, { t: "z" }, { t: "z" }, { t: "z" },
    styledCell(textCell("pr\u00e1ce v\u00edkend z hodin"), STYLE_HEADER), { t: "z" }, { t: "z" }, { t: "z" }, { t: "z" }, { t: "z" },
    styledCell(textCell("proplacen\u00e9"), STYLE_HEADER), { t: "z" }, styledCell(textCell("celkem"), STYLE_HEADER),
  ]);
  // Row 4
  rows.push([
    { t: "z" },
    styledCell(textCell("M"), STYLE_HEADER),
    styledCell(textCell("hodiny"), STYLE_HEADER),
    styledCell(textCell("K\u010d/hod"), STYLE_HEADER),
    styledCell(textCell("sou\u010det"), STYLE_HEADER),
    { t: "z" },
    styledCell(textCell("hodiny"), STYLE_HEADER),
    styledCell(textCell("K\u010d/hod"), STYLE_HEADER),
    styledCell(textCell("sou\u010det"), STYLE_HEADER),
    { t: "z" },
    styledCell(textCell("mzda"), STYLE_HEADER),
    styledCell(textCell("pr\u016fm\u011br/hod"), STYLE_HEADER),
    styledCell(textCell("dovolen\u00e1"), STYLE_HEADER),
    styledCell(textCell("odm\u011bny"), STYLE_HEADER),
    styledCell(textCell("za sazbu"), STYLE_HEADER),
    styledCell(textCell("da\u0148"), STYLE_HEADER),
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

  employees.forEach((entry, employeeIndex) => {
    const employeeName = getEmployeeName(entry.employee);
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
      primary[1] = styledCell(integerCell(record.month), STYLE_NUMBER); // B
      primary[2] = styledCell(numCell(worked), STYLE_NUMBER); // C
      primary[3] = styledCell(numCell(rate), STYLE_NUMBER); // D
      primary[4] = styledCell(formulaCell(`C${primaryRowNumber}*D${primaryRowNumber}`), STYLE_NUMBER); // E
      primary[5] = { t: "z" }; // F
      primary[6] = styledCell(numCell(weekend), STYLE_NUMBER); // G
      primary[7] = styledCell(numCell(weekend > 0 ? weekendRate : 0), STYLE_NUMBER); // H
      primary[8] = styledCell(formulaCell(`G${primaryRowNumber}*H${primaryRowNumber}`), STYLE_NUMBER); // I
      primary[9] = { t: "z" }; // J
      primary[10] = styledCell(formulaCell(`E${primaryRowNumber}+I${primaryRowNumber}`), STYLE_NUMBER); // K
      primary[11] = styledCell(formulaCell(`IFERROR(K${primaryRowNumber}/C${primaryRowNumber},0)`), STYLE_NUMBER); // L
      primary[12] = styledCell(numCell(vacation), STYLE_NUMBER); // M
      primary[13] = styledCell(numCell(bonus), STYLE_NUMBER); // N
      primary[14] = styledCell(formulaCell(`K${primaryRowNumber}+M${primaryRowNumber}+N${primaryRowNumber}`), STYLE_NUMBER); // O
      primary[15] = styledCell(numCell(tax), STYLE_NUMBER); // P
      rows.push(primary);

      // Secondary row (separate rate line, like AV layout)
      if (secondary > 0 || secondaryRate !== null) {
        const secondaryRowNumber = rows.length + 1;
        dataRowNumbers.push(secondaryRowNumber);
        const sec = [];
        sec[0] = { t: "z" };
        sec[1] = { t: "z" }; // month omitted on secondary line like AV
        sec[2] = styledCell(numCell(secondary), STYLE_NUMBER);
        sec[3] = styledCell(numCell(secondaryRate), STYLE_NUMBER);
        sec[4] = styledCell(formulaCell(`C${secondaryRowNumber}*D${secondaryRowNumber}`), STYLE_NUMBER);
        sec[5] = { t: "z" };
        sec[6] = { t: "z" };
        sec[7] = { t: "z" };
        sec[8] = styledCell(formulaCell(`G${secondaryRowNumber}*H${secondaryRowNumber}`), STYLE_NUMBER);
        sec[9] = { t: "z" };
        sec[10] = styledCell(formulaCell(`E${secondaryRowNumber}+I${secondaryRowNumber}`), STYLE_NUMBER);
        sec[11] = styledCell(formulaCell(`IFERROR(K${secondaryRowNumber}/C${secondaryRowNumber},0)`), STYLE_NUMBER);
        sec[12] = { t: "z" };
        sec[13] = { t: "z" };
        sec[14] = styledCell(formulaCell(`K${secondaryRowNumber}+M${secondaryRowNumber}+N${secondaryRowNumber}`), STYLE_NUMBER);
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
      sumRow[0] = styledCell(textCell("sou\u010det"), STYLE_SUM);
      sumRow[1] = { t: "z" };
      sumRow[2] = styledCell(formulaCell(`SUM(C${first}:C${last})`), STYLE_SUM_NUMBER);
      sumRow[3] = { t: "z" };
      sumRow[4] = styledCell(formulaCell(`SUM(E${first}:E${last})`), STYLE_SUM_NUMBER);
      sumRow[5] = { t: "z" };
      sumRow[6] = styledCell(formulaCell(`SUM(G${first}:G${last})`), STYLE_SUM_NUMBER);
      sumRow[7] = { t: "z" };
      sumRow[8] = styledCell(formulaCell(`SUM(I${first}:I${last})`), STYLE_SUM_NUMBER);
      sumRow[9] = { t: "z" };
      sumRow[10] = styledCell(formulaCell(`SUM(K${first}:K${last})`), STYLE_SUM_NUMBER);
      sumRow[11] = styledCell(formulaCell(`IFERROR(K${sumRowNumber}/C${sumRowNumber},0)`), STYLE_SUM_NUMBER);
      sumRow[12] = styledCell(formulaCell(`SUM(M${first}:M${last})`), STYLE_SUM_NUMBER);
      sumRow[13] = styledCell(formulaCell(`SUM(N${first}:N${last})`), STYLE_SUM_NUMBER);
      sumRow[14] = styledCell(formulaCell(`SUM(O${first}:O${last})`), STYLE_SUM_NUMBER);
      sumRow[15] = styledCell(formulaCell(`SUM(P${first}:P${last})`), STYLE_SUM_NUMBER);
      rows.push(sumRow);
    }

    // Blank row between employees
    if (employeeIndex < employees.length - 1) {
      rows.push([]);
    }
  });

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
  XLSX.writeFile(workbook, fileName, { bookType: "xlsx", compression: true, cellStyles: true });
}
