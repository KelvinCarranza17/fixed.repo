import { contabilidadService } from '../services/contabilidad.service';
import { useAuth } from '../contexts/AuthContext';
import { useAccountingQuery } from './useAccountingQuery';

/** Si la empresa activó la vista «Asientos manuales». `undefined` mientras se consulta. */
export function useManualJournalsEnabled(): boolean | undefined {
  const { user, canPerform } = useAuth();
  const allowed = Boolean(user) && canPerform('ACCOUNTING_JOURNAL', 'view');
  const query = useAccountingQuery<{ enabled: boolean }>(
    ['manual-journal-settings'],
    (signal) => contabilidadService.getManualJournalSettings(signal),
    { enabled: allowed, staleTime: 5 * 60_000 },
  );
  if (!allowed || query.isError) return false;
  return query.data?.enabled;
}
