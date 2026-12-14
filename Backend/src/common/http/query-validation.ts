import { CatalogRequestError } from "./catalog-errors.js";

export const uuidFormat = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function validateKeys(query: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(query)) {
    if (!allowed.includes(key)) throw new CatalogRequestError("INVALID_QUERY", { [key]: "Неизвестный параметр." });
    if (typeof query[key] !== "string") throw new CatalogRequestError("INVALID_QUERY", { [key]: "Укажите одну строку." });
  }
}

export function readSearch(query: Record<string, unknown>): string {
  const trimmed = typeof query.q === "string" ? query.q.trim() : "";
  if ([...trimmed].length > 100 || trimmed.includes("\0")) {
    throw new CatalogRequestError("INVALID_QUERY", { q: "Допустимая строка поиска — до 100 символов." });
  }
  return trimmed.toLocaleLowerCase("ru-RU").replaceAll("ё", "е");
}
