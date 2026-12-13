# Zemeraj-FE agent guide

Front end for ZAMĚRAJ, a small administration app for employee attendance and
monthly payroll. This document defines conventions and permanent product
requirements. Read it before making changes.

## Technical constraints

- Vanilla HTML, CSS and JavaScript ES modules only.
- No frameworks, TypeScript, npm dependencies or build tools.
- Supabase JavaScript SDK v2 is loaded from a CDN and pinned to an exact
  version. Do not use npm or add a bundler.
- The site must be directly deployable to GitHub Pages using relative paths.
- All visible UI content must be in Czech.
- Source code, comments, filenames and documentation must be in English.
- Supabase provides authentication now and will provide database access later.

## Current scope

Stage 3 (Supabase integration and authentication) is implemented. Employee,
attendance and payroll functionality, database queries, mock data, registration
and password recovery are not implemented yet.

## Authentication

- `js/config.js` holds `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`.
- `js/supabase.js` owns the single shared Supabase client. Session persistence
  and automatic token refresh are enabled, and the SDK version is pinned.
- `js/auth.js` is the single entry point for authentication: signing in,
  signing out, reading the current session, guarding pages, redirecting the
  login page and watching authentication state changes.
- `index.html` is the login page. It signs in with
  `supabase.auth.signInWithPassword` and redirects authenticated users to
  `employees.html`, including users who open the login page while already
  authenticated.
- Application pages opt into the shared guard by setting `data-page` on
  `<body>` and loading `js/layout.js`. The guard checks the session before the
  sidebar is rendered or content is revealed; unauthenticated visitors are
  redirected to `index.html`, also on direct URL access.
- The sidebar logout button calls Supabase `signOut` and then redirects to
  `index.html`. Restored back-forward cache snapshots are re-checked by
  reloading the page so logged-out users cannot return to protected content.
- Login errors are mapped to understandable Czech messages. Never display raw
  Supabase errors. Map unknown failures to a generic Czech message.
- Never log passwords, access tokens or refresh tokens.
- Registration and password recovery are intentionally not implemented yet.

## Database context

The Supabase database already exists with these tables:

- `companies`
- `employees`
- `attendance_records`
- `monthly_payroll_records`

RLS and database permissions are configured. All authenticated users have equal
permissions and unauthenticated users have no database access. There is no
separate application users table, administrator UUID or role management. Do not
modify the database or its policies.

## Permanent product requirements

### Companies and employees

- Companies are separate database entities.
- Employees belong to exactly one company.
- Employees have first name, last name, email, phone, company, hourly rate and
  active status.
- The employee listing supports searching, sorting, company filtering and
  active-only filtering.
- Employees can be edited but not created or deleted through the UI for now.

### Attendance

- Attendance records are read-only, with one record per employee per day.
- Attendance contains work date, arrival time, departure time and worked
  minutes.

### Payroll

- Monthly payroll records are unique per employee, month and year.
- Monthly payroll records can be created, viewed, edited and deleted.
- Regular and weekend worked hours are separate. Their sum represents total
  worked hours.
- The weekend hourly supplement defaults to 10% of the normal hourly rate.
- Weekend hours are paid at the normal hourly rate plus the weekend supplement.
- Payroll hours and rates are automatically prefilled but manually editable.
- Vacation pay, bonuses and tax are monetary amounts in CZK.
- Saved payroll records must remain independent of subsequent employee rate or
  attendance changes.
- Google Sheets export will be implemented later.

### Security and data

- Never expose Supabase secret keys. Only the publishable (client-side) key may
  ever be used in this front end. The publishable key is intentionally public.
- Never commit actual employee or payroll data, or any other sensitive data.
- Never commit credentials, access tokens or refresh tokens.

## Project structure

```
.
├── index.html          Login page (no sidebar)
├── employees.html      Employee listing
├── employee.html       Employee detail and editing
├── attendance.html     Attendance overview
├── payroll.html        Monthly payroll records
├── css/
│   ├── main.css        Design tokens and base element styles
│   ├── layout.css      Sidebar shell, auth gate, page container, login layout
│   └── components.css  Reusable cards, headers, forms and buttons
├── js/
│   ├── config.js       Supabase URL and publishable key
│   ├── supabase.js     Shared Supabase client
│   ├── auth.js         Shared authentication helpers and page guard
│   ├── layout.js       Auth guard, shared sidebar and logout behavior
│   └── pages/
│       └── login.js    Login page behavior
├── AGENTS.md           This guide
├── README.md           Project overview and local preview instructions
├── .gitignore
└── .nojekyll
```

## Conventions

- Use relative URLs for links, styles, scripts and future assets so the site
  works from a GitHub Pages subpath. CDN URLs for the pinned SDK are absolute by
  design.
- The sidebar is rendered by `js/layout.js`. Content pages opt in with
  `<body data-page="...">`; the login page deliberately has no `data-page` and
  therefore no sidebar or guard.
- Keep design tokens in `css/main.css`, structural layout in `css/layout.css`
  and reusable UI pieces in `css/components.css`.
- Put page-specific behavior in `js/pages/<page>.js`.
- Keep authentication logic in `js/auth.js`. Do not duplicate session checks in
  page modules.
- Keep the code simple and explicit. Avoid overengineering and unnecessary
  abstractions.
- Do not commit, push or deploy changes automatically unless asked.

## Local preview

See the "Local preview" section in `README.md`.
