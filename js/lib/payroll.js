// Shared payroll helpers: numeric parsing, validation, formatting and defaults.

export const MAX_PAYROLL_AMOUNT = 99999999.99;

// Numeric fields in display and validation order. Labels are used in Czech
// validation messages and must fit the sentences in validatePayrollInput.
export const PAYROLL_NUMERIC_FIELDS = [
  { key: "worked_hours", label: "odpracované hodiny" },
  { key: "hourly_rate", label: "hodinovou sazbu" },
  { key: "weekend_hours", label: "víkendové hodiny" },
  { key: "weekend_hourly_supplement", label: "víkendový příplatek" },
  { key: "vacation_pay", label: "dovolenou" },
  { key: "bonus", label: "odměnu" },
  { key: "tax", label: "daň" },
];

const NUMBER_PATTERN = /^\d+(?:\.\d{1,2})?$/;

const amountFormatter = new Intl.NumberFormat("cs-CZ", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// Values written into text inputs use a comma and no thousands separators so
// they stay easy to edit and are parsed back identically.
const inputFormatter = new Intl.NumberFormat("cs-CZ", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
  useGrouping: false,
});

export function roundToTwo(value) {
  const numeric = Number(value);

  if (!Number.isFinite(numeric)) {
    return null;
  }

  return Math.round((numeric + Number.EPSILON) * 100) / 100;
}

export function toFiniteNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

// Accepts Czech comma and dot decimals. Returns { value } for a valid value,
// { empty: true } for blank input and { error: true } otherwise.
export function parsePayrollNumber(rawValue) {
  const trimmed = String(rawValue ?? "").trim();

  if (!trimmed) {
    return { empty: true, error: true };
  }

  const normalized = trimmed.replace(/\s+/g, "").replace(",", ".");

  if (!NUMBER_PATTERN.test(normalized)) {
    return { error: true };
  }

  const value = Number(normalized);

  if (!Number.isFinite(value) || value < 0 || value > MAX_PAYROLL_AMOUNT) {
    return { error: true };
  }

  return { value };
}

export function validatePayrollInput(rawValues) {
  const values = {};

  for (const { key, label } of PAYROLL_NUMERIC_FIELDS) {
    const parsed = parsePayrollNumber(rawValues[key]);

    if (parsed.empty) {
      return { key, message: `Vyplňte ${label}.` };
    }

    if (parsed.error) {
      return {
        key,
        message: `Zadejte ${label} jako nezáporné číslo s nejvýše dvěma desetinnými místy.`,
      };
    }

    values[key] = parsed.value;
  }

  return { values };
}

export function formatAmount(value) {
  const numeric = toFiniteNumber(value);
  return numeric === null ? "—" : `${amountFormatter.format(numeric)} Kč`;
}

export function formatRate(value) {
  const numeric = toFiniteNumber(value);
  return numeric === null ? "—" : `${amountFormatter.format(numeric)} Kč/h`;
}

export function formatHours(value) {
  const numeric = toFiniteNumber(value);
  return numeric === null ? "—" : `${amountFormatter.format(numeric)} h`;
}

export function formatPayrollInput(value) {
  const numeric = toFiniteNumber(value);
  return numeric === null ? "" : inputFormatter.format(numeric);
}

export function getEffectiveWeekendRate(hourlyRate, supplement) {
  const rate = toFiniteNumber(hourlyRate);
  const extra = toFiniteNumber(supplement);

  if (rate === null || extra === null) {
    return null;
  }

  return roundToTwo(rate + extra);
}

// Builds the create-form defaults from stored attendance minutes and the
// employee's current rate. A missing rate stays null and becomes a blank field.
export function getPayrollDefaults(employee, totals) {
  const hourlyRate = toFiniteNumber(employee?.hourly_rate);
  const weekdayMinutes = toFiniteNumber(totals?.weekdayMinutes) ?? 0;
  const weekendMinutes = toFiniteNumber(totals?.weekendMinutes) ?? 0;

  return {
    worked_hours: roundToTwo(weekdayMinutes / 60) ?? 0,
    hourly_rate: hourlyRate,
    weekend_hours: roundToTwo(weekendMinutes / 60) ?? 0,
    weekend_hourly_supplement:
      hourlyRate === null ? null : roundToTwo(hourlyRate * 0.1),
    vacation_pay: 0,
    bonus: 0,
    tax: 0,
  };
}
