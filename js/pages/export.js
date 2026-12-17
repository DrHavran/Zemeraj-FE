// Export page: builds an Excel workbook from saved monthly payroll records.

import { requireSession } from "../auth.js";
import { getMonthLabel, populateYearOptions, sortCompaniesForSelect } from "../lib/selection.js";
import { downloadOriginalPayrollWorkbook, downloadPayrollWorkbook } from "../lib/excel.js";
import { listCompanies } from "../services/employees.js";
import { listPayrollRecordsForExport } from "../services/export.js";

const czechCollator = new Intl.Collator("cs");

const yearSelect = document.querySelector("#export-year");
const periodYearRadio = document.querySelector("#export-period-year");
const periodMonthsRadio = document.querySelector("#export-period-months");
const monthsPanel = document.querySelector("#export-months-panel");
const monthsGrid = document.querySelector("#export-months-grid");
const monthsAllButton = document.querySelector("#export-months-all");
const monthsNoneButton = document.querySelector("#export-months-none");
const companiesList = document.querySelector("#export-companies-list");
const companiesAllButton = document.querySelector("#export-companies-all");
const companiesNoneButton = document.querySelector("#export-companies-none");
const submitButton = document.querySelector("#export-submit");
const submitOriginalButton = document.querySelector("#export-submit-original");
const errorBox = document.querySelector("#export-error");
const successBox = document.querySelector("#export-success");
const infoBox = document.querySelector("#export-info");
const statusLine = document.querySelector("#export-status");

const UNASSIGNED_ID = "__unassigned__";

let isBusy = false;
let companiesLoaded = false;

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
  successBox.hidden = true;
  successBox.textContent = "";
  infoBox.hidden = true;
  infoBox.textContent = "";
}

function showSuccess(message) {
  successBox.textContent = message;
  successBox.hidden = false;
  errorBox.hidden = true;
  errorBox.textContent = "";
  infoBox.hidden = true;
  infoBox.textContent = "";
}

function showInfo(message) {
  infoBox.textContent = message;
  infoBox.hidden = false;
  errorBox.hidden = true;
  errorBox.textContent = "";
  successBox.hidden = true;
  successBox.textContent = "";
}

function clearMessages() {
  errorBox.hidden = true;
  errorBox.textContent = "";
  successBox.hidden = true;
  successBox.textContent = "";
  infoBox.hidden = true;
  infoBox.textContent = "";
}

function setBusy(busy, message = "") {
  isBusy = busy;
  const invalid = !isSelectionValid();
  submitButton.disabled = busy || invalid;
  if (submitOriginalButton) {
    submitOriginalButton.disabled = busy || invalid;
  }
  statusLine.textContent = message;
  yearSelect.disabled = busy;
  periodYearRadio.disabled = busy;
  periodMonthsRadio.disabled = busy;
  monthsAllButton.disabled = busy;
  monthsNoneButton.disabled = busy;
  companiesAllButton.disabled = busy;
  companiesNoneButton.disabled = busy;

  for (const input of document.querySelectorAll("[data-export-month], [data-export-company]")) {
    input.disabled = busy;
  }
}

