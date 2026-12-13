// Employee and company database access.

import { supabase } from "../supabase.js";

const PAGE_SIZE = 1000;

const EMPLOYEE_COLUMNS =
  "id, first_name, last_name, email, phone, company_id, hourly_rate, is_active";

const UPDATABLE_FIELDS = [
  "first_name",
  "last_name",
  "email",
  "phone",
  "company_id",
  "hourly_rate",
  "is_active",
];

// Fetch pages until Supabase returns no more rows. Using the returned length as
// the next offset also works if the server enforces a smaller page limit.
async function fetchAllRows(createQuery) {
  const rows = [];
  let offset = 0;

  while (true) {
    const { data, error } = await createQuery().range(offset, offset + PAGE_SIZE - 1);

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

export function listEmployees() {
  return fetchAllRows(() =>
    supabase
      .from("employees")
      .select(`${EMPLOYEE_COLUMNS}, company:companies ( id, name )`)
      .order("id", { ascending: true }),
  );
}

export function listCompanies() {
  return fetchAllRows(() =>
    supabase.from("companies").select("id, name").order("id", { ascending: true }),
  );
}

export async function getEmployee(id) {
  const { data, error } = await supabase
    .from("employees")
    .select(EMPLOYEE_COLUMNS)
    .eq("id", id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

export async function updateEmployee(id, changes) {
  const payload = {};

  for (const field of UPDATABLE_FIELDS) {
    if (Object.hasOwn(changes, field)) {
      payload[field] = changes[field];
    }
  }

  const { data, error } = await supabase
    .from("employees")
    .update(payload)
    .eq("id", id)
    .select("id")
    .maybeSingle();

  if (error) {
    throw error;
  }

  // Return nothing unless the database confirmed the intended employee.
  if (!data || data.id !== id) {
    return null;
  }

  return data;
}
