import { jsPDF } from 'jspdf';
import { formatCurrencyAmount } from './currency';
import { resolvePdfLogo } from './export-utils';
import { closePdfBrowserPreview, ensurePdfBrowserPreview, showPdfInBrowserPreview } from './pdfBrowserPreview';

/** Baucher de abono de las carteras de Fuerza Comercial. El mismo texto sirve para el PDF y la impresora Bluetooth. */
export interface PortfolioReceiptData {
  /** Número del crédito o préstamo; en el saldo general, el del recibo. */
  reference?: string | null;
  isCredit: boolean;
  customerName: string;
  customerTaxId?: string | null;
  paidAt: string;
  currency: string;
  disbursedAt?: string | null;
  dueDate?: string | null;
  principal?: number | null;
  total?: number | null;
  previousBalance: number;
  payment: number;
}

export interface PortfolioReceiptContext {
  companyName: string;
  companyPhone?: string | null;
  companyLogo?: string | null;
  collectorName?: string | null;
  collectorPhone?: string | null;
}

export type ReceiptLine = { text: string; center?: boolean; bold?: boolean; title?: boolean };

/** Ancho de una impresora térmica en caracteres. */
const COLUMNS = 32;

const civilDate = (value: string) => value.slice(0, 10).split('-').reverse().join('/');

const stamp = (value: string) => {
  const date = new Date(value);
  const day = [date.getDate(), date.getMonth() + 1].map((part) => String(part).padStart(2, '0')).join('-');
  const time = date.toLocaleTimeString('es-NI', { hour: 'numeric', minute: '2-digit', hour12: true }).replace(/\s/g, ' ');
  return `${day}-${date.getFullYear()} A LAS ${time}`;
};

const wrap = (value: string) => value.trim().split(/\s+/).reduce<string[]>((lines, word) => {
  const last = lines[lines.length - 1];
  if (last !== undefined && `${last} ${word}`.length <= COLUMNS) lines[lines.length - 1] = `${last} ${word}`;
  else lines.push(word.slice(0, COLUMNS));
  return lines;
}, []);

/** Etiqueta a la izquierda y valor a la derecha; si no caben juntos, el valor baja de línea. */
const pair = (label: string, value: string): ReceiptLine[] => (label.length + value.length < COLUMNS
  ? [{ text: label + value.padStart(COLUMNS - label.length) }]
  : [{ text: label }, { text: value.padStart(COLUMNS) }]);

export function buildPortfolioReceiptLines(data: PortfolioReceiptData, context: PortfolioReceiptContext): ReceiptLine[] {
  const money = (amount: number) => formatCurrencyAmount(amount, data.currency);
  const centered = (value: string, extra: Partial<ReceiptLine> = {}) => wrap(value).map((text) => ({ text, center: true, ...extra }));
  const rule = (char: string): ReceiptLine => ({ text: char.repeat(COLUMNS) });
  // El diseño siempre lleva las mismas líneas; la que no tiene dato sale en blanco.
  const detail = [
    ...pair('FECHA DESEMBOLSO:', data.disbursedAt ? civilDate(data.disbursedAt) : ''),
    ...pair('FECHA VENCIMIENTO:', data.dueDate ? civilDate(data.dueDate) : ''),
    ...pair('MONTO DESEMBOLSADO:', data.principal ? money(data.principal) : ''),
    ...pair('TOTAL A PAGAR:', data.total ? money(data.total) : ''),
  ];
  return [
    ...centered(context.companyName.toUpperCase(), { bold: true }),
    ...centered(`CEL: ${context.companyPhone || ''}`),
    { text: '' },
    ...(data.reference ? [{ text: `${data.isCredit ? 'CRED.' : 'RECIBO'} No. ${data.reference}`, center: true, title: true }, { text: '' }] : []),
    ...centered(data.customerName.toUpperCase()),
    ...(data.customerTaxId ? centered(data.customerTaxId) : []),
    ...centered(stamp(data.paidAt)),
    { text: '' },
    rule('='),
    { text: 'DETALLE DEL CREDITO', center: true },
    rule('-'),
    ...detail,
    rule('-'),
    ...pair('SALDO ANTERIOR:', money(data.previousBalance)),
    ...pair('ABONO:', money(data.payment)),
    rule('-'),
    ...pair('SALDO ACTUAL:', money(Math.max(0, Math.round((data.previousBalance - data.payment) * 100) / 100))),
    ...pair('MORA CORRIENTE:', ''),
    rule('='),
    { text: '' },
    { text: '' },
    rule('-'),
    { text: 'GESTOR DE COBRO' },
    { text: 'RUTA:' },
    ...(context.collectorName ? wrap(context.collectorName.toUpperCase()).map((text) => ({ text })) : []),
    ...(context.collectorPhone ? [{ text: context.collectorPhone }] : []),
    { text: '' },
    { text: 'EXIJA SU RECIBO!', center: true, bold: true },
  ];
}

export async function generatePortfolioReceiptPdf(data: PortfolioReceiptData, context: PortfolioReceiptContext, copies = 1): Promise<Blob> {
  const lines = buildPortfolioReceiptLines(data, context);
  const logo = context.companyLogo ? await resolvePdfLogo(context.companyLogo).catch(() => '') : '';
  const width = 76;
  const margin = 4;
  const lineHeight = 4.1;
  const logoBox = logo ? 18 : 0;
  const height = Math.max(width + 1, margin * 2 + logoBox + lines.length * lineHeight + 6);
  const doc = new jsPDF({ unit: 'mm', format: [width, height] });
  // Courier mide 0.6 em por carácter: este tamaño hace que las 32 columnas llenen el papel.
  const fontSize = ((width - margin * 2) / COLUMNS) / (0.6 * 0.352778);

  for (let copy = 0; copy < Math.max(1, Math.min(99, Math.floor(copies) || 1)); copy += 1) {
    if (copy) doc.addPage([width, height]);
    let y = margin;
    if (logo) {
      const image = doc.getImageProperties(logo);
      const scale = Math.min(40 / image.width, 15 / image.height);
      doc.addImage(logo, image.fileType, (width - image.width * scale) / 2, y, image.width * scale, image.height * scale);
      y += logoBox;
    }
    for (const line of lines) {
      y += lineHeight;
      if (!line.text) continue;
      doc.setFont('courier', line.bold || line.title ? 'bold' : 'normal');
      doc.setFontSize(line.title ? fontSize * 1.3 : fontSize);
      const x = line.center ? width / 2 : margin;
      doc.text(line.text, x, y, { align: line.center ? 'center' : 'left' });
      if (line.title) {
        const half = Math.min(doc.getTextWidth(line.text), width - margin * 2) / 2;
        doc.setLineWidth(0.35);
        doc.line(width / 2 - half, y + 1, width / 2 + half, y + 1);
      }
    }
  }
  return doc.output('blob');
}

/** Abre el baucher en la vista previa del navegador con el diálogo de impresión. */
export async function printPortfolioReceipt(data: PortfolioReceiptData, context: PortfolioReceiptContext, copies = 1) {
  const session = ensurePdfBrowserPreview('Baucher de abono');
  if (!session) throw new Error('No se pudo abrir la previsualización. Habilita las ventanas emergentes para NovaHub.');
  try {
    const blob = await generatePortfolioReceiptPdf(data, context, copies);
    showPdfInBrowserPreview(blob, `baucher-${data.reference || 'abono'}.pdf`, session);
    window.setTimeout(() => { try { session.window.focus(); session.window.print(); } catch { /* se puede imprimir desde el visor */ } }, 900);
  } catch (error) {
    closePdfBrowserPreview(session);
    throw error;
  }
}
