import { createHash } from 'node:crypto';

/** En la base solo se guarda el hash de los enlaces de acceso */
export const hashToken = (token: string) =>
  createHash('sha256').update(token).digest('hex');