function getSelectedMonths() {
  if (periodYearRadio.checked) {
    return [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  }

  return Array.from(document.querySelectorAll("[data-export-month]:checked"))
    .map((input) => Number(input.value))
    .sort((a, b) => a - b);
}

function getSelectedCompanyIds() {
  return new Set(
    Array.from(document.querySelectorAll("[data-export-company]:checked")).map((input) => input.value),
  );
}

function isSelectionValid() {
  const months = getSelectedMonths();
  const companies = getSelectedCompanyIds();
  return companiesLoaded && months.length > 0 && companies.size > 0;
}

function updateSubmitState() {
  if (!isBusy) {
    const invalid = !isSelectionValid();
    submitButton.disabled = invalid;
    if (submitOriginalButton) {
      submitOriginalButton.disabled = invalid;
    }
  }
}

function syncPeriodUi() {
  monthsPanel.hidden = !periodMonthsRadio.checked;
  updateSubmitState();
}

function createCheckbox({ id, value, label, dataAttribute, checked = true }) {
  const wrapper = document.createElement("label");
  wrapper.className = "checkbox export-check";

  const input = document.createElement("input");
  input.className = "checkbox__input";
  input.type = "checkbox";
  input.id = id;
  input.value = value;
  input.checked = checked;
  input.setAttribute(dataAttribute, "true");
  input.addEventListener("change", () => {
    clearMessages();
    updateSubmitState();
  });

  const text = document.createElement("span");
  text.textContent = label;

  wrapper.append(input, text);
  return wrapper;
}

function renderMonthOptions() {
  monthsGrid.replaceChildren();

  for (let month = 1; month <= 12; month += 1) {
    monthsGrid.append(
      createCheckbox({
        id: `export-month-${month}`,
        value: String(month),
        label: getMonthLabel(month),
        dataAttribute: "data-export-month",
        checked: true,
      }),
    );
  }
}

function renderCompanyOptions(companies) {
  const items = sortCompaniesForSelect(companies)
    .map((company) => ({
      id: company.id,
      label: company.name ?? "Bez názvu",
    }));

  items.push({ id: UNASSIGNED_ID, label: "Nezařazeno" });

  companiesList.replaceChildren(
    ...items.map((item) =>
      createCheckbox({
        id: `export-company-${item.id}`,
        value: item.id,
        label: item.label,
        dataAttribute: "data-export-company",
        checked: true,
      }),
    ),
  );

  companiesLoaded = true;
  updateSubmitState();
}

function setAll(selector, checked) {
  for (const input of document.querySelectorAll(selector)) {
    input.checked = checked;
  }
  clearMessages();
  updateSubmitState();
}

function isSessionExpired(error) {
  return error?.status === 401 || error?.code === "PGRST301";
}

function getLoadErrorMessage(error) {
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
    return "Data pro export se nepodařilo načíst. Zkontrolujte připojení a zkuste to znovu.";
  }

  return "Data pro export se nepodařilo načíst. Zkuste to znovu.";
}

function getEmployeeName(employee) {
  return [employee?.first_name, employee?.last_name].filter(Boolean).join(" ") || "Neznámý zaměstnanec";
}

function compareEmployees(a, b) {
  const last = czechCollator.compare(a?.last_name ?? "", b?.last_name ?? "");
  if (last !== 0) return last;
  const first = czechCollator.compare(a?.first_name ?? "", b?.first_name ?? "");
  if (first !== 0) return first;
  return String(a?.id ?? "").localeCompare(String(b?.id ?? ""));
}

function groupRecords(records, selectedCompanyIds) {
  const groups = new Map();

  for (const record of records) {
    const employee = record.employee;
    const company = employee?.company ?? null;
    const companyId = employee?.company_id ?? null;
    const key = companyId ?? UNASSIGNED_ID;

    if (!selectedCompanyIds.has(key)) {
      continue;
    }

    if (!groups.has(key)) {
      groups.set(key, {
        key,
        name: companyId ? company?.name ?? "Bez názvu" : "Nezařazeno",
        records: [],
      });
    }

    groups.get(key).records.push(record);
  }

  const result = Array.from(groups.values());

  result.sort((first, second) => {
    if (first.key === UNASSIGNED_ID) return 1;
    if (second.key === UNASSIGNED_ID) return -1;
    return czechCollator.compare(first.name, second.name) || first.key.localeCompare(second.key);
  });

  for (const group of result) {
    group.records.sort((first, second) => {
      const employeeOrder = compareEmployees(first.employee, second.employee);
      if (employeeOrder !== 0) return employeeOrder;
      return Number(first.month) - Number(second.month) || Number(first.year) - Number(second.year);
    });
  }

  return result;
}

