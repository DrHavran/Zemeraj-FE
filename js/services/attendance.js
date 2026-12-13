// Attendance database access. Records are read-only.

import { supabase } from "../supabase.js";

const ATTENDANCE_COLUMNS =
  "id, employee_id, work_date, arrival_time, departure_time, worked_minutes";

export async function listAttendance(employeeId, startDate, endDateExclusive) {
  const { data, error } = await supabase
    .from("attendance_records")
    .select(ATTENDANCE_COLUMNS)
    .eq("employee_id", employeeId)
    .gte("work_date", startDate)
    .lt("work_date", endDateExclusive)
    .order("work_date", { ascending: true });

  if (error) {
    throw error;
  }

  return data;
}
