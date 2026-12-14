// Attendance detail page: read-only attendance for one employee.

import { requireSession } from "../auth.js";
import {
  aggregateAttendance,
  countUnknownWorkedMinutesRecords,
  formatCzechDate,
  formatMinutes,
  formatTime,
  getMonthRange,
  isIncompleteAttendanceRecord,
  isWeekendDate,
} from "../lib/attendance.js";
import { formatAmount } from "../lib/payroll.js";
import { getEmployeeFullName, getMonthLabel, populateYearOptions } from "../lib/selection.js";
import { listAttendance } from "../services/attendance.js";
import { getEmployee } from "../services/employees.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const pageTitle = document.querySelector("#attendance-page-title");
const pageLead = document.querySelector("#attendance-page-lead");
const yearSelect = document.querySelector("#attendance-year");
const monthOverview = document.querySelector("#attendance-month-overview");
const yearTotal = document.querySelector("#attendance-year-total");

const notice = document.querySelector("#attendance-notice");
const loadingPanel = document.querySelector("#attendance-loading");
const loadingMessage = document.querySelector("#attendance-loading-message");
const errorPanel = document.querySelector("#attendance-error");
const errorMessage = document.querySelector("#attendance-error-message");
const retryButton = document.querySelector("#attendance-retry");
const emptyPanel = document.querySelector("#attendance-empty");
const emptyMessage = document.querySelector("#attendance-empty-message");
const contentPanel = document.querySelector("#attendance-content");
const tableBody = document.querySelector("#attendance-rows");
const warning = document.querySelector("#attendance-warning");
const weekdayTotal = document.querySelector("#attendance-weekday-total");
const weekendTotal = document.querySelector("#attendance-weekend-total");
const totalTotal = document.querySelector("#attendance-total");
const earningsItem = document.querySelector("#attendance-earnings-item");
const earningsTotal = document.querySelector("#attendance-earnings-total");

let employee = null;
let employeeId = null;
let selectedMonth = new Date().getMonth() + 1;
let yearRecords = [];
let retryAction = null;
let attendanceToken = 0;
let yearToken = 0;
let isBusy = false;

function isSessionExpired(error) {
  return error?.status === 401 || error?.code === "PGRST301";
}

function getLoadErrorMessage(prefix, error) {
  if (isSessionExpired(error)) {
    return "Platnost přihlášení vypršela. Přihlaste se znovu.";
  }

  if (
    !navigator.onLine ||
    error?.name === "TypeError" ||
    error?.name === "AuthRetryableFetchError" ||
    error?.status === 0 ||
    error?.status >= 500
  ) {
    return `${prefix} Zkontrolujte připojení a zkuste to znovu.`;
  }

  return `${prefix} Zkuste to znovu.`;
}

function showNotice(message) {
  notice.textContent = message;
  notice.hidden = false;
}

function hideNotice() {
  notice.hidden = true;
  notice.textContent = "";
}

function showLoading(message) {
  loadingMessage.textContent = message;
  loadingPanel.hidden = false;
  errorPanel.hidden = true;
  emptyPanel.hidden = true;
  contentPanel.hidden = true;
}

function showError(message, retry) {
  retryAction = typeof retry === "function" ? retry : null;
  loadingPanel.hidden = true;
  emptyPanel.hidden = true;
  contentPanel.hidden = true;
  errorMessage.textContent = message;
  retryButton.hidden = retryAction === null;
  errorPanel.hidden = false;
}

function showEmpty(message) {
  retryAction = null;
  loadingPanel.hidden = true;
  errorPanel.hidden = true;
  contentPanel.hidden = true;
  emptyMessage.textContent = message;
  emptyPanel.hidden = false;
}

function showContent() {
  retryAction = null;
  loadingPanel.hidden = true;
  errorPanel.hidden = true;
  emptyPanel.hidden = true;
  contentPanel.hidden = false;
}

function setControlsDisabled(disabled) {
  yearSelect.disabled = disabled;
}

function createCell(value) {
  const cell = document.createElement("td");
  cell.textContent = value;
  return cell;
}

function getUnknownHoursWarningText(count) {
  if (count === 1) {
    return "1 záznam docházky má neznámý odpracovaný čas a není započítán do součtů.";
  }

  if (count >= 2 && count <= 4) {
    return `${count} záznamy docházky mají neznámý odpracovaný čas a nejsou započítány do součtů.`;
  }

  return `${count} záznamů docházky má neznámý odpracovaný čas a není započítáno do součtů.`;
}

function createAttendanceRow(record) {
  const row = document.createElement("tr");
  row.className = "attendance-row";

  if (isIncompleteAttendanceRecord(record)) {
    row.classList.add("attendance-row--incomplete");
  }

  row.append(
    createCell(formatCzechDate(record.work_date)),
    createCell(formatTime(record.arrival_time)),
    createCell(formatTime(record.departure_time)),
    createCell(formatMinutes(record.worked_minutes)),
  );

  return row;
}

function getRecordsForMonth(records, month) {
  return records.filter((record) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(record?.work_date ?? ""));
    if (!match) {
      return false;
    }
    return Number(match[2]) === month;
  });
}

