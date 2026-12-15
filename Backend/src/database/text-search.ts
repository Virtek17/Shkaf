import { Prisma } from "../generated/prisma/client.js";

// Use the same Unicode case mapping for both operands, even in a libc C database.
function searchKey(value: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`replace(lower(normalize(${value}, NFC) COLLATE pg_catalog.pg_unicode_fast), 'ё', 'е')`;
}

export function containsSearchText(column: Prisma.Sql, query: string): Prisma.Sql {
  const term = searchKey(Prisma.sql`${query}::text`);
  return Prisma.sql`strpos(${searchKey(column)}, ${term}) > 0`;
}
