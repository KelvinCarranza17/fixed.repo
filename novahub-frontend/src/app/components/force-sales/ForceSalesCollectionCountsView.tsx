import { Fragment, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, CheckCircle2, ChevronDown, ChevronRight, ClipboardList, FileSpreadsheet, FileText, Plus, Scale, Search } from 'lucide-react';
import { forceSalesPortfoliosService, type ForceSalesPortfolio } from '../../services/force-sales-portfolios.service';
import { collectionCountsService } from '../../services/collection-counts.service';
import { paymentsService } from '../../services/ventas.service';
import { getApiErrorMessage } from '../../services/api';
import { toast } from '../../services/toast';
import { fetchAllReportPages } from '../../utils/reportPagination';
import { addCollectionTotals, collectionCountTotals, type CollectionCount, type CollectionReceipt } from '../../utils/collectionCount';
import { exportCollectionCountPdf, exportCollectionDay } from '../../utils/collectionCountExport';
import { formatCurrencyAmount } from '../../utils/currency';
import { normalizeSearchText } from '../../utils/searchText';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { SalesKpiCard } from '../ventas/SalesKpiCard';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { ForceSalesCollectionCountDialog } from './ForceSalesCollectionCountDialog';
import { ForceSalesCollectionReportDialog } from './ForceSalesCollectionReportDialog';

type ReceiptRow = {
  id: string; number?: string | null; customerId?: string | null; customer?: { id?: string; name?: string } | null;
  amount: number | string; currency?: string | null; method?: string | null; isActive?: boolean;
};

