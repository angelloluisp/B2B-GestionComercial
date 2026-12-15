-- Origen de los movimientos de stock generados por ventas, anulaciones y devoluciones
ALTER TYPE "ChangeSource" ADD VALUE IF NOT EXISTS 'SALE';
ALTER TYPE "ChangeSource" ADD VALUE IF NOT EXISTS 'SALE_CANCEL';
ALTER TYPE "ChangeSource" ADD VALUE IF NOT EXISTS 'RETURN';
