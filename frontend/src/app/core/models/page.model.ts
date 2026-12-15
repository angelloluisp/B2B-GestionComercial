/** Respuesta estándar de los listados paginados del servidor */
export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