const money = (value: number, currency = 'NIO') => formatCurrencyAmount(value, currency);
const shown = (date: string) => date.split('-').reverse().join('/');
const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};
const statusBadge = (finished: boolean) => <Badge variant="outline" className={finished ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300'}>{finished ? 'Finalizado' : 'Pendiente'}</Badge>;

export function ForceSalesCollectionCountsView() {
  const { user } = useAuth();
  const { exchangeRate, baseCurrency } = useCurrency();
  const tenantId = String(user?.clientTenantId || user?.tenantId || '');
  const queryClient = useQueryClient();
  const countsKey = ['force-sales-collection-counts', tenantId];
  const countsQuery = useQuery({ queryKey: countsKey, queryFn: () => collectionCountsService.list() });
  const counts = useMemo(() => countsQuery.data || [], [countsQuery.data]);
  const [saving, setSaving] = useState(false);
  const [portfolios, setPortfolios] = useState<ForceSalesPortfolio[]>([]);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [newPortfolio, setNewPortfolio] = useState('');
  const [newDate, setNewDate] = useState(localDate);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState<CollectionCount | null>(null);

  useEffect(() => {
    forceSalesPortfoliosService.list(false)
      .then((items) => setPortfolios((items || []).filter((item) => item.status === 'ACTIVE')))
      .catch((error) => toast.error(getApiErrorMessage(error, 'No se pudieron cargar las rutas.')));
  }, []);

  const days = useMemo(() => [...new Set(counts.map((count) => count.date))].sort().reverse().map((date) => {
    const items = counts.filter((count) => count.date === date).sort((a, b) => a.manager.localeCompare(b.manager, 'es', { numeric: true }));
    return { date, items, totals: addCollectionTotals(items.map(collectionCountTotals)), finished: items.every((item) => item.status === 'FINISHED') };
  }), [counts]);
  const visibleDays = days.filter((day) => {
    const term = normalizeSearchText(search);
    if (!term) return true;
    const text = [shown(day.date), day.finished ? 'finalizado' : 'pendiente', day.totals.receipts, ...day.items.map((item) => `${item.manager} ${item.code}`)].join(' ');
    return normalizeSearchText(text).includes(term);
  });
  const allTotals = addCollectionTotals(days.map((day) => day.totals));
  const pending = counts.filter((count) => count.status === 'PENDING').length;

  const loadReceipts = async (portfolio: ForceSalesPortfolio, date: string): Promise<CollectionReceipt[]> => {
    const customers = new Set(portfolio.customers.filter((row) => row.assignmentStatus === 'ACTIVE').map((row) => row.customer.id));
    const payments = await fetchAllReportPages<ReceiptRow>((filters) => paymentsService.getAll(filters), { dateFrom: date, dateTo: date, report: true, pageSize: 5000, excludeReconciliations: true });
    return payments
      .filter((payment) => payment.isActive !== false && Number(payment.amount) > 0 && !['CUSTOMER_BALANCE', 'WITHHOLDING'].includes(String(payment.method || '').toUpperCase())
        && customers.has(String(payment.customerId || payment.customer?.id || '')))
      .map((payment) => ({ id: payment.id, number: String(payment.number || ''), customerName: payment.customer?.name || 'Cliente', amount: Number(payment.amount), currency: String(payment.currency || baseCurrency), method: String(payment.method || '').toUpperCase() }));
  };

  /** Abre el arqueo de la ruta en esa fecha: continúa el pendiente o crea uno nuevo. */
  const openCount = async (portfolioId: string, date: string) => {
    const existing = counts.find((count) => count.portfolioId === portfolioId && count.date === date);
    if (existing?.status === 'FINISHED') { setNewOpen(false); setEditing(existing); return; }
    const portfolio = portfolios.find((item) => item.id === portfolioId);
    if (!portfolio) { if (existing) setEditing(existing); return; }
    setLoading(true);
    try {
      const receipts = await loadReceipts(portfolio, date);
      // Los depósitos se proponen con los recibos que no fueron en efectivo.
      const bankDeposits = receipts.filter((receipt) => receipt.method !== 'CASH')
        .map((receipt) => ({ id: receipt.id, description: `${receipt.number} · ${receipt.customerName}`, amount: receipt.currency === 'USD' ? receipt.amount * exchangeRate : receipt.amount }));
      const added = bankDeposits.filter((entry) => !existing?.receipts.some((receipt) => receipt.id === entry.id));
      setEditing(existing ? { ...existing, receipts, deposits: [...existing.deposits, ...added] } : {
        id: crypto.randomUUID(),
        // El número lo asigna el servidor al guardar.
        code: 0,
        date, portfolioId, manager: portfolio.assignedTo?.name || portfolio.name, status: 'PENDING', exchangeRate,
        receipts, cashLocal: {}, cashDollar: {}, deposits: bankDeposits, disbursements: [], otherExpenses: [],
      });
      setNewOpen(false);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudieron cargar los pagos de la ruta.'));
    } finally {
      setLoading(false);
    }
  };

  const save = async (count: CollectionCount) => {
    setSaving(true);
    try {
      const saved = await collectionCountsService.save(count);
      setEditing(null);
      setExpanded(saved.date);
      toast.success(saved.status === 'FINISHED' ? `Arqueo ${saved.code} finalizado.` : `Arqueo ${saved.code} guardado como pendiente.`);
      await queryClient.invalidateQueries({ queryKey: countsKey });
    } catch (error) {
      // El cuadro queda abierto para no perder lo contado.
      toast.error(getApiErrorMessage(error, 'No se pudo guardar el arqueo.'));
    } finally {
      setSaving(false);
    }
  };

  const reportOptions = () => ({ tenantName: user?.sessionBranding?.name || user?.tenantName || 'Mi Empresa', tenantLogo: user?.sessionBranding?.logo || '', userName: user?.name, responsible: user?.name, baseCurrency });
  const print = async (run: () => Promise<void>) => {
    try {
      await run();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo generar el reporte.'));
    }
  };

  return (
    <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
      <div className="mx-auto w-full max-w-7xl space-y-4 p-3 sm:p-6">
        <header className="flex min-w-0 flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-black uppercase tracking-[0.2em] text-primary">Fuerza Comercial</p>
            <h1 className="nh-module-title mt-1">Arqueos de cobranza</h1>
            <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Cuadre por gestor de los cobros de cada ruta. No modifica el arqueo de caja.</p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="outline" onClick={() => setReportOpen(true)} disabled={!counts.length}><FileText className="mr-2 size-4" />Reportes</Button>
            <Button onClick={() => setNewOpen(true)} disabled={!countsQuery.isSuccess}><Plus className="mr-2 size-4" />Nuevo o continuar</Button>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SalesKpiCard title="Total recibos" value={money(allTotals.receipts)} sub={`${days.length} día${days.length === 1 ? '' : 's'} con arqueo`} icon={ClipboardList} />
          <SalesKpiCard title="Total efectivo" value={money(allTotals.cash)} sub="córdobas y dólares contados" icon={Banknote} />
          <SalesKpiCard title="Diferencia" value={money(allTotals.difference)} sub="entregado menos cobrado" icon={Scale} tone={allTotals.difference === 0 ? 'default' : 'bad'} />
          <SalesKpiCard title="Pendientes" value={pending} sub="arqueos por finalizar" icon={CheckCircle2} tone={pending ? 'warn' : 'default'} />
        </div>

        <label className="relative block">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} className="h-11 pl-10" placeholder="Buscar por fecha, estado, gestor o monto…" aria-label="Buscar arqueos" />
        </label>

        <div className="min-w-0 overflow-x-auto rounded-2xl border border-border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                {['Fecha', 'Total recibos', 'Córdobas', 'Dólares', 'Depósitos', 'Desembolsos', 'Otros egresos', 'Total efectivo', 'Diferencia', 'Estado', 'Imprimir'].map((label) => <TableHead key={label} className="whitespace-nowrap">{label}</TableHead>)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleDays.map((day) => (
                <Fragment key={day.date}>
                  <TableRow>
                    <TableCell className="whitespace-nowrap">
                      <button type="button" className="flex items-center gap-1.5 font-semibold" aria-expanded={expanded === day.date} onClick={() => setExpanded(expanded === day.date ? null : day.date)}>
                        {expanded === day.date ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}{shown(day.date)}
                      </button>
                    </TableCell>
                    {[money(day.totals.receipts), money(day.totals.cashLocal), money(day.totals.cashDollar, 'USD'), money(day.totals.deposits), money(day.totals.disbursements), money(day.totals.otherExpenses), money(day.totals.cash)].map((value, index) => <TableCell key={index} className="whitespace-nowrap tabular-nums">{value}</TableCell>)}
                    <TableCell className={`whitespace-nowrap font-semibold tabular-nums ${day.totals.difference === 0 ? '' : 'text-destructive'}`}>{money(day.totals.difference)}</TableCell>
                    <TableCell>{statusBadge(day.finished)}</TableCell>
                    <TableCell>
                      <div className="flex gap-1">
                        <Button variant="ghost" size="icon" aria-label={`Imprimir en PDF el ${shown(day.date)}`} title="PDF" onClick={() => void print(() => exportCollectionDay(counts, day.date, 'pdf', reportOptions()))}><FileText className="size-4" /></Button>
                        <Button variant="ghost" size="icon" aria-label={`Exportar a Excel el ${shown(day.date)}`} title="Excel" onClick={() => void print(() => exportCollectionDay(counts, day.date, 'excel', reportOptions()))}><FileSpreadsheet className="size-4" /></Button>
                      </div>
                    </TableCell>
                  </TableRow>
                  {expanded === day.date && day.items.map((item) => {
                    const totals = collectionCountTotals(item);
                    return (
                      <TableRow key={item.id} className="bg-muted/30">
                        <TableCell className="whitespace-nowrap pl-8 text-sm">{item.manager}<span className="block font-mono text-[11px] text-muted-foreground">Arqueo {item.code}</span></TableCell>
                        {[money(totals.receipts), money(totals.cashLocal), money(totals.cashDollar, 'USD'), money(totals.deposits), money(totals.disbursements), money(totals.otherExpenses), money(totals.cash)].map((value, index) => <TableCell key={index} className="whitespace-nowrap text-sm tabular-nums">{value}</TableCell>)}
                        <TableCell className={`whitespace-nowrap text-sm tabular-nums ${totals.difference === 0 ? '' : 'text-destructive'}`}>{money(totals.difference)}</TableCell>
                        <TableCell>{statusBadge(item.status === 'FINISHED')}</TableCell>
                        <TableCell>
                          <div className="flex gap-1">
                            <Button variant="outline" size="sm" disabled={loading} onClick={() => void openCount(item.portfolioId, item.date)}>{item.status === 'FINISHED' ? 'Ver' : 'Continuar'}</Button>
                            <Button variant="ghost" size="icon" aria-label={`Reporte individual de ${item.manager}`} title="Reporte individual PDF" onClick={() => void print(() => exportCollectionCountPdf(item, reportOptions()))}><FileText className="size-4" /></Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </Fragment>
              ))}
              {!visibleDays.length && <TableRow><TableCell colSpan={11} className="py-10 text-center text-muted-foreground">{countsQuery.isPending ? 'Cargando arqueos…' : countsQuery.isError ? getApiErrorMessage(countsQuery.error, 'No se pudieron cargar los arqueos.') : days.length ? 'Ningún arqueo coincide con la búsqueda.' : 'Todavía no hay arqueos. Pulsa «Nuevo o continuar» para hacer el primero.'}</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog open={newOpen} onOpenChange={(open) => { if (!loading) setNewOpen(open); }}>
        <DialogContent className="w-[calc(100vw-1rem)] max-w-md">
          <DialogHeader><DialogTitle className="nh-section-title">Seleccionar gestor</DialogTitle><DialogDescription>Se cargarán los clientes de la ruta y sus pagos de la fecha.</DialogDescription></DialogHeader>
          <label className="min-w-0 space-y-1 text-xs font-bold text-muted-foreground">Ruta o gestor
            <Select value={newPortfolio} onValueChange={setNewPortfolio}>
              <SelectTrigger aria-label="Ruta o gestor"><SelectValue placeholder="Seleccionar ruta" /></SelectTrigger>
              <SelectContent>{[...portfolios].sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })).map((item) => <SelectItem key={item.id} value={item.id}>{item.name}{item.assignedTo && item.assignedTo.name !== item.name ? ` · ${item.assignedTo.name}` : ''}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <label className="min-w-0 space-y-1 text-xs font-bold text-muted-foreground">Fecha de los cobros<Input type="date" value={newDate} onChange={(event) => setNewDate(event.target.value)} /></label>
          <DialogFooter className="flex-wrap">
            <Button type="button" variant="outline" onClick={() => setNewOpen(false)} disabled={loading}>Cancelar</Button>
            <Button type="button" onClick={() => void openCount(newPortfolio, newDate)} disabled={loading || !newPortfolio || !newDate}>{loading ? 'Cargando…' : 'Abrir arqueo'}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {reportOpen && <ForceSalesCollectionReportDialog counts={counts} initialDate={expanded || days[0]?.date || localDate()} onClose={() => setReportOpen(false)} />}
      {editing && <ForceSalesCollectionCountDialog key={editing.id} count={editing} saving={saving} onClose={() => setEditing(null)} onSave={(count) => void save(count)} />}
    </div>
  );
}
