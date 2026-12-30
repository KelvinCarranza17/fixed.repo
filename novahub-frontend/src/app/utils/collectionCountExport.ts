import { previewExcelFile, previewPdfFile } from './filePreview';
import { resolvePdfLogo } from './export-utils';
import { shortDate } from './customerStatementReport';
import { addCollectionTotals, collectionCountTotals, type CollectionCount } from './collectionCount';
import { exportPortfolioGeneralExcel, exportPortfolioGeneralPdf, type GeneralReportOptions } from './portfolioGeneralReportExport';

export type CollectionReportOptions = {
  tenantName: string;
  tenantLogo?: string | null;
  userName?: string;
  /** Quien recibe el dinero y firma junto al gestor. */
  responsible?: string;
  baseCurrency: string;
};

const SUBTITLE = 'Resumen de efectivo, ingresos y diferencia por gestor';
const BLUE: [number, number, number] = [31, 78, 121];
const GRAY: [number, number, number] = [100, 116, 139];
const number = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const generatedAt = () => new Date().toLocaleString('es-NI', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
const longDate = (date: string) => new Date(`${date}T12:00:00`).toLocaleDateString('es-NI', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

/** Denominaciones contadas, de mayor a menor: [denominación, cantidad, total]. */
const denominationRows = (quantities: Record<string, number>) => Object.entries(quantities)
  .filter(([, quantity]) => quantity > 0)
  .map(([value, quantity]) => [Number(value), quantity, Number(value) * quantity])
  .sort((a, b) => b[0] - a[0]);

/** Resumen como en el formato del cliente: lo entregado contra lo cobrado. */
function summaryRows(count: CollectionCount) {
  const totals = collectionCountTotals(count);
  const rows: Array<[string, number]> = [
    ['CÓRDOBAS', totals.cashLocal],
    ['DÓLARES (en C$)', Math.round(totals.cashDollar * count.exchangeRate * 100) / 100],
    ['DEPÓSITOS', totals.deposits],
    ['DESEMBOLSOS', totals.disbursements],
    ...(totals.otherExpenses ? [['OTROS EGRESOS', totals.otherExpenses] as [string, number]] : []),
  ];
  const income = Math.round((totals.receipts + totals.difference) * 100) / 100;
  return { totals, rows, income };
}

const fileName = (count: CollectionCount, extension: string) => `arqueo_${count.manager.replace(/[^\p{L}\p{N}]+/gu, '_')}_${count.date}.${extension}`;

export async function exportCollectionCountPdf(count: CollectionCount, options: CollectionReportOptions) {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const autoTable = autoTableModule.default;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 14;
  const generated = generatedAt();
  const logo = await resolvePdfLogo(options.tenantLogo).catch(() => '');
  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  let left = M;
  if (logo) {
    try {
      const size = doc.getImageProperties(logo);
      const scale = Math.min(26 / size.width, 13 / size.height);
      doc.addImage(logo, size.fileType, M, 9, size.width * scale, size.height * scale);
      left = M + size.width * scale + 4;
    } catch { /* logo ilegible: queda solo el nombre de la empresa */ }
  }
  doc.setFont('helvetica', 'bold'); doc.setTextColor(...BLUE);
  doc.setFontSize(15); doc.text('ARQUEO INDIVIDUAL', W - M, 13, { align: 'right' });
  doc.setFontSize(11); doc.text(options.tenantName.toUpperCase(), left, 23);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...GRAY);
  doc.text(`Generado: ${generated}`, W - M, 20, { align: 'right' });
  doc.text(`Arqueo ${count.code} · ${count.manager} · ${shortDate(count.date)}${count.status === 'PENDING' ? ' · PENDIENTE' : ''}`, W - M, 25, { align: 'right' });
  doc.setDrawColor(...BLUE); doc.setLineWidth(0.5); doc.line(M, 29, W - M, 29);
  doc.setFontSize(9); doc.text(SUBTITLE, W / 2, 36, { align: 'center' });

  let y = 45;
  const section = (title: string) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...BLUE); doc.text(title, M, y);
  };
  const denominations = (title: string, quantities: Record<string, number>, total: number) => {
    section(title);
    autoTable(doc, {
      startY: y + 2.5, margin: { left: M, right: M, bottom: 45 }, theme: 'striped',
      head: [['DENOMINACIÓN', 'CANTIDAD', 'TOTAL']],
      body: denominationRows(quantities).map(([value, quantity, amount]) => [number(value), String(quantity), number(amount)]),
      foot: [['TOTAL', '', number(total)]], showFoot: 'lastPage',
      styles: { fontSize: 9, cellPadding: 1.8, textColor: [30, 41, 59], halign: 'right' },
      headStyles: { fillColor: BLUE, textColor: [255, 255, 255], fontStyle: 'bold' },
      footStyles: { fillColor: [226, 232, 240], textColor: BLUE, fontStyle: 'bold' },
    });
    y = lastY() + 9;
  };

  const { totals, rows, income } = summaryRows(count);
  denominations('CÓRDOBAS', count.cashLocal, totals.cashLocal);
  if (totals.cashDollar) denominations(`DÓLARES (tipo de cambio ${number(count.exchangeRate)})`, count.cashDollar, totals.cashDollar);

  section('RESUMEN GENERAL');
  const body = [...rows.map(([label, value]) => [label, number(value)]), ['TOTAL INGRESOS', number(income)], ['TOTAL RECIBOS', number(totals.receipts)], ['DIFERENCIA', number(totals.difference)]];
  autoTable(doc, {
    startY: y + 2.5, margin: { left: W / 2 - 25, right: M, bottom: 45 }, theme: 'striped',
    head: [['CONCEPTO', 'MONTO']], body,
    styles: { fontSize: 9, cellPadding: 1.8, textColor: [30, 41, 59], halign: 'right' },
    headStyles: { fillColor: BLUE, textColor: [255, 255, 255], fontStyle: 'bold' },
    didParseCell: (data) => {
      if (data.section !== 'body' || data.row.index < body.length - 3) return;
      data.cell.styles.fontStyle = 'bold';
      if (data.row.index === body.length - 1 && totals.difference !== 0) data.cell.styles.textColor = [185, 28, 28];
    },
  });

  // Las firmas van siempre al pie; si la tabla llegó muy abajo, en una hoja nueva.
  if (lastY() > H - 45) doc.addPage();
  const signature = (x: number, top: string, bottom: string) => {
    doc.setDrawColor(148, 163, 184); doc.setLineWidth(0.3); doc.line(x - 35, H - 30, x + 35, H - 30);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(30, 41, 59);
    doc.text(top, x, H - 26, { align: 'center' }); doc.text(bottom, x, H - 22, { align: 'center' });
  };
  signature(W * 0.27, (options.responsible || '').toUpperCase(), 'RESPONSABLE DE OPERACIONES');
  signature(W * 0.73, 'ENTREGUÉ CONFORME', count.manager.toUpperCase());

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...GRAY);
    doc.text(longDate(count.date), M, H - 8);
    doc.text('Documento generado automáticamente', W / 2, H - 8, { align: 'center' });
    doc.text(`Página ${page} de ${pages}`, W - M, H - 8, { align: 'right' });
  }
  previewPdfFile(doc.output('blob'), fileName(count, 'pdf'));
}

