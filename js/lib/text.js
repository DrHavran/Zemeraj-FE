// Shared text helpers.

// Case-insensitive, diacritic-insensitive normalization used by search fields.
export function normalizeForSearch(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
