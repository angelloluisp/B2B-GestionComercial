-- CreateEnum
CREATE TYPE "WebQuoteStatus" AS ENUM ('NEW', 'SEEN', 'ATTENDED');

-- CreateTable
CREATE TABLE "WebQuoteRequest" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "fullName" VARCHAR(150) NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "email" VARCHAR(180),
    "company" VARCHAR(180),
    "city" VARCHAR(120),
    "message" TEXT,
    "status" "WebQuoteStatus" NOT NULL DEFAULT 'NEW',
    "consentAt" TIMESTAMPTZ(6) NOT NULL,
    "seenAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "WebQuoteRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WebQuoteRequestItem" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "requestId" UUID NOT NULL,
    "productId" UUID,
    "productName" VARCHAR(255) NOT NULL,
    "quantity" INTEGER NOT NULL,

    CONSTRAINT "WebQuoteRequestItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "WebQuoteRequest_status_createdAt_idx" ON "WebQuoteRequest"("status", "createdAt");
CREATE INDEX "WebQuoteRequest_createdAt_idx" ON "WebQuoteRequest"("createdAt");
CREATE INDEX "WebQuoteRequestItem_requestId_idx" ON "WebQuoteRequestItem"("requestId");

-- AddForeignKey
ALTER TABLE "WebQuoteRequestItem" ADD CONSTRAINT "WebQuoteRequestItem_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "WebQuoteRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WebQuoteRequestItem" ADD CONSTRAINT "WebQuoteRequestItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;
