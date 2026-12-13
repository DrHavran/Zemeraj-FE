// Payroll page: monthly payroll record selection, viewing, creation, editing and
// deletion. Requests run only after the shared authentication guard resolves.

import { requireSession } from "../auth.js";
import { aggregateAttendance, getMonthRange } from "../lib/attendance.js";
import {
  PAYROLL_NUMERIC_FIELDS,
  formatAmount,
  formatHours,
  formatPayrollInput,
  formatRate,
  getEffectiveWeekendRate,
  getPayrollDefaults,
  hasSecondaryRate,
  parsePayrollNumber,
  roundToTwo,
  toFiniteNumber,
  validatePayrollInput,
} from "../lib/payroll.js";
import {
  createOption,
  filterEmployeesByName,
  getEmployeeFullName,
  getEmployeeLabel,
  getPeriodLabel,
  populateMonthOptions,
  populateYearOptions,
  sortEmployeesBySurname,
} from "../lib/selection.js";
import { listAttendance } from "../services/attendance.js";
import { listEmployees } from "../services/employees.js";
import {
  createPayrollRecord,
  deletePayrollRecord,
  getPayrollRecord,
  isDuplicatePayrollError,
  updatePayrollRecord,
} from "../services/payroll.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const VIEW_FIELDS = [
  { key: "worked_hours", label: "Odpracované hodiny (všední dny)", format: formatHours },
  { key: "weekend_hours", label: "Víkendové hodiny", format: formatHours },
  { key: "secondary_worked_hours", label: "Hodiny při druhé sazbě", format: formatHours, secondary: true },
  { key: "hourly_rate", label: "Hodinová sazba", format: formatRate },
  { key: "weekend_hourly_supplement", label: "Víkendový příplatek", format: formatRate },
  { key: "secondary_hourly_rate", label: "Druhá hodinová sazba", format: formatRate, secondary: true },
  { key: "vacation_pay", label: "Dovolená", format: formatAmount },
  { key: "bonus", label: "Odměna", format: formatAmount },
  { key: "tax", label: "Daň", format: formatAmount },
];

const searchInput = document.querySelector("#payroll-employee-search");
const employeeSelect = document.querySelector("#payroll-employee");
const monthSelect = document.querySelector("#payroll-month");
const yearSelect = document.querySelector("#payroll-year");

const notice = document.querySelector("#payroll-notice");
const successNotice = document.querySelector("#payroll-success");
const loadingPanel = document.querySelector("#payroll-loading");
const loadingMessage = document.querySelector("#payroll-loading-message");
const errorPanel = document.querySelector("#payroll-error");
const errorMessage = document.querySelector("#payroll-error-message");
const retryButton = document.querySelector("#payroll-retry");
const emptyPanel = document.querySelector("#payroll-empty");
const emptyMessage = document.querySelector("#payroll-empty-message");
const contentPanel = document.querySelector("#payroll-content");

const noRecordPanel = document.querySelector("#payroll-no-record");
const noRecordMessage = document.querySelector("#payroll-no-record-message");
const createButton = document.querySelector("#payroll-create");

const recordPanel = document.querySelector("#payroll-record");
const recordTitle = document.querySelector("#payroll-record-title");
const recordMeta = document.querySelector("#payroll-record-meta");
const recordValues = document.querySelector("#payroll-values");
const recordTotalHours = document.querySelector("#payroll-total-hours");
const recordEffectiveRate = document.querySelector("#payroll-effective-weekend-rate");
const editButton = document.querySelector("#payroll-edit");
const deleteButton = document.querySelector("#payroll-delete");

