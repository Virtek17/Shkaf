import { Injectable } from "@nestjs/common";
import { CatalogRequestError } from "../../common/http/catalog-errors.js";
import { DatabaseService } from "../../database/database.service.js";
import { Prisma } from "../../generated/prisma/client.js";

type Tariff = {
  periodCode: "hour" | "three-hours" | "day";
  durationMinutes: number;
  amountMinor: number;
  currency: "RUB";
};
type ProductSummary = {
  id: string;
  productId: string;
  displayCode: string;
  name: string;
  category: "technology" | "leisure";
  photoUrl: string | null;
  pickupPoint: { id: string; name: string; address: string };
  availability: { status: "available" | "unavailable"; reason: "MAINTENANCE" | "NO_ACTIVE_TARIFF" | "RESERVED" | null };
  startingPrice: Tariff | null;
};
type ProductDetail = ProductSummary & {
  photoUrls: string[];
  description: string;
  condition: { label: string; details: string | null };
  kit: { id: string; name: string; quantity: number }[];
  tariffs: Tariff[];
};
type Filters = { id?: string; search?: string; category?: ProductSummary["category"]; pickupPointId?: string };

@Injectable()
export class ProductsQuery {
  constructor(private readonly database: DatabaseService) {}

  async read({ id, search = "", category, pickupPointId }: Filters = {}) {
    // The point check and catalog read use one snapshot, including all nested collections.
    return this.database.getClient().$transaction(async (client) => {
      if (pickupPointId && !await client.pickupPoint.findUnique({ where: { id: pickupPointId }, select: { id: true } })) {
        throw new CatalogRequestError("PICKUP_POINT_NOT_FOUND");
      }
      const details = id ? Prisma.sql` || jsonb_build_object(
        'description', p.description,
        'condition', jsonb_build_object('label', i.condition_label, 'details', i.condition_details),
        'photoUrls', coalesce((SELECT jsonb_agg(ph.url ORDER BY ph.position)
          FROM public.product_photos ph WHERE ph.product_id = p.id), '[]'::jsonb),
        'kit', coalesce((SELECT jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'quantity', k.quantity) ORDER BY k.position)
          FROM public.kit_items k WHERE k.product_id = p.id), '[]'::jsonb),
        'tariffs', prices.tariffs
      )` : Prisma.empty;
      const rows = await client.$queryRaw<{ item: ProductSummary | ProductDetail }[]>(Prisma.sql`
        SELECT jsonb_build_object(
          'id', i.id, 'productId', p.id, 'displayCode', i.display_code,
          'name', p.name, 'category', p.category,
          'photoUrl', (SELECT ph.url FROM public.product_photos ph WHERE ph.product_id = p.id ORDER BY ph.position LIMIT 1),
          'pickupPoint', jsonb_build_object('id', point.id, 'name', point.name, 'address', point.address),
          'availability', CASE
            WHEN point.status <> 'available' OR l.status <> 'available' OR c.status <> 'available' OR i.status <> 'in_service'
              THEN jsonb_build_object('status', 'unavailable', 'reason', 'MAINTENANCE')
            WHEN EXISTS (SELECT 1 FROM public.inventory_claims cl WHERE cl.inventory_item_id = i.id AND cl.released_at IS NULL)
              THEN jsonb_build_object('status', 'unavailable', 'reason', 'RESERVED')
            WHEN jsonb_array_length(prices.tariffs) = 0
              THEN jsonb_build_object('status', 'unavailable', 'reason', 'NO_ACTIVE_TARIFF')
            ELSE jsonb_build_object('status', 'available', 'reason', NULL)
          END,
          'startingPrice', prices.tariffs->0
        ) ${details} AS item
        FROM public.inventory_items i
        JOIN public.products p ON p.id = i.product_id
        JOIN public.locker_cells c ON c.id = i.assigned_cell_id
        JOIN public.locker_devices l ON l.id = c.locker_id
        JOIN public.pickup_points point ON point.id = l.pickup_point_id
        CROSS JOIN LATERAL (
          SELECT coalesce(jsonb_agg(jsonb_build_object(
            'periodCode', t.period_code, 'durationMinutes', t.duration_minutes,
            'amountMinor', t.amount_minor, 'currency', t.currency
          ) ORDER BY t.duration_minutes, t.id), '[]'::jsonb) AS tariffs
          FROM public.tariffs t WHERE t.product_id = p.id AND t.active
        ) prices
        WHERE p.published AND i.status IN ('in_service', 'maintenance')
          AND strpos(replace(lower(p.name), 'ё', 'е'), ${search}) > 0
          ${id ? Prisma.sql`AND i.id = ${id}::uuid` : Prisma.empty}
          ${category ? Prisma.sql`AND p.category::text = ${category}` : Prisma.empty}
          ${pickupPointId ? Prisma.sql`AND point.id = ${pickupPointId}::uuid` : Prisma.empty}
        ORDER BY i.id
      `);
      return rows.map(({ item }) => item);
    }, { isolationLevel: "RepeatableRead" });
  }
}
