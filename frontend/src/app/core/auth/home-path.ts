/** Pantalla inicial de cada rol */
export function homePathFor(role: string | undefined): string {
  return role === 'SELLER' ? '/proformas/create' : '/dashboard';
}
