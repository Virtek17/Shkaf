BEGIN;

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ServiceStatus" AS ENUM ('available', 'maintenance');

-- CreateEnum
CREATE TYPE "ProductCategory" AS ENUM ('technology', 'leisure');

-- CreateEnum
CREATE TYPE "InventoryStatus" AS ENUM ('in_service', 'maintenance', 'retired');

-- CreateEnum
CREATE TYPE "TariffPeriod" AS ENUM ('hour', 'three-hours', 'day');

-- CreateTable
CREATE TABLE "pickup_points" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "hours_text" TEXT NOT NULL,
    "status" "ServiceStatus" NOT NULL DEFAULT 'available',
    "unavailable_reason" TEXT,

    CONSTRAINT "pickup_points_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locker_devices" (
    "id" UUID NOT NULL,
    "pickup_point_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "ServiceStatus" NOT NULL DEFAULT 'available',

    CONSTRAINT "locker_devices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "locker_cells" (
    "id" UUID NOT NULL,
    "locker_id" UUID NOT NULL,
    "number" TEXT NOT NULL,
    "status" "ServiceStatus" NOT NULL DEFAULT 'available',

    CONSTRAINT "locker_cells_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "products" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "category" "ProductCategory" NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "product_photos" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "product_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kit_items" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "kit_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tariffs" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "period_code" "TariffPeriod" NOT NULL,
    "duration_minutes" INTEGER NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'RUB',
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "tariffs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "inventory_items" (
    "id" UUID NOT NULL,
    "product_id" UUID NOT NULL,
    "assigned_cell_id" UUID,
    "display_code" TEXT NOT NULL,
    "condition_label" TEXT NOT NULL,
    "condition_details" TEXT,
    "status" "InventoryStatus" NOT NULL DEFAULT 'in_service',

    CONSTRAINT "inventory_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "locker_devices_code_key" ON "locker_devices"("code");

-- CreateIndex
CREATE INDEX "locker_devices_pickup_point_id_idx" ON "locker_devices"("pickup_point_id");

-- CreateIndex
CREATE UNIQUE INDEX "locker_cells_locker_id_number_key" ON "locker_cells"("locker_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "product_photos_product_id_position_key" ON "product_photos"("product_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "kit_items_product_id_position_key" ON "kit_items"("product_id", "position");

-- CreateIndex
CREATE INDEX "tariffs_product_id_idx" ON "tariffs"("product_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_assigned_cell_id_key" ON "inventory_items"("assigned_cell_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_items_display_code_key" ON "inventory_items"("display_code");

-- CreateIndex
CREATE INDEX "inventory_items_product_id_idx" ON "inventory_items"("product_id");

-- AddForeignKey
ALTER TABLE "locker_devices" ADD CONSTRAINT "locker_devices_pickup_point_id_fkey" FOREIGN KEY ("pickup_point_id") REFERENCES "pickup_points"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "locker_cells" ADD CONSTRAINT "locker_cells_locker_id_fkey" FOREIGN KEY ("locker_id") REFERENCES "locker_devices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "product_photos" ADD CONSTRAINT "product_photos_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "kit_items" ADD CONSTRAINT "kit_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tariffs" ADD CONSTRAINT "tariffs_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_product_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "inventory_items" ADD CONSTRAINT "inventory_items_assigned_cell_id_fkey" FOREIGN KEY ("assigned_cell_id") REFERENCES "locker_cells"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Constraints not represented in the Prisma model.
ALTER TABLE "product_photos"
    ADD CONSTRAINT "product_photos_position_nonnegative" CHECK ("position" >= 0);

ALTER TABLE "kit_items"
    ADD CONSTRAINT "kit_items_position_nonnegative" CHECK ("position" >= 0),
    ADD CONSTRAINT "kit_items_quantity_positive" CHECK ("quantity" > 0);

ALTER TABLE "tariffs"
    ADD CONSTRAINT "tariffs_duration_positive" CHECK ("duration_minutes" > 0),
    ADD CONSTRAINT "tariffs_amount_nonnegative" CHECK ("amount_minor" >= 0),
    ADD CONSTRAINT "tariffs_currency_rub" CHECK ("currency" = 'RUB');

CREATE UNIQUE INDEX "tariffs_one_active_per_product_period"
    ON "tariffs" ("product_id", "period_code")
    WHERE "active";

COMMIT;
