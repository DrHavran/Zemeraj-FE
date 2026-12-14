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

// Hours are recorded in 15-minute increments. Quarter-hour inputs are converted
// to a decimal number of hours before arithmetic or database storage.
const QUARTER_HOUR_MINUTES = 15;
const MINUTES_PER_HOUR = 60;
const DECIMAL_PATTERN = /^(\d+)(?:[.,](\d{1,2}))?$/;
const HOUR_PATTERN = /^(\d+):([0-5]\d)$/;

const amountFormatter = new Intl.NumberFormat("cs-CZ", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const rateFormatter = new Intl.NumberFormat("cs-CZ", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function roundToTwo(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function toFiniteNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const numeric = typeof value === "number" ? value : Number(String(value));
  return Number.isFinite(numeric) ? numeric : null;
}

// Parses a decimal Czech/English number. Empty values become zero.
export function parsePayrollNumber(input) {
  const raw = String(input ?? "").trim();

  if (!raw) {
    return { value: 0, error: null };
  }

  const match = DECIMAL_PATTERN.exec(raw);
  if (!match) {
    return { value: null, error: "format" };
  }

  const whole = Number(match[1]);
  const fraction = Number((match[2] ?? "").padEnd(2, "0") || "0");
  const value = whole + fraction / 100;

  if (!Number.isFinite(value)) {
    return { value: null, error: "format" };
  }

  return { value: roundToTwo(value), error: null };
}

// Parses hour input in quarter-hour increments. Accepts H:mm and decimal forms.
export function parseHourInput(input) {
  const raw = String(input ?? "").trim();

  if (!raw) {
    return { value: 0, error: null, minutes: 0 };
  }

  const hourMatch = HOUR_PATTERN.exec(raw);
  let totalMinutes = null;

  if (hourMatch) {
    totalMinutes = Number(hourMatch[1]) * MINUTES_PER_HOUR + Number(hourMatch[2]);
  } else {
    const decimal = parsePayrollNumber(raw);
    if (decimal.error) {
      return { value: null, error: "format", minutes: null };
    }

    totalMinutes = Math.round(decimal.value * MINUTES_PER_HOUR);
  }

  if (totalMinutes % QUARTER_HOUR_MINUTES !== 0) {
    return { value: null, error: "quarter", minutes: totalMinutes };
  }

  return {
    value: roundToTwo(totalMinutes / MINUTES_PER_HOUR),
    error: null,
    minutes: totalMinutes,
  };
}

export function formatPayrollInput(value) {
  if (value === null || value === undefined || value === "") {
    return "";
  }

  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return "";
  }

  return amountFormatter.format(numeric);
}

export function formatHours(value) {
  const numeric = toFiniteNumber(value);
  if (numeric === null) {
    return "–";
  }

  return amountFormatter.format(numeric);
}

export function formatAmount(value) {
  const numeric = toFiniteNumber(value);
  if (numeric === null) {
    return "–";
  }

  return `${amountFormatter.format(numeric)} Kč`;
}

export function formatRate(value) {
  const numeric = toFiniteNumber(value);
  if (numeric === null) {
    return "–";
  }

  return `${rateFormatter.format(numeric)} Kč/h`;
}

export function getEffectiveWeekendRate(record) {
  const hourlyRate = toFiniteNumber(record?.hourly_rate);
  const supplement = toFiniteNumber(record?.weekend_hourly_supplement);

  if (hourlyRate === null || supplement === null) {
    return null;
  }

  return roundToTwo(hourlyRate + supplement);
}

export function hasSecondaryRate(record) {
  const hours = toFiniteNumber(record?.secondary_worked_hours);
  const rate = toFiniteNumber(record?.secondary_hourly_rate);

  return (hours !== null && hours !== 0) || rate !== null;
}

function getQuarterMinuteExample() {
  return "Například 7:15 nebo 7,25.";
}

export function validatePayrollInput(formValues) {
  const values = {};

  for (const field of PAYROLL_NUMERIC_FIELDS) {
    const raw = String(formValues[field.key] ?? "").trim();
    const parser = field.type === "hours" ? parseHourInput : parsePayrollNumber;
    const parsed = parser(raw);

    if (field.optional && raw === "") {
      values[field.key] = null;
      continue;
    }

    if (parsed.error === "quarter") {
      return {
        values: null,
        key: field.key,
        message: `Zadejte ${field.label} v násobcích 15 minut. ${getQuarterMinuteExample()}`,
      };
    }

    if (parsed.error === "format") {
      return {
        values: null,
        key: field.key,
        message: `Zadejte ${field.label} jako číslo.`,
      };
    }

    if (parsed.value < 0) {
      return {
        values: null,
        key: field.key,
        message: `${field.label[0].toUpperCase()}${field.label.slice(1)} nesmí být záporná.`,
      };
    }

    if (parsed.value > MAX_PAYROLL_AMOUNT) {
      return {
        values: null,
        key: field.key,
        message: `${field.label[0].toUpperCase()}${field.label.slice(1)} je příliš vysoká.`,
      };
    }

    values[field.key] = parsed.value;
  }

  const secondaryHours = values.secondary_worked_hours;
  const secondaryRate = values.secondary_hourly_rate;

  if (secondaryRate !== null && secondaryHours <= 0) {
    return {
      values: null,
      key: "secondary_worked_hours",
      message: "Zadejte odpracované hodiny při druhé sazbě větší než 0, nebo druhou sazbu odstraňte.",
    };
  }

  if (secondaryHours > 0 && secondaryRate === null) {
    return {
      values: null,
      key: "secondary_hourly_rate",
      message: "Zadejte druhou hodinovou sazbu, nebo odpracované hodiny při druhé sazbě nastavte na 0.",
    };
  }

  return { values, key: null, message: null };
}

export function getPayrollDefaults(employee, attendanceTotals) {
  const hourlyRate = toFiniteNumber(employee?.hourly_rate);
  const weekdayMinutes = Number(attendanceTotals?.weekdayMinutes ?? 0);
  const weekendMinutes = Number(attendanceTotals?.weekendMinutes ?? 0);

  return {
    worked_hours: roundToTwo(weekdayMinutes / 60),
    weekend_hours: roundToTwo(weekendMinutes / 60),
    hourly_rate: hourlyRate ?? 0,
    weekend_hourly_supplement: hourlyRate === null ? 0 : roundToTwo(hourlyRate * 0.1),
    secondary_worked_hours: 0,
    secondary_hourly_rate: null,
    vacation_pay: 0,
    bonus: 0,
    tax: 0,
  };
}

export function getUnknownAttendanceWarning(count) {
  const total = Number(count) || 0;
  if (total <= 0) {
    return null;
  }

  if (total === 1) {
    return "1 záznam docházky nemá známý odpracovaný čas a nebyl započítán do součtů.";
  }

  if (total >= 2 && total <= 4) {
    return `${total} záznamy docházky nemají známý odpracovaný čas a nebyly započítány do součtů.`;
  }

  return `${total} záznamů docházky nemá známý odpracovaný čas a nebylo započítáno do součtů.`;
}
