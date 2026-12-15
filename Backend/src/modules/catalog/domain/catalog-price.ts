export type CatalogPrice = {
  periodCode: "hour" | "three-hours" | "day";
  durationMinutes: number;
  amountMinor: number;
  currency: "RUB";
};

function matches(actual: CatalogPrice | null, expected: CatalogPrice | null): boolean {
  if (!expected) return actual === null;
  return actual?.periodCode === expected.periodCode
    && actual.durationMinutes === expected.durationMinutes
    && actual.amountMinor === expected.amountMinor
    && Number.isSafeInteger(actual.amountMinor) && actual.amountMinor >= 0
    && actual.currency === expected.currency;
}

// The starting price is for the shortest active period, even if a longer one costs less.
export function assertCatalogPrices(
  item: { startingPrice: CatalogPrice | null; tariffs?: CatalogPrice[] },
  activeByDuration: readonly CatalogPrice[],
  includeTariffs: boolean,
): void {
  if (!matches(item.startingPrice, activeByDuration[0] ?? null)) {
    throw new Error("CATALOG_STARTING_PRICE_MISMATCH");
  }
  if (!includeTariffs) return;
  const { tariffs } = item;
  if (!Array.isArray(tariffs) || tariffs.length !== activeByDuration.length ||
      activeByDuration.some((price, index) => !matches(tariffs[index], price))) {
    throw new Error("CATALOG_TARIFF_MISMATCH");
  }
}
