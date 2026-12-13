# Zemeraj-FE

Front end for ZAMĚRAJ, a small administration app for employee attendance and
monthly payroll.

The project is plain HTML, CSS and JavaScript ES modules. It has no
frameworks, TypeScript, npm dependencies or build step, and it can be deployed
directly to GitHub Pages.

## Status

Stage 3 (Supabase integration and authentication) is implemented. The login
page is connected to Supabase, and all application pages require an
authenticated session. Employee, attendance and payroll features are not
implemented yet.

## Pages

| File              | Purpose                         | Access        |
| ----------------- | ------------------------------- | ------------- |
| `index.html`      | Login                           | Public        |
| `employees.html`  | Employee listing                | Authenticated |
| `employee.html`   | Employee detail and editing     | Authenticated |
| `attendance.html` | Attendance overview (read-only) | Authenticated |
| `payroll.html`    | Monthly payroll records         | Authenticated |

## Project structure

```
css/       Design tokens, layout and reusable components
js/        Config, Supabase client, auth, layout and page modules
js/pages/  Page-specific JavaScript modules
```

The key JavaScript modules are:

- `js/config.js` – Supabase project URL and publishable key.
- `js/supabase.js` – the shared Supabase client with session persistence and
  automatic token refresh.
- `js/auth.js` – shared authentication helpers and the protected-page guard.
- `js/layout.js` – runs the guard, renders the sidebar and handles logout.
- `js/pages/login.js` – login form behavior and Czech error messages.

`AGENTS.md` documents the conventions and permanent product requirements.

## Authentication

- Signing in uses `supabase.auth.signInWithPassword` and redirects to
  `employees.html`.
- Authenticated users who open `index.html` are redirected to
  `employees.html`.
- Protected pages check the session before rendering content. Visitors without
  a session are redirected to `index.html`, including when opening a protected
  URL directly.
- The sidebar button "Odhlásit se" calls Supabase `signOut` and redirects to
  `index.html`. Back-forward cache restores are re-checked so they cannot
  restore access after logout.
- Registration and password recovery are not implemented.
- There is no application user table or role management. Every authenticated
  user has the same permissions, as configured in the database.

## Supabase configuration

`js/config.js` contains the project URL and the publishable (client-side) key.
The publishable key is intentionally public and may be committed.

The official Supabase JavaScript SDK v2 is imported from jsDelivr and pinned to
version `2.120.0` in `js/supabase.js`. There is no npm dependency or build step.

Only the publishable key may be used in this repository. Never add a secret key
or a `service_role` key to the front end.

## Local preview

ES modules are loaded over HTTP, so serve the folder with a local static
server instead of opening the HTML files directly with `file://`. Internet
access is required because the SDK and authentication requests go to CDN and
Supabase servers.

With Python (usually already installed):

```sh
python -m http.server 8000
```

Then open <http://localhost:8000>.

With Node.js, an ad-hoc server works too (no project dependency is added):

```sh
npx serve .
```

Alternatively, use the Live Server extension in VS Code and open
`index.html`.

Authentication requires an existing Supabase user account. Since registration
is not implemented, create the account in the Supabase dashboard. Never put
test credentials in this repository.

## Deployment

The site is designed for GitHub Pages. Publish the repository root from the
`main` branch and enable Pages in the repository settings. All links and asset
paths are relative, so the site works both at a domain root and under a
repository subpath. The empty `.nojekyll` file disables Jekyll processing.

Do not commit, push or deploy automatically; perform those steps deliberately.

## Data model summary

- Companies are separate entities; each employee belongs to exactly one
  company.
- Employees are edited (not created or deleted) through the UI for now.
- Attendance is read-only, one record per employee per day.
- Monthly payroll records are unique per employee, month and year, and can be
  created, viewed, edited and deleted.
- Saved payroll records stay independent of later employee rate or attendance
  changes.

See `AGENTS.md` for the complete list of permanent requirements.
