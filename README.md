# Zeměráj FE

Front end for Zeměráj, a small administration app for employee attendance and
monthly payroll. The repository itself is named `Zemeraj-FE`; do not rename it
or change the deployment paths.

The project is plain HTML, CSS and JavaScript ES modules. It has no
frameworks, TypeScript, npm dependencies or build step, and it can be deployed
directly to GitHub Pages.

## Status

Stage 7 (Excel payroll export) is implemented. Authenticated users can browse,
search, filter and sort employees, open an employee detail page and edit the
employee's contact details, optional company, optional hourly rate and active
status. They can open a read-only attendance viewer for a chosen employee, month
and year, with weekday and weekend totals. They can view, create, edit and
delete monthly payroll records, with hours and rates prefilled from attendance
and the employee's current rate. They can also export saved monthly payroll
records to an Excel workbook filtered by year, selected months and companies.

## Pages

| File              | Purpose                         | Access        |
| ----------------- | ------------------------------- | ------------- |
| `index.html`      | Login                           | Public        |
| `employees.html`  | Employee listing                | Authenticated |
| `employee.html`   | Employee detail and editing     | Authenticated |
| `attendance.html` | Attendance overview (read-only) | Authenticated |
| `payroll.html`    | Monthly payroll records         | Authenticated |
| `export.html`     | Excel export of payroll records | Authenticated |

## Project structure

```
css/           Design tokens, layout and reusable components
js/            Config, Supabase client, auth, layout and page modules
js/lib/        Shared date, duration, aggregation, text and Excel helpers
js/pages/      Page-specific JavaScript modules
js/services/   Reusable database queries
js/vendor/     Vendored third-party browser libraries and license notices
```

The key JavaScript modules are:

- `js/config.js` – Supabase project URL and publishable key.
- `js/supabase.js` – the shared Supabase client with session persistence and
  automatic token refresh.
- `js/auth.js` – shared authentication helpers and the protected-page guard.
- `js/layout.js` – runs the guard, renders the sidebar and handles logout.
- `js/pages/login.js` – login form behavior and Czech error messages.
- `js/services/employees.js` – employee and company queries, including the
  paginated listing and the confirmed employee update.
- `js/services/attendance.js` – read-only attendance queries by employee and
  month range.
- `js/services/payroll.js` – monthly payroll queries plus explicit insert,
  update and delete operations.
- `js/lib/attendance.js` – shared date, duration and aggregation helpers.
- `js/lib/payroll.js` – shared payroll parsing, validation, formatting and
  prefill calculations.
- `js/lib/selection.js` – shared employee, month and year selection helpers.
- `js/lib/text.js` – shared diacritic-insensitive search normalization.
- `js/pages/employees.js` – employee listing, search, filtering and sorting.
- `js/pages/employee.js` – employee detail loading, validation and saving.
- `js/pages/attendance.js` – attendance selection, table and monthly summary.
- `js/pages/payroll.js` – payroll selection, viewing, form, saving and deletion.
- `js/services/export.js` – read-only paginated payroll export queries.
- `js/lib/excel.js` – Excel workbook generation and download.
- `js/pages/export.js` – export page selection, validation and download flow.

`AGENTS.md` documents the conventions and permanent product requirements.

## Authentication

- Signing in uses `supabase.auth.signInWithPassword` and redirects to
  `employees.html`.
- Authenticated users who open `index.html` are redirected to
  `employees.html`.
- Protected pages check the session before rendering content or requesting
  database data. Visitors without a session are redirected to `index.html`,
  including when opening a protected URL directly.
- The sidebar button "Odhlásit se" calls Supabase `signOut` and redirects to
  `index.html`. Back-forward cache restores are re-checked so they cannot
  restore access after logout.
- Registration and password recovery are not implemented.
- There is no application user table or role management. Every authenticated
  user has the same permissions, as configured in the database.

## Employee management

- The employee listing loads all employees together with their company and all
  companies for the filter. Results are fetched page by page, so the Supabase
  row limit does not silently truncate the table.