function renderMonthOverview() {
  monthOverview.replaceChildren();

  const monthsWithRecords = new Set();
  for (const record of yearRecords) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(record?.work_date ?? ""));
    if (match) {
      monthsWithRecords.add(Number(match[2]));
    }
  }

  for (let month = 1; month <= 12; month += 1) {
    const button = document.createElement("button");
    const hasRecords = monthsWithRecords.has(month);
    const isSelected = selectedMonth === month;

    button.type = "button";
    button.className = `payroll-month-pill${hasRecords ? " is-filled" : ""}${isSelected ? " is-selected" : ""}`;
    button.textContent = getMonthLabel(month);
    button.title = hasRecords ? "Měsíc obsahuje záznamy docházky" : "Měsíc neobsahuje záznamy docházky";
    button.disabled = isBusy;

    button.addEventListener("click", () => {
      if (isBusy) {
        return;
      }
      selectedMonth = month;
      hideNotice();
      renderMonthOverview();
      renderSelectedMonth();
    });

    monthOverview.append(button);
  }
}

function formatKnownMinutes(totalMinutes, recordCount, unknownCount) {
  if (recordCount > 0 && unknownCount === recordCount) {
    return "–";
  }
  return formatMinutes(totalMinutes);
}

function renderYearTotals() {
  const totals = aggregateAttendance(yearRecords);
  yearTotal.textContent = formatKnownMinutes(totals.totalMinutes, yearRecords.length, totals.unknownWorkedMinutesCount);
}

function renderSelectedMonth() {
  const records = getRecordsForMonth(yearRecords, selectedMonth);
  const sorted = [...records].sort((first, second) =>
    String(first.work_date ?? "").localeCompare(String(second.work_date ?? "")),
  );

  if (sorted.length === 0) {
    showEmpty("Vybraný měsíc neobsahuje žádné záznamy docházky.");
    return;
  }

  tableBody.replaceChildren(...sorted.map(createAttendanceRow));

  const totals = aggregateAttendance(sorted);
  const unknownCount = countUnknownWorkedMinutesRecords(sorted);
  const allUnknown = sorted.length > 0 && unknownCount === sorted.length;

  weekdayTotal.textContent = allUnknown ? "–" : formatMinutes(totals.weekdayMinutes);
  weekendTotal.textContent = allUnknown ? "–" : formatMinutes(totals.weekendMinutes);
  totalTotal.textContent = allUnknown ? "–" : formatMinutes(totals.totalMinutes);

  warning.hidden = unknownCount === 0;
  warning.textContent = unknownCount === 0 ? "" : getUnknownHoursWarningText(unknownCount);

  const hourlyRate = Number(employee?.hourly_rate);
  if (Number.isFinite(hourlyRate)) {
    if (allUnknown) {
      earningsTotal.textContent = "–";
    } else {
      const earnings = (totals.totalMinutes / 60) * hourlyRate;
      earningsTotal.textContent = formatAmount(Math.round((earnings + Number.EPSILON) * 100) / 100);
    }
    earningsItem.hidden = false;
  } else {
    earningsTotal.textContent = "–";
    earningsItem.hidden = true;
  }

  showContent();
}

async function loadAttendanceYear() {
  if (!employeeId) {
    showError("Zaměstnanec nebyl nalezen.", null);
    return;
  }

  const token = (yearToken += 1);
  const year = Number(yearSelect.value);
  let range;

  try {
    range = {
      start: `${year}-01-01`,
      endExclusive: `${year + 1}-01-01`,
    };
    // Validate year.
    if (!Number.isInteger(year) || year < 1900) {
      throw new RangeError("Invalid year");
    }
  } catch {
    showError("Zvolte platný rok.", null);
    return;
  }

  showLoading("Načítání záznamů docházky…");

  try {
    const records = await listAttendance(employeeId, range.start, range.endExclusive);

    if (token !== yearToken) {
      return;
    }

    yearRecords = records;
    renderMonthOverview();
    renderYearTotals();
    renderSelectedMonth();
  } catch (error) {
    if (token !== yearToken) {
      return;
    }

    showError(
      getLoadErrorMessage("Záznamy docházky se nepodařilo načíst.", error),
      isSessionExpired(error) ? null : loadAttendanceYear,
    );
  }
}

async function loadEmployee() {
  employee = await getEmployee(employeeId);
  if (!employee) {
    showError("Zaměstnanec nebyl nalezen. Otevřete docházku ze seznamu zaměstnanců.", null);
    return false;
  }

  const fullName = getEmployeeFullName(employee);
  pageTitle.textContent = fullName;
  pageLead.textContent = `Přehled docházky zaměstnance ${fullName}.`;
  document.title = `Docházka – ${fullName} – ZEMĚRÁJ`;
  return true;
}

yearSelect.addEventListener("change", () => {
  if (!isBusy) {
    hideNotice();
    loadAttendanceYear();
  }
});

retryButton.addEventListener("click", () => {
  if (retryAction) {
    retryAction();
  }
});

async function init() {
  const session = await requireSession();
  if (!session) {
    return;
  }

  populateYearOptions(yearSelect);
  setControlsDisabled(true);
  renderMonthOverview();

  const rawId = new URLSearchParams(window.location.search).get("employeeId");
  const trimmedId = rawId ? rawId.trim() : "";

  if (!trimmedId || !UUID_PATTERN.test(trimmedId)) {
    showError("Odkaz na zaměstnance není platný. Otevřete docházku ze seznamu zaměstnanců.", null);
    return;
  }

  employeeId = trimmedId.toLowerCase();
  showLoading("Načítání zaměstnance…");

  try {
    isBusy = true;
    const loaded = await loadEmployee();
    if (!loaded) {
      return;
    }
    setControlsDisabled(false);
    isBusy = false;
    await loadAttendanceYear();
  } catch (error) {
    isBusy = false;
    setControlsDisabled(true);
    showError(getLoadErrorMessage("Zaměstnance se nepodařilo načíst.", error), isSessionExpired(error) ? null : init);
  }
}

init();
