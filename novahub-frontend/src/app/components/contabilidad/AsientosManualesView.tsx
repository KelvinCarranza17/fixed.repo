import { useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Badge } from '../ui/badge';
import { DateField } from '../ui/DateField';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { contabilidadService } from '../../services/contabilidad.service';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { accountingList, useAccountingQuery } from '../../hooks/useAccountingQuery';
import { useStoredPageSize } from '../../hooks/useStoredPageSize';
import { PageSizeSelect } from '../ui/PageSizeSelect';
import { DEFAULT_PAGE_SIZE } from '../../utils/pageSize';
import { formatCurrencyAmount } from '../../utils/currency';
import { formatDateOnly } from '../../utils/dateFormat';
import { accountingDescriptionLabel } from '../../utils/accountingLabels';
import { AsientoManualEditor } from './AsientoManualEditor';
import { journalStatusBadge, journalStatusText } from './asientosManuales';

const COLUMNS = 'xl:grid-cols-[120px_90px_minmax(0,1fr)_minmax(0,180px)_130px_120px]';

export function AsientosManualesView() {
  const { canPerform } = useAuth();
  const { baseCurrency } = useCurrency();
  const queryClient = useQueryClient();
  const [openId, setOpenId] = useState<string | null>(null);
  const [status, setStatus] = useState('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useStoredPageSize('accounting.manual-journals');

  useEffect(() => {
    const timer = window.setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const params = {
    origin: 'MANUAL', status, page, pageSize,
    ...(dateFrom ? { dateFrom } : {}), ...(dateTo ? { dateTo } : {}), ...(debounced ? { search: debounced } : {}),
  };
  const listQuery = useAccountingQuery<any>(['journals', params], (signal) => contabilidadService.getJournals(params, signal), { enabled: !openId });
  const isNew = openId === 'new';
  const detailQuery = useAccountingQuery<any>(
    ['journal-detail', openId],
    (signal) => contabilidadService.getJournal(openId as string, signal),
    { enabled: Boolean(openId) && !isNew },
  );

  const refresh = async (journalId: string | null) => {
    // El plan de cuentas y los reportes cambian al contabilizar: se invalida toda Contabilidad.
    await queryClient.invalidateQueries({ queryKey: ['accounting'] });
    setOpenId(journalId);
  };

  if (openId) {
    if (!isNew && !detailQuery.data) {
      return (
        <div className="rounded-2xl border border-dashed border-border py-16 text-center text-sm text-muted-foreground">
          {detailQuery.isError ? (
            <>
              <p role="alert" className="mb-3 text-destructive">No se pudo abrir el asiento.</p>
              <Button variant="outline" size="sm" onClick={() => setOpenId(null)}>Regresar</Button>
            </>
          ) : 'Cargando asiento…'}
        </div>
      );
    }
    const journal = isNew ? null : detailQuery.data;
    // La clave reinicia el formulario cuando cambia el asiento o se vuelve a leer del servidor.
    return <AsientoManualEditor key={journal ? `${journal.id}:${detailQuery.dataUpdatedAt}` : 'new'} journal={journal} onBack={() => setOpenId(null)} onChanged={(id) => { void refresh(id); }} />;
  }

  const journals = accountingList(listQuery.data);
  const totalPages = listQuery.data?.meta?.totalPages || 1;
  const filtered = Boolean(debounced || dateFrom || dateTo || status !== 'ALL');

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <h2 className="nh-module-title min-w-0">Asientos manuales</h2>
        {canPerform('ACCOUNTING_JOURNAL', 'create') && (
          <Button size="sm" onClick={() => setOpenId('new')}><Plus className="mr-1 size-4" /> Nuevo asiento</Button>
        )}
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="asientos-buscar">Buscar</Label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input id="asientos-buscar" className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Número, concepto o referencia" />
          </div>
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="asientos-desde">Desde</Label>
          <DateField id="asientos-desde" value={dateFrom} onChange={(value) => { setDateFrom(value); setPage(1); }} />
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="asientos-hasta">Hasta</Label>
          <DateField id="asientos-hasta" value={dateTo} onChange={(value) => { setDateTo(value); setPage(1); }} />
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="asientos-estado">Estado</Label>
          <Select value={status} onValueChange={(value) => { setStatus(value); setPage(1); }}>
            <SelectTrigger id="asientos-estado"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Todos</SelectItem>
              <SelectItem value="DRAFT">Borrador</SelectItem>
              <SelectItem value="POSTED">Contabilizado</SelectItem>
              <SelectItem value="VOIDED">Anulado</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
        <div className={`hidden gap-3 border-b border-border bg-muted/30 px-4 py-2 text-xs font-semibold uppercase text-muted-foreground xl:grid ${COLUMNS}`}>
          <span>Número</span><span>Fecha</span><span>Concepto</span><span>Referencia</span><span className="text-right">Monto</span><span>Estado</span>
        </div>
        {listQuery.isLoading ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">Cargando asientos…</p>
        ) : listQuery.isError ? (
          <div className="px-4 py-10 text-center text-sm">
            <p role="alert" className="mb-3 text-destructive">No se pudieron cargar los asientos.</p>
            <Button variant="outline" size="sm" onClick={() => { void listQuery.refetch(); }}>Reintentar</Button>
          </div>
        ) : journals.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted-foreground">{filtered ? 'Ningún asiento coincide con los filtros.' : 'Todavía no hay asientos manuales.'}</p>
        ) : (
          <div className="divide-y divide-border">
            {journals.map((journal: any) => (
              <button
                key={journal.id}
                type="button"
                onClick={() => setOpenId(journal.id)}
                className="block w-full min-w-0 px-4 py-3 text-left text-sm hover:bg-muted/40 focus-visible:outline-2 focus-visible:outline-primary"
              >
                <span className={`grid w-full min-w-0 grid-cols-2 gap-x-3 gap-y-1 xl:items-center ${COLUMNS}`}>
                <span className="break-all font-mono text-xs font-semibold">{journal.number}</span>
                <span className="text-right tabular-nums xl:text-left">{formatDateOnly(journal.date)}</span>
                <span className="col-span-2 min-w-0 break-words xl:col-span-1">{accountingDescriptionLabel(journal.description)}</span>
                <span className="col-span-2 min-w-0 break-words text-muted-foreground xl:col-span-1">{journal.manualReference || '—'}</span>
                <span className="font-semibold tabular-nums xl:text-right">{formatCurrencyAmount((journal.lines || []).reduce((sum: number, line: any) => sum + Number(line.debit), 0), journal.baseCurrency || baseCurrency)}</span>
                <span className="text-right xl:text-left"><Badge variant={journalStatusBadge(journal.status)}>{journalStatusText(journal.status)}</Badge></span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {(totalPages > 1 || Number(listQuery.data?.meta?.total) > DEFAULT_PAGE_SIZE) && (
        <div className="flex flex-wrap items-center justify-end gap-2 text-sm">
          <PageSizeSelect value={pageSize} onChange={(size) => { setPageSize(size); setPage(1); }} />
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Anterior</Button>
          <span className="tabular-nums text-muted-foreground">Página {page} de {totalPages}</span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((value) => value + 1)}>Siguiente</Button>
        </div>
      )}
    </div>
  );
}
