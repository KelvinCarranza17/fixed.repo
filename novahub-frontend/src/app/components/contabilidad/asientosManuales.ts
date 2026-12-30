const STATUS_TEXT: Record<string, string> = { DRAFT: 'Borrador', POSTED: 'Contabilizado', VOIDED: 'Anulado' };
const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

export const journalStatusText = (status?: string) => STATUS_TEXT[String(status || '').toUpperCase()] || String(status || '—');

export const journalStatusBadge = (status?: string): 'secondary' | 'default' | 'destructive' => {
  const value = String(status || '').toUpperCase();
  return value === 'POSTED' ? 'default' : value === 'VOIDED' ? 'destructive' : 'secondary';
};

/** Período mensual de una fecha ISO, sin desfases de zona horaria. */
export function periodLabel(date?: string) {
  const [year, month] = String(date || '').slice(0, 7).split('-').map(Number);
  return MONTHS[month - 1] ? `${MONTHS[month - 1]} ${year}` : '—';
}
