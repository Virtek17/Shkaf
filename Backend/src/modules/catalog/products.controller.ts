import { Controller, Get, Param, Query, UseFilters } from "@nestjs/common";
import { CatalogErrorFilter, CatalogRequestError } from "../../common/http/catalog-errors.js";
import { readSearch, uuidFormat, validateKeys } from "../../common/http/query-validation.js";
import { ProductsQuery } from "./products.query.js";

@Controller("api/v1/products")
@UseFilters(CatalogErrorFilter)
export class ProductsController {
  constructor(private readonly products: ProductsQuery) {}

  @Get()
  async list(@Query() query: Record<string, unknown>) {
    validateKeys(query, ["q", "category", "pickupPointId"]);
    const search = readSearch(query);
    const category = query.category;
    if (category !== undefined && category !== "technology" && category !== "leisure") {
      throw new CatalogRequestError("INVALID_QUERY", { category: "Укажите technology или leisure." });
    }
    const pickupPointId = query.pickupPointId as string | undefined;
    if (pickupPointId !== undefined && !uuidFormat.test(pickupPointId)) {
      throw new CatalogRequestError("INVALID_QUERY", { pickupPointId: "Укажите UUID пункта выдачи." });
    }
    return { items: await this.products.read({ search, category, pickupPointId }) };
  }

  @Get(":id")
  async detail(@Param("id") id: string, @Query() query: Record<string, unknown>) {
    validateKeys(query, []);
    if (!uuidFormat.test(id)) throw new CatalogRequestError("PRODUCT_NOT_FOUND");
    const [item] = await this.products.read({ id });
    if (!item) throw new CatalogRequestError("PRODUCT_NOT_FOUND");
    return item;
  }
}
