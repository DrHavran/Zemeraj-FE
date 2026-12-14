// Payroll list page: search employees and open payroll detail.

import { requireSession } from "../auth.js";
import { filterEmployeesByName, sortEmployeesBySurname } from "../lib/selection.js";
import { listEmployees } from "../services/employees.js";

const searchInput = document.querySelector("#payroll-employee-search");
const activeOnlyInput = document.querySelector("#payroll-active-only");
const countLabel = document.querySelector("#payroll-count");
const tableBody = document.querySelector("#payroll-employee-rows");

let employees = [];
let hasLoaded = false;

function getCountText(count) {
  let noun = "zaměstnanců";
  if (count === 1) {
    noun = "zaměstnanec";
  } else if (count >= 2 && count <= 4) {
    noun = "zaměstnanci";
  }
  return `Nalezeno: ${count} ${noun}`;
}

function createCell(value) {
  const cell = document.createElement("td");
  cell.textContent = value;
  return cell;
}

function createStatusCell(isActive) {
  const cell = document.createElement("td");
  const badge = document.createElement("span");
  badge.className = `status-badge ${isActive ? "status-badge--active" : "status-badge--inactive"}`;
  badge.textContent = isActive ? "Aktivní" : "Neaktivní";
  cell.append(badge);
  return cell;
}

function createStateRow(message) {
  const row = document.createElement("tr");
  const cell = document.createElement("td");
  cell.className = "table__state";
  cell.colSpan = 5;
  cell.textContent = message;
  row.append(cell);
  return row;
}

function showLoadingState() {
  tableBody.replaceChildren(createStateRow("Načítání zaměstnanců…"));
}

function showErrorState() {
  const row = document.createElement("tr");
  const cell = document.createElement("td");
  cell.className = "table__state";
  cell.colSpan = 5;

  const message = document.createElement("p");
  message.textContent = "Zaměstnance se nepodařilo načíst. Zkuste to znovu.";

  const retryButton = document.createElement("button");
  retryButton.type = "button";
  retryButton.className = "btn btn--primary";
  retryButton.textContent = "Zkusit znovu";
  retryButton.addEventListener("click", () => {
    loadEmployees();
  });

  cell.append(message, retryButton);
  row.append(cell);
  tableBody.replaceChildren(row);
}

function getFilteredEmployees() {
  const query = searchInput.value;
  const activeOnly = activeOnlyInput.checked;

  return filterEmployeesByName(employees, query).filter((employee) => {
    if (activeOnly && !employee.is_active) {
      return false;
    }
    return true;
  });
}

function createEmployeeRow(employee) {
  const row = document.createElement("tr");
  row.className = employee.is_active ? "data-table__row" : "data-table__row data-table__row--inactive";

  const detailUrl = `payroll-detail.html?employeeId=${encodeURIComponent(employee.id)}`;
  const fullName = [employee.first_name, employee.last_name].filter(Boolean).join(" ");

  row.append(
    createCell(employee.first_name ?? ""),
    createCell(employee.last_name ?? ""),
    createCell(employee.company?.name || "–"),
    createStatusCell(employee.is_active === true),
  );

  const actionCell = document.createElement("td");
  actionCell.className = "table__actions";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn--primary btn--compact";
  button.textContent = "Otevřít výkazy";
  button.setAttribute("aria-label", fullName ? `Otevřít mzdové výkazy zaměstnance ${fullName}` : "Otevřít mzdové výkazy");
  button.addEventListener("click", () => {
    window.location.href = detailUrl;
  });
  actionCell.append(button);
  row.append(actionCell);

  row.addEventListener("click", (event) => {
    if (event.target.closest("a, button")) {
      return;
    }
    window.location.href = detailUrl;
  });

  return row;
}

function render() {
  if (!hasLoaded) {
    return;
  }

  const visibleEmployees = getFilteredEmployees();

  if (visibleEmployees.length === 0) {
    const message = employees.length === 0
      ? "Zatím nejsou evidováni žádní zaměstnanci."
      : "Žádný zaměstnanec neodpovídá hledání.";
    tableBody.replaceChildren(createStateRow(message));
  } else {
    tableBody.replaceChildren(...visibleEmployees.map(createEmployeeRow));
  }

  countLabel.textContent = getCountText(visibleEmployees.length);
  countLabel.hidden = false;
}

async function loadEmployees() {
  hasLoaded = false;
  countLabel.hidden = true;
  showLoadingState();

  try {
    const rows = await listEmployees();
    employees = sortEmployeesBySurname(rows);
    // keep company objects as-is; no company filter on this page
    hasLoaded = true;
    render();
  } catch {
    employees = [];
    showErrorState();
  }
}

searchInput.addEventListener("input", render);
activeOnlyInput.addEventListener("change", render);

async function init() {
  const session = await requireSession();
  if (!session) {
    return;
  }

  // Compatibility: old links used payroll.html?employeeId=...
  const rawId = new URLSearchParams(window.location.search).get("employeeId");
  const trimmedId = rawId ? rawId.trim() : "";
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (trimmedId && uuidPattern.test(trimmedId)) {
    window.location.replace(`payroll-detail.html?employeeId=${encodeURIComponent(trimmedId.toLowerCase())}`);
    return;
  }

  await loadEmployees();
}

init();
