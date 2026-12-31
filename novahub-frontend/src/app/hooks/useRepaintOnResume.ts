import { useEffect, type RefObject } from 'react';

/**
 * Al volver a la pestaña o ventana, Chrome/Edge pueden mostrar mosaicos
 * gráficos viejos (filtros, botones o filas duplicados). El DOM está bien:
 * basta obligar a redibujar creando y retirando una capa de composición.
 *
 * Usar solo en un contenedor que cubra todo el viewport: mientras dura el
 * `transform`, los descendientes `fixed` se posicionan respecto a él.
 */
export function useRepaintOnResume(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    let frame = 0;

    const repaint = () => {
      const node = ref.current;
      if (!node || document.visibilityState !== 'visible') return;
      cancelAnimationFrame(frame);
      node.style.transform = 'translateZ(0)';
      // Dos cuadros: el primero pinta la capa, el segundo la retira.
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => { node.style.transform = ''; });
      });
    };

    document.addEventListener('visibilitychange', repaint);
    window.addEventListener('focus', repaint);
    window.addEventListener('pageshow', repaint);
    return () => {
      cancelAnimationFrame(frame);
      if (ref.current) ref.current.style.transform = '';
      document.removeEventListener('visibilitychange', repaint);
      window.removeEventListener('focus', repaint);
      window.removeEventListener('pageshow', repaint);
    };
  }, [ref]);
}
