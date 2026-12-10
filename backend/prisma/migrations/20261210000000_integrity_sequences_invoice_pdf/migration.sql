-- Correlativos atómicos
CREATE TABLE "SequenceCounter" (
    "key" VARCHAR(40) NOT NULL,
    "value" INTEGER NOT NULL,
    CONSTRAINT "SequenceCounter_pkey" PRIMARY KEY ("key")
);

-- Continuar la numeración a partir de los datos existentes
INSERT INTO "SequenceCounter" ("key", "value")
SELECT "series", MAX("correlative") FROM "Invoice" GROUP BY "series";

INSERT INTO "SequenceCounter" ("key", "value")
SELECT split_part("code", '-', 1) || '-' || split_part("code", '-', 2), MAX(split_part("code", '-', 3)::int)
FROM (
    SELECT "code" FROM "Sale"
    UNION ALL SELECT "code" FROM "SaleReturn"
    UNION ALL SELECT "code" FROM "CreditVoucher"
    UNION ALL SELECT "code" FROM "Proforma"
) AS c
WHERE "code" ~ '^[A-Z]+-[0-9]{4}-[0-9]+$'
GROUP BY 1;

-- Enlace PDF del comprobante
ALTER TABLE "Invoice" ADD COLUMN "pdfUrl" TEXT;

-- Índice único que faltaba respecto del esquema
CREATE UNIQUE INDEX IF NOT EXISTS "SaleReturn_code_key" ON "SaleReturn"("code");

-- El stock nunca puede quedar negativo (NOT VALID: no bloquea si ya hay datos negativos)
ALTER TABLE "SupplierProductStock" ADD CONSTRAINT "SupplierProductStock_stock_non_negative" CHECK ("stock" >= 0) NOT VALID;