const formPanel = document.querySelector("#payroll-form-panel");
const formTitle = document.querySelector("#payroll-form-title");
const formMeta = document.querySelector("#payroll-form-meta");
const formError = document.querySelector("#payroll-form-error");
const attendanceInfo = document.querySelector("#payroll-attendance-info");
const form = document.querySelector("#payroll-form");
const submitButton = document.querySelector("#payroll-submit");
const cancelButton = document.querySelector("#payroll-cancel");
const applySupplementButton = document.querySelector("#payroll-apply-supplement");
const loadExistingButton = document.querySelector("#payroll-load-existing");
const secondarySection = document.querySelector("#payroll-secondary-section");
const addSecondaryButton = document.querySelector("#payroll-add-secondary");
const removeSecondaryButton = document.querySelector("#payroll-remove-secondary");
const formTotalHours = document.querySelector("#payroll-form-total-hours");
const formEffectiveRate = document.querySelector("#payroll-form-effective-weekend-rate");

const fields = {};

for (const { key } of PAYROLL_NUMERIC_FIELDS) {
  fields[key] = form.elements.namedItem(key);
}

let employees = [];
let employeesLoaded = false;
let selectedEmployeeId = null;
let linkedEmployeeId = null;
let pendingNotice = "";
let retryAction = null;
let loadToken = 0;
let prefillToken = 0;
let currentRecord = null;
let formContext = null;
let isFormOpen = false;
let isBusy = false;
let supplementOverridden = false;

function getEmployeeById(id) {
  return employees.find((employee) => employee.id === id) ?? null;
}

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

function updateControls() {
  const locked =
    !employeesLoaded || employees.length === 0 || isBusy || isFormOpen;

  searchInput.disabled = locked;
  employeeSelect.disabled = locked;
  monthSelect.disabled = locked;
  yearSelect.disabled = locked;
}

function updateActionAvailability() {
  createButton.disabled = isBusy;
  editButton.disabled = isBusy;
  deleteButton.disabled = isBusy;
  submitButton.disabled = isBusy;
  cancelButton.disabled = isBusy;
  applySupplementButton.disabled = isBusy;
  loadExistingButton.disabled = isBusy;
  addSecondaryButton.disabled = isBusy;
  removeSecondaryButton.disabled = isBusy;
}

function clearNotices() {
  notice.hidden = true;
  notice.textContent = "";
  successNotice.hidden = true;
  successNotice.textContent = "";
}

function showNotice(message) {
  successNotice.hidden = true;
  successNotice.textContent = "";
  notice.textContent = message;
  notice.hidden = false;
}

