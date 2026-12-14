// Monthly payroll export database access.
// Export is read-only. Records are loaded page by page to avoid the Supabase
// default row limit.

import { supabase } from "../supabase.js";

const PAGE_SIZE = 1000;

const EXPORT_COLUMNS =
  "id, employee_id, month, year, worked_hours, hourly_rate, weekend_hours, weekend_hourly_supplement, secondary_worked_hours, secondary_hourly_rate, vacation_pay, bonus, tax, employee:employees ( id, first_name, last_name, company_id, is_active, company:companies ( id, name ) )";

export async function listPayrollRecordsForExport(year, months) {
  const rows = [];
  let offset = 0;
  const orderedMonths = [...months].sort((a, b) => a - b);

  while (true) {
    let query = supabase
      .from("monthly_payroll_records")
      .select(EXPORT_COLUMNS)
      .eq("year", year)
      .order("month", { ascending: true })
      .order("employee_id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);

    if (orderedMonths.length !== 12) {
      query = query.in("month", orderedMonths);
    }

    const { data, error } = await query;

    if (error) {
      throw error;
    }

    rows.push(...data);

    if (data.length === 0) {
      return rows;
    }

    offset += data.length;
  }
}
