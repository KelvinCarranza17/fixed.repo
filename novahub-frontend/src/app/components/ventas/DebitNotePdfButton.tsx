import { toast } from '@/app/services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import type { CustomerDebitNote } from '../../services/customer-debit-notes.service';
import { formatCurrencyAmount } from '../../utils/currency';
import type { PdfDownloadFormat } from '../../utils/pdfDownloadFormats';
import { previewSalesTransactionPDF } from '../../utils/pdfGenerator';
import { PdfDownloadButton } from '../ui/PdfDownloadButton';

/** Dos por fila cuando caben; el formato oficial, con su botón de ajuste, ocupa la fila completa. */
export const DEBIT_NOTE_ACTIONS_CLASS = 'grid w-full min-w-0 grid-cols-1 gap-2 sm:grid-cols-2 [&>button]:h-auto [&>button]:min-h-9 [&>button]:w-full [&>button]:whitespace-normal [&>span]:order-last [&>span]:col-span-full [&>span]:flex [&>span]:min-w-0 [&>span>button:first-child]:h-auto [&>span>button:first-child]:min-h-9 [&>span>button:first-child]:min-w-0 [&>span>button:first-child]:flex-1 [&>span>button:first-child]:whitespace-normal';

/** Nota de débito en carta (u otro tamaño) con el mismo diseño de la nota de crédito. */
export function DebitNotePdfButton({ note, invoice, customer }: {
  note: CustomerDebitNote;
  invoice: { number?: string | null; currency?: string | null; exchangeRate?: number | string | null };
  customer: object;
}) {
  const { user, canPerform } = useAuth();
  const { themeConfig } = useTheme();
  if (!canPerform('SALES_CREDIT_NOTES', 'export')) return null;

  const print = async (format: PdfDownloadFormat) => {
    const currency = note.currency || invoice.currency || 'NIO';
    const amount = Number(note.amount || 0);
    const invoiceText = invoice.number ? `Factura: ${invoice.number}` : '';
    try {
      await previewSalesTransactionPDF({
        document: {
          number: note.number,
          date: note.date,
          status: note.collectedAt ? 'PAID' : 'PENDING',
          currency,
          exchangeRate: invoice.exchangeRate,
          customer,
          invoice: { number: invoice.number },
          items: [{ description: [note.concept, invoiceText].filter(Boolean).join(' · '), quantity: 1, unitPrice: amount, total: amount }],
          subtotal: amount,
          total: amount,
        },
        tenantName: user?.sessionBranding?.name || user?.tenantName || 'Mi Empresa',
        formatAmount: (value, code) => formatCurrencyAmount(value, code || currency),
        tenantLogo: themeConfig?.logo,
        documentType: 'debit-note',
        format,
      });
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo abrir la nota de débito');
    }
  };

  return <PdfDownloadButton onDownload={print} includePageSizes includeRoll action="print" label="Imprimir nota de débito" ariaLabel={`Imprimir nota de débito ${note.number}`} />;
}
