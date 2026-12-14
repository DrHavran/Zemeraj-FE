// Shared attendance helpers: date ranges, formatting and monthly aggregation.
// Date handling uses UTC parts so work_date values cannot shift across timezones.

const dateFormatter = new Intl.DateTimeFormat("cs-CZ", {
  day: "numeric",
  month: "numeric",
  year: "numeric",
  timeZone: "UTC",
});

function parseDate(dateString) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateString ?? ""));

  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));

  // Reject impossible dates such as 2026-02-30.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

export function isWeekendDate(dateString) {
  const date = parseDate(dateString);

  if (!date) {
    return false;
  }

  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

export function formatCzechDate(dateString) {
  const date = parseDate(dateString);

  if (!date) {
    return "–";
  }

  return dateFormatter.format(date);
}

export function formatTime(value) {
  if (value === null || value === undefined || value === "") {
    return "–";
  }

  const match = /^(\d{1,2}):(\d{2})/.exec(String(value));

  if (!match) {
    return "–";
  }

  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

// Formats whole minutes as H:mm, for example 450 -> "7:30".
// Null/empty/invalid values are unknown and must stay unknown (never 0:00).
export function formatMinutes(totalMinutes) {
  if (
    totalMinutes === null ||
    totalMinutes === undefined ||
    totalMinutes === ""
  ) {
    return "–";
  }

  const numeric = Number(totalMinutes);

  if (!Number.isFinite(numeric)) {
    return "–";
  }

  const total = Math.trunc(numeric);
  const sign = total < 0 ? "−" : "";
  const absolute = Math.abs(total);

  return `${sign}${Math.floor(absolute / 60)}:${String(absolute % 60).padStart(2, "0")}`;
}

// Returns an inclusive first day of the month and an exclusive first day of the
// following month. Handles the December-to-January transition.
export function getMonthRange(year, month) {
  const normalizedYear = Number(year);
  const normalizedMonth = Number(month);

  if (
    !Number.isInteger(normalizedYear) ||
    !Number.isInteger(normalizedMonth) ||
    normalizedMonth < 1 ||
    normalizedMonth > 12
  ) {
    throw new RangeError("Invalid month range");
  }

  const nextYear = normalizedMonth === 12 ? normalizedYear + 1 : normalizedYear;
  const nextMonth = normalizedMonth === 12 ? 1 : normalizedMonth + 1;

  return {
    start: `${normalizedYear}-${String(normalizedMonth).padStart(2, "0")}-01`,
    endExclusive: `${nextYear}-${String(nextMonth).padStart(2, "0")}-01`,
  };
}

export function isIncompleteAttendanceRecord(record) {
  return (
    record?.arrival_time === null ||
    record?.arrival_time === undefined ||
    record?.arrival_time === "" ||
    record?.departure_time === null ||
    record?.departure_time === undefined ||
    record?.departure_time === "" ||
    record?.worked_minutes === null ||
    record?.worked_minutes === undefined ||
    record?.worked_minutes === ""
  );
}

export function countUnknownWorkedMinutesRecords(records) {
  return records.filter((record) => {
    const value = record?.worked_minutes;
    return value === null || value === undefined || value === "" || !Number.isFinite(Number(value));
  }).length;
}

// Sums stored worked_minutes values; never recalculates them from times.
// Null/unknown durations are excluded from totals and counted separately.
export function aggregateAttendance(records) {
  let weekdayMinutes = 0;
  let weekendMinutes = 0;
  let unknownWorkedMinutesCount = 0;

  for (const record of records) {
    const raw = record?.worked_minutes;

    if (raw === null || raw === undefined || raw === "") {
      unknownWorkedMinutesCount += 1;
      continue;
    }

    const minutes = Number(raw);

    if (!Number.isFinite(minutes)) {
      unknownWorkedMinutesCount += 1;
      continue;
    }

    const value = Math.trunc(minutes);

    if (isWeekendDate(record.work_date)) {
      weekendMinutes += value;
    } else {
      weekdayMinutes += value;
    }
  }

  return {
    weekdayMinutes,
    weekendMinutes,
    totalMinutes: weekdayMinutes + weekendMinutes,
    unknownWorkedMinutesCount,
  };
}
