-- Seguimiento de la revisión automática de comprobantes pendientes
ALTER TABLE "Invoice" ADD COLUMN "syncAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "Invoice" ADD COLUMN "lastCheckedAt" TIMESTAMPTZ(6);
