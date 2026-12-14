// Attendance detail page: read-only attendance for one employee.

import { requireSession } from "../auth.js";
import {
  aggregateAttendance,
  formatCzechDate,
  formatMinutes,
  formatTime,
  getMonthRange,
  isWeekendDate,
} from "../lib/attendance.js";
import { getEmployeeFullName, populateMonthOptions, populateYearOptions } from "../lib/selection.js";
import { listAttendance } from "../services/attendance.js";
import { getEmployee } from "../services/employees.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const pageTitle = document.querySelector("#attendance-page-title");
const pageLead = document.querySelector("#attendance-page-lead");
const monthSelect = document.querySelector("#attendance-month");
const yearSelect = document.querySelector("#attendance-year");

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
const weekdayTotal = document.querySelector("#attendance-weekday-total");
const weekendTotal = document.querySelector("#attendance-weekend-total");
const totalTotal = document.querySelector("#attendance-total");

let employee = null;
let employeeId = null;
let retryAction = null;
let attendanceToken = 0;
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
  monthSelect.disabled = disabled;
  yearSelect.disabled = disabled;
}

function createCell(value) {
  const cell = document.createElement("td");
  cell.textContent = value;
  return cell;
}

function createAttendanceRow(record) {
  const row = document.createElement("tr");
  row.className = "attendance-row";

  if (isWeekendDate(record.work_date)) {
    row.classList.add("attendance-row--weekend");
  }

  row.append(
    createCell(formatCzechDate(record.work_date)),
    createCell(formatTime(record.arrival_time)),
    createCell(formatTime(record.departure_time)),
    createCell(formatMinutes(record.worked_minutes)),
  );

  return row;
}

function renderAttendance(records) {
  const sorted = [...records].sort((first, second) =>
    String(first.work_date ?? "").localeCompare(String(second.work_date ?? "")),
  );

  if (sorted.length === 0) {
    showEmpty("Vybraný měsíc neobsahuje žádné záznamy docházky.");
    return;
  }

  tableBody.replaceChildren(...sorted.map(createAttendanceRow));

  const totals = aggregateAttendance(sorted);
  weekdayTotal.textContent = formatMinutes(totals.weekdayMinutes);
  weekendTotal.textContent = formatMinutes(totals.weekendMinutes);
  totalTotal.textContent = formatMinutes(totals.totalMinutes);

  showContent();
}

async function loadAttendance() {
  if (!employeeId) {
    showError("Zaměstnanec nebyl nalezen.", null);
    return;
  }

  const token = (attendanceToken += 1);
  let range;

  try {
    range = getMonthRange(Number(yearSelect.value), Number(monthSelect.value));
  } catch {
    showError("Zvolte platný měsíc a rok.", null);
    return;
  }

  showLoading("Načítání záznamů docházky…");

  try {
    const records = await listAttendance(employeeId, range.start, range.endExclusive);

    if (token !== attendanceToken) {
      return;
    }

    renderAttendance(records);
  } catch (error) {
    if (token !== attendanceToken) {
      return;
    }

    showError(
      getLoadErrorMessage("Záznamy docházky se nepodařilo načíst.", error),
      isSessionExpired(error) ? null : loadAttendance,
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

monthSelect.addEventListener("change", () => {
  if (!isBusy) {
    hideNotice();
    loadAttendance();
  }
});

yearSelect.addEventListener("change", () => {
  if (!isBusy) {
    hideNotice();
    loadAttendance();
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

  populateMonthOptions(monthSelect);
  populateYearOptions(yearSelect);
  setControlsDisabled(true);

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
    await loadAttendance();
  } catch (error) {
    isBusy = false;
    setControlsDisabled(true);
    showError(getLoadErrorMessage("Zaměstnance se nepodařilo načíst.", error), isSessionExpired(error) ? null : init);
  }
}

init();
