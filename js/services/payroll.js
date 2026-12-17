// Payroll database access. Existing records are never overwritten implicitly:
// creating uses an explicit INSERT, editing an UPDATE and deleting a DELETE.

import { supabase } from "../supabase.js";

const PAYROLL_COLUMNS =
  "id, employee_id, month, year, worked_hours, hourly_rate, weekend_hours, weekend_hourly_supplement, secondary_worked_hours, secondary_hourly_rate, vacation_pay, bonus, tax";

const PAYROLL_VALUE_FIELDS = [
  "worked_hours",
  "hourly_rate",
  "weekend_hours",
  "weekend_hourly_supplement",
  "secondary_worked_hours",
  "secondary_hourly_rate",
  "vacation_pay",
  "bonus",
  "tax",
];

export function isDuplicatePayrollError(error) {
  return error?.code === "23505" || error?.status === 409;
}

export async function getPayrollRecord(employeeId, year, month) {
  const { data, error } = await supabase
    .from("monthly_payroll_records")
    .select(PAYROLL_COLUMNS)
    .eq("employee_id", employeeId)
    .eq("year", year)
    .eq("month", month)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

export async function listPayrollRecordsByEmployeeYear(employeeId, year) {
  const { data, error } = await supabase
    .from("monthly_payroll_records")
    .select("id, employee_id, month, year, worked_hours, hourly_rate, weekend_hours, weekend_hourly_supplement, secondary_worked_hours, secondary_hourly_rate, vacation_pay, bonus, tax")
    .eq("employee_id", employeeId)
    .eq("year", year)
    .order("month", { ascending: true });

  if (error) {
    throw error;
  }

  return data ?? [];
}

export async function createPayrollRecord(payload) {
  const row = {
    employee_id: payload.employee_id,
    year: payload.year,
    month: payload.month,
  };

  for (const field of PAYROLL_VALUE_FIELDS) {
    row[field] = payload[field];
  }

  const { data, error } = await supabase
    .from("monthly_payroll_records")
    .insert(row)
    .select(PAYROLL_COLUMNS)
    .single();

  if (error) {
    throw error;
  }

  return data;
}

export async function updatePayrollRecord(id, changes) {
  const payload = {};

  for (const field of PAYROLL_VALUE_FIELDS) {
    if (Object.hasOwn(changes, field)) {
      payload[field] = changes[field];
    }
  }

  const { data, error } = await supabase
    .from("monthly_payroll_records")
    .update(payload)
    .eq("id", id)
    .select(PAYROLL_COLUMNS)
    .maybeSingle();

  if (error) {
    throw error;
  }

  // Return nothing unless the database confirmed the intended record.
  if (!data || data.id !== id) {
    return null;
  }

  return data;
}

export async function deletePayrollRecord(id) {
  const { data, error } = await supabase
    .from("monthly_payroll_records")
    .delete()
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data || data.id !== id) {
    return null;
  }

  return data;
}
