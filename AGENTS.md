# Zeměráj FE agent guide

Front end for Zeměráj, a small administration app for employee attendance and
monthly payroll. This document defines conventions and permanent product
requirements. Read it before making changes. The repository is named
`Zemeraj-FE`; do not rename it or change the deployment paths.

## Technical constraints

- Vanilla HTML, CSS and JavaScript ES modules only.
- No frameworks, TypeScript, npm dependencies or build tools.
- Supabase JavaScript SDK v2 is loaded from a CDN and pinned to an exact
  version. Do not use npm or add a bundler.
- The site must be directly deployable to GitHub Pages using relative paths.
- All visible UI content must be in Czech.
- Source code, comments, filenames and documentation must be in English.
- Supabase provides authentication and database access. All queries run as the
  signed-in user and rely on the existing RLS policies.

## Current scope

Stage 7 (Excel payroll export) is implemented: a payroll page can view, create,
edit and delete monthly payroll records, with defaults derived from attendance,
and an export page can generate a local `.xlsx` workbook from saved monthly
payroll records. Stage 5 attendance viewing and Stage 4 employee management are
complete, including optional company assignment and hourly rate. Google Sheets
export, net or gross salary calculations, statutory payroll calculations,
employee creation and deletion, attendance editing, mock data, registration and
password recovery are not implemented yet.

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
- Employees belong to at most one company. Company assignment is optional.
- Employees have first name, last name, email, phone, company, hourly rate and
  active status. Email, phone, company and hourly rate may be `null`.
- The employee listing supports searching, sorting, company filtering and
  active-only filtering.
- Employees can be edited but not created or deleted through the UI for now.
- Inactive employees are visually muted and marked "Neaktivní"; active
  employees are marked "Aktivní".
- Employee names in the listing are links to `employee.html?id=<uuid>` and must
  stay keyboard accessible. Rows may also be clickable as an enhancement.
- Search is case-insensitive and Czech diacritic-insensitive, and covers first
  name, last name, full name, email and phone. Sorting by name, surname, company
  and hourly rate uses Czech locale rules; the default is surname ascending.
- The company filter offers "Všechny firmy" and "Nezařazeno" (employees without
  a company).
- Employees without an hourly rate sort last when sorting by rate in either
  direction. A missing rate must never be displayed or treated as zero; an
  explicitly entered zero is a valid rate.
- Missing email, phone, company and hourly rate values are displayed as an em
  dash (—) in the employee table.
- Load complete result sets page by page instead of relying on the Supabase
  default row limit.
- The detail page reads the employee UUID from the `id` query parameter and
  handles a missing, invalid or nonexistent identifier gracefully.
- Editable fields are first name, last name, email, phone, company, hourly rate
  and active status. Never change the employee UUID.
- First name and last name are required. Email is validated when present.
  Phone numbers are text. Company assignment is optional, but a selected
  company must exist. The hourly rate is optional; when provided it must be
  finite, non-negative, have at most two decimal places and fit `numeric(10,2)`.
- The detail company dropdown offers "Nezařazeno" for no company.
- Trim surrounding whitespace and store empty email, phone, company and hourly
  rate values as `null`.
- Disable the save button while saving, keep entered values on failure, and only
  show "Změny byly úspěšně uloženy." after the database confirms that the
  intended employee row was updated.
- Do not implement employee creation or deletion yet.

### Data access

- Keep reusable database queries in `js/services/`.
- Page modules must run the shared authentication guard first and only request
  data after a session is confirmed.
- Render database values with safe DOM methods such as `textContent`. Never
  interpolate employee or company values into `innerHTML`.
- Do not hardcode employee or company identifiers.

### Attendance

- Attendance records are read-only, with one record per employee per day.
- Attendance contains work date, arrival time, departure time and worked
  minutes. `worked_minutes` is stored and must never be recalculated from the
  stored times in the front end.
- Arrival time, departure time and worked minutes may be `null` for incomplete
  imported records. Preserve the distinction between `0` and `null`.
- Authenticated users have SELECT permission only. Do not add attendance
  create/edit/delete flows without confirming the database permissions.
- `attendance.html` is an employee search/list page (same pattern as payroll);
  it opens `attendance-detail.html?employeeId=<uuid>` for one employee.
  `attendance.html?employeeId=<uuid>` remains supported as a compatibility
  redirect to the detail page.
- The attendance detail page shows a year selector, month buttons for the
  selected year, and a yearly total of known worked time. Months containing any
  attendance record are highlighted. The selected month's records are shown in a
  read-only table.
- Attendance queries filter `work_date` by an inclusive first day and exclusive
  first day of the next boundary (month or year). In December/year end, the end
  boundary is the next year.
