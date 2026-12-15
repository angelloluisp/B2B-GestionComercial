-- CreateEnum
CREATE TYPE "ChangeSource" AS ENUM ('INITIAL', 'MANUAL', 'BULK_IMPORT', 'DEMO');
CREATE TYPE "PriceHistoryKind" AS ENUM ('SALE_TIER', 'COST');

-- CreateTable
CREATE TABLE "PriceHistory" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "productId" UUID NOT NULL,
    "kind" "PriceHistoryKind" NOT NULL,
    "tier" INTEGER,
    "supplierId" UUID,
    "oldValue" DECIMAL(12,2),
    "newValue" DECIMAL(12,2) NOT NULL,
    "source" "ChangeSource" NOT NULL,
    "changedById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PriceHistory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StockMovement" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "productId" UUID NOT NULL,
    "supplierId" UUID NOT NULL,
    "oldStock" INTEGER,
    "newStock" INTEGER NOT NULL,
    "delta" INTEGER NOT NULL,
    "source" "ChangeSource" NOT NULL,
    "changedById" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StockMovement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PriceHistory_productId_createdAt_idx" ON "PriceHistory"("productId", "createdAt");
CREATE INDEX "PriceHistory_changedById_idx" ON "PriceHistory"("changedById");
CREATE INDEX "StockMovement_productId_createdAt_idx" ON "StockMovement"("productId", "createdAt");
CREATE INDEX "StockMovement_changedById_idx" ON "StockMovement"("changedById");

-- AddForeignKey
ALTER TABLE "PriceHistory" ADD CONSTRAINT "PriceHistory_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PriceHistory" ADD CONSTRAINT "PriceHistory_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PriceHistory" ADD CONSTRAINT "PriceHistory_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Supplier"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StockMovement" ADD CONSTRAINT "StockMovement_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Foto inicial: los precios, costos y stock actuales son el primer punto del historial
INSERT INTO "PriceHistory" ("productId", "kind", "tier", "newValue", "source")
  SELECT "productId", 'SALE_TIER', "tier", "price", 'INITIAL' FROM "PriceTier";
INSERT INTO "PriceHistory" ("productId", "kind", "supplierId", "newValue", "source")
  SELECT "productId", 'COST', "supplierId", "costPrice", 'INITIAL' FROM "SupplierProductStock";
INSERT INTO "StockMovement" ("productId", "supplierId", "newStock", "delta", "source")
  SELECT "productId", "supplierId", "stock", "stock", 'INITIAL' FROM "SupplierProductStock";
