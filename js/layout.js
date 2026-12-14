// Shared application layout for authenticated pages.
// Pages opt in by setting data-page on <body>; the login page has no data-page.

import { redirectToLogin, requireSession, signOut, watchForSignOut } from "./auth.js";

const NAV_ITEMS = [
  { page: "employees", label: "Zaměstnanci", href: "employees.html" },
  { page: "attendance", label: "Docházka", href: "attendance.html" },
  { page: "payroll", label: "Mzdové výkazy", href: "payroll.html" },
  { page: "export", label: "Export výkazů", href: "export.html" },
];

const activePage = document.body.dataset.page;

function renderSidebar() {
  const navLinks = NAV_ITEMS.map(({ page, label, href }) => {
    const current = page === activePage ? ' aria-current="page"' : "";
    return `<a class="sidebar__link" href="${href}"${current}>${label}</a>`;
  }).join("");

  const sidebar = document.createElement("aside");
  sidebar.className = "sidebar";
  sidebar.innerHTML = `
    <a class="sidebar__brand" href="employees.html">ZEMĚRÁJ</a>
    <nav class="sidebar__nav" aria-label="Hlavní navigace">
      ${navLinks}
    </nav>
    <div class="sidebar__footer">
      <button class="sidebar__link sidebar__link--logout" type="button" data-logout>Odhlásit se</button>
    </div>
  `;

  document.body.prepend(sidebar);

  const logoutButton = sidebar.querySelector("[data-logout]");
  logoutButton.addEventListener("click", () => handleLogout(logoutButton));
}

async function handleLogout(button) {
  if (button.disabled) {
    return;
  }

  button.disabled = true;

  try {
    await signOut();
  } catch {
    // The redirect below re-checks the session on the login page.
  }

  redirectToLogin();
}

function revealPage() {
  document.body.classList.add("is-authenticated");
}

async function init() {
  if (!activePage) {
    return;
  }

  const session = await requireSession();

  if (!session) {
    return;
  }

  renderSidebar();
  revealPage();
  watchForSignOut();

  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) {
      return;
    }

    // Do not leave protected content visible in a frozen page snapshot.
    document.body.classList.remove("is-authenticated");
  });

  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) {
      return;
    }

    // A restored back-forward cache snapshot must pass the guard again.
    document.body.classList.remove("is-authenticated");
    window.location.reload();
  });
}

init();
