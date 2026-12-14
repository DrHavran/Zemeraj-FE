// Employee detail page: loads one employee, validates the form and saves edits.

import { requireSession } from "../auth.js";
import { sortCompaniesForSelect } from "../lib/selection.js";
import { getEmployee, listCompanies, updateEmployee } from "../services/employees.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_HOURLY_RATE = 99999999.99;

const loadingPanel = document.querySelector("#employee-loading");
const errorPanel = document.querySelector("#employee-error");
const errorMessage = document.querySelector("#employee-error-message");
const retryButton = document.querySelector("#employee-retry");
const contentPanel = document.querySelector("#employee-content");
const form = document.querySelector("#employee-form");
const saveButton = document.querySelector("#employee-save");
const formError = document.querySelector("#employee-form-error");
const formSuccess = document.querySelector("#employee-form-success");
const attendanceLink = document.querySelector("#attendance-link");
const payrollLink = document.querySelector("#payroll-link");
const heading = document.querySelector(".page-header h1");

const rateFormatter = new Intl.NumberFormat("cs-CZ", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const czechCollator = new Intl.Collator("cs", { sensitivity: "base" });

const fields = {
  first_name: form.elements.first_name,
  last_name: form.elements.last_name,
  email: form.elements.email,
  phone: form.elements.phone,
  company_id: form.elements.company_id,
  hourly_rate: form.elements.hourly_rate,
  is_active: form.elements.is_active,
};

let employeeId = null;
let companies = [];
let isSaving = false;

function showLoadingState() {
  loadingPanel.hidden = false;
  errorPanel.hidden = true;
  contentPanel.hidden = true;
}

function showLoadError(message) {
  loadingPanel.hidden = true;
  contentPanel.hidden = true;
  errorMessage.textContent = message;
  retryButton.hidden = !employeeId;
  errorPanel.hidden = false;
}

function showContent() {
  loadingPanel.hidden = true;
  errorPanel.hidden = true;
  contentPanel.hidden = false;
}

function hideMessages() {
  formError.hidden = true;
  formError.textContent = "";
  formSuccess.hidden = true;
  formSuccess.textContent = "";
}

function showFormError(message, field) {
  formSuccess.hidden = true;
  formError.textContent = message;
  formError.hidden = false;

  if (field) {
    field.setAttribute("aria-invalid", "true");
    field.focus();
  }
}

function showFormSuccess() {
  formError.hidden = true;
  formError.textContent = "";
  formSuccess.textContent = "Změny byly úspěšně uloženy.";
  formSuccess.hidden = false;
}

function createOption(value, label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

function renderCompanyOptions(selectedCompanyId) {
  const sortedCompanies = sortCompaniesForSelect(companies);

  const options = [];
  for (const company of sortedCompanies) {
    options.push(createOption(company.id, company.name ?? ""));
  }
  options.push(createOption("", "Nezařazeno"));

  fields.company_id.replaceChildren(...options);

  if (sortedCompanies.some((company) => company.id === selectedCompanyId)) {
    fields.company_id.value = selectedCompanyId;
  } else {
    fields.company_id.value = "";
  }
}



function formatHourlyRate(value) {
  if (value === null || value === undefined || value === "") {
    return "";
  }

  const rate = Number(value);

  if (!Number.isFinite(rate)) {
    return "";
  }

  return rateFormatter.format(rate);
}

function writeForm(employee) {
  fields.first_name.value = employee.first_name ?? "";
  fields.last_name.value = employee.last_name ?? "";
  fields.email.value = employee.email ?? "";
  fields.phone.value = employee.phone ?? "";
  fields.company_id.value = employee.company_id ?? "";
  fields.hourly_rate.value = formatHourlyRate(employee.hourly_rate);
  fields.is_active.checked = employee.is_active === true;

  for (const field of Object.values(fields)) {
    field.removeAttribute("aria-invalid");
  }
}

function applyEmployeeMeta(employee) {
  const fullName =
    [employee.first_name, employee.last_name].filter(Boolean).join(" ") || "Zaměstnanec";

  heading.textContent = fullName;
  document.title = `${fullName} – ZEMĚRÁJ`;
}

function readForm() {
  return {
    first_name: fields.first_name.value.trim(),
    last_name: fields.last_name.value.trim(),
    email: fields.email.value.trim(),
    phone: fields.phone.value.trim(),
    company_id: fields.company_id.value,
    hourly_rate: fields.hourly_rate.value.trim(),
    is_active: fields.is_active.checked,
  };
}

// Returns { value } for an empty or valid rate and { error: true } otherwise.
function parseHourlyRate(rawValue) {
  const trimmed = rawValue.trim();

  // An empty rate is allowed and stored as null.
  if (!trimmed) {
    return { value: null };
  }

  const normalized = trimmed.replace(/\s+/g, "").replace(",", ".");

  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    return { error: true };
  }

  const value = Number(normalized);

  if (!Number.isFinite(value) || value < 0 || value > MAX_HOURLY_RATE) {
    return { error: true };
  }

  return { value };
}

function validate(values) {
  if (!values.first_name) {
    return { message: "Vyplňte jméno.", field: fields.first_name };
  }

  if (!values.last_name) {
    return { message: "Vyplňte příjmení.", field: fields.last_name };
  }

  if (values.email && !EMAIL_PATTERN.test(values.email)) {
    return { message: "Zadejte platnou e-mailovou adresu.", field: fields.email };
  }

  // Company assignment is optional, but a chosen company must exist.
  if (
    values.company_id &&
    !companies.some((company) => company.id === values.company_id)
  ) {
    return { message: "Vyberte platnou firmu.", field: fields.company_id };
  }

  if (parseHourlyRate(values.hourly_rate).error) {
    return {
      message:
        "Zadejte hodinovou sazbu jako nezáporné číslo s nejvýše dvěma desetinnými místy.",
      field: fields.hourly_rate,
    };
  }

  return null;
}

function setSaving(saving) {
  isSaving = saving;
  saveButton.disabled = saving;
  saveButton.textContent = saving ? "Ukládání…" : "Uložit změny";
}

function getSaveErrorMessage(error) {
  if (error?.status === 401 || error?.code === "PGRST301") {
    return "Platnost přihlášení vypršela. Přihlaste se znovu.";
  }

  if (
    !navigator.onLine ||
    error?.name === "TypeError" ||
    error?.name === "AuthRetryableFetchError" ||
    error?.status === 0 ||
    error?.status >= 500
  ) {
    return "Změny se nepodařilo uložit. Zkontrolujte připojení a zkuste to znovu.";
  }

  return "Změny se nepodařilo uložit. Zkuste to znovu.";
}

async function handleSubmit(event) {
  event.preventDefault();

  if (isSaving) {
    return;
  }

  const values = readForm();
  const validationError = validate(values);

  if (validationError) {
    showFormError(validationError.message, validationError.field);
    return;
  }

  hideMessages();
  setSaving(true);

  try {
    const parsedRate = parseHourlyRate(values.hourly_rate);
    const saved = await updateEmployee(employeeId, {
      first_name: values.first_name,
      last_name: values.last_name,
      email: values.email || null,
      phone: values.phone || null,
      company_id: values.company_id || null,
      hourly_rate: parsedRate.value === null ? null : parsedRate.value.toFixed(2),
      is_active: values.is_active,
    });

    if (!saved) {
      showFormError(
        "Změny se nepodařilo uložit. Zaměstnanec nebyl nalezen nebo k němu nemáte oprávnění.",
      );
      return;
    }

    writeForm({
      ...values,
      email: values.email || null,
      phone: values.phone || null,
      company_id: values.company_id || null,
      hourly_rate: parsedRate.value,
    });
    applyEmployeeMeta(values);
    showFormSuccess();
  } catch (error) {
    showFormError(getSaveErrorMessage(error));
  } finally {
    setSaving(false);
  }
}

async function loadEmployee() {
  showLoadingState();

  try {
    const [employee, companyRows] = await Promise.all([
      getEmployee(employeeId),
      listCompanies(),
    ]);

    if (!employee) {
      showLoadError(
        "Zaměstnanec nebyl nalezen. Může být odstraněn nebo k němu nemáte přístup.",
      );
      return;
    }

    companies = companyRows;
    renderCompanyOptions(employee.company_id);
    writeForm(employee);
    applyEmployeeMeta(employee);
    hideMessages();
    showContent();
  } catch (error) {
    if (error?.status === 401 || error?.code === "PGRST301") {
      showLoadError("Platnost přihlášení vypršela. Přihlaste se znovu.");
      return;
    }

    showLoadError("Načtení zaměstnance se nezdařilo. Zkuste to znovu.");
  }
}

form.addEventListener("submit", handleSubmit);

form.addEventListener("input", (event) => {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
    event.target.removeAttribute("aria-invalid");
    formError.hidden = true;
    formSuccess.hidden = true;
  }
});

retryButton.addEventListener("click", () => {
  loadEmployee();
});

async function init() {
  const session = await requireSession();

  if (!session) {
    return;
  }

  const rawId = new URLSearchParams(window.location.search).get("id");
  const trimmedId = rawId ? rawId.trim() : "";

  if (!trimmedId) {
    showLoadError("Chybí identifikátor zaměstnance. Otevřete detail ze seznamu zaměstnanců.");
    return;
  }

  if (!UUID_PATTERN.test(trimmedId)) {
    showLoadError("Identifikátor zaměstnance není platný. Otevřete detail ze seznamu zaměstnanců.");
    return;
  }

  employeeId = trimmedId.toLowerCase();

  attendanceLink.href = `attendance-detail.html?employeeId=${encodeURIComponent(employeeId)}`;
  payrollLink.href = `payroll-detail.html?employeeId=${encodeURIComponent(employeeId)}`;

  await loadEmployee();
}

init();
