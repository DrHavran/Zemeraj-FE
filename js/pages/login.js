// Login page: signs in through Supabase and shows Czech error messages.

import { redirectIfAuthenticated, redirectToApp, signIn } from "../auth.js";

const form = document.querySelector("#login-form");
const submitButton = document.querySelector("#login-submit");
const errorBox = document.querySelector("#login-error");

let isSubmitting = false;

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

function hideError() {
  errorBox.textContent = "";
  errorBox.hidden = true;
}

function getErrorMessage(error) {
  const code = error?.code ?? "";
  const message = String(error?.message ?? "").toLowerCase();

  if (
    !navigator.onLine ||
    error?.name === "AuthRetryableFetchError" ||
    error?.name === "TypeError" ||
    error?.status === 0 ||
    error?.status >= 500
  ) {
    return "Nepodařilo se připojit k serveru. Zkuste to znovu.";
  }

  if (error?.status === 429) {
    return "Příliš mnoho pokusů. Zkuste to znovu později.";
  }

  if (code === "invalid_credentials" || message.includes("invalid login credentials")) {
    return "Nesprávný e-mail nebo heslo.";
  }

  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "E-mail nebyl potvrzen. Zkontrolujte svou e-mailovou schránku.";
  }

  return "Přihlášení se nezdařilo. Zkuste to znovu.";
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (isSubmitting) {
    return;
  }

  isSubmitting = true;
  hideError();

  const buttonLabel = submitButton.textContent;
  submitButton.disabled = true;
  submitButton.textContent = "Přihlašování…";

  let signedIn = false;

  try {
    const { data, error } = await signIn(
      form.elements.email.value.trim(),
      form.elements.password.value,
    );

    if (error) {
      showError(getErrorMessage(error));
      return;
    }

    if (!data.session) {
      showError("E-mail nebyl potvrzen. Zkontrolujte svou e-mailovou schránku.");
      return;
    }

    signedIn = true;
    redirectToApp();
  } catch {
    showError("Nepodařilo se připojit k serveru. Zkuste to znovu.");
  } finally {
    if (!signedIn) {
      isSubmitting = false;
      submitButton.disabled = false;
      submitButton.textContent = buttonLabel;
    }
  }
});

redirectIfAuthenticated().catch(() => {
  // Stay on the login page when the session cannot be checked.
});