- Display dates in Czech `D. M. YYYY` format. Use UTC date parts when parsing
  `work_date` so timezone offsets do not shift the day.
- Display arrival and departure as `H:mm`. Preserve a `0:00` arrival time if it
  exists. Display missing time values as an em dash (`–`), not `0:00`.
- Display worked time and monthly/yearly totals as `H:mm` derived from stored
  minutes, aggregated from stored `worked_minutes` values in integer minutes and
  never recomputed from arrival/departure. Preserve zero minutes; display
  unknown/null worked minutes as `–`, never as `0:00`.
- Incomplete attendance records (missing arrival, departure or worked minutes)
  are shown in the table and subtly highlighted. Monthly/yearly totals exclude
  null/unknown worked durations and the page shows a Czech warning indicating how
  many records have unknown worked hours.
- If the employee has an hourly rate, the monthly summary also shows an
  estimated earnings value calculated from known worked minutes only.
- `aggregateAttendance` in `js/lib/attendance.js` is the reusable aggregation
  function used by payroll prefilling; it excludes unknown worked minutes and
  reports `unknownWorkedMinutesCount`.
- Handle loading, no records, invalid employee link and attendance query errors
  with Czech messages and a retry action where retry makes sense.

### Payroll

- The payroll page selects an employee, month and year. It defaults to the
  current month and year and never selects an arbitrary employee.
- The employee selector includes active and inactive employees, marks inactive
  employees, supports Czech diacritic-insensitive search and sorts by surname
  using Czech locale rules.
- The page supports `payroll.html?employeeId=<uuid>` and selects the linked
  employee when the identifier is valid. Invalid or unknown identifiers show a
  Czech message and leave the selection empty.
- Monthly payroll records are unique per employee, month and year.
- Selecting a combination only queries the record. It must never insert one
  automatically. When no record exists, show "Pro vybrané období neexistuje
  mzdový výkaz." and a "Vytvořit výkaz" action.
- Creating a record opens a form prefilled from the selected employee and their
  attendance for the selected month:
  - `worked_hours` is the weekday worked minutes divided by 60, rounded to two
    decimal places.
  - `weekend_hours` is the weekend worked minutes divided by 60, rounded to two
    decimal places.
  - `hourly_rate` is the employee's current rate.
  - `weekend_hourly_supplement` is 10% of the hourly rate, rounded to two
    decimal places.
  - `vacation_pay`, `bonus` and `tax` start at zero.
  - `secondary_worked_hours` starts at zero and `secondary_hourly_rate` starts
    blank, because attendance cannot distinguish primary from secondary work.
  - With no attendance records, both attendance-derived hours fields start at
    zero and a Czech message explains that no attendance exists for the period.
  - An attendance request failure must show an error and offer a retry. It must
    never be treated as an empty attendance result.
  - A missing employee hourly rate leaves the rate and supplement blank and
    requires the user to enter valid values before saving.
- Every prefilled field remains manually editable. While creating a record, a
  change to the hourly rate updates the weekend supplement to 10% unless the
  user has manually overridden the supplement. "Použít 10 %" restores the
  default. Saved payroll values are never changed automatically.
- Saved records display all stored fields. "Upravit výkaz" opens the form
  populated exclusively from the saved record; editing must not re-derive values
  from current attendance or the employee's current rate and must not
  recalculate the supplement automatically.
- The optional "Druhá hodinová sazba" form section is hidden by default for new
  records and revealed with "Přidat druhou sazbu". "Odebrat druhou sazbu" hides
  it again and resets secondary hours to zero and the secondary rate to null.
  Editing an existing record with a secondary rate shows the section populated
  from the saved values. Saved records display the secondary hours and secondary
  rate only when a secondary rate is present.
- Employee, month and year identify a record and must not be changed while
  editing. "Uložit změny" saves and "Zrušit" discards changes without writing.
- Worked hours are split into three groups: weekday hours at the primary rate
  (`worked_hours`), weekend hours at the primary rate plus supplement
  (`weekend_hours`) and hours paid at the secondary rate
  (`secondary_worked_hours`). Their sum is the total worked hours and secondary
  hours are never counted twice. `weekend_hourly_supplement` stores only the
  additional payment, so the effective weekend rate is the normal rate plus the
  supplement. `secondary_hourly_rate` is a full hourly rate, not a supplement,
  and the weekend supplement continues to apply to the primary rate only. Show
  total hours and the effective weekend rate as derived information only; do not
  store them.
