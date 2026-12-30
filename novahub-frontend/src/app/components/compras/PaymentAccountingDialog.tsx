import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from '@/app/services/toast';
import { getApiErrorMessage } from '../../services/api';
import { paymentsMadeService, purchaseReceiptsService } from '../../services/compras.service';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useSingleFlight } from '../../hooks/useSingleFlight';
import { formatDateEs } from '../../utils/dateFormat';
import { Button } from '../ui/button';
import { Combobox } from '../ui/Combobox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';

/**
 * Muestra los asientos pendientes de un pago o de una compra, permite cambiar sus cuentas solo para este envío
 * y los contabiliza en orden.
 */
export function PaymentAccountingDialog({ paymentId, receiptId, onClose, onSaved }: { paymentId?: string; receiptId?: string; onClose: () => void; onSaved: () => void }) {
  const id = String(paymentId || receiptId);
  const service = paymentId ? paymentsMadeService : purchaseReceiptsService;
  const { user } = useAuth();
  const { formatAmount, baseCurrency } = useCurrency();
  const money = (value: number) => formatAmount(value, baseCurrency);
  const guard = useSingleFlight();
  const [changes, setChanges] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const query = useQuery({
    queryKey: ['purchases', 'journal-preview', user?.tenantId, paymentId ? 'payment' : 'receipt', id],
    queryFn: () => service.accountingPreview(id),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const preview = query.data;
  const entries = preview?.entries || [];
  const allLines = entries.flatMap((entry) => entry.lines);
  const options = (preview?.accounts || []).map((account) => ({ value: account.id, label: `${account.code} - ${account.name}` }));
  const total = (side: 'debit' | 'credit') => allLines.reduce((sum, line) => sum + line[side], 0);

  const send = guard('postPaymentAccounting', async () => {
    if (!allLines.length) return;
    setSaving(true);
    try {
      const result = await service.postAccounting(id, allLines.map((line) => ({ id: line.id, accountId: changes[line.id] || line.accountId })));
      toast.success(`Contabilizado: ${result.number}.`);
      onSaved();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo enviar a contabilizar.'));
    } finally {
      setSaving(false);
    }
  });

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] !max-w-2xl overflow-y-auto rounded-3xl">
        <DialogHeader>
          <DialogTitle>Enviar a contabilizar</DialogTitle>
          <DialogDescription>
            {entries.length > 1 ? `Se contabilizan ${entries.length} asientos, en este orden. ` : ''}Puedes cambiar las cuentas solo para este envío; la configuración no se modifica.
          </DialogDescription>
        </DialogHeader>
        {query.isLoading && <p className="py-6 text-center text-sm text-muted-foreground">Cargando asientos…</p>}
        {query.isError && <p role="alert" className="py-6 text-center text-sm text-destructive">{getApiErrorMessage(query.error, 'No se pudo cargar el asiento.')}</p>}
        {entries.map((entry, index) => (
          <section key={entry.entryId} className="min-w-0 space-y-2">
            <h3 className="break-words text-xs font-black">{entries.length > 1 ? `${index + 1}. ` : ''}{entry.description} · {formatDateEs(entry.date)}</h3>
            <ul className="space-y-2">
              {entry.lines.map((line) => (
              <li key={line.id} className="grid min-w-0 grid-cols-1 gap-2 rounded-2xl border border-border p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                <div className="min-w-0">
                  <Combobox options={options} value={changes[line.id] || line.accountId} disabled={saving}
                    onChange={(value) => { if (value) setChanges((current) => ({ ...current, [line.id]: value })); }}
                    placeholder={line.accountLabel} searchPlaceholder="Buscar cuenta..." ariaLabel={`Cuenta contable de ${line.description || 'la línea'}`} />
                  {line.description && <p className="mt-1 break-words text-[11px] text-muted-foreground">{line.description}</p>}
                </div>
                <p className="text-right text-sm font-bold tabular-nums">
                  <span className="mr-2 text-[10px] font-black uppercase text-muted-foreground">{line.debit > 0 ? 'Debe' : 'Haber'}</span>
                  {money(line.debit > 0 ? line.debit : line.credit)}
                </p>
              </li>
              ))}
            </ul>
          </section>
        ))}
        {entries.length > 0 && (
          <p className="flex flex-wrap justify-end gap-4 px-3 text-xs font-black tabular-nums text-primary">
            <span>Debe {money(total('debit'))}</span>
            <span>Haber {money(total('credit'))}</span>
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving} className="rounded-xl">Cancelar</Button>
          <Button type="button" onClick={() => void send()} disabled={!entries.length || saving} className="rounded-xl">{saving ? 'Enviando…' : 'Contabilizar'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
