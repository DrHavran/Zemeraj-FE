// Attendance page: employee, month and year selection with a read-only day table.

import { requireSession } from "../auth.js";
import {
  aggregateAttendance,
  formatCzechDate,
  formatMinutes,
  formatTime,
  getMonthRange,
  isWeekendDate,
} from "../lib/attendance.js";
import {
  createOption,
  filterEmployeesByName,
  getEmployeeLabel,
  populateMonthOptions,
  populateYearOptions,
  sortEmployeesBySurname,
} from "../lib/selection.js";
import { listAttendance } from "../services/attendance.js";
import { listEmployees } from "../services/employees.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const searchInput = document.querySelector("#attendance-employee-search");
const employeeSelect = document.querySelector("#attendance-employee");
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

let employees = [];
let selectedEmployeeId = null;
let linkedEmployeeId = null;
let pendingNotice = "";
let retryAction = null;
let attendanceToken = 0;

function renderEmployeeOptions() {
  const selectedId = employeeSelect.value;
  const filtered = filterEmployeesByName(employees, searchInput.value);
  const options = [createOption("", "Vyberte zaměstnance")];

  for (const employee of filtered) {
    options.push(createOption(employee.id, getEmployeeLabel(employee)));
  }

  employeeSelect.replaceChildren(...options);

  if (filtered.some((employee) => employee.id === selectedId)) {
    employeeSelect.value = selectedId;
  }
}

function setControlsDisabled(disabled) {
  searchInput.disabled = disabled;
  employeeSelect.disabled = disabled;
  monthSelect.disabled = disabled;
  yearSelect.disabled = disabled;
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
  // Sort ISO date strings ascending; no dates are invented for missing days.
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
  if (!selectedEmployeeId) {
    showEmpty("Vyberte zaměstnance.");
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
    const records = await listAttendance(
      selectedEmployeeId,
      range.start,
      range.endExclusive,
    );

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

function selectLinkedEmployee() {
  if (!linkedEmployeeId) {
    return;
  }

  const employee = employees.find((item) => item.id === linkedEmployeeId);

  if (!employee) {
    showNotice("Zaměstnanec z odkazu nebyl nalezen. Vyberte zaměstnance ze seznamu.");
    return;
  }

  hideNotice();
  employeeSelect.value = employee.id;
  selectedEmployeeId = employee.id;
  loadAttendance();
}

async function loadEmployees() {
  setControlsDisabled(true);
  showLoading("Načítání zaměstnanců…");

  try {
    const rows = await listEmployees();

    employees = sortEmployeesBySurname(rows);

    setControlsDisabled(false);
    renderEmployeeOptions();

    if (employees.length === 0) {
      showEmpty("Zatím nejsou evidováni žádní zaměstnanci.");
      return;
    }

    if (pendingNotice) {
      showNotice(pendingNotice);
      pendingNotice = "";
    }

    selectLinkedEmployee();

    if (!selectedEmployeeId) {
      showEmpty("Vyberte zaměstnance.");
    }
  } catch (error) {
    setControlsDisabled(true);
    showError(
      getLoadErrorMessage("Zaměstnance se nepodařilo načíst.", error),
      isSessionExpired(error) ? null : loadEmployees,
    );
  }
}

employeeSelect.addEventListener("change", () => {
  selectedEmployeeId = employeeSelect.value || null;
  hideNotice();

  if (selectedEmployeeId) {
    loadAttendance();
    return;
  }

  attendanceToken += 1;
  showEmpty("Vyberte zaměstnance.");
});

searchInput.addEventListener("input", () => {
  renderEmployeeOptions();
  const nextSelectedId = employeeSelect.value || null;

  if (nextSelectedId !== selectedEmployeeId) {
    selectedEmployeeId = nextSelectedId;
    attendanceToken += 1;

    if (selectedEmployeeId) {
      loadAttendance();
      return;
    }
  }

  if (selectedEmployeeId) {
    return;
  }

  if (employees.length > 0 && filterEmployeesByName(employees, searchInput.value).length === 0) {
    showEmpty("Žádný zaměstnanec neodpovídá hledání.");
  } else {
    showEmpty("Vyberte zaměstnance.");
  }
});

monthSelect.addEventListener("change", () => {
  if (selectedEmployeeId) {
    loadAttendance();
  }
});

yearSelect.addEventListener("change", () => {
  if (selectedEmployeeId) {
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

  const rawId = new URLSearchParams(window.location.search).get("employeeId");
  const trimmedId = rawId ? rawId.trim() : "";

  if (trimmedId) {
    if (UUID_PATTERN.test(trimmedId)) {
      linkedEmployeeId = trimmedId.toLowerCase();
    } else {
      pendingNotice = "Odkaz na zaměstnance není platný. Vyberte zaměstnance ze seznamu.";
    }
  }

  await loadEmployees();
}

init();
