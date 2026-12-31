import { useMemo, useState } from 'react';
import { Calculator, FileSpreadsheet, FileText, ListChecks, Percent, RefreshCw, ShoppingCart, TrendingUp, X } from 'lucide-react';
import { Table } from '@/app/components/ui/table';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { fetchAllReportPages, useTenantQuery } from '../../hooks/useTenantQuery';
import { useStoredPageSize } from '../../hooks/useStoredPageSize';
import { PageSizeSelect } from '../ui/PageSizeSelect';
import { creditNotesService, invoicesService, salesReturnsService } from '../../services/ventas.service';
import { formatQuantityNumber } from '../../utils/currency';
import { addCivilDays, formatDateOnly, todayIso } from '../../utils/dateFormat';
import { previewPdfFile } from '../../utils/filePreview';
import { generateFastGlobalReportPDF, getPdfDesignSettings } from '../../utils/pdfGenerator';
import { buildReportDateFilters } from '../../utils/report-date-filters';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { SalesKpiCard } from '../ventas/SalesKpiCard';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';
import { Combobox } from '../ui/Combobox';
import { Input } from '../ui/input';
import { cn } from '../ui/utils';

type Period = 'today' | 'yesterday' | 'week' | 'month' | 'range';
const PERIODS: Array<[Period, string]> = [['today', 'Hoy'], ['yesterday', 'Ayer'], ['week', 'Últimos 7 días'], ['month', 'Últimos 30 días']];
const PDF_NAME = 'Reporte de ventas a detalle.pdf';
const FIELD = 'flex min-w-0 flex-col gap-1.5 text-[11px] font-bold uppercase tracking-wide text-muted-foreground';
const CONTROL = 'h-10 w-full font-normal normal-case';

interface Line {
  id: string;
  date: string;
  invoice: string;
  customer: string;
  product: string;
  description: string;
  quantity: number;
  unitPrice: number;
  sale: number;
  /** null: producto de inventario sin costo registrado. */
  cost: number | null;
}

interface Item {
  id: string;
  productId?: string | null;
  description?: string | null;
  quantity?: number | string;
  unitPrice?: number | string;
  total?: number | string;
  product?: { name?: string; type?: string; costPrice?: unknown; details?: { costPrice?: unknown } | null } | null;
  variant?: { costPrice?: unknown; costModifier?: unknown } | null;
}

/** Factura, devolución o nota de crédito: solo los campos que usa el reporte. */
interface Doc {
  id: string;
  status?: string;
  type?: string;
  isCreditNote?: boolean;
  isReturn?: boolean;
  number?: string | null;
  date?: string;
  createdAt?: string;
  currency?: string;
  exchangeRate?: number;
  total?: number | string;
  baseTotal?: number | string;
  customer?: { name?: string } | null;
  customCustomerName?: string | null;
  items?: Item[];
}

const numericCost = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const cost = Number(value);
  return Number.isFinite(cost) ? Math.max(0, cost) : null;
};

/** Mismo criterio de costo que el reporte de ventas: la variante manda y, si no tiene, el producto. */
function itemCost(item: Item): number | null {
  if (!item?.productId || !item?.product || String(item.product.type || '').toUpperCase() === 'SERVICE') return 0;
  const parent = numericCost(item.product.details?.costPrice ?? item.product.costPrice);
  const variant = item.variant;
  const own = numericCost(variant?.costPrice);
  const unit = !variant ? parent : own ?? (parent === null ? null : Math.max(0, parent + (numericCost(variant.costModifier) ?? 0)));
  return unit === null || unit <= 0 ? null : unit * Number(item.quantity || 0);
}

const status = (row: Doc) => String(row?.status || '').toUpperCase();
const isSale = (invoice: Doc) => !['CANCELLED', 'CANCELED', 'REFUNDED', 'REJECTED'].includes(status(invoice))
  && String(invoice.type || '').toUpperCase() !== 'CREDIT_NOTE' && !invoice.isCreditNote && !invoice.isReturn;

