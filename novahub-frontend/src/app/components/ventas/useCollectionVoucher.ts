import { useCallback, useRef } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { forceSalesPortfoliosService, type CollectionVoucherData } from '../../services/force-sales-portfolios.service';
import { formatCurrencyAmount } from '../../utils/currency';
import { buildCollectionVoucherLines, usesCollectionVoucher } from '../../utils/collectionVoucher';
import { printCollectionVoucherPdf } from '../../utils/collectionVoucherPdf';
import { printThermalVoucher } from '../../utils/thermalPaymentTicket';
import type { PaymentReceived } from '../../types';

type Snapshot = {
  payment: PaymentReceived;
  customerId: string;
  customerName: string;
  loanId?: string;
  currency: string;
  previousBalance: number;
  totalDue?: number;
  /** En reimpresiones de un abono antiguo la mora de hoy no corresponde a ese recibo. */
  hideOverdue?: boolean;
  data: Promise<CollectionVoucherData | null>;
};

/**
 * Devuelve las opciones de impresión del voucher de cobro. `enabled` lo encienden solo Cartera y la visita de ruta,
 * para que los abonos hechos desde Ventas sigan imprimiendo el comprobante de siempre.
 */
export function useCollectionVoucher(enabled: boolean) {
  const { user } = useAuth();
  const { baseCurrency } = useCurrency();
  const snapshot = useRef<Snapshot | null>(null);
  const active = enabled && usesCollectionVoucher(user?.clientTenantId);

  /** Se llama al registrar el abono, mientras todavía se conoce el saldo anterior. */
  const capture = useCallback((input: Omit<Snapshot, 'data'>) => {
    if (!active) return;
    // Si los datos complementarios fallan, el voucher sale igual con lo que ya se sabe del abono.
    const data = forceSalesPortfoliosService.collectionVoucher(input.customerId, input.loanId).catch(() => null);
    snapshot.current = { ...input, data };
  }, [active]);

  const lines = async () => {
    const current = snapshot.current;
    if (!current) throw new Error('No hay un abono para imprimir.');
    const data = await current.data;
    const money = (value: number) => formatCurrencyAmount(value, current.currency || baseCurrency);
    const paid = Number(current.payment.amount || 0);
    const totalDue = money(current.totalDue ?? data?.totalDue ?? current.previousBalance);
    return buildCollectionVoucherLines({
      companyName: user?.sessionBranding?.name || user?.tenantName || 'Empresa',
      companyPhone: data?.companyPhone,
      number: current.payment.number,
      customerName: current.customerName,
      paidAt: new Date(current.payment.createdAt || current.payment.date || Date.now()),
      disbursedAt: data?.disbursedAt,
      dueDate: data?.dueDate,
      // Los saldos importados no guardan el desembolso: se muestra el total a pagar. Un préstamo conserva su monto real.
      disbursedAmount: data?.disbursedAmount ? money(data.disbursedAmount) : totalDue,
      totalDue,
      previousBalance: money(current.previousBalance),
      payment: money(paid),
      currentBalance: money(Math.max(0, Math.round((current.previousBalance - paid) * 100) / 100)),
      overdue: current.hideOverdue || data?.overdue === null || data?.overdue === undefined ? null : money(data.overdue),
      collectorName: data?.collectorName || user?.name,
      routeName: data?.portfolioName,
    });
  };

  return {
    active,
    capture,
    lines,
    print: active ? {
      onPrint: async (copies: number) => printCollectionVoucherPdf({
        lines: await lines(),
        logo: user?.sessionBranding?.logo || user?.clientTenant?.logo || undefined,
        number: snapshot.current?.payment.number,
        copies,
      }),
      onPrintThermal: async (copies: number) => printThermalVoucher(await lines(), copies),
    } : null,
  };
}
