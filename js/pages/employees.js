// Employee listing page.

import { requireSession } from "../auth.js";
import { sortCompaniesForSelect } from "../lib/selection.js";
import { normalizeForSearch } from "../lib/text.js";
import { listCompanies, listEmployees } from "../services/employees.js";

const searchInput = document.querySelector("#employee-search");
const companyFilter = document.querySelector("#company-filter");
const activeOnlyInput = document.querySelector("#active-only");
const countLabel = document.querySelector("#employee-count");
const tableBody = document.querySelector("#employee-rows");
const sortButtons = Array.from(document.querySelectorAll("[data-sort]"));

const czechCollator = new Intl.Collator("cs");
const hourlyRateFormatter = new Intl.NumberFormat("cs-CZ", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const SORT_ACCESSORS = {
  first_name: (employee) => employee.first_name ?? "",
  last_name: (employee) => employee.last_name ?? "",
  company: (employee) => employee.company?.name ?? "",
};

const UNASSIGNED_COMPANY = "__unassigned__";

let employees = [];
let companies = [];
let hasLoaded = false;
let sortKey = "last_name";
let sortDirection = "asc";

function getSearchText(employee) {
  const firstName = employee.first_name ?? "";
  const lastName = employee.last_name ?? "";
  const phone = employee.phone ?? "";

  return normalizeForSearch(
    [
      firstName,
      lastName,
      `${firstName} ${lastName}`,
      `${lastName} ${firstName}`,
      employee.email ?? "",
      phone,
      phone.replace(/\D/g, ""),
    ].join(" "),
  );
}

function getFilteredEmployees() {
  const query = normalizeForSearch(searchInput.value);
  const companyId = companyFilter.value;
  const activeOnly = activeOnlyInput.checked;

  return employees.filter((employee) => {
    if (companyId === UNASSIGNED_COMPANY) {
      if (employee.company_id != null) {
        return false;
      }
    } else if (companyId && employee.company_id !== companyId) {
      return false;
    }

    if (activeOnly && !employee.is_active) {
      return false;
    }

    if (!query) {
      return true;
    }

    return getSearchText(employee).includes(query);
  });
}

function getHourlyRate(employee) {
  if (employee.hourly_rate === null || employee.hourly_rate === undefined) {
    return null;
  }

  const rate = Number(employee.hourly_rate);
  return Number.isFinite(rate) ? rate : null;
}

function sortEmployees(rows) {
  const direction = sortDirection === "asc" ? 1 : -1;

  return [...rows].sort((first, second) => {
    let comparison;

    if (sortKey === "hourly_rate") {
      const firstRate = getHourlyRate(first);
      const secondRate = getHourlyRate(second);

      // Employees without a rate stay last in both directions.
      if (firstRate === null && secondRate !== null) {
        return 1;
      }

      if (secondRate === null && firstRate !== null) {
        return -1;
      }

      comparison = firstRate === null ? 0 : (firstRate - secondRate) * direction;
    } else {
      const accessor = SORT_ACCESSORS[sortKey];
      comparison = czechCollator.compare(String(accessor(first)), String(accessor(second)));
      comparison *= direction;
    }

    if (comparison === 0) {
      comparison =
        czechCollator.compare(first.last_name ?? "", second.last_name ?? "") ||
        czechCollator.compare(first.first_name ?? "", second.first_name ?? "");
    }

    return comparison;
  });
}



function getCountText(count) {
  let noun = "zaměstnanců";

  if (count === 1) {
    noun = "zaměstnanec";
  } else if (count >= 2 && count <= 4) {
    noun = "zaměstnanci";
  }

  return `Nalezeno: ${count} ${noun}`;
}

function formatHourlyRate(value) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  const rate = Number(value);

  if (!Number.isFinite(rate)) {
    return "—";
  }

  return `${hourlyRateFormatter.format(rate)} Kč/h`;
}

