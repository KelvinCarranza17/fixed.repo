import { useState } from 'react';
import { AlertCircle, CircleDollarSign, LoaderCircle, RefreshCw, Wallet } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { forceSalesPortfoliosService, type PortfolioAccountDocument, type PortfolioCustomerAccount } from '../../services/force-sales-portfolios.service';
import { formatCurrencyAmount } from '../../utils/currency';
import { formatDateOnly } from '../../utils/dateFormat';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../ui/dialog';
import { CustomerCreditPaymentDialog, type CustomerPaymentTarget } from '../ventas/CustomerCreditPaymentDialog';
import { CustomerGeneralBalancePaymentDialog, type CustomerGeneralBalancePaymentTarget } from '../ventas/CustomerGeneralBalancePaymentDialog';

type Props = {
  customerId: string | null;
  customerName: string;
  /** Saldo pendiente total que ya muestra la cartera, en moneda base. */
  totalLabel: string;
  onOpenChange: (open: boolean) => void;
  onPaid: () => void;
};

type AccountRow = {
  key: string;
  title: string;
  detail: string;
  amount: string;
  canPay: boolean;
  actionLabel: string;
  pay: () => void;
};

export function ForceSalesCustomerAccountDialog({ customerId, customerName, totalLabel, onOpenChange, onPaid }: Props) {
  const { canPerform } = useAuth();
  const { baseCurrency } = useCurrency();
  const [documentTarget, setDocumentTarget] = useState<CustomerPaymentTarget | null>(null);
  const [generalTarget, setGeneralTarget] = useState<CustomerGeneralBalancePaymentTarget | null>(null);

  // Siempre se consulta de nuevo al abrir: un saldo en caché puede invitar a cobrar de más.
  const accountQuery = useTenantQuery<PortfolioCustomerAccount>(
    ['force-sales-customer-account', customerId],
    () => forceSalesPortfoliosService.customerAccount(customerId || ''),
    { enabled: Boolean(customerId), staleTime: 0, gcTime: 0 },
  );
  const account = accountQuery.data;
  const loading = accountQuery.isFetching;
  const error = accountQuery.isError ? 'No se pudo consultar el saldo del cliente. Verifica tu acceso e inténtalo de nuevo.' : '';
  const load = () => accountQuery.refetch();

  const paid = () => { void load(); onPaid(); };
  const canPayDirect = canPerform('SALES_PAYMENTS', 'pay');
  const canPayContracts = canPerform('SALES_CREDIT_NOTES', 'pay');

  const documentRow = (kind: CustomerPaymentTarget['kind'], label: string, record: PortfolioAccountDocument): AccountRow => ({
    key: `${kind}-${record.id}`,
    title: `${label} ${record.number || ''}`.trim(),
    detail: record.dueDate ? `Vence ${formatDateOnly(record.dueDate)}` : 'Sin fecha de vencimiento',
    amount: formatCurrencyAmount(record.balance, record.currency),
    canPay: kind === 'INVOICE' ? canPayDirect : canPayContracts,
    actionLabel: 'Abonar',
    pay: () => setDocumentTarget({
      id: record.id,
      kind,
      number: record.number,
      total: record.total,
      balance: record.balance,
      currency: record.currency,
      exchangeRate: record.exchangeRate,
      customerId,
      customer: { name: customerName },
      nextInstallment: record.nextInstallment,
    }),
  });

  const rows: AccountRow[] = [
    ...(account?.generalBalances || []).map((item): AccountRow => ({
      key: `general-${item.currency}`,
      title: 'Saldo general',
      detail: 'Saldo inicial y ajustes del cliente',
      amount: formatCurrencyAmount(item.balance, item.currency || baseCurrency),
      canPay: canPayDirect,
      actionLabel: 'Abonar',
      pay: () => setGeneralTarget({ customerId: customerId || '', customerName, balance: item.balance, currency: item.currency, exchangeRate: item.exchangeRate || 1 }),
    })),
    ...(account?.invoices || []).map((record) => documentRow('INVOICE', 'Factura', record)),
    ...(account?.credits || []).filter((record) => record.balance > 0.01).map((record) => documentRow('CREDIT_NOTE', 'Crédito', record)),
    ...(account?.loans || []).filter((record) => record.balance > 0.01).map((record) => documentRow('CUSTOMER_LOAN', 'Préstamo', record)),
  ];

  return (
    <>
      <Dialog open={Boolean(customerId)} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[90dvh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle className="nh-section-title flex items-center gap-2 pr-8 text-left"><Wallet className="size-5 shrink-0 text-primary" />Saldo del cliente</DialogTitle>
            <DialogDescription className="break-words text-left">{customerName}</DialogDescription>
          </DialogHeader>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4">
            <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Total pendiente</p><p className="mt-1 break-words text-xl font-black tabular-nums text-primary">{totalLabel}</p></div>
            <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading}><RefreshCw className={`mr-2 size-4 ${loading ? 'animate-spin' : ''}`} />Actualizar</Button>
          </div>
          {loading && !account && <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><LoaderCircle className="size-4 animate-spin" />Consultando saldo…</div>}
          {error && <div role="alert" className="flex items-start gap-2 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{error}</div>}
          {!error && account && !rows.length && <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No hay documentos pendientes de abono para este cliente en tu sucursal.</p>}
          {!error && rows.length > 0 && <ul className="min-w-0 space-y-2">
            {rows.map((row) => <li key={row.key} className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0 flex-1"><p className="break-words text-sm font-bold text-foreground">{row.title}</p><p className="text-xs text-muted-foreground">{row.detail}</p></div>
              <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
                <span className="text-sm font-black tabular-nums text-foreground">{row.amount}</span>
                {row.canPay && <Button type="button" size="sm" aria-label={`Abonar ${row.title}`} onClick={row.pay}><CircleDollarSign className="mr-1.5 size-4" />{row.actionLabel}</Button>}
              </div>
            </li>)}
          </ul>}
          {!error && rows.some((row) => !row.canPay) && <p className="text-xs text-muted-foreground">Tu rol no permite registrar abonos en algunos de estos documentos.</p>}
        </DialogContent>
      </Dialog>
      <CustomerGeneralBalancePaymentDialog collectionVoucher target={generalTarget} open={Boolean(generalTarget)} onOpenChange={(open) => { if (!open) setGeneralTarget(null); }} onPaid={paid} />
      <CustomerCreditPaymentDialog collectionVoucher target={documentTarget} open={Boolean(documentTarget)} onOpenChange={(open) => { if (!open) setDocumentTarget(null); }} onPaid={paid} />
    </>
  );
}
