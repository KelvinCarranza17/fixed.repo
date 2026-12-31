/** Opciones de «registros por página» comunes a todas las listas del ERP. */
export const PAGE_SIZE_OPTIONS = [50, 100, 150, 200] as const;
export type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];
export const DEFAULT_PAGE_SIZE: PageSizeOption = 50;

export function toPageSize(value: unknown): PageSizeOption | undefined {
  const size = Number(value) as PageSizeOption;
  return PAGE_SIZE_OPTIONS.includes(size) ? size : undefined;
}