export function VentasDetalleReport() {
  const { user, canPerform } = useAuth();
  const { baseCurrency, valuationMode, exchangeRate, toBaseAmount, formatConvertedAmount } = useCurrency();
  const today = todayIso();
  const [period, setPeriod] = useState<Period>('month');
  const [range, setRange] = useState({ from: today, to: today });
  const [customer, setCustomer] = useState('');
  const [product, setProduct] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useStoredPageSize('reports.sales-detail');
  const canView = canPerform('REPORTS_SALES', 'view');
  const canExport = canPerform('REPORTS_SALES', 'export');

  const dates = period === 'today' ? { from: today, to: today }
    : period === 'yesterday' ? { from: addCivilDays(today, -1), to: addCivilDays(today, -1) }
      : period === 'week' ? { from: addCivilDays(today, -6), to: today }
        : period === 'month' ? { from: addCivilDays(today, -29), to: today }
          : range;

  const query = useTenantQuery(['reports', 'sales-detail', dates], async (signal) => {
    const filters = { pageSize: 5000, report: true, ...buildReportDateFilters(new Date(`${dates.from}T00:00:00`), new Date(`${dates.to}T23:59:59.999`)) };
    const [invoices, returns, creditNotes] = await Promise.all([
      fetchAllReportPages((pageFilters) => invoicesService.getAll(pageFilters, signal), filters, signal),
      fetchAllReportPages((pageFilters) => salesReturnsService.getAll(pageFilters, signal), filters, signal),
      fetchAllReportPages((pageFilters) => creditNotesService.getAll(pageFilters, signal), filters, signal),
    ]);
    return { invoices, returns, creditNotes };
  }, { enabled: canView });

  const toBase = (amount: unknown, row: Doc) => toBaseAmount(Number(amount || 0), row.currency, valuationMode === 'CURRENT' ? exchangeRate : (row.exchangeRate || exchangeRate));
  const money = (value: number) => formatConvertedAmount(value, baseCurrency);

  const lines = useMemo<Line[]>(() => ((query.data?.invoices || []) as Doc[]).filter(isSale)
    .sort((left, right) => String(right.date || right.createdAt).localeCompare(String(left.date || left.createdAt)))
    .flatMap((invoice): Line[] => {
      const items = invoice.items || [];
      const total = toBase(invoice.total ?? invoice.baseTotal, invoice);
      const itemsTotal = items.reduce((sum, item) => sum + Number(item.total || 0), 0);
      const head = { date: String(invoice.date || invoice.createdAt), invoice: invoice.number || 'Sin número', customer: invoice.customer?.name || invoice.customCustomerName || 'Consumidor Final' };
      if (!items.length) return [{ ...head, id: invoice.id, product: 'Sin detalle de productos', description: '', quantity: 0, unitPrice: 0, sale: total, cost: 0 }];
      return items.map((item) => ({
        ...head,
        id: item.id,
        product: item.product?.name || item.description || 'Producto',
        description: item.description || '',
        quantity: Number(item.quantity || 0),
        unitPrice: toBase(item.unitPrice, invoice),
        // El total de la factura (con impuestos y descuentos) se reparte entre sus líneas,
        // para que la suma del detalle coincida con las ventas del reporte general.
        sale: itemsTotal ? total * (Number(item.total || 0) / itemsTotal) : total / items.length,
        cost: itemCost(item),
      }));
    }), [query.data, exchangeRate, valuationMode, baseCurrency]); // eslint-disable-line react-hooks/exhaustive-deps -- toBase solo depende de la tasa y la valuación

  const toOptions = (values: string[]) => [...new Set(values)].sort((left, right) => left.localeCompare(right, 'es')).map((value) => ({ value, label: value }));
  const customerOptions = useMemo(() => toOptions(lines.map((line) => line.customer)), [lines]);
  const productOptions = useMemo(() => toOptions(lines.map((line) => line.product)), [lines]);
  const visible = lines.filter((line) => (!customer || line.customer === customer) && (!product || line.product === product));

  // Las devoluciones y notas de crédito son del documento completo: solo se restan sin filtro de cliente o producto.
  const adjustments = customer || product ? 0 : [
    ...((query.data?.returns || []) as Doc[]).filter((row) => ['APPROVED', 'PROCESSED'].includes(status(row))),
    ...((query.data?.creditNotes || []) as Doc[]).filter((row) => ['ISSUED', 'APPLIED', 'PAID'].includes(status(row))),
  ].reduce((sum, row) => sum + toBase(row.total, row), 0);

  const sales = visible.reduce((sum, line) => sum + line.sale, 0) - adjustments;
  const withoutCost = visible.filter((line) => line.cost === null);
  const cost = visible.reduce((sum, line) => sum + (line.cost ?? 0), 0);
  const profit = sales - cost - withoutCost.reduce((sum, line) => sum + line.sale, 0);
  const marginBase = sales - withoutCost.reduce((sum, line) => sum + line.sale, 0);
  const margin = marginBase > 0 ? `${((profit / marginBase) * 100).toFixed(1)}%` : 'N/D';

  const pages = Math.max(1, Math.ceil(visible.length / pageSize));
  const currentPage = Math.min(page, pages);
  const rows = visible.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const periodLabel = dates.from === dates.to ? dates.from : `${dates.from} a ${dates.to}`;
  const hasFilters = Boolean(customer || product);
  const filterBy = (apply: () => void) => { apply(); setPage(1); };
  const clear = () => filterBy(() => { setCustomer(''); setProduct(''); setPeriod('month'); setRange({ from: today, to: today }); });
  const chooseDates = (from: string, to: string) => filterBy(() => { setRange({ from, to }); setPeriod('range'); });
  const description = (line: Line) => (line.description && line.description.replace(/\s+/g, ' ').trim().toLowerCase() !== line.product.replace(/\s+/g, ' ').trim().toLowerCase() ?`${line.product} · ${line.description}` : line.product);

  const exportReport = async (format: 'pdf' | 'xlsx') => {
    if (!canExport || !visible.length) return;
    try {
      if (format === 'xlsx') {
        const amount = (value: number | null) => (value === null ? 'Sin costo' : Math.round(value * 100) / 100);
        const detail = visible.map((line) => ({
          Fecha: formatDateOnly(line.date), Factura: line.invoice, Cliente: line.customer, Producto: line.product, Descripción: line.description, Cantidad: line.quantity,
          [`Precio unitario (${baseCurrency})`]: amount(line.unitPrice), [`Venta (${baseCurrency})`]: amount(line.sale), [`Costo (${baseCurrency})`]: amount(line.cost),
          [`Utilidad (${baseCurrency})`]: amount(line.cost === null ? null : line.sale - line.cost),
        }));
        const summary = [
          { Concepto: 'Ventas netas', [`Monto (${baseCurrency})`]: amount(sales) },
          { Concepto: 'Devoluciones y notas de crédito restadas', [`Monto (${baseCurrency})`]: amount(adjustments) },
          { Concepto: 'Costo', [`Monto (${baseCurrency})`]: amount(cost) },
          { Concepto: 'Utilidad', [`Monto (${baseCurrency})`]: amount(profit) },
          { Concepto: 'Líneas sin costo registrado', [`Monto (${baseCurrency})`]: withoutCost.length },
        ];
        createReportWorkbook({
          fileName: `Reporte de ventas a detalle ${periodLabel}.xlsx`,
          sheets: [{ name: 'Detalle', rows: detail }, { name: 'Resumen', rows: summary }],
          filters: { periodo: periodLabel, cliente: customer || 'Todos', producto: product || 'Todos' },
        });
        return;
      }
      const pdfRows = visible.map((line) => ({
        date: formatDateOnly(line.date), invoice: line.invoice, customer: line.customer, product: description(line), quantity: formatQuantityNumber(line.quantity),
        price: money(line.unitPrice), sale: money(line.sale), cost: line.cost === null ? 'Sin costo' : money(line.cost), profit: line.cost === null ? 'N/D' : money(line.sale - line.cost),
      }));
      // El resumen va como últimas filas: la plantilla del PDF no imprime subtítulos.
      const blank = { date: '', invoice: '', customer: '', quantity: '', price: '', sale: '', cost: '', profit: '' };
      if (adjustments) pdfRows.push({ ...blank, product: 'Devoluciones y notas de crédito', sale: `- ${money(adjustments)}` });
      pdfRows.push({ ...blank, product: `TOTAL (margen ${margin})`, sale: money(sales), cost: money(cost), profit: money(profit) });
      const columns = ([['date', 'Fecha', 9], ['invoice', 'Factura', 10], ['customer', 'Cliente', 13], ['product', 'Producto', 22], ['quantity', 'Cant.', 6], ['price', 'Precio', 10], ['sale', 'Venta', 10], ['cost', 'Costo', 10], ['profit', 'Utilidad', 10]] as const)
        .map(([key, header, width]) => ({ header, width, value: (row: (typeof pdfRows)[number]) => row[key] }));
      const { blob } = await generateFastGlobalReportPDF({
        targetKey: 'reportes.sales',
        title: `Ventas a detalle · ${periodLabel}`,
        subtitle: `Ventas netas ${money(sales)} · Costo ${money(cost)} · Utilidad ${money(profit)} · Margen ${margin}`,
        format: 'letter',
        tenantName: user?.tenantName || 'Mi Empresa',
        settings: { ...(await getPdfDesignSettings('reportes.sales')), orientation: 'landscape' },
        rows: pdfRows,
        columns,
        fileName: PDF_NAME,
        save: false,
      });
      previewPdfFile(blob, PDF_NAME);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar el reporte.');
    }
  };

  return (
    <div className="min-w-0 max-w-full space-y-6 overflow-x-hidden">
      <header className="flex min-w-0 items-start gap-3">
        <div className="mt-1 flex size-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary"><ListChecks className="size-6" /></div>
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Reportes de ventas</p>
          <h1 className="nh-module-title break-words text-foreground">Ventas a detalle</h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">Cada producto vendido, con su fecha, precio, costo y utilidad.</p>
        </div>
      </header>

      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex min-w-0 flex-wrap items-end gap-2">
            {PERIODS.map(([value, label]) => <Button key={value} variant={period === value ? 'default' : 'outline'} aria-pressed={period === value} onClick={() => filterBy(() => setPeriod(value))}>{label}</Button>)}
            <div className="flex flex-wrap items-center gap-2">
              <div className={cn(FIELD, 'flex-row items-center')}>Desde<Input type="date" clearable={false} className="w-36 font-normal normal-case" value={dates.from} max={dates.to} onChange={(event) => chooseDates(event.target.value || dates.from, dates.to)} /></div>
              <div className={cn(FIELD, 'flex-row items-center')}>Hasta<Input type="date" clearable={false} className="w-36 font-normal normal-case" value={dates.to} min={dates.from} onChange={(event) => chooseDates(dates.from, event.target.value || dates.to)} /></div>
            </div>
            {(hasFilters || period !== 'month') && <Button variant="ghost" onClick={clear}><X className="size-4" />Limpiar</Button>}
          </div>
          <div className="flex min-w-0 flex-col gap-3 xl:flex-row xl:items-end">
            <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
              <div className={FIELD}>Cliente
                <Combobox ariaLabel="Cliente" className={CONTROL} value={customer} onChange={(value) => filterBy(() => setCustomer(value))} options={[{ value: '', label: 'Todos los clientes' }, ...customerOptions]} placeholder="Todos los clientes" searchPlaceholder="Escribe un nombre..." emptyMessage="No hay clientes con ese nombre." />
              </div>
              <div className={FIELD}>Producto
                <Combobox ariaLabel="Producto" className={CONTROL} value={product} onChange={(value) => filterBy(() => setProduct(value))} options={[{ value: '', label: 'Todos los productos' }, ...productOptions]} placeholder="Todos los productos" searchPlaceholder="Escribe un producto..." emptyMessage="No hay productos con ese nombre." />
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button variant="outline" className="h-10" onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw className={cn('size-4', query.isFetching && 'animate-spin')} />Actualizar</Button>
              {canExport && <>
                <Button variant="outline" className="h-10" onClick={() => void exportReport('xlsx')} disabled={!visible.length}><FileSpreadsheet className="size-4 text-primary" />Excel</Button>
                <Button variant="outline" className="h-10" onClick={() => void exportReport('pdf')} disabled={!visible.length}><FileText className="size-4 text-primary" />PDF</Button>
              </>}
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 2xl:grid-cols-4">
        <SalesKpiCard title="Ventas netas" value={money(sales)} icon={ShoppingCart} sub={adjustments ? `Restadas devoluciones y notas: ${money(adjustments)}` : 'Total vendido'} />
        <SalesKpiCard title="Costo" value={money(cost)} icon={Calculator} />
        <SalesKpiCard title="Utilidad" value={money(profit)} icon={TrendingUp} sub={withoutCost.length ? `No incluye ${withoutCost.length} línea(s) sin costo` : 'Venta menos costo'} />
        <SalesKpiCard title="Margen" value={margin} icon={Percent} />
      </div>

      {query.error && <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">No se pudo cargar el reporte: {query.error.message}</p>}

      <Card className="min-w-0 overflow-hidden">
        <CardHeader>
          <CardTitle className="text-lg font-black">Detalle por producto</CardTitle>
          <CardDescription>{query.isLoading ? 'Cargando ventas...' : `${formatQuantityNumber(visible.length)} línea(s) vendida(s) · ${periodLabel}`}</CardDescription>
        </CardHeader>
        <CardContent className="min-w-0 p-0">
          <div className="overflow-x-auto border-t border-border/60">
            <Table bare responsiveCards={false} copyableCells={false} className="w-full min-w-[1050px] text-sm">
              <thead className="bg-muted/30 text-left text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                <tr><th className="p-3">Fecha</th><th className="p-3">Factura</th><th className="p-3">Cliente</th><th className="p-3">Producto y descripción</th><th className="p-3 text-right">Cant.</th><th className="p-3 text-right">Precio</th><th className="p-3 text-right">Venta</th><th className="p-3 text-right">Costo</th><th className="p-3 text-right">Utilidad</th></tr>
              </thead>
              <tbody>
                {rows.map((line) => (
                  <tr key={line.id} className="border-t border-border/50 align-top">
                    <td className="whitespace-nowrap p-3">{formatDateOnly(line.date)}</td>
                    <td className="whitespace-nowrap p-3">{line.invoice}</td>
                    <td className="max-w-[200px] break-words p-3">{line.customer}</td>
                    <td className="max-w-[280px] break-words p-3">{description(line)}</td>
                    <td className="p-3 text-right tabular-nums">{formatQuantityNumber(line.quantity)}</td>
                    <td className="whitespace-nowrap p-3 text-right tabular-nums">{money(line.unitPrice)}</td>
                    <td className="whitespace-nowrap p-3 text-right font-semibold tabular-nums">{money(line.sale)}</td>
                    <td className="whitespace-nowrap p-3 text-right tabular-nums">{line.cost === null ? <span className="text-destructive">Sin costo</span> : money(line.cost)}</td>
                    <td className="whitespace-nowrap p-3 text-right font-semibold tabular-nums">{line.cost === null ? 'N/D' : money(line.sale - line.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </div>
          {!query.isLoading && !query.error && !visible.length && <p className="p-10 text-center text-sm text-muted-foreground">No hay ventas para los filtros elegidos.</p>}
          <div className="flex items-center justify-end gap-2 border-t border-border/60 p-3">
            <PageSizeSelect value={pageSize} onChange={(size) => { setPageSize(size); setPage(1); }} />
            <Button variant="outline" size="sm" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Anterior</Button>
            <span className="min-w-[80px] text-center text-xs font-semibold">{currentPage} / {pages}</span>
            <Button variant="outline" size="sm" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)}>Siguiente</Button>
          </div>
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">El costo es el que tiene hoy el producto en el catálogo. La venta de cada línea incluye su parte de impuestos y descuentos de la factura.</p>
    </div>
  );
}
