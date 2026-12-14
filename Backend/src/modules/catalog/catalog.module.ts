import { Module } from "@nestjs/common";
import { DatabaseModule } from "../../database/database.module.js";
import { ProductsController } from "./products.controller.js";
import { ProductsQuery } from "./products.query.js";

@Module({ imports: [DatabaseModule], controllers: [ProductsController], providers: [ProductsQuery] })
export class CatalogModule {}
