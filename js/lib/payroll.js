// Shared payroll helpers: numeric parsing, validation, formatting and defaults.

export const MAX_PAYROLL_AMOUNT = 99999999.99;

// Numeric fields in form and validation order. Labels are used in Czech
// validation messages and must fit the sentences in validatePayrollInput.
// Fields with type "hours" must be entered in quarter-hour increments; fields
// with type "money" are not. An "optional" money field may be left blank and
// becomes null instead of zero.
export const PAYROLL_NUMERIC_FIELDS = [
  { key: "worked_hours", label: "odpracované hodiny", type: "hours" },
  { key: "hourly_rate", label: "hodinovou sazbu", type: "money" },
  { key: "weekend_hours", label: "víkendové hodiny", type: "hours" },
  { key: "weekend_hourly_supplement", label: "víkendový příplatek", type: "money" },
  { key: "secondary_worked_hours", label: "odpracované hodiny při druhé sazbě", type: "hours" },
  { key: "secondary_hourly_rate", label: "druhou hodinovou sazbu", type: "money", optional: true },
  { key: "vacation_pay", label: "dovolenou", type: "money" },
  { key: "bonus", label: "odměnu", type: "money" },
  { key: "tax", label: "daň", type: "money" },
];

// Hours are recorded in 15-minute increments. Quarter hours are exactly
// representable in binary, so a small epsilon guards against any edge cases.
const QUARTER_HOUR_EPSILON = 1e-6;

function isQuarterHour(value) {
  return Math.abs(value * 4 - Math.round(value * 4)) < QUARTER_HOUR_EPSILON;
}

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

  for (const { key, label, type, optional } of PAYROLL_NUMERIC_FIELDS) {
    const parsed = parsePayrollNumber(rawValues[key]);

    if (optional && parsed.empty) {
      values[key] = null;
      continue;
    }

    if (parsed.empty) {
      return { key, message: `Vyplňte ${label}.` };
    }

    if (parsed.error) {
      return {
        key,
        message: `Zadejte ${label} jako nezáporné číslo s nejvýše dvěma desetinnými místy.`,
      };
    }

    if (type === "hours" && !isQuarterHour(parsed.value)) {
      return { key, message: `Zadejte ${label} v násobcích 0,25 hodiny.` };
    }

    values[key] = parsed.value;
  }

  if (values.secondary_worked_hours > 0 && values.secondary_hourly_rate === null) {
    return {
      key: "secondary_hourly_rate",
      message: "Vyplňte druhou hodinovou sazbu, když zadáváte hodiny při druhé sazbě.",
    };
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
// Attendance cannot distinguish primary from secondary work, so secondary hours
// default to zero and the secondary rate stays blank for manual entry.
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
    secondary_worked_hours: 0,
    secondary_hourly_rate: null,
    vacation_pay: 0,
    bonus: 0,
    tax: 0,
  };
}

// A secondary rate is considered present when the record stores a secondary
// hourly rate or any secondary hours, so historical data is shown consistently.
export function hasSecondaryRate(source) {
  const rate = toFiniteNumber(source?.secondary_hourly_rate);
  const hours = toFiniteNumber(source?.secondary_worked_hours) ?? 0;
  return rate !== null || hours > 0;
}