function showSuccess(message) {
  notice.hidden = true;
  notice.textContent = "";
  successNotice.textContent = message;
  successNotice.hidden = false;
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

function showNoRecord() {
  currentRecord = null;
  noRecordMessage.textContent = "Pro vybrané období neexistuje mzdový výkaz.";
  noRecordPanel.hidden = false;
  recordPanel.hidden = true;
  formPanel.hidden = true;
  updateActionAvailability();
  showContent();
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

function getMutationErrorMessage(prefix, error) {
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

function getCurrentPeriod() {
  const month = Number(monthSelect.value);
  const year = Number(yearSelect.value);

  if (
    !Number.isInteger(month) ||
    month < 1 ||
    month > 12 ||
    !Number.isInteger(year) ||
    year < 1900
  ) {
    return null;
  }

  return { month, year };
}

function getSubmitLabel() {
  return formContext?.mode === "edit" ? "Uložit změny" : "Vytvořit výkaz";
}

function setSaving(saving, label) {
  isBusy = saving;
  updateControls();
  updateActionAvailability();
  submitButton.textContent = saving ? label : getSubmitLabel();
}

function updateFormDerived() {
  const worked = parsePayrollNumber(fields.worked_hours.value);
  const weekend = parsePayrollNumber(fields.weekend_hours.value);
  const secondary = parsePayrollNumber(fields.secondary_worked_hours.value);
  const rate = parsePayrollNumber(fields.hourly_rate.value);
  const supplement = parsePayrollNumber(fields.weekend_hourly_supplement.value);

  const total =
    worked.error || weekend.error || secondary.error
      ? null
      : roundToTwo(worked.value + weekend.value + secondary.value);

  formTotalHours.textContent = formatHours(total);
  formEffectiveRate.textContent = formatRate(
    rate.error || supplement.error
      ? null
      : getEffectiveWeekendRate(rate.value, supplement.value),
  );
}

function writeForm(values) {
  for (const { key } of PAYROLL_NUMERIC_FIELDS) {
    fields[key].value = formatPayrollInput(values[key]);
    fields[key].removeAttribute("aria-invalid");
  }
}

function readForm() {
  const values = {};

  for (const { key } of PAYROLL_NUMERIC_FIELDS) {
    values[key] = fields[key].value;
  }

  return values;
}

function hideFormMessages() {
  formError.hidden = true;
  formError.textContent = "";
  loadExistingButton.hidden = true;
  loadExistingButton.textContent = "Načíst existující výkaz";
}

function showFormError(message, field) {
  formError.textContent = message;
  formError.hidden = false;

  if (field) {
    field.setAttribute("aria-invalid", "true");
    field.focus();
  }
}

function applyAutoSupplement() {
  if (formContext?.mode !== "create" || supplementOverridden) {
    return;
  }

  const rate = parsePayrollNumber(fields.hourly_rate.value);

  fields.weekend_hourly_supplement.value = rate.error
    ? ""
    : formatPayrollInput(roundToTwo(rate.value * 0.1));
  updateFormDerived();
}

function setSecondarySectionVisible(visible) {
  secondarySection.hidden = !visible;
  addSecondaryButton.hidden = visible;
}

function clearSecondaryFields() {
  fields.secondary_worked_hours.value = formatPayrollInput(0);
  fields.secondary_hourly_rate.value = "";
  fields.secondary_worked_hours.removeAttribute("aria-invalid");
  fields.secondary_hourly_rate.removeAttribute("aria-invalid");
}

function addSecondaryRate() {
  if (isBusy || !isFormOpen) {
    return;
  }

  clearSecondaryFields();
  setSecondarySectionVisible(true);
  updateFormDerived();
  fields.secondary_worked_hours.focus();
}

function removeSecondaryRate() {
  if (isBusy || !isFormOpen) {
    return;
  }

  clearSecondaryFields();
  setSecondarySectionVisible(false);
  updateFormDerived();
}

function renderRecord(record) {
  currentRecord = record;

  const employee = getEmployeeById(record.employee_id);
  recordTitle.textContent = getEmployeeFullName(employee);
  recordMeta.textContent = getPeriodLabel(record.month, record.year);

  const showSecondary = hasSecondaryRate(record);

  const items = VIEW_FIELDS.filter(({ secondary }) => !secondary || showSecondary).map(
    ({ key, label, format }) => {
      const item = document.createElement("div");
      item.className = "payroll-values__item";

      const term = document.createElement("dt");
      term.className = "payroll-values__label";
      term.textContent = label;

      const value = document.createElement("dd");
      value.className = "payroll-values__value";
      value.textContent = format(record[key]);

      item.append(term, value);
      return item;
    },
  );

  recordValues.replaceChildren(...items);

  const worked = toFiniteNumber(record.worked_hours);
  const weekend = toFiniteNumber(record.weekend_hours);
  const secondary = toFiniteNumber(record.secondary_worked_hours) ?? 0;
  const total =
    worked === null || weekend === null
      ? null
      : roundToTwo(worked + weekend + secondary);

  recordTotalHours.textContent = formatHours(total);
  recordEffectiveRate.textContent = formatRate(
    getEffectiveWeekendRate(record.hourly_rate, record.weekend_hourly_supplement),
  );

  noRecordPanel.hidden = true;
  formPanel.hidden = true;
  recordPanel.hidden = false;
  updateActionAvailability();
  showContent();
}

async function loadPayrollRecord() {
  if (!selectedEmployeeId) {
    showEmpty("Vyberte zaměstnance.");
    return;
  }

  const period = getCurrentPeriod();

  if (!period) {
    showError("Zvolte platný měsíc a rok.", null);
    return;
  }

  const token = (loadToken += 1);
  const employeeId = selectedEmployeeId;

  showLoading("Načítání mzdového výkazu…");

  try {
    const record = await getPayrollRecord(employeeId, period.year, period.month);

    if (token !== loadToken) {
      return;
    }

    if (record) {
      renderRecord(record);
    } else {
      showNoRecord();
    }
  } catch (error) {
    if (token !== loadToken) {
      return;
    }

    showError(
      getLoadErrorMessage("Mzdový výkaz se nepodařilo načíst.", error),
      isSessionExpired(error) ? null : loadPayrollRecord,
    );
  }
}

function openForm(context, values, showAttendanceInfo) {
  formContext = context;
  supplementOverridden = false;
  isFormOpen = true;

  const employee = getEmployeeById(context.employeeId);

  formTitle.textContent =
    context.mode === "create" ? "Nový mzdový výkaz" : "Úprava mzdového výkazu";
  formMeta.textContent = `${getEmployeeFullName(employee)} · ${getPeriodLabel(
    context.month,
    context.year,
  )}`;
  submitButton.textContent = getSubmitLabel();

  writeForm(values);
  hideFormMessages();

  setSecondarySectionVisible(hasSecondaryRate(values));

  attendanceInfo.textContent =
    "Pro vybrané období neexistují žádné záznamy docházky. Hodiny jsou předvyplněny nulou.";
  attendanceInfo.hidden = context.mode !== "create" || !showAttendanceInfo;

  updateFormDerived();

  noRecordPanel.hidden = true;
  recordPanel.hidden = true;
  formPanel.hidden = false;

  updateControls();
  updateActionAvailability();
  showContent();
  fields.worked_hours.focus();
}

async function openCreateForm() {
  if (isBusy || isFormOpen || !selectedEmployeeId) {
    return;
  }

  const employee = getEmployeeById(selectedEmployeeId);
  const period = getCurrentPeriod();

  if (!employee || !period) {
    return;
  }

  const token = (prefillToken += 1);
  const employeeId = selectedEmployeeId;

  isBusy = true;
  updateControls();
  updateActionAvailability();
  createButton.textContent = "Načítání…";
  showLoading("Načítání docházky pro předvyplnění…");

  try {
    const range = getMonthRange(period.year, period.month);
    const records = await listAttendance(employeeId, range.start, range.endExclusive);

    if (token !== prefillToken) {
      return;
    }

    const totals = aggregateAttendance(records);
    const defaults = getPayrollDefaults(employee, totals);

    openForm(
      {
        mode: "create",
        recordId: null,
        employeeId,
        month: period.month,
        year: period.year,
      },
      defaults,
      records.length === 0,
    );
  } catch (error) {
    if (token !== prefillToken) {
      return;
    }

    showError(
      getLoadErrorMessage("Záznamy docházky se nepodařilo načíst.", error),
      isSessionExpired(error) ? null : openCreateForm,
    );
  } finally {
    if (token === prefillToken) {
      isBusy = false;
      createButton.textContent = "Vytvořit výkaz";
      updateControls();
      updateActionAvailability();
    }
  }
}

function handleEdit() {
  if (!currentRecord || isBusy) {
    return;
  }

  clearNotices();

  const record = currentRecord;
  const values = {};

  for (const { key } of PAYROLL_NUMERIC_FIELDS) {
    values[key] = record[key];
  }

  openForm(
    {
      mode: "edit",
      recordId: record.id,
      employeeId: record.employee_id,
      month: record.month,
      year: record.year,
    },
    values,
    false,
  );
}

function closeForm() {
  formContext = null;
  supplementOverridden = false;
  isFormOpen = false;
  formPanel.hidden = true;
  hideFormMessages();
  updateControls();
  updateActionAvailability();
}

function handleCancel() {
  if (isBusy || !isFormOpen) {
    return;
  }

  const record = currentRecord;

  closeForm();

  if (record) {
    renderRecord(record);
  } else {
    showNoRecord();
  }
}

async function handleFormSubmit(event) {
  event.preventDefault();

  if (isBusy || !formContext) {
    return;
  }

  const result = validatePayrollInput(readForm());

  if (!result.values) {
    showFormError(result.message, fields[result.key]);
    return;
  }

  const payload = {};

  for (const { key } of PAYROLL_NUMERIC_FIELDS) {
    const value = result.values[key];
    payload[key] = value === null ? null : value.toFixed(2);
  }

  const context = formContext;

  hideFormMessages();
  setSaving(
    true,
    context.mode === "create" ? "Vytváření…" : "Ukládání…",
  );

  try {
    let saved;

    if (context.mode === "create") {
      saved = await createPayrollRecord({
        employee_id: context.employeeId,
        month: context.month,
        year: context.year,
        ...payload,
      });
    } else {
      saved = await updatePayrollRecord(context.recordId, payload);
    }

    if (!saved) {
      showFormError("Mzdový výkaz nebyl nalezen. Načtěte jej znovu.", null);
      loadExistingButton.textContent = "Načíst aktuální stav";
      loadExistingButton.hidden = false;
      return;
    }

    // The selection is locked while the form is open. This guard only protects
    // against rendering a record for a period the user has already left.
    if (
      context.employeeId !== selectedEmployeeId ||
      context.month !== Number(monthSelect.value) ||
      context.year !== Number(yearSelect.value)
    ) {
      closeForm();
      await loadPayrollRecord();
      return;
    }

    closeForm();
    renderRecord(saved);
    showSuccess(
      context.mode === "create"
        ? "Mzdový výkaz byl vytvořen."
        : "Změny mzdového výkazu byly uloženy.",
    );
  } catch (error) {
    if (context.mode === "create" && isDuplicatePayrollError(error)) {
      showFormError(
        "Mzdový výkaz pro vybrané období již existuje. Načtěte jej a upravte.",
        null,
      );
      loadExistingButton.textContent = "Načíst existující výkaz";
      loadExistingButton.hidden = false;
    } else {
      showFormError(
        getMutationErrorMessage(
          context.mode === "create"
            ? "Mzdový výkaz se nepodařilo vytvořit."
            : "Změny mzdového výkazu se nepodařilo uložit.",
          error,
        ),
        null,
      );
    }
  } finally {
    setSaving(false, getSubmitLabel());
  }
}

async function handleLoadExisting() {
  if (isBusy || !formContext) {
    return;
  }

  const context = formContext;

  closeForm();
  clearNotices();

  searchInput.value = "";
  renderEmployeeOptions();
  employeeSelect.value = context.employeeId;
  monthSelect.value = String(context.month);
  yearSelect.value = String(context.year);
  selectedEmployeeId = context.employeeId;

  await loadPayrollRecord();
}

async function handleDelete() {
  if (!currentRecord || isBusy) {
    return;
  }

  const record = currentRecord;
  const employee = getEmployeeById(record.employee_id);
  const name = getEmployeeFullName(employee);
  const period = getPeriodLabel(record.month, record.year);

  if (
    !window.confirm(
      `Smazat mzdový výkaz pro ${name} za ${period}? Tuto akci nelze vrátit.`,
    )
  ) {
    return;
  }

  clearNotices();

  const recordId = record.id;

  isBusy = true;
  updateControls();
  updateActionAvailability();
  deleteButton.textContent = "Mazání…";

  try {
    const deleted = await deletePayrollRecord(recordId);

    if (!deleted) {
      showNotice("Mzdový výkaz nebyl nalezen. Může být již smazán.");
      await loadPayrollRecord();
      return;
    }

    showNoRecord();
    showSuccess("Mzdový výkaz byl smazán.");
  } catch (error) {
    showNotice(getMutationErrorMessage("Mzdový výkaz se nepodařilo smazat.", error));
  } finally {
    isBusy = false;
    deleteButton.textContent = "Smazat výkaz";
    updateControls();
    updateActionAvailability();
  }
}

async function loadEmployees() {
  employeesLoaded = false;
  updateControls();
  showLoading("Načítání zaměstnanců…");

  try {
    const rows = await listEmployees();

    employees = sortEmployeesBySurname(rows);
    employeesLoaded = true;
    renderEmployeeOptions();
    updateControls();

    if (employees.length === 0) {
      showEmpty("Zatím nejsou evidováni žádní zaměstnanci.");
      return;
    }

    if (pendingNotice) {
      showNotice(pendingNotice);
      pendingNotice = "";
    }

    if (!linkedEmployeeId) {
      showEmpty("Vyberte zaměstnance.");
      return;
    }

    const employee = getEmployeeById(linkedEmployeeId);

    if (!employee) {
      showNotice("Zaměstnanec z odkazu nebyl nalezen. Vyberte zaměstnance ze seznamu.");
      return;
    }

    clearNotices();
    employeeSelect.value = employee.id;
    selectedEmployeeId = employee.id;
    await loadPayrollRecord();
  } catch (error) {
    employeesLoaded = false;
    updateControls();
    showError(
      getLoadErrorMessage("Zaměstnance se nepodařilo načíst.", error),
      isSessionExpired(error) ? null : loadEmployees,
    );
  }
}

function handleSelectionChange() {
  if (isFormOpen || isBusy) {
    return;
  }

  selectedEmployeeId = employeeSelect.value || null;
  clearNotices();

  if (!selectedEmployeeId) {
    loadToken += 1;
    showEmpty("Vyberte zaměstnance.");
    return;
  }

  loadPayrollRecord();
}

function handleSearch() {
  if (isFormOpen || isBusy) {
    return;
  }

  renderEmployeeOptions();
  const nextSelectedId = employeeSelect.value || null;

  if (nextSelectedId !== selectedEmployeeId) {
    selectedEmployeeId = nextSelectedId;
    loadToken += 1;
    clearNotices();

    if (selectedEmployeeId) {
      loadPayrollRecord();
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
}

function handleFormInput(event) {
  const target = event.target;

  if (!(target instanceof HTMLInputElement)) {
    return;
  }

  target.removeAttribute("aria-invalid");
  formError.hidden = true;

  if (target === fields.hourly_rate) {
    applyAutoSupplement();
  } else if (target === fields.weekend_hourly_supplement) {
    supplementOverridden = true;
    updateFormDerived();
  } else {
    updateFormDerived();
  }
}

function handleApplySupplement() {
  if (isBusy || formContext?.mode !== "create") {
    return;
  }

  supplementOverridden = false;
  applyAutoSupplement();
}

function handleBeforeUnload(event) {
  if (!isFormOpen) {
    return;
  }

  event.preventDefault();
  event.returnValue = "";
}

employeeSelect.addEventListener("change", handleSelectionChange);
monthSelect.addEventListener("change", handleSelectionChange);
yearSelect.addEventListener("change", handleSelectionChange);
searchInput.addEventListener("input", handleSearch);
form.addEventListener("submit", handleFormSubmit);
form.addEventListener("input", handleFormInput);
createButton.addEventListener("click", openCreateForm);
editButton.addEventListener("click", handleEdit);
deleteButton.addEventListener("click", handleDelete);
cancelButton.addEventListener("click", handleCancel);
applySupplementButton.addEventListener("click", handleApplySupplement);
loadExistingButton.addEventListener("click", handleLoadExisting);
addSecondaryButton.addEventListener("click", addSecondaryRate);
removeSecondaryButton.addEventListener("click", removeSecondaryRate);
retryButton.addEventListener("click", () => {
  if (retryAction) {
    retryAction();
  }
});
window.addEventListener("beforeunload", handleBeforeUnload);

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
      pendingNotice =
        "Odkaz na zaměstnance není platný. Vyberte zaměstnance ze seznamu.";
    }
  }

  await loadEmployees();
}

init();
