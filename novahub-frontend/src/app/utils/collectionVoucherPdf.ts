import { jsPDF } from 'jspdf';
import { VOUCHER_WIDTH, type VoucherLine } from './collectionVoucher';
import { appendPdfPageCopies } from './pdfPageCopies';
import { fitPdfImage, savePdfBlob, toGrayscaleImageSource } from './pdfGenerator';

const PAGE_WIDTH = 58;
const MARGIN = 3;
const LINE_HEIGHT = 3.6;

export async function printCollectionVoucherPdf({ lines, logo, number, copies = 1 }: {
  lines: VoucherLine[];
  logo?: string;
  number?: string | null;
  copies?: number;
}) {
  const image = await toGrayscaleImageSource(logo);
  const contentWidth = PAGE_WIDTH - MARGIN * 2;
  const logoSize = image ? fitPdfImage(new jsPDF({ unit: 'mm' }), image, 30, 16) : { width: 0, height: 0 };
  const height = Math.max(PAGE_WIDTH + 1, MARGIN * 2 + logoSize.height + 4 + lines.length * LINE_HEIGHT);
  const doc = new jsPDF({ unit: 'mm', format: [PAGE_WIDTH, height], orientation: 'portrait' });
  let y = MARGIN;
  if (image) {
    try {
      doc.addImage(image, 'PNG', (PAGE_WIDTH - logoSize.width) / 2, y, logoSize.width, logoSize.height, undefined, 'FAST');
      y += logoSize.height + 4;
    } catch {
      // El voucher continúa aunque el logo configurado no sea compatible.
    }
  }
  // Courier mide 0.6 em por carácter: así las 32 columnas ocupan exactamente el ancho útil.
  doc.setFontSize((contentWidth / VOUCHER_WIDTH / 0.6) * (72 / 25.4));
  // Las térmicas pierden los trazos finos (se ven grises): todo va en negrita y con contorno negro.
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
  doc.setFont('courier', 'bold');
  for (const line of lines) {
    y += LINE_HEIGHT;
    if (!line.text) continue;
    const width = doc.getTextWidth(line.text);
    const x = line.center ? (PAGE_WIDTH - width) / 2 : MARGIN;
    doc.setLineWidth(0.06);
    doc.text(line.text, x, y, { renderingMode: 'fillThenStroke' });
    doc.setLineWidth(0.2);
    if (line.underline) doc.line(x, y + 0.6, x + width, y + 0.6);
  }
  appendPdfPageCopies(doc, copies);
  savePdfBlob(doc.output('blob'), `Recibo_${String(number || 'abono').replace(/[^\w-]/g, '_')}.pdf`);
}
