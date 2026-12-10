import type { Prisma } from '@prisma/client';

/**
 * Siguiente número de un correlativo, de forma atómica.
 * La fila queda bloqueada hasta que termina la transacción, así que dos
 * operaciones simultáneas nunca reciben el mismo número y un rollback no
 * deja huecos. `floor` permite no chocar con códigos cargados por fuera.
 */
export async function nextSequence(
  db: Pick<Prisma.TransactionClient, '$queryRaw'>,
  key: string,
  floor = 0,
): Promise<number> {
  const rows = await db.$queryRaw<{ value: number }[]>`
    INSERT INTO "SequenceCounter" ("key", "value") VALUES (${key}, ${floor}::int + 1)
    ON CONFLICT ("key") DO UPDATE SET "value" = GREATEST("SequenceCounter"."value", ${floor}::int) + 1
    RETURNING "value"`;
  return rows[0].value;
}

export function formatCode(prefix: string, value: number, width: number) {
  return `${prefix}-${String(value).padStart(width, '0')}`;
}
