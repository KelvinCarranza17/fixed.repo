import { useCallback, useState } from 'react';
import { useUserViewPreferences } from './useUserViewPreferences';
import { DEFAULT_PAGE_SIZE, toPageSize, type PageSizeOption } from '../utils/pageSize';

/**
 * Registros por página de una vista, recordados por usuario (igual que las columnas).
 * Orden: lo elegido en esta vista → el valor general del usuario en la sucursal → 50.
 */
export function useStoredPageSize(viewKey: string) {
  const view = useUserViewPreferences(`page-size.${viewKey}`);
  const general = useUserViewPreferences('page-size', 'branch');
  const [picked, setPicked] = useState<{ viewKey: string; size: PageSizeOption } | null>(null);
  const pageSize = (picked?.viewKey === viewKey ? picked.size : undefined)
    ?? toPageSize(view.preferences.pageSize)
    ?? toPageSize(general.preferences.pageSize)
    ?? DEFAULT_PAGE_SIZE;
  const { save } = view;
  const setPageSize = useCallback((next: number) => {
    const size = toPageSize(next);
    if (!size) return;
    setPicked({ viewKey, size });
    void save({ pageSize: size });
  }, [save, viewKey]);
  return [pageSize, setPageSize] as const;
}
