-- Cierre de sesiones al cambiar la contraseña
ALTER TABLE "User" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;

-- Un reintento de red no debe duplicar la venta
ALTER TABLE "Sale" ADD COLUMN "idempotencyKey" UUID;
CREATE UNIQUE INDEX "Sale_idempotencyKey_key" ON "Sale"("idempotencyKey");

-- Los enlaces pendientes estaban en texto plano: se invalidan
UPDATE "PasswordResetToken" SET "usedAt" = now() WHERE "usedAt" IS NULL;
