// Payroll detail page: view/create/edit/delete a monthly payroll record for one employee.
// Shows which months already have records for the selected year.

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
  getUnknownAttendanceWarning,
  hasSecondaryRate,
  parsePayrollNumber,
  roundToTwo,
  toFiniteNumber,
  validatePayrollInput,
} from "../lib/payroll.js";
import {
  getEmployeeFullName,
  getMonthLabel,
  getPeriodLabel,
  populateYearOptions,
} from "../lib/selection.js";
import { listAttendance } from "../services/attendance.js";
import { getEmployee } from "../services/employees.js";
import {
  createPayrollRecord,
  deletePayrollRecord,
  getPayrollRecord,
  isDuplicatePayrollError,
  listPayrollRecordsByEmployeeYear,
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

const pageTitle = document.querySelector("#payroll-page-title");
const pageLead = document.querySelector("#payroll-page-lead");
const yearSelect = document.querySelector("#payroll-year");
const monthOverview = document.querySelector("#payroll-month-overview");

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
const recordAverageRate = document.querySelector("#payroll-average-rate");
const yearTotal = document.querySelector("#payroll-year-total");
const yearVacationTotal = document.querySelector("#payroll-year-vacation");
const yearQuarterRate = document.querySelector("#payroll-year-quarter-rate");
const editButton = document.querySelector("#payroll-edit");
const deleteButton = document.querySelector("#payroll-delete");

const formPanel = document.querySelector("#payroll-form-panel");
const formEyebrow = document.querySelector("#payroll-form-eyebrow");
const formTitle = document.querySelector("#payroll-form-title");
const formMeta = document.querySelector("#payroll-form-meta");
const formError = document.querySelector("#payroll-form-error");
const attendanceInfo = document.querySelector("#payroll-attendance-info");
const form = document.querySelector("#payroll-form");
const submitButton = document.querySelector("#payroll-submit");
const cancelButton = document.querySelector("#payroll-cancel");
const applySupplementButton = document.querySelector("#payroll-apply-supplement");
const secondarySection = document.querySelector("#payroll-secondary-section");
const addSecondaryButton = document.querySelector("#payroll-add-secondary");
const removeSecondaryButton = document.querySelector("#payroll-remove-secondary");
const formTotalHours = document.querySelector("#payroll-form-total-hours");
const formAverageRate = document.querySelector("#payroll-form-average-rate");

const fields = {};
for (const { key } of PAYROLL_NUMERIC_FIELDS) {
  fields[key] = form.elements.namedItem(key);
}

let employee = null;
let employeeId = null;
let yearRecords = [];
let retryAction = null;
let loadToken = 0;
let prefillToken = 0;
let yearToken = 0;
let currentRecord = null;
let formContext = null;
let isFormOpen = false;
let isBusy = false;
let supplementOverridden = false;
let selectedMonth = new Date().getMonth() + 1;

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

function getCurrentPeriod() {
  const month = selectedMonth;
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

function updateControls() {
  const locked = !employee || isBusy || isFormOpen;
  yearSelect.disabled = locked;
}

function updateActionAvailability() {
  createButton.disabled = isBusy;
  editButton.disabled = isBusy;
  deleteButton.disabled = isBusy;
  submitButton.disabled = isBusy;
  cancelButton.disabled = isBusy;
  applySupplementButton.disabled = isBusy;
  addSecondaryButton.disabled = isBusy;
  removeSecondaryButton.disabled = isBusy;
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

function getAverageHourlyRate({ workedHours, weekendHours, secondaryHours, hourlyRate, weekendSupplement, secondaryRate }) {
  const hours = [workedHours, weekendHours, secondaryHours];
  const rates = [hourlyRate, hourlyRate === null || weekendSupplement === null ? null : roundToTwo(hourlyRate + weekendSupplement), secondaryRate];

  let totalHours = 0;
  let totalPay = 0;

  for (let index = 0; index < hours.length; index += 1) {
    const value = toFiniteNumber(hours[index]);
    const rate = toFiniteNumber(rates[index]);
    if (value === null || value <= 0 || rate === null) {
      continue;
    }
    totalHours = roundToTwo(totalHours + value);
    totalPay = roundToTwo(totalPay + roundToTwo(value * rate));
  }

  if (totalHours <= 0) {
    return null;
  }

  return roundToTwo(totalPay / totalHours);
}

function updateFormDerived() {
  const worked = parsePayrollNumber(fields.worked_hours.value);
  const weekend = parsePayrollNumber(fields.weekend_hours.value);
  const secondary = parsePayrollNumber(fields.secondary_worked_hours.value);
  const hourlyRate = parsePayrollNumber(fields.hourly_rate.value);
  const weekendSupplement = parsePayrollNumber(fields.weekend_hourly_supplement.value);
  const secondaryRate = parsePayrollNumber(fields.secondary_hourly_rate.value);

  const total =
    worked.error || weekend.error || secondary.error
      ? null
      : roundToTwo(worked.value + weekend.value + secondary.value);

  formTotalHours.textContent = formatHours(total);

  const averageRate =
    worked.error || weekend.error || secondary.error || hourlyRate.error || weekendSupplement.error || secondaryRate.error
      ? null
      : getAverageHourlyRate({
          workedHours: worked.value,
          weekendHours: weekend.value,
          secondaryHours: secondary.value,
          hourlyRate: hourlyRate.value,
          weekendSupplement: weekendSupplement.value,
          secondaryRate: String(fields.secondary_hourly_rate.value ?? "").trim() === "" ? null : secondaryRate.value,
        });

  formAverageRate.textContent = formatRate(averageRate);
}

function applyAutoSupplement({ force = false } = {}) {
  if (!force && (formContext?.mode !== "create" || supplementOverridden)) {
    return;
  }

  if (force) {
    supplementOverridden = false;
  }

  const rate = parsePayrollNumber(fields.hourly_rate.value);
  fields.weekend_hourly_supplement.value = rate.error
    ? ""
    : formatPayrollInput(roundToTwo(rate.value * 0.1));
  updateFormDerived();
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
}

function showFormError(message, field) {
  formError.textContent = message;
  formError.hidden = false;
  if (field) {
    field.setAttribute("aria-invalid", "true");
    field.focus();
  }
}

function getYearTotalHours(records) {
  let total = 0;
  let hasAny = false;

  for (const record of records) {
    const worked = toFiniteNumber(record?.worked_hours);
    const weekend = toFiniteNumber(record?.weekend_hours);
    const secondary = toFiniteNumber(record?.secondary_worked_hours) ?? 0;
    if (worked === null && weekend === null) {
      continue;
    }
    total = roundToTwo(total + (worked ?? 0) + (weekend ?? 0) + secondary);
    hasAny = true;
  }

  return hasAny ? total : 0;
}

function getYearVacationTotal(records) {
  let total = 0;
  for (const record of records) {
    total = roundToTwo(total + (toFiniteNumber(record?.vacation_pay) ?? 0));
  }
  return total;
}

function getQuarterAverageRate(records, month) {
  const quarter = Math.floor((month - 1) / 3);
  const startMonth = quarter * 3 + 1;
  const endMonth = startMonth + 2;
  const quarterRecords = records.filter((record) => {
    const value = Number(record?.month);
    return Number.isInteger(value) && value >= startMonth && value <= endMonth;
  });

  let totalHours = 0;
  let totalPay = 0;
  for (const record of quarterRecords) {
    const worked = toFiniteNumber(record?.worked_hours) ?? 0;
    const weekend = toFiniteNumber(record?.weekend_hours) ?? 0;
    const secondary = toFiniteNumber(record?.secondary_worked_hours) ?? 0;
    const rate = toFiniteNumber(record?.hourly_rate);
    const weekendRate = getEffectiveWeekendRate(record);
    const secondaryRate = toFiniteNumber(record?.secondary_hourly_rate);

    const add = (hours, unitRate) => {
      if (!Number.isFinite(hours) || hours <= 0 || !Number.isFinite(unitRate)) {
        return;
      }
      totalHours = roundToTwo(totalHours + hours);
      totalPay = roundToTwo(totalPay + roundToTwo(hours * unitRate));
    };

    add(worked, rate);
    add(weekend, weekendRate);
    add(secondary, secondaryRate);
  }

  return {
    startMonth,
    endMonth,
    averageRate: totalHours > 0 ? roundToTwo(totalPay / totalHours) : null,
  };
}

function renderYearTotals() {
  if (yearTotal) {
    yearTotal.textContent = formatHours(getYearTotalHours(yearRecords));
  }
  if (yearVacationTotal) {
    yearVacationTotal.textContent = formatAmount(getYearVacationTotal(yearRecords));
  }
  if (yearQuarterRate) {
    const quarter = getQuarterAverageRate(yearRecords, selectedMonth);
    const label = document.querySelector("#payroll-year-quarter-label");
    if (label) {
      label.textContent = `Pr?m?rn? sazba za ${quarter.startMonth}.?${quarter.endMonth}. m?s?c`;
    }
    yearQuarterRate.textContent = formatRate(quarter.averageRate);
  }
}

function renderMonthOverview() {
  monthOverview.replaceChildren();
  const activeMonth = selectedMonth;
  const recordMonths = new Set(yearRecords.map((record) => Number(record.month)));

  for (let month = 1; month <= 12; month += 1) {
    const button = document.createElement("button");
    const hasRecord = recordMonths.has(month);
    const isSelected = activeMonth === month;
    button.type = "button";
    button.className = `payroll-month-pill${hasRecord ? " is-filled" : ""}${isSelected ? " is-selected" : ""}`;
    button.textContent = getMonthLabel(month);
    button.title = hasRecord ? "V?kaz existuje" : "V?kaz zat?m neexistuje";
    button.disabled = isBusy || isFormOpen;
    button.addEventListener("click", () => {
      if (isBusy || isFormOpen) {
        return;
      }
      selectedMonth = month;
      clearNotices();
      renderMonthOverview();
      loadPayrollRecord();
    });
    monthOverview.append(button);
  }

  renderYearTotals();
}

async function loadYearOverview() {
  if (!employeeId) {
    return;
  }

  const year = Number(yearSelect.value);
  if (!Number.isInteger(year)) {
    yearRecords = [];
    renderMonthOverview();
    return;
  }

  const token = (yearToken += 1);

  try {
    const records = await listPayrollRecordsByEmployeeYear(employeeId, year);
    if (token !== yearToken) {
      return;
    }
    yearRecords = records;
    renderMonthOverview();
  } catch {
    if (token !== yearToken) {
      return;
    }
    // Overview is helpful but non-blocking; keep the page usable.
    yearRecords = [];
    renderMonthOverview();
  }
}

function renderRecord(record) {
  currentRecord = record;

  recordTitle.textContent = getEmployeeFullName(employee);
  recordMeta.textContent = getPeriodLabel(record.month, record.year);

  const showSecondary = hasSecondaryRate(record);
  const items = VIEW_FIELDS.filter(({ secondary }) => !secondary || showSecondary).map(({ key, label, format }) => {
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
  });

  recordValues.replaceChildren(...items);

  const worked = toFiniteNumber(record.worked_hours);
  const weekend = toFiniteNumber(record.weekend_hours);
  const secondary = toFiniteNumber(record.secondary_worked_hours) ?? 0;
  const total = worked === null || weekend === null ? null : roundToTwo(worked + weekend + secondary);
  recordTotalHours.textContent = formatHours(total);
  recordAverageRate.textContent = formatRate(
    getAverageHourlyRate({
      workedHours: record.worked_hours,
      weekendHours: record.weekend_hours,
      secondaryHours: record.secondary_worked_hours,
      hourlyRate: record.hourly_rate,
      weekendSupplement: record.weekend_hourly_supplement,
      secondaryRate: record.secondary_hourly_rate,
    }),
  );

  noRecordPanel.hidden = true;
  formPanel.hidden = true;
  recordPanel.hidden = false;
  updateActionAvailability();
  showContent();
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

async function loadPayrollRecord() {
  if (!employeeId) {
    showEmpty("Zaměstnanec nebyl nalezen.");
    return;
  }

  const period = getCurrentPeriod();
  if (!period) {
    showError("Zvolte platný měsíc a rok.", null);
    return;
  }

  const token = (loadToken += 1);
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

  formEyebrow.textContent = context.mode === "create" ? "Nový výkaz" : "Úprava výkazu";
  formTitle.textContent = context.mode === "create" ? "Nový mzdový výkaz" : "Upravit mzdový výkaz";
  formMeta.textContent = `${getEmployeeFullName(employee)} · ${getPeriodLabel(context.month, context.year)}`;
  submitButton.textContent = getSubmitLabel();

  writeForm(values);
  hideFormMessages();
  const showSecondary = hasSecondaryRate(values);
  setSecondarySectionVisible(showSecondary);
  addSecondaryButton.hidden = showSecondary;
  removeSecondaryButton.hidden = !showSecondary;

  attendanceInfo.textContent = context.attendanceInfoMessage || "";
  attendanceInfo.hidden = context.mode !== "create" || !context.attendanceInfoMessage;

  updateFormDerived();

  noRecordPanel.hidden = true;
  recordPanel.hidden = true;
  formPanel.hidden = false;

  updateControls();
  updateActionAvailability();
  renderMonthOverview();
  showContent();
  fields.worked_hours.focus();
}

async function openCreateForm() {
  if (isBusy || isFormOpen || !employeeId) {
    return;
  }

  const period = getCurrentPeriod();
  if (!period) {
    return;
  }

  const token = (prefillToken += 1);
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

    const unknownWarning = getUnknownAttendanceWarning(totals.unknownWorkedMinutesCount);
    const noRecordsWarning = records.length === 0
      ? "Pro vybrané období neexistují žádné záznamy docházky. Hodiny jsou předvyplněny nulou."
      : null;
    const attendanceInfoMessage = [noRecordsWarning, unknownWarning].filter(Boolean).join(" ");

    openForm(
      {
        mode: "create",
        recordId: null,
        employeeId,
        month: period.month,
        year: period.year,
        attendanceInfoMessage,
      },
      defaults,
      Boolean(attendanceInfoMessage),
    );
  } catch (error) {
    if (token !== prefillToken) {
      return;
    }

    // Prefill doch?zky je pomocn?, ale nesm? blokovat vytvo?en? v?kazu.
    // Chybu na?ten? nezam??ujeme za ???dn? z?znamy?.
    const defaults = getPayrollDefaults(employee, { weekdayMinutes: 0, weekendMinutes: 0 });
    const attendanceInfoMessage =
      "Doch?zku se nepoda?ilo na??st, proto hodiny nebyly p?edvypln?ny z doch?zky. Zkontrolujte a dopl?te ?daje ru?n?.";

    openForm(
      {
        mode: "create",
        recordId: null,
        employeeId,
        month: period.month,
        year: period.year,
        attendanceInfoMessage,
      },
      defaults,
      true,
    );

    showNotice(getLoadErrorMessage("Z?znamy doch?zky se nepoda?ilo na??st.", error));
  } finally {
    if (token === prefillToken) {
      isBusy = false;
      createButton.textContent = "Vytvořit výkaz";
      updateControls();
      updateActionAvailability();
      renderMonthOverview();
    }
  }
}

function closeForm() {
  formContext = null;
  supplementOverridden = false;
  isFormOpen = false;
  formPanel.hidden = true;
  hideFormMessages();
  updateControls();
  updateActionAvailability();
  renderMonthOverview();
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
  setSaving(true, context.mode === "create" ? "Vytváření…" : "Ukládání…");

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
      showFormError("Mzdový výkaz nebyl nalezen. Načtěte stránku znovu.", null);
      return;
    }

    if (
      context.employeeId !== employeeId ||
      context.month !== selectedMonth ||
      context.year !== Number(yearSelect.value)
    ) {
      closeForm();
      await loadYearOverview();
      await loadPayrollRecord();
      return;
    }

    closeForm();
    await loadYearOverview();
    renderRecord(saved);
    showSuccess(context.mode === "create" ? "Mzdový výkaz byl vytvořen." : "Změny mzdového výkazu byly uloženy.");
  } catch (error) {
    if (context.mode === "create" && isDuplicatePayrollError(error)) {
      showFormError("Mzdový výkaz pro vybrané období již existuje. Načtěte ho výběrem období.", null);
      await loadYearOverview();
    } else {
      showFormError(
        getMutationErrorMessage(
          context.mode === "create" ? "Mzdový výkaz se nepodařilo vytvořit." : "Změny mzdového výkazu se nepodařilo uložit.",
          error,
        ),
        null,
      );
    }
  } finally {
    setSaving(false, getSubmitLabel());
  }
}

async function handleDelete() {
  if (!currentRecord || isBusy) {
    return;
  }

  const record = currentRecord;
  const name = getEmployeeFullName(employee);
  const period = getPeriodLabel(record.month, record.year);

  if (!window.confirm(`Smazat mzdový výkaz pro ${name} za ${period}? Tuto akci nelze vrátit.`)) {
    return;
  }

  clearNotices();
  isBusy = true;
  updateControls();
  updateActionAvailability();
  deleteButton.textContent = "Mazání…";

  try {
    const deleted = await deletePayrollRecord(record.id);
    if (!deleted) {
      showNotice("Mzdový výkaz nebyl nalezen. Může být již smazán.");
      await loadYearOverview();
      await loadPayrollRecord();
      return;
    }

    await loadYearOverview();
    showNoRecord();
    showSuccess("Mzdový výkaz byl smazán.");
  } catch (error) {
    showNotice(getMutationErrorMessage("Mzdový výkaz se nepodařilo smazat.", error));
  } finally {
    isBusy = false;
    deleteButton.textContent = "Smazat výkaz";
    updateControls();
    updateActionAvailability();
    renderMonthOverview();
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
  if (isBusy || !isFormOpen) {
    return;
  }

  applyAutoSupplement({ force: true });
}

function handleAddSecondary() {
  if (isBusy || !isFormOpen) {
    return;
  }
  clearSecondaryFields();
  setSecondarySectionVisible(true);
  updateFormDerived();
  fields.secondary_worked_hours.focus();
}

function handleRemoveSecondary() {
  if (isBusy || !isFormOpen) {
    return;
  }
  clearSecondaryFields();
  setSecondarySectionVisible(false);
  updateFormDerived();
}

function handleBeforeUnload(event) {
  if (!isFormOpen) {
    return;
  }
  event.preventDefault();
  event.returnValue = "";
}

async function handleYearChange() {
  if (isFormOpen || isBusy) {
    return;
  }
  clearNotices();
  await loadYearOverview();
  await loadPayrollRecord();
}

async function loadEmployee() {
  employee = await getEmployee(employeeId);
  if (!employee) {
    showError("Zaměstnanec nebyl nalezen. Otevřete výkazy ze seznamu zaměstnanců.", null);
    return false;
  }

  const fullName = getEmployeeFullName(employee);
  pageTitle.textContent = fullName;
  pageLead.textContent = `Měsíční mzdové výkazy zaměstnance ${fullName}.`;
  document.title = `Mzdový výkaz – ${fullName} – ZEMĚRÁJ`;
  return true;
}


yearSelect.addEventListener("change", handleYearChange);
form.addEventListener("submit", handleFormSubmit);
form.addEventListener("input", handleFormInput);
createButton.addEventListener("click", openCreateForm);
editButton.addEventListener("click", handleEdit);
deleteButton.addEventListener("click", handleDelete);
cancelButton.addEventListener("click", handleCancel);
applySupplementButton.addEventListener("click", handleApplySupplement);
addSecondaryButton.addEventListener("click", handleAddSecondary);
removeSecondaryButton.addEventListener("click", handleRemoveSecondary);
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

  populateYearOptions(yearSelect);
  updateControls();
  renderMonthOverview();

  const rawId = new URLSearchParams(window.location.search).get("employeeId");
  const trimmedId = rawId ? rawId.trim() : "";

  if (!trimmedId || !UUID_PATTERN.test(trimmedId)) {
    showError("Odkaz na zaměstnance není platný. Otevřete výkazy ze seznamu zaměstnanců.", null);
    return;
  }

  employeeId = trimmedId.toLowerCase();
  showLoading("Načítání zaměstnance…");

  try {
    const loaded = await loadEmployee();
    if (!loaded) {
      return;
    }

    updateControls();
    await loadYearOverview();
    await loadPayrollRecord();
  } catch (error) {
    showError(getLoadErrorMessage("Zaměstnance se nepodařilo načíst.", error), isSessionExpired(error) ? null : init);
  }
}

init();
