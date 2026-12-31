import { useState, type ReactNode } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Clock, Loader2 } from 'lucide-react';
import { useAuth } from '../../../contexts/AuthContext';
import { getApiErrorMessage } from '../../../services/api';
import { cajaService, type PosInvoice } from '../../../services/caja.service';
import { Button } from '../../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '../../ui/dialog';

const PAGE_SIZE = 50;

export interface InvoiceHistoryRow {
  number: ReactNode;
  status: ReactNode;
  customer: string;
  date: string;
  total: string;
  actions: ReactNode;
}

/** Facturas de la caja en tabla paginada, con el encabezado fijo. */
export function HistorialFacturasCajaDialog({ registerId, renderRow, onClose }: {
  registerId?: string;
  renderRow: (invoice: PosInvoice) => InvoiceHistoryRow;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['caja', 'invoice-history', user?.clientTenantId || user?.tenantId, registerId, page],
    queryFn: () => cajaService.getInvoiceHistory(registerId, page, PAGE_SIZE),
    placeholderData: keepPreviousData,
    staleTime: 0,
    gcTime: 0,
  });
  const invoices = query.data?.invoices ?? [];
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const head = 'sticky top-0 z-10 whitespace-nowrap bg-card px-3 py-2.5 text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground shadow-sm';

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-5xl">
        <DialogTitle className="flex items-center gap-2 text-sm font-black uppercase tracking-tight">
          <Clock className="size-4 text-primary" /> Historial por Caja
        </DialogTitle>
        <DialogDescription>Facturas emitidas en la caja seleccionada: descárgalas para verlas o solicita su anulación.</DialogDescription>

        {query.isPending ? (
          <div className="flex justify-center py-10"><Loader2 className="size-6 animate-spin text-primary" /></div>
        ) : query.isError ? (
          <div role="alert" className="flex flex-col items-center gap-2 py-8 text-center text-xs font-bold text-destructive">
            {getApiErrorMessage(query.error, 'No se pudo cargar el historial')}
            <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>Reintentar</Button>
          </div>
        ) : invoices.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">No hay facturas emitidas en esta caja.</p>
        ) : (
          <div key={page} className="min-h-0 min-w-0 max-h-[60dvh] overflow-auto rounded-xl border border-border/50">
            <table className="w-full min-w-[680px] border-collapse text-xs">
              <thead>
                <tr>
                  <th scope="col" className={head}>Factura</th>
                  <th scope="col" className={head}>Fecha</th>
                  <th scope="col" className={head}>Cliente</th>
                  <th scope="col" className={head}>Estado</th>
                  <th scope="col" className={`${head} text-right`}>Total</th>
                  <th scope="col" className={`${head} text-right`}>Acciones</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((invoice) => {
                  const row = renderRow(invoice);
                  return (
                    <tr key={invoice.id} className="border-t border-border/40 hover:bg-muted/30">
                      <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px]">{row.number}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-muted-foreground">{row.date}</td>
                      <td className="min-w-0 break-words px-3 py-2">{row.customer}</td>
                      <td className="px-3 py-2">{row.status}</td>
                      <td className="whitespace-nowrap px-3 py-2 text-right font-mono font-black">{row.total}</td>
                      <td className="px-3 py-2"><div className="flex shrink-0 items-center justify-end gap-2">{row.actions}</div></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span aria-live="polite">{total} factura{total === 1 ? '' : 's'} · página {page} de {pages}</span>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1" disabled={page <= 1 || query.isFetching} onClick={() => setPage((current) => current - 1)}>
              <ChevronLeft className="size-3.5" /> Anterior
            </Button>
            <Button type="button" variant="outline" size="sm" className="h-8 gap-1" disabled={page >= pages || query.isFetching} onClick={() => setPage((current) => current + 1)}>
              Siguiente <ChevronRight className="size-3.5" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