function createOption(value, label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

function renderCompanyOptions() {
  const selectedCompanyId = companyFilter.value;
  const sortedCompanies = sortCompaniesForSelect(companies);

  const options = [createOption("", "Všechny firmy")];

  for (const company of sortedCompanies) {
    options.push(createOption(company.id, company.name ?? ""));
  }

  options.push(createOption(UNASSIGNED_COMPANY, "Nezařazeno"));

  companyFilter.replaceChildren(...options);

  if (selectedCompanyId === UNASSIGNED_COMPANY) {
    companyFilter.value = UNASSIGNED_COMPANY;
  } else if (companies.some((company) => company.id === selectedCompanyId)) {
    companyFilter.value = selectedCompanyId;
  }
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

function createEmployeeRow(employee) {
  const row = document.createElement("tr");
  row.className = employee.is_active ? "data-table__row" : "data-table__row data-table__row--inactive";

  const detailUrl = `employee.html?id=${encodeURIComponent(employee.id)}`;
  const fullName = [employee.first_name, employee.last_name].filter(Boolean).join(" ");

  row.append(
    createCell(employee.first_name ?? ""),
    createCell(employee.last_name ?? ""),
    createCell(employee.phone || "–"),
    createCell(employee.company?.name || "–"),
    createCell(formatHourlyRate(employee.hourly_rate)),
    createStatusCell(employee.is_active === true),
  );

  const actionCell = document.createElement("td");
  actionCell.className = "table__actions";
  const button = document.createElement("button");
  button.type = "button";
  button.className = "btn btn--secondary btn--compact";
  button.textContent = "Detail";
  button.setAttribute("aria-label", fullName ? `Otevřít detail zaměstnance ${fullName}` : "Otevřít detail zaměstnance");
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

function createStateRow(message) {
  const row = document.createElement("tr");
  const cell = document.createElement("td");
  cell.className = "table__state";
  cell.colSpan = 7;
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
  cell.colSpan = 7;

  const message = document.createElement("p");
  message.textContent = "Zaměstnance se nepodařilo načíst. Zkuste to znovu.";

  const retryButton = document.createElement("button");
  retryButton.type = "button";
  retryButton.className = "btn btn--primary";
  retryButton.textContent = "Zkusit znovu";
  retryButton.addEventListener("click", () => loadEmployees());

  cell.append(message, retryButton);
  row.append(cell);
  tableBody.replaceChildren(row);
}

function updateSortState() {
  for (const button of sortButtons) {
    const column = button.dataset.sort;
    const header = button.closest("th");
    const arrow = button.querySelector(".table-sort__arrow");
    const isActive = column === sortKey;

    header.setAttribute(
      "aria-sort",
      isActive ? (sortDirection === "asc" ? "ascending" : "descending") : "none",
    );

    if (arrow) {
      arrow.textContent = isActive ? (sortDirection === "asc" ? "↑" : "↓") : "";
    }
  }
}

function render() {
  updateSortState();

  if (!hasLoaded) {
    return;
  }

  const visibleEmployees = sortEmployees(getFilteredEmployees());

  if (visibleEmployees.length === 0) {
    const message =
      employees.length === 0
        ? "Zatím nejsou evidováni žádní zaměstnanci."
        : "Žádný zaměstnanec neodpovídá zadaným filtrům.";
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
    const [employeeRows, companyRows] = await Promise.all([
      listEmployees(),
      listCompanies(),
    ]);

    employees = employeeRows;
    companies = companyRows;
    hasLoaded = true;

    renderCompanyOptions();
    render();
  } catch {
    employees = [];
    companies = [];
    showErrorState();
  }
}

for (const button of sortButtons) {
  button.addEventListener("click", () => {
    const nextSortKey = button.dataset.sort;

    if (sortKey === nextSortKey) {
      sortDirection = sortDirection === "asc" ? "desc" : "asc";
    } else {
      sortKey = nextSortKey;
      sortDirection = "asc";
    }

    render();
  });
}

searchInput.addEventListener("input", render);
companyFilter.addEventListener("change", render);
activeOnlyInput.addEventListener("change", render);

updateSortState();

async function init() {
  const session = await requireSession();

  if (!session) {
    return;
  }

  await loadEmployees();
}

init();
