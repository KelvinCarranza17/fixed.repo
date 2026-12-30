import { previewExcelFile, previewPdfFile } from './filePreview';
import { resolvePdfLogo } from './export-utils';
import { shortDate } from './customerStatementReport';
import { formatCurrencyAmount } from './currency';
import type { GeneralReport } from './portfolioGeneralReportData';

export type GeneralReportOptions = {
  tenantName: string;
  tenantLogo?: string | null;
  userName?: string;
  dateFrom: string;
  dateTo: string;
  baseCurrency: string;
  /** El arqueo sí registra desembolsos y egresos: no lleva la aclaración. */
  withoutExpensesNote?: boolean;
  title?: string;
};

const SUBTITLE = 'Resumen consolidado de ingresos, egresos y diferencias por gestor';
const EXPENSES_NOTE = 'Desembolsos y otros egresos todavía no se registran en Carteras.';

const period = ({ dateFrom, dateTo }: GeneralReportOptions) => dateFrom === dateTo
  ? `Cobros del ${shortDate(dateFrom)}`
  : `Cobros del ${shortDate(dateFrom)} al ${shortDate(dateTo)}`;

const generatedAt = () => new Date().toLocaleString('es-NI', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

/** Bloques del informe en el orden en que se leen; `dollar` marca el único monto en dólares. */
const sections = (report: GeneralReport): Array<{ title: string; rows: Array<{ label: string; value: number; dollar?: boolean; bold?: boolean }> }> => [
  { title: 'TOTAL RECIBOS', rows: [{ label: 'RECIBOS', value: report.receipts, bold: true }] },
  { title: 'TOTAL INGRESOS', rows: [
    { label: 'EFECTIVO CÓRDOBAS', value: report.cashLocal },
    { label: 'EFECTIVO DÓLARES', value: report.cashDollar, dollar: true },
    { label: 'DEPÓSITOS', value: report.deposits },
  ] },
  { title: 'TOTAL EGRESOS', rows: [
    { label: 'DESEMBOLSOS', value: report.disbursements },
    { label: 'OTROS EGRESOS', value: report.otherExpenses },
  ] },
  { title: 'TOTAL INGRESOS + EGRESOS', rows: [{ label: 'TOTAL', value: report.total, bold: true }] },
  { title: 'TOTAL DIFERENCIA', rows: [{ label: 'DIFERENCIA', value: report.difference }] },
];

const fileName = (options: GeneralReportOptions, extension: string) => `informe_general_${options.dateFrom}${options.dateTo === options.dateFrom ? '' : `_${options.dateTo}`}.${extension}`;

export async function exportPortfolioGeneralPdf(report: GeneralReport, options: GeneralReportOptions) {
  const [{ jsPDF }, autoTableModule] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const autoTable = autoTableModule.default;
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 14;
  const blue: [number, number, number] = [31, 78, 121];
  const gray: [number, number, number] = [100, 116, 139];
  const money = (value: number, dollar = false) => formatCurrencyAmount(value, dollar ? 'USD' : options.baseCurrency);
  const logo = await resolvePdfLogo(options.tenantLogo).catch(() => '');
  const generated = generatedAt();

  let left = M;
  if (logo) {
    try {
      const size = doc.getImageProperties(logo);
      const scale = Math.min(26 / size.width, 13 / size.height);
      doc.addImage(logo, size.fileType, M, 8, size.width * scale, size.height * scale);
      left = M + size.width * scale + 4;
    } catch { /* logo ilegible: queda solo el nombre de la empresa */ }
  }
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...blue); doc.text(options.tenantName.toUpperCase(), left, 14);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...gray); doc.text(`Generado: ${generated}`, W - M, 12, { align: 'right' });
  doc.setDrawColor(...blue); doc.setLineWidth(0.5); doc.line(M, 24, W - M, 24);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(30, 41, 59); doc.text(options.title || 'INFORME GENERAL', W / 2, 32, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...gray);
  doc.text(SUBTITLE, W / 2, 37, { align: 'center' });
  doc.text(period(options), W / 2, 42, { align: 'center' });

  let y = 52;
  sections(report).forEach((section) => {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...blue); doc.text(section.title, M, y);
    y += 2; doc.setDrawColor(226, 232, 240); doc.setLineWidth(0.3); doc.line(M, y, W - M, y); y += 5;
    section.rows.forEach((row) => {
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...gray); doc.text(row.label, M, y);
      doc.setFont('helvetica', row.bold ? 'bold' : 'normal'); doc.setTextColor(...(row.bold ? blue : [30, 41, 59] as [number, number, number])); doc.text(money(row.value, row.dollar), W - M, y, { align: 'right' });
      y += 5.5;
    });
    y += 3.5;
  });

  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...blue); doc.text('INFORME GENERAL POR GESTOR', M, y);
  autoTable(doc, {
    startY: y + 3,
    margin: { left: M, right: M, bottom: 20 },
    head: [['NOMBRE DEL GESTOR DE CRÉDITO', 'TOTAL RECUPERADO', 'DIFERENCIA']],
    body: report.managers.map((row) => [row.manager, money(row.recovered), money(row.difference)]),
    foot: [['TOTAL', money(report.receipts), money(report.difference)]],
    showFoot: 'lastPage',
    theme: 'striped',
    styles: { fontSize: 9, cellPadding: 2.2, textColor: [30, 41, 59] },
    headStyles: { fillColor: blue, textColor: [255, 255, 255], fontStyle: 'bold' },
    footStyles: { fillColor: [226, 232, 240], textColor: blue, fontStyle: 'bold' },
    columnStyles: { 1: { halign: 'right', cellWidth: 45 }, 2: { halign: 'right', cellWidth: 35 } },
    didParseCell: (data) => { if (data.section !== 'body' && data.column.index > 0) data.cell.styles.halign = 'right'; },
  });
  doc.setFont('helvetica', 'italic'); doc.setFontSize(7.5); doc.setTextColor(...gray);
  if (!options.withoutExpensesNote) doc.text(EXPENSES_NOTE, M, (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5);

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(...gray);
    doc.text(options.userName ? `${options.userName} · ${generated}` : generated, M, H - 8);
    doc.text('Documento generado automáticamente', W / 2, H - 8, { align: 'center' });
    doc.text(`Página ${page} de ${pages}`, W - M, H - 8, { align: 'right' });
  }
  previewPdfFile(doc.output('blob'), fileName(options, 'pdf'));
}