export async function exportCollectionCountExcel(count: CollectionCount, options: CollectionReportOptions) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Arqueo individual');
  sheet.columns = [{ width: 30 }, { width: 18 }, { width: 20 }];
  const blue = 'FF1F4E79';
  const format = '#,##0.00';
  const add = (values: unknown[], font: Record<string, unknown> = {}) => {
    const line = sheet.addRow(values);
    line.font = { name: 'Arial', size: 10, ...font };
    return line;
  };
  const header = (values: string[]) => add(values, { bold: true, color: { argb: 'FFFFFFFF' } })
    .eachCell((cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: blue } }; });

  add([options.tenantName.toUpperCase()], { size: 14, bold: true, color: { argb: blue } });
  add(['ARQUEO INDIVIDUAL'], { size: 12, bold: true });
  add([`Arqueo ${count.code} · ${count.manager} · ${shortDate(count.date)}${count.status === 'PENDING' ? ' · PENDIENTE' : ''}`]);
  add([`Generado: ${generatedAt()}`], { color: { argb: 'FF64748B' } });

  const { totals, rows, income } = summaryRows(count);
  const denominations = (title: string, quantities: Record<string, number>, total: number) => {
    sheet.addRow([]);
    add([title], { bold: true, color: { argb: blue } });
    header(['DENOMINACIÓN', 'CANTIDAD', 'TOTAL']);
    const list = denominationRows(quantities);
    const first = sheet.rowCount + 1;
    list.forEach(([value, quantity, amount]) => {
      const line = add([value, quantity, 0]);
      line.getCell(1).numFmt = format;
      line.getCell(3).value = { formula: `A${line.number}*B${line.number}`, result: amount };
      line.getCell(3).numFmt = format;
    });
    add(['TOTAL', '', list.length ? { formula: `SUM(C${first}:C${sheet.rowCount})`, result: total } : 0], { bold: true }).getCell(3).numFmt = format;
  };
  denominations('CÓRDOBAS', count.cashLocal, totals.cashLocal);
  if (totals.cashDollar) denominations(`DÓLARES (tipo de cambio ${number(count.exchangeRate)})`, count.cashDollar, totals.cashDollar);

  sheet.addRow([]);
  add(['RESUMEN GENERAL'], { bold: true, color: { argb: blue } });
  header(['CONCEPTO', '', 'MONTO']);
  [...rows, ['TOTAL INGRESOS', income], ['TOTAL RECIBOS', totals.receipts], ['DIFERENCIA', totals.difference]].forEach(([label, value]) => {
    add([label, '', value], { bold: label === 'DIFERENCIA' || String(label).startsWith('TOTAL') }).getCell(3).numFmt = format;
  });

  sheet.addRow([]); sheet.addRow([]); sheet.addRow([]);
  add(['______________________', '', '______________________']);
  add([(options.responsible || '').toUpperCase(), '', 'ENTREGUÉ CONFORME']);
  add(['RESPONSABLE DE OPERACIONES', '', count.manager.toUpperCase()]);
  sheet.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  await previewExcelFile(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName(count, 'xlsx'));
}

/** Arqueo general: todo lo registrado en la fecha, un renglón por gestor. */
export async function exportCollectionDay(counts: CollectionCount[], date: string, format: 'pdf' | 'excel', options: CollectionReportOptions) {
  const items = counts.filter((count) => count.date === date).sort((a, b) => a.manager.localeCompare(b.manager, 'es', { numeric: true }));
  const totals = addCollectionTotals(items.map(collectionCountTotals));
  const report = {
    ...totals,
    total: totals.cash,
    managers: items.map((item) => { const own = collectionCountTotals(item); return { manager: item.manager, recovered: own.receipts, difference: own.difference }; }),
  };
  const settings: GeneralReportOptions = { ...options, dateFrom: date, dateTo: date, title: 'ARQUEO GENERAL', withoutExpensesNote: true };
  if (format === 'pdf') await exportPortfolioGeneralPdf(report, settings);
  else await exportPortfolioGeneralExcel(report, settings);
}