- The table shows first name, last name, email, phone, company, hourly rate and
  status. Inactive employees are muted and marked "Neaktivní".
- Search covers first name, last name, full name in both orders, email and
  phone. It is case-insensitive and ignores Czech diacritics.
- Sorting by first name, last name, company and hourly rate supports both
  directions and uses Czech collation for names. The default is last name
  ascending. The "Pouze aktivní zaměstnanci" checkbox limits the table to active
  employees. All controls combine, and the number of matching employees is
  displayed.
- The company filter offers "Všechny firmy" and "Nezařazeno". Company
  assignment and the hourly rate are optional; missing values are stored as
  `null` and shown as an em dash (—) in the table. A missing rate is never
  shown as zero, and employees without a rate sort last by rate in both
  directions.
- Clicking an employee row or their name opens `employee.html?id=...`. The name
  is a real link, so the detail is also reachable with the keyboard.
- The detail page loads the employee and the company list, validates the form
  in Czech and updates only the selected employee's permitted fields: first
  name, last name, email, phone, company, hourly rate and active status. The
  company dropdown offers "Nezařazeno".
- Empty email, phone, company and hourly rate values are stored as `null`.
  Names and contact values are trimmed. When provided, the hourly rate must be
  a non-negative number with at most two decimal places and within the
  `numeric(10,2)` range.
- The save button is disabled while saving and success is only shown after the
  database confirms the update. Success reads "Změny byly úspěšně uloženy."
  Entered values stay in the form when saving fails.
- Employees cannot be created or deleted through the UI.

## Attendance

- The attendance page selects an employee, month and year, defaulting to the
  current month and year without preselecting an employee. It shows "Vyberte
  zaměstnance." until a choice is made.
- The employee list includes active and inactive employees, marks inactive
  employees, sorts by surname with Czech collation and can be searched by name
  without regard to diacritics.
- `attendance.html?employeeId=<uuid>` selects the linked employee when the
  identifier is valid. Invalid or unknown identifiers show a Czech message.
- Records are queried for an inclusive first day of the selected month and an
  exclusive first day of the following month, so December to January works
  correctly.
- The table shows the date in Czech format, arrival and departure as `HH:mm`,
  and the stored `worked_minutes` as `H:mm`. Durations are never recalculated
  from the times. Records are sorted by date ascending and weekend rows are
  subtly distinguished.
- The monthly summary reports weekday minutes, weekend minutes and total
  minutes. Aggregation uses integer minutes and the stored `worked_minutes`
  values only; weekend minutes are not included in the weekday total.
- Loading, empty, error and stale-response states are handled with Czech
  messages. Attendance is read-only for now.

## Payroll

- The payroll page selects an employee, month and year, defaulting to the
  current period without preselecting an employee. It shows "Vyberte
  zaměstnance." until a choice is made.
- Employees are sorted by surname with Czech collation, inactive employees are
  marked, and the search ignores Czech diacritics. `payroll.html?employeeId=...`
  selects a valid linked employee; invalid or unknown links show a Czech
  message.
- Selecting an employee and period only queries `monthly_payroll_records`. It
  never creates a record automatically. When none exists, the page shows "Pro
  vybrané období neexistuje mzdový výkaz." and a "Vytvořit výkaz" button.
- Creating a record prefills weekday and weekend hours from attendance, converts
  stored minutes to hours rounded to two decimals, uses the employee's current
  hourly rate and sets the weekend supplement to 10% of it. Vacation pay, bonus
  and tax start at zero. Every value remains editable.
- With no attendance records, hours start at zero and a Czech notice explains
  that no attendance exists. An attendance error shows an error and a retry
  instead of pretending the month is empty. A missing employee rate leaves the
  rate and supplement blank for manual entry.
- While creating a record, changing the hourly rate updates the supplement to
  10% unless it was manually overridden. "Použít 10 %" restores the default.
- An optional "Druhá hodinová sazba" section adds a secondary hourly rate.
  Secondary hours default to zero and the secondary rate starts blank, since
  attendance cannot distinguish primary from secondary work. "Přidat druhou
  sazbu" reveals the section and "Odebrat druhou sazbu" removes it, resetting
  secondary hours to zero and the secondary rate to null.
