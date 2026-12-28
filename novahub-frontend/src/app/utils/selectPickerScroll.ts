/**
 * Dentro de un panel o diálogo, el bloqueo de scroll de Radix no ve que la lista de un `<select>` se desplaza
 * (vive en el shadow del control) y cancela la rueda cuando el panel de atrás ya está en su tope: la lista
 * parece congelada. Aquí el evento de una lista abierta no llega a ese bloqueo; el navegador la desplaza igual.
 */
export function keepSelectPickerScrollable() {
  const release = (event: Event) => {
    if (!(event.target instanceof Element)) return;
    const select = event.target.closest('select');
    try {
      if (select?.matches(':open')) event.stopPropagation();
    } catch { /* navegador sin :open: usa la lista nativa, que no tiene este problema */ }
  };
  for (const type of ['wheel', 'touchmove']) document.addEventListener(type, release, { capture: true, passive: true });
}
