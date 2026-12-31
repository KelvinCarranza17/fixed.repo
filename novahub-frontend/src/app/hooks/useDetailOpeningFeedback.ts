import { useCallback, useState } from 'react';

/**
 * Marca «abriendo» solo cuando abrir tarda (la acción devuelve una promesa). Si el panel abre al
 * instante no se toca el estado: cada cambio redibuja la vista entera.
 */
export function useDetailOpeningFeedback() {
  const [openingId, setOpeningId] = useState<string | number | null>(null);

  const startOpening = useCallback((id: string | number, action: () => unknown) => {
    const result = action();
    if (!(result instanceof Promise)) return;
    setOpeningId(id);
    void result.finally(() => setOpeningId((current) => String(current) === String(id) ? null : current));
  }, []);

  return { openingId, startOpening };
}