- Worked hours are split into weekday hours, weekend hours and secondary-rate
  hours; their sum is the total worked hours and secondary hours are never
  counted twice. The secondary hourly rate is a full rate, not a supplement, and
  the weekend supplement continues to apply to the primary rate only.
- Existing records show every saved field plus derived total worked hours and
  the effective weekend rate. The secondary hours and secondary rate are shown
  only when a secondary rate is present. These derived values are not stored.
  "Upravit výkaz" fills the form only from the saved record and does not
  recalculate it from current attendance or rates. The employee, month and year
  stay locked while editing.
- Numeric fields require finite, non-negative values with at most two decimal
  places within `numeric(10,2)`. Czech comma decimals are accepted, zero is
  valid, and empty input is never converted to zero. Worked-hours fields are
  entered in decimal quarter hours (.00, .25, .50, .75); monetary fields are
  not restricted to quarter-hour increments. A secondary hourly rate is required
  when secondary hours exceed zero.
- New records use an explicit INSERT and existing records an UPDATE; upsert is
  not used. Updates and deletions target the selected record ID and only report
  success after the database confirms the result. Duplicate employee/period
  errors offer loading the existing record.
- Deleting asks for confirmation naming the employee and period, then returns to
  the no-record state. Submission buttons are disabled during requests and
  entered values survive failures.
- Unsaved forms lock the employee and period selectors and warn before leaving
  the page. Stale responses from previous selections are ignored.

## Excel export

- The export page selects a year and either the whole year or any combination of
  selected months. It defaults to the current year and the whole-year mode.
- Companies are loaded dynamically from Supabase. Every company can be selected
  or cleared, and the special "Nezařazeno" option includes employees without a
  company (`company_id` is `null`). At least one month and one company/unassigned
  option must be selected before export.
- Export reads saved `monthly_payroll_records` for the selected year and months,
  including the related employee and current company. It includes active and
  inactive employees, uses saved historical payroll values only, never
  recalculates attendance, never creates missing records and loads results page
  by page to avoid the Supabase row limit.
- The workbook is generated locally in the browser as a real `.xlsx` file using
  SheetJS Community Edition 0.20.3, vendored in `js/vendor/` together with its
  Apache-2.0 license notice. Payroll data is not sent to any external export
  service.
- The workbook contains one worksheet per selected company that has matching
  records. Worksheet names are sanitized for Excel rules (max 31 characters,
  invalid characters removed, unique names) while preserving Czech characters
  where possible.
- Each row is one saved monthly payroll record. Rows are sorted by employee
  surname, first name and month using Czech locale rules. Columns are:
  employee, year, month, total worked hours, weekday primary hours, hourly rate,
  weekend hours, weekend supplement, secondary hours, secondary hourly rate,
  vacation pay, bonus and tax.
- Total worked hours are `worked_hours + weekend_hours + secondary_worked_hours`.
  The export does not add salary totals, net/gross calculations, tax logic or
  Excel formulas.
- Company grouping uses the employee's current company assignment because
  payroll records do not store historical company assignments. The export page
  shows this limitation.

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

Employee and company data require an existing Supabase user account. Since
registration is not implemented, create the account in the Supabase dashboard.
Never put test credentials in this repository.

## Deployment

The site is designed for GitHub Pages. Publish the repository root from the
`main` branch and enable Pages in the repository settings. All links and asset
paths are relative, so the site works both at a domain root and under a
repository subpath. The empty `.nojekyll` file disables Jekyll processing.

Do not commit, push or deploy automatically; perform those steps deliberately.

## Data model summary

- Companies are separate entities; employees may be assigned to one company or
  left unassigned.
- Employees are edited (not created or deleted) through the UI for now.
- Attendance is read-only, one record per employee per day.
- Monthly payroll records are unique per employee, month and year, and can be
  created, viewed, edited and deleted.
- Saved payroll records stay independent of later employee rate or attendance
  changes.

See `AGENTS.md` for the complete list of permanent requirements.