export async function exportPortfolioGeneralExcel(report: GeneralReport, options: GeneralReportOptions) {
  const ExcelJS = (await import('exceljs')).default;
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Informe general');
  sheet.columns = [{ width: 42 }, { width: 22 }, { width: 18 }];
  const BLUE = 'FF1F4E79';
  const format = (dollar = false) => `"${dollar || options.baseCurrency === 'USD' ? '$' : 'C$'}"#,##0.00`;
  const add = (values: unknown[], font: Record<string, unknown> = {}) => {
    const line = sheet.addRow(values);
    line.font = { name: 'Arial', size: 10, ...font };
    return line;
  };
  const centered = (value: string, font: Record<string, unknown>) => {
    const line = add([value], font);
    sheet.mergeCells(`A${line.number}:C${line.number}`);
    line.alignment = { horizontal: 'center' };
  };

  centered(options.tenantName.toUpperCase(), { size: 14, bold: true, color: { argb: BLUE } });
  centered(options.title || 'INFORME GENERAL', { size: 12, bold: true });
  centered(SUBTITLE, { color: { argb: 'FF64748B' } });
  centered(`${period(options)} · Generado: ${generatedAt()}`, { color: { argb: 'FF64748B' } });

  sections(report).forEach((section) => {
    sheet.addRow([]);
    add([section.title], { bold: true, color: { argb: BLUE } }).getCell(1).border = { bottom: { style: 'thin', color: { argb: BLUE } } };
    section.rows.forEach((row) => {
      const cell = add([row.label, '', row.value], { bold: Boolean(row.bold) }).getCell(3);
      cell.numFmt = format(row.dollar);
    });
  });

  sheet.addRow([]);
  add(['INFORME GENERAL POR GESTOR'], { bold: true, color: { argb: BLUE } });
  const head = add(['NOMBRE DEL GESTOR DE CRÉDITO', 'TOTAL RECUPERADO', 'DIFERENCIA'], { bold: true, color: { argb: 'FFFFFFFF' } });
  head.eachCell((cell) => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: BLUE } }; });
  const first = head.number + 1;
  report.managers.forEach((row) => {
    const line = add([row.manager, row.recovered, row.difference]);
    line.getCell(2).numFmt = format();
    line.getCell(3).numFmt = format();
  });
  const last = head.number + report.managers.length;
  const total = add(['TOTAL',
    report.managers.length ? { formula: `SUM(B${first}:B${last})`, result: report.receipts } : 0,
    report.managers.length ? { formula: `SUM(C${first}:C${last})`, result: report.difference } : 0,
  ], { bold: true });
  total.getCell(2).numFmt = format();
  total.getCell(3).numFmt = format();
  sheet.addRow([]);
  if (!options.withoutExpensesNote) add([EXPENSES_NOTE], { italic: true, size: 8, color: { argb: 'FF64748B' } });
  sheet.pageSetup = { orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  await previewExcelFile(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName(options, 'xlsx'));
}