- Validate every payroll numeric field in Czech: required, finite, non-negative,
  at most two decimal places and within `numeric(10,2)`. Explicit zero is valid
  and empty input must not silently become zero. Accept Czech comma decimals.
  All worked-hours fields are entered in decimal quarter hours (.00, .25, .50,
  .75); monetary fields are not restricted to quarter-hour increments. A
  secondary hourly rate is required when secondary hours are greater than zero,
  and a missing secondary rate must never silently become zero.
- Create with an explicit INSERT and edit with an UPDATE. Never use upsert.
  Update and delete must target the exact selected record ID.
- Confirm successful inserts, updates and deletions through the returned
  database result. Handle duplicate employee/year/month errors with a Czech
  message and a way to load the existing record.
- Disable action and submission buttons while requests run and keep entered
  values when saving fails.
- Deleting requires explicit confirmation naming the employee and period. After
  a successful deletion, return to the no-record state.
- Loading, empty, error, saving, deleting and stale-response states must be
  handled with Czech messages. Prevent stale responses from rendering a previous
  employee or period, and prevent unsaved changes from being lost when leaving
  the form or changing the selection.
- Vacation pay, bonuses and tax are manually entered monetary amounts in CZK.
  Do not implement net salary, gross salary, tax or statutory payroll
  calculations.
- Google Sheets export is not implemented. Excel export is a local `.xlsx`
  download generated in the browser from saved payroll records.

### Excel export

- `export.html` is a protected page. It uses the shared sidebar, guard, design
  tokens and components.
- The page defaults to the current year and whole-year mode. The year selector
  follows the existing year-selection convention.
- Period selection supports whole year or selected months. Selected-months mode
  requires at least one month and allows arbitrary combinations.
- Company selection is loaded dynamically from `companies` and includes a
  "Nezařazeno" option for employees whose `company_id` is null. At least one
  company/unassigned option must be selected.
- Export is read-only. Fetch saved `monthly_payroll_records` for the selected
  year and selected months only, including the related employee and current
  company. Include active and inactive employees. Never recalculate attendance,
  never use the employee's current hourly rate for saved records and never
  generate missing monthly records.
- Load export results page by page; do not rely on the Supabase default row
  limit.
- Group rows by the employee's current company assignment because payroll
  records do not store historical company assignments. Show a subtle Czech note
  about this limitation.
- Generate a real `.xlsx` workbook in the browser with SheetJS Community Edition
  0.20.3. Prefer a vendored local copy with its license notice over a remote
  runtime dependency. Do not use npm, build tools or external export services.
- Create one worksheet per selected company that has matching records. Use
  "Nezařazeno" for employees without a company. Sanitize worksheet names for
  Excel rules (max 31 chars, invalid characters removed/replaced, unique after
  sanitization) while preserving Czech characters where possible.
- Each row is one saved monthly payroll record. Sort by surname, first name and
  month ascending using Czech locale rules. Repeat the employee name on every
  row. Keep month and year as numeric Excel cells.
- Columns, in order: Zaměstnanec, Rok, Měsíc, Odpracované hodiny celkem,
  Hodiny při základní sazbě (mimo víkend), Hodinová sazba (Kč/h),
  Víkendové hodiny, Víkendový příplatek (Kč/h), Hodiny při druhé sazbě,
  Druhá hodinová sazba (Kč/h), Dovolená (Kč), Odměna (Kč), Daň (Kč).
- Total worked hours are `worked_hours + weekend_hours + secondary_worked_hours`.
  `weekend_hourly_supplement` is only the additional amount; `secondary_hourly_rate`
  is a full rate. Do not add salary totals, net/gross salary, tax calculations
  or Excel formulas.
- Store numeric values as numeric Excel cells (not text). Keep zero values.
  Leave missing secondary hourly rate blank. Use numeric formatting with up to
  two decimals, readable widths, header row and autofilter.
- Employee/company names are text only, never spreadsheet formulas.
- File names: `Zemeraj-mzdove-vykazy-YYYY.xlsx` for whole year, or
  `Zemeraj-mzdove-vykazy-YYYY-MM-MM.xlsx` for selected months in chronological
  order.

### Security and data

- Never expose Supabase secret keys. Only the publishable (client-side) key may
  ever be used in this front end. The publishable key is intentionally public.
- Never commit actual employee or payroll data, or any other sensitive data.
- Never commit credentials, access tokens or refresh tokens.

## Project structure

```
.
- Google Sheets export is not implemented. Excel export is a local `.xlsx`
  download generated in the browser from saved payroll records.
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
- Keep reusable database queries in `js/services/` and page-specific behavior in
  `js/pages/`.
- Reuse the existing CSS components and extend them only where necessary.
- Keep the code simple and explicit. Avoid overengineering and unnecessary
  abstractions.
- Do not commit, push or deploy changes automatically unless asked.

## Local preview

See the "Local preview" section in `README.md`.
