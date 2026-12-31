import { useState } from 'react';
import { useStoredPageSize } from './useStoredPageSize';
import { useUserViewPreferences } from './useUserViewPreferences';

/**
 * `useStoredPageSize` más un indicador de que la preferencia ya se leyó, para que la
 * lista no se pida primero con 50 y otra vez con el tamaño guardado del usuario.
 */
export function useSectionPageSize(viewKey: string) {
  const [pageSize, setPageSize] = useStoredPageSize(viewKey);
  // Mismas claves que useStoredPageSize: comparten caché y petición en curso.
  const view = useUserViewPreferences(`page-size.${viewKey}`);
  const general = useUserViewPreferences('page-size', 'branch');
  const loaded = !view.isLoading && !general.isLoading;
  // Las relecturas al volver a la ventana no deben apagar la lista ya cargada.
  const [readyKey, setReadyKey] = useState<string | null>(null);
  if (loaded && readyKey !== viewKey) setReadyKey(viewKey);
  return [pageSize, setPageSize, loaded || readyKey === viewKey] as const;
}
