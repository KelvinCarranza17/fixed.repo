import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ChevronLeft, ChevronRight, History, LoaderCircle, ReceiptText, RefreshCw, Search, Wallet, X } from 'lucide-react';
import { forceSalesPortfoliosService, type PortfolioCustomerHistory, type PortfolioCustomerHistoryPayment } from '../../services/force-sales-portfolios.service';
import { toast } from '../../services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../ui/button';
import { EditableDataTable, type ColumnDef } from '../ui/EditableDataTable';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { paymentMethodLabel } from '../../utils/paymentMethods';
import { formatCivilDateTime, formatDateOnly, formatPaymentDateTime } from '../../utils/dateFormat';
import { formatCurrencyAmount } from '../../utils/currency';
import { useCurrency } from '../../contexts/CurrencyContext';
import { printSalesPaymentTicket } from '../../utils/pdfGenerator';
import { useCollectionVoucher } from '../ventas/useCollectionVoucher';
import { CollectionVoucherDialog } from './CollectionVoucherDialog';
import type { VoucherLine } from '../../utils/collectionVoucher';

type Props = {
  customerId: string | null;
  customerName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

const dateText = (value?: string | null) => value ? formatCivilDateTime(value, value) || new Date(value).toLocaleString('es-NI') : 'Fecha no disponible';
const moneyText = (value: number | string, currency: string) => formatCurrencyAmount(value, currency);
const readableLabel = (value?: string | null) => value ? value.replace(/[_-]+/g, ' ').toLocaleLowerCase('es-NI').replace(/^./, (letter) => letter.toLocaleUpperCase('es-NI')) : '';

export function ForceSalesPortfolioCustomerHistoryDialog({ customerId, customerName, open, onOpenChange }: Props) {
  const { canPerform, user } = useAuth();
  const { baseCurrency, formatAmount } = useCurrency();
  const voucher = useCollectionVoucher(true);
  const [voucherLines, setVoucherLines] = useState<VoucherLine[] | null>(null);
  const [openingReceiptId, setOpeningReceiptId] = useState<string | null>(null);
  const canReadPayments = canPerform('SALES_PAYMENTS', 'view');
  const canLinkPayments = canPerform('SALES_PAYMENTS', 'pay');
  const [loadedHistory, setHistory] = useState<PortfolioCustomerHistory | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [linkingPaymentId, setLinkingPaymentId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<10 | 20 | 50>(10);
  const [searchText, setSearchText] = useState('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const hasFilters = Boolean(searchText || from || to);
  // Nunca muestra lo cargado de otro cliente mientras llega el nuevo.
  const history = loadedHistory?.customerId === customerId ? loadedHistory : null;

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchText.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchText]);

  const clearFilters = () => { setSearchText(''); setSearch(''); setFrom(''); setTo(''); };

  const load = useCallback(async (requestedPage: number, requestedPageSize: number) => {
    if (!customerId) return;
    setLoading(true);
    setError('');
    try {
      const nextHistory = await forceSalesPortfoliosService.customerHistory(customerId, requestedPage, requestedPageSize, { search, from, to });
      setHistory(nextHistory);
      setPage(nextHistory.pagination.page);
    } catch {
      setError('No se pudo cargar el historial del cliente. Verifica tu acceso e inténtalo de nuevo.');
    } finally {
      setLoading(false);
    }
  }, [customerId, search, from, to]);

  useEffect(() => {
    if (open && customerId) {
      setPage(1);
      void load(1, pageSize);
    } else if (!open) {
      setHistory(null);
      setPage(1);
      clearFilters();
    }
  }, [customerId, load, open, pageSize]);

  const rows = useMemo(() => [
    ...(history?.visits || []).map((visit) => ({ id: `visit-${visit.id}`, kind: 'visit' as const, at: new Date(visit.visitedAt).getTime(), visit, payment: null })),
    ...(history?.payments || []).map((payment) => ({
      id: `payment-${payment.id}`, kind: 'payment' as const, visit: null, payment,
      at: new Date(payment.createdAt || payment.date).getTime(),
    })),
  ].sort((a, b) => b.at - a.at), [history]);
  const currentHistory = history;
  const totalItems = currentHistory?.pagination.total ?? 0;
  const totalPages = currentHistory?.pagination.totalPages ?? 1;
  const firstItem = totalItems ? (page - 1) * pageSize + 1 : 0;
  const lastItem = Math.min(page * pageSize, totalItems);

  const changePage = (nextPage: number) => {
    if (loading || nextPage < 1 || nextPage > totalPages) return;
    void load(nextPage, pageSize);
  };

  const changePageSize = (nextValue: string) => {
    const nextPageSize = Number(nextValue) as 10 | 20 | 50;
    if (![10, 20, 50].includes(nextPageSize)) return;
    setPageSize(nextPageSize);
    setPage(1);
  };

  const openReceipt = async (payment: PortfolioCustomerHistoryPayment) => {
    if (!customerId) return;
    setOpeningReceiptId(payment.id);
    try {
      if (voucher.active) {
        const receipt = await forceSalesPortfoliosService.paymentReceipt(customerId, payment.id);
        voucher.capture({
          payment: { ...payment, amount: receipt.applied || Number(payment.amount) } as any,
          customerId,
          customerName,
          loanId: receipt.loanId || undefined,
          currency: receipt.currency,
          previousBalance: receipt.previousBalance,
          totalDue: receipt.totalDue ?? undefined,
          hideOverdue: !receipt.isLatest,
        });
        setVoucherLines(await voucher.lines());
      } else {
        await printSalesPaymentTicket({
          payment: { ...payment, customer: { id: customerId, name: customerName } },
          tenantName: user?.sessionBranding?.name || user?.tenantName || 'Empresa',
          tenantLogo: user?.sessionBranding?.logo || user?.clientTenant?.logo || undefined,
          formatAmount,
          baseCurrency,
        });
      }
    } catch (receiptError: any) {
      toast.error(receiptError?.message || 'No se pudo abrir el recibo.');
    } finally {
      setOpeningReceiptId(null);
    }
  };

  const linkPayment = async (payment: PortfolioCustomerHistoryPayment, visitId: string) => {
    setLinkingPaymentId(payment.id);
    try {
      await forceSalesPortfoliosService.linkPaymentToVisit(visitId, payment.id);
      toast.success('Abono vinculado con la visita.');
      await load(page, pageSize);
    } catch {
      toast.error('No se pudo vincular el abono. Puede que ya esté asociado con otra visita.');
    } finally {
      setLinkingPaymentId(null);
    }
  };

  type Row = (typeof rows)[number];
  const appliedTo = (payment: PortfolioCustomerHistoryPayment) => payment.invoice?.customerLoan?.number ? `Préstamo ${payment.invoice.customerLoan.number}`
    : payment.invoice?.number ? `Factura ${payment.invoice.number}`
      : payment.creditNote?.number ? `Crédito ${payment.creditNote.number}` : 'Saldo general';

  const columns: ColumnDef<Row>[] = [
    {
      key: 'at',
      header: 'Fecha y hora',
      render: (_value, row) => <span className="tabular-nums">{row.payment ? formatPaymentDateTime(row.payment.date, row.payment.createdAt) : dateText(row.visit!.visitedAt)}</span>,
    },
    {
      key: 'kind',
      header: 'Movimiento',
      render: (_value, row) => row.payment
        ? <div className="min-w-0"><p className="font-bold">Abono {row.payment.number}</p><p className="text-xs text-muted-foreground">{appliedTo(row.payment)}{row.payment.reference ? ` · Ref. ${row.payment.reference}` : ''}</p></div>
        : <div className="min-w-0"><p className="font-bold">Visita{row.visit!.outcome ? ` · ${readableLabel(row.visit!.outcome)}` : ''}</p>{row.visit!.visitedBy?.name && <p className="text-xs text-muted-foreground">{row.visit!.visitedBy.name}</p>}</div>,
    },
    {
      key: 'detail',
      header: 'Detalle',
      render: (_value, row) => {
        if (!row.payment) return <p className="whitespace-pre-wrap break-words text-xs text-muted-foreground">{[row.visit!.notes, row.visit!.prospect?.address].filter(Boolean).join(' · ') || '—'}</p>;
        const payment = row.payment;
        return (
          <div className="min-w-0 space-y-1.5 text-xs">
            <p>{paymentMethodLabel(String(payment.method || '').toUpperCase())}{payment.forceSalesVisitId ? ' · Visita vinculada' : ''}</p>
            <details>
              <summary className="cursor-pointer font-bold text-primary">Ver más</summary>
              <div className="mt-1 space-y-1 break-words">
                <p><span className="text-muted-foreground">Cuenta:</span> {payment.account?.name || 'No especificada'}</p>
                <p><span className="text-muted-foreground">Banco:</span> {[payment.bankAccount?.bankName, payment.bankAccount?.accountNumber].filter(Boolean).join(' · ') || 'No especificado'}</p>
                {payment.creditNote?.invoice?.number && <p><span className="text-muted-foreground">Factura de origen:</span> {payment.creditNote.invoice.number}</p>}
                {payment.installmentAllocations?.map((allocation) => <p key={allocation.id}>Cuota #{allocation.installment?.installmentNumber}: {moneyText(Number(allocation.principalAmount) + Number(allocation.interestAmount), payment.currency)}{allocation.installment?.dueDate ? ` · vence ${formatDateOnly(allocation.installment.dueDate)}` : ''}</p>)}
                {payment.notes && <p className="whitespace-pre-wrap"><span className="text-muted-foreground">Notas:</span> {payment.notes}</p>}
              </div>
            </details>
            {!payment.forceSalesVisitId && canLinkPayments && (history?.visitOptions.length || 0) > 0 && (
              <select aria-label={`Vincular ${payment.number} con una visita`} disabled={linkingPaymentId === payment.id} defaultValue="" onChange={(event) => { if (event.target.value) void linkPayment(payment, event.target.value); }} className="h-9 w-full max-w-full rounded-lg border border-input bg-background px-2 text-xs text-foreground">
                <option value="">{linkingPaymentId === payment.id ? 'Vinculando…' : 'Vincular con visita'}</option>
                {history?.visitOptions.map((visit) => <option key={visit.id} value={visit.id}>{dateText(visit.visitedAt)}{visit.outcome ? ` · ${readableLabel(visit.outcome)}` : ''}</option>)}
              </select>
            )}
          </div>
        );
      },
    },
    {
      key: 'amount',
      header: 'Monto',
      render: (_value, row) => row.payment ? <span className="font-black tabular-nums text-emerald-600">{moneyText(row.payment.amount, row.payment.currency)}</span> : <span className="text-muted-foreground">—</span>,
    },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(92dvh,56rem)] max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-5xl flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-5xl">
        <div className="shrink-0 space-y-3 border-b border-border/70 px-3 py-3 sm:px-6 sm:py-4">
          <DialogHeader>
            <DialogTitle className="flex min-w-0 items-center gap-2 pr-10 text-left nh-module-title"><History className="size-5 shrink-0 text-primary" /><span className="min-w-0 break-words">Historial del cliente</span></DialogTitle>
            <DialogDescription className="break-words text-left">{customerName} · {canReadPayments ? `${history?.pagination.totalPayments ?? '—'} abonos · ` : ''}{history?.pagination.totalVisits ?? '—'} visitas</DialogDescription>
          </DialogHeader>
          <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-end">
            <div className="relative min-w-0 flex-1 sm:min-w-56">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input aria-label="Buscar en el historial" value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Buscar recibo, monto, método o nota…" className="pl-9" />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <div className="min-w-0"><Label htmlFor="history-from" className="text-xs text-muted-foreground">Desde</Label><Input id="history-from" type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></div>
              <div className="min-w-0"><Label htmlFor="history-to" className="text-xs text-muted-foreground">Hasta</Label><Input id="history-to" type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} /></div>
            </div>
            {hasFilters && <Button type="button" variant="ghost" onClick={clearFilters}><X className="mr-1.5 size-4" />Limpiar</Button>}
          </div>
        </div>

        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-6">
          {error && <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</div>}
          {loading && !history && <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Cargando historial…</div>}
          {history && rows.length === 0 && !loading && <p className="rounded-2xl border border-dashed border-border px-4 py-12 text-center text-sm font-semibold">{hasFilters ? 'No hay movimientos con ese filtro.' : 'Todavía no hay visitas ni abonos registrados.'}</p>}
          {rows.length > 0 && (
            <EditableDataTable
              data={rows}
              columns={columns}
              showSelection={false}
              showColumnVisibility={false}
              verticalScroll={false}
              canEdit={false}
              actionsWidth="w-36"
              actions={(row) => row.payment && Number(row.payment.amount) > 0 ? (
                <Button type="button" variant="outline" size="sm" className="shrink-0" disabled={openingReceiptId !== null} onClick={() => void openReceipt(row.payment!)} aria-label={`Ver recibo ${row.payment.number}`}>{openingReceiptId === row.payment.id ? <LoaderCircle className="mr-1.5 size-4 animate-spin" /> : <ReceiptText className="mr-1.5 size-4" />}Recibo</Button>
              ) : null}
            />
          )}
          {!canReadPayments && <p className="mt-4 rounded-xl border border-border bg-muted/25 p-3 text-xs text-muted-foreground">Tu rol permite ver las visitas, pero no tiene permiso para ver pagos recibidos.</p>}
        </div>

        <div className="shrink-0 space-y-3 border-t border-border/70 bg-background/95 px-3 py-3 backdrop-blur sm:px-6">
          {history && totalItems > 0 && <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-muted-foreground" aria-live="polite">{totalItems ? `Movimientos ${firstItem}–${lastItem} de ${totalItems}` : 'Sin movimientos'}</p>
            <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-end">
              <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">Por página<select aria-label="Movimientos por página" className="h-9 rounded-lg border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" value={pageSize} onChange={(event) => changePageSize(event.target.value)}><option value="10">10</option><option value="20">20</option><option value="50">50</option></select></label>
              <div className="flex min-w-0 items-center gap-1.5"><Button type="button" variant="outline" size="icon" className="size-9 shrink-0" onClick={() => changePage(page - 1)} disabled={loading || page <= 1} aria-label="Página anterior"><ChevronLeft className="size-4" /></Button><span className="min-w-[5rem] text-center text-xs font-semibold tabular-nums" aria-live="polite">{page} / {totalPages}</span><Button type="button" variant="outline" size="icon" className="size-9 shrink-0" onClick={() => changePage(page + 1)} disabled={loading || page >= totalPages} aria-label="Página siguiente"><ChevronRight className="size-4" /></Button></div>
            </div>
          </div>}
          <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end"><Button type="button" variant="outline" className="min-w-0" onClick={() => void load(page, pageSize)} disabled={loading}><RefreshCw className={`mr-2 size-4 shrink-0 ${loading ? 'animate-spin' : ''}`} />Actualizar</Button><Button type="button" className="min-w-0" onClick={() => onOpenChange(false)}><Wallet className="mr-2 size-4 shrink-0" />Cerrar</Button></div>
        </div>
      </DialogContent>
      <CollectionVoucherDialog
        lines={voucherLines}
        logo={user?.sessionBranding?.logo || user?.clientTenant?.logo || undefined}
        onClose={() => setVoucherLines(null)}
        print={voucher.print}
      />
    </Dialog>
  );
}
