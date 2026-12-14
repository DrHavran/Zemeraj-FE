// Shared employee and period selection helpers used by attendance and payroll.

import { normalizeForSearch } from "./text.js";

const czechCollator = new Intl.Collator("cs");
const monthFormatter = new Intl.DateTimeFormat("cs-CZ", {
  month: "long",
  timeZone: "UTC",
});

const COMPANY_ORDER = ["Archevia", "Ekocentrum", "Hospoda", "Bez papírů"];


const YEAR_RANGE_BACK = 10;
const YEAR_RANGE_FORWARD = 1;

export function createOption(value, label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function getEmployeeFullName(employee) {
  return (
    [employee?.first_name, employee?.last_name].filter(Boolean).join(" ") ||
    "Zaměstnanec"
  );
}

export function getEmployeeLabel(employee) {
  const name = [employee.last_name, employee.first_name].filter(Boolean).join(" ");
  return employee.is_active ? name : `${name} (neaktivní)`;
}

export function getEmployeeSearchText(employee) {
  const firstName = employee.first_name ?? "";
  const lastName = employee.last_name ?? "";

  return normalizeForSearch(
    [
      firstName,
      lastName,
      `${firstName} ${lastName}`,
      `${lastName} ${firstName}`,
    ].join(" "),
  );
}

export function filterEmployeesByName(employees, query) {
  const normalizedQuery = normalizeForSearch(query);

  if (!normalizedQuery) {
    return employees;
  }

  return employees.filter((employee) =>
    getEmployeeSearchText(employee).includes(normalizedQuery),
  );
}

export function sortEmployeesBySurname(employees) {
  return [...employees].sort(
    (first, second) =>
      czechCollator.compare(first.last_name ?? "", second.last_name ?? "") ||
      czechCollator.compare(first.first_name ?? "", second.first_name ?? ""),
  );
}

export function sortCompaniesForSelect(companies) {
  return [...companies].sort((first, second) => {
    const firstIndex = COMPANY_ORDER.indexOf(first?.name ?? "");
    const secondIndex = COMPANY_ORDER.indexOf(second?.name ?? "");
    const firstRank = firstIndex === -1 ? Number.MAX_SAFE_INTEGER : firstIndex;
    const secondRank = secondIndex === -1 ? Number.MAX_SAFE_INTEGER : secondIndex;

    if (firstRank !== secondRank) {
      return firstRank - secondRank;
    }

    return (
      czechCollator.compare(first?.name ?? "", second?.name ?? "") ||
      String(first?.id ?? "").localeCompare(String(second?.id ?? ""))
    );
  });
}

export function getMonthLabel(month) {
  const normalizedMonth = Number(month);

  if (!Number.isInteger(normalizedMonth) || normalizedMonth < 1 || normalizedMonth > 12) {
    return "";
  }

  return capitalize(
    monthFormatter.format(new Date(Date.UTC(2020, normalizedMonth - 1, 1))),
  );
}

export function getPeriodLabel(month, year) {
  return `${getMonthLabel(month)} ${year}`;
}

export function populateMonthOptions(select) {
  const currentMonth = new Date().getMonth() + 1;
  const options = [];

  for (let month = 1; month <= 12; month += 1) {
    options.push(createOption(String(month), getMonthLabel(month)));
  }

  select.replaceChildren(...options);
  select.value = String(currentMonth);
}

export function populateYearOptions(select) {
  const currentYear = new Date().getFullYear();
  const firstYear = currentYear - YEAR_RANGE_BACK;
  const lastYear = currentYear + YEAR_RANGE_FORWARD;
  const options = [];

  for (let year = lastYear; year >= firstYear; year -= 1) {
    options.push(createOption(String(year), String(year)));
  }

  select.replaceChildren(...options);
  select.value = String(currentYear);
}
