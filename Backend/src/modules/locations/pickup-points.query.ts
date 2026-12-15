import { Injectable } from "@nestjs/common";
import { DatabaseService } from "../../database/database.service.js";
import { containsSearchText } from "../../database/text-search.js";
import { Prisma } from "../../generated/prisma/client.js";

const categories = ["technology", "leisure"] as const;
type Category = (typeof categories)[number];
type PickupPointRow = {
  id: string;
  name: string;
  address: string;
  hoursText: string;
  available: boolean;
  unavailableReason: string | null;
  availableCount: number;
  totalCount: number;
  categories: Category[];
};

@Injectable()
export class PickupPointsQuery {
  constructor(private readonly database: DatabaseService) {}

  async read({ id, search = "" }: { id?: string; search?: string } = {}) {
    let pointFilter = Prisma.empty;
    if (id) {
      pointFilter = Prisma.sql`WHERE p.id = ${id}::uuid`;
    } else if (search) {
      pointFilter = Prisma.sql`WHERE ${containsSearchText(Prisma.sql`p.name`, search)}
                               OR ${containsSearchText(Prisma.sql`p.address`, search)}`;
    }

    // A single snapshot supplies both counts. Only published items assigned to a cell are visible.
    const rows = await this.database.getClient().$queryRaw<PickupPointRow[]>`
      WITH selected_points AS (
        SELECT p.* FROM public.pickup_points p
        ${pointFilter}
      ),
      inventory AS (
        SELECT p.id AS point_id, product.category::text AS category,
          p.status = 'available' AND l.status = 'available'
            AND c.status = 'available' AND i.status = 'in_service'
            AND NOT EXISTS (SELECT 1 FROM public.inventory_claims cl WHERE cl.inventory_item_id = i.id AND cl.released_at IS NULL)
            AND EXISTS (SELECT 1 FROM public.tariffs t
                        WHERE t.product_id = product.id AND t.active) AS available
        FROM selected_points p
        JOIN public.locker_devices l ON l.pickup_point_id = p.id
        JOIN public.locker_cells c ON c.locker_id = l.id
        JOIN public.inventory_items i ON i.assigned_cell_id = c.id
        JOIN public.products product ON product.id = i.product_id
        WHERE product.published AND i.status IN ('in_service', 'maintenance')
      )
      SELECT p.id, p.name, p.address, p.hours_text AS "hoursText",
        p.status = 'available' AS available, p.unavailable_reason AS "unavailableReason",
        count(i.point_id)::int AS "totalCount",
        (count(i.point_id) FILTER (WHERE i.available))::int AS "availableCount",
        coalesce(array_agg(DISTINCT i.category) FILTER (WHERE i.category IS NOT NULL),
                 ARRAY[]::text[]) AS categories
      FROM selected_points p
      LEFT JOIN inventory i ON i.point_id = p.id
      GROUP BY p.id, p.name, p.address, p.hours_text, p.status, p.unavailable_reason
      ORDER BY p.id
    `;

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      address: row.address,
      hoursText: row.hoursText,
      status: row.available ? ("available" as const) : ("unavailable" as const),
      unavailableReason: row.available ? null : row.unavailableReason,
      inventory: {
        availableCount: row.availableCount,
        totalCount: row.totalCount,
        categories: categories.filter((category) =>
          row.categories.includes(category),
        ),
      },
    }));
  }
}