function buildFileName(year, selectedMonths, format = "data") {
  const prefix = format === "original" ? "Zemeraj-mzdove-vykazy-puvodni" : "Zemeraj-mzdove-vykazy";
  if (selectedMonths.length === 12) {
    return `${prefix}-${year}.xlsx`;
  }

  const suffix = selectedMonths.map((month) => String(month).padStart(2, "0")).join("-");
  return `${prefix}-${year}-${suffix}.xlsx`;
}

async function handleExport(format = "data") {
  if (isBusy) {
    return;
  }

  clearMessages();

  if (!companiesLoaded) {
    showError("Seznam firem ještě není načtený. Zkuste to znovu.");
    return;
  }

  const year = Number(yearSelect.value);
  const selectedMonths = getSelectedMonths();
  const selectedCompanyIds = getSelectedCompanyIds();

  if (!Number.isInteger(year)) {
    showError("Vyberte platný rok.");
    return;
  }

  if (selectedMonths.length === 0) {
    showError("Vyberte alespoň jeden měsíc.");
    return;
  }

  if (selectedCompanyIds.size === 0) {
    showError("Vyberte alespoň jednu firmu.");
    return;
  }

  setBusy(true, "Načítání mzdových výkazů…");

  try {
    const records = await listPayrollRecordsForExport(year, selectedMonths);
    const groups = groupRecords(records, selectedCompanyIds);

    if (groups.length === 0) {
      showInfo("Pro vybraný rok, období a firmy nebyly nalezeny žádné mzdové výkazy.");
      return;
    }

    const fileName = buildFileName(year, selectedMonths, format);
    setBusy(true, "Vytváření Excel souboru…");
    if (format === "original") {
      downloadOriginalPayrollWorkbook(groups, year, fileName);
    } else {
      downloadPayrollWorkbook(groups, fileName);
    }

    const recordCount = groups.reduce((sum, group) => sum + group.records.length, 0);
    const sheetLabel = groups.length === 1 ? "1 list" : `${groups.length} listů`;
    showSuccess(`Excel soubor byl stažen (${recordCount} záznamů, ${sheetLabel}).`);
  } catch (error) {
    showError(getLoadErrorMessage(error));
  } finally {
    setBusy(false);
  }
}

async function loadCompanies() {
  companiesLoaded = false;
  submitButton.disabled = true;
  if (submitOriginalButton) {
    submitOriginalButton.disabled = true;
  }
  companiesList.replaceChildren();
  const loading = document.createElement("p");
  loading.className = "export-muted";
  loading.textContent = "Načítání firem…";
  companiesList.append(loading);

  try {
    const companies = await listCompanies();
    renderCompanyOptions(companies);
  } catch (error) {
    companiesLoaded = false;
    companiesList.replaceChildren();
    const message = document.createElement("p");
    message.className = "form-error";
    message.textContent = getLoadErrorMessage(error);
    companiesList.append(message);
    updateSubmitState();
  }
}

function bindEvents() {
  periodYearRadio.addEventListener("change", () => {
    clearMessages();
    syncPeriodUi();
  });
  periodMonthsRadio.addEventListener("change", () => {
    clearMessages();
    syncPeriodUi();
  });
  monthsAllButton.addEventListener("click", () => setAll("[data-export-month]", true));
  monthsNoneButton.addEventListener("click", () => setAll("[data-export-month]", false));
  companiesAllButton.addEventListener("click", () => setAll("[data-export-company]", true));
  companiesNoneButton.addEventListener("click", () => setAll("[data-export-company]", false));
  submitButton.addEventListener("click", () => handleExport("data"));
  if (submitOriginalButton) {
    submitOriginalButton.addEventListener("click", () => handleExport("original"));
  }
  yearSelect.addEventListener("change", () => {
    clearMessages();
  });
}

async function init() {
  const session = await requireSession();
  if (!session) {
    return;
  }

  populateYearOptions(yearSelect);
  renderMonthOptions();
  bindEvents();
  syncPeriodUi();
  await loadCompanies();
}

init();
