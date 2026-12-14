import type { Prisma, TariffPeriod } from '../../../generated/prisma/client.js';
export async function readQuoteProduct(tx: Prisma.TransactionClient, productId: string, periodCode: TariffPeriod) {
  await tx.$queryRaw`SELECT id FROM products WHERE id=${productId}::uuid FOR SHARE`;
  const initial = await tx.tariff.findFirst({ where: { productId, periodCode, active: true }, select: { id: true } });
  if (initial) await tx.$queryRaw`SELECT id FROM tariffs WHERE id=${initial.id}::uuid FOR SHARE`;
  const product = await tx.product.findUnique({ where: { id: productId }, include: { kit: { orderBy: { position: 'asc' } } } });
  const tariff = initial ? await tx.tariff.findFirst({ where: { id: initial.id, productId, periodCode, active: true } }) : null;
  return { product, tariff };
}
