import { Controller, Get, Param, Query, UseFilters } from "@nestjs/common";
import {
  CatalogErrorFilter,
  CatalogRequestError,
} from "../../common/http/catalog-errors.js";
import { PickupPointsQuery } from "./pickup-points.query.js";

import { uuidFormat, validateKeys, readSearch } from "../../common/http/query-validation.js";

@Controller("api/v1/pickup-points")
@UseFilters(CatalogErrorFilter)
export class PickupPointsController {
  constructor(private readonly points: PickupPointsQuery) {}

  @Get()
  async list(@Query() query: Record<string, unknown>) {
    validateKeys(query, ["q"]);
    const search = readSearch(query);
    return { items: await this.points.read({ search }) };
  }

  @Get(":id")
  async detail(
    @Param("id") id: string,
    @Query() query: Record<string, unknown>,
  ) {
    validateKeys(query, []);
    if (!uuidFormat.test(id))
      throw new CatalogRequestError("PICKUP_POINT_NOT_FOUND");
    const [point] = await this.points.read({ id });
    if (!point) throw new CatalogRequestError("PICKUP_POINT_NOT_FOUND");
    return point;
  }
}
