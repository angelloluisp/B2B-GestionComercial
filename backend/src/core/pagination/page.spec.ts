import 'reflect-metadata';
import { describe, it, expect } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { toPage } from './page.js';
import { PageQueryDto } from './page-query.dto.js';

describe('paginación', () => {
  it('toPage devuelve el formato estándar', () => {
    expect(toPage(['a', 'b'], 25, { page: 3, pageSize: 2 })).toEqual({ items: ['a', 'b'], total: 25, page: 3, pageSize: 2 });
  });

  it('usa página 1 y 10 filas por defecto', () => {
    const q = plainToInstance(PageQueryDto, {});
    expect(validateSync(q)).toHaveLength(0);
    expect([q.page, q.pageSize]).toEqual([1, 10]);
  });

  it('convierte textos a número y limpia la búsqueda', () => {
    const q = plainToInstance(PageQueryDto, { page: '4', pageSize: '25', search: '  VNT-1 ' });
    expect(validateSync(q)).toHaveLength(0);
    expect([q.page, q.pageSize, q.search]).toEqual([4, 25, 'VNT-1']);
  });

  it('rechaza tamaños de página excesivos o inválidos', () => {
    expect(validateSync(plainToInstance(PageQueryDto, { pageSize: '500' }))).not.toHaveLength(0);
    expect(validateSync(plainToInstance(PageQueryDto, { page: '0' }))).not.toHaveLength(0);
  });
});
