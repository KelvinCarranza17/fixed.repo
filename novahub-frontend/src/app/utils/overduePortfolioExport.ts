import ExcelJS from 'exceljs';
import { loadCustomers, type AllStatementsInput } from './allStatementsReport';
import { currencyName, shortDate } from './customerStatementReport';
import { resolvePdfLogo } from './export-utils';
import { previewExcelFile } from './filePreview';
import { overdueByCurrency, reportColors } from './overdueReport';

/** «Cartera vencida» de todos los clientes: Cliente · Doc · Vence · Días mora · Saldo, igual en PDF y en Excel. */
const HEAD = ['Cliente', 'Doc', 'Vence', 'Días mora', 'Saldo'];
const NOTE = 'Los documentos que vencen hoy (0 días de mora) se muestran, pero no suman en los totales.';

const today = () => new Date().toLocaleDateString('en-CA');
const title = () => `CARTERA VENCIDA AL ${shortDate(today())}`;
const stamp = (userName?: string) => `${userName ? `${userName} · ` : ''}${new Date().toLocaleString('es-NI')}`;
const amount = (value: number) => value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

async function load(input: AllStatementsInput) {
  return overdueByCurrency(await loadCustomers({ ...input, overdueOnly: true }));
}

export async function downloadOverduePdf(input: AllStatementsInput) {
  const groups = await load(input);
  if (!groups.length) return false;
  input.onProgress?.('Armando el PDF…');
  const [{ jsPDF }, autoTableModule, { previewPdfFile }, { buildDatedDownloadFileName }] = await Promise.all([
    import('jspdf'), import('jspdf-autotable'), import('./filePreview'), import('./exportFileNames'),
  ]);
  const autoTable: any = (autoTableModule as any).default || autoTableModule;
  const W = 216; const H = 279; const M = 11; const TOP = 32;
  const colors = reportColors(input.primaryColor);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: [W, H] });
  const logo = await resolvePdfLogo(input.tenantLogo).catch(() => '');

  // Datos de la empresa a la izquierda y logo a la derecha, sin deformarlo.
  const header = () => {
    doc.setDrawColor(...colors.fill); doc.setLineWidth(0.6); doc.line(M, 7, W - M, 7);
    doc.setTextColor(30, 41, 59); doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(input.tenantName, M, 15);
    doc.setFontSize(10.5); doc.text(title(), M, 21);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139); doc.text(NOTE, M, 26);
    if (logo) {
      try {
        const size = doc.getImageProperties(logo);
        const scale = Math.min(40 / size.width, 18 / size.height);
        doc.addImage(logo, size.fileType, W - M - size.width * scale, 9, size.width * scale, size.height * scale);
      } catch { /* logo ilegible: queda solo el nombre de la empresa */ }
    }
  };

  let y = TOP;
  groups.forEach((group) => {
    const symbol = currencyName(group.currency);
    if (y + 30 > H - 16) { doc.addPage([W, H], 'portrait'); y = TOP; }
    header();
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.setTextColor(30, 41, 59);
    doc.text(`${symbol} · ${plural(group.clients.length, 'cliente')} · ${plural(group.documents, 'documento')}${group.dueToday ? ` · ${group.dueToday} vence${group.dueToday === 1 ? '' : 'n'} hoy` : ''}`, M, y + 1);
    // Una sola tabla, sin cortes por cliente; el total va al final.
    const body = group.clients.flatMap(({ client, rows }) => rows.map((row) => ({ client, row }))).map(({ client, row }, index) => {
      const styles = { fillColor: index % 2 ? [255, 255, 255] : [243, 244, 246], ...(row.late > 0 ? {} : { textColor: [146, 100, 14], fontStyle: 'italic' }) };
      return [client, row.number, shortDate(row.due), row.late, amount(row.balance)].map((content) => ({ content, styles }));
    });
    autoTable(doc, {
      startY: y + 3, margin: { left: M, right: M, top: TOP, bottom: 16 },
      head: [HEAD.map((label) => (label === 'Saldo' ? `Saldo (${symbol})` : label))],
      body,
      foot: [[{ content: `Total cartera vencida (${symbol})`, colSpan: 4, styles: { halign: 'right' } }, amount(group.balance)]],
      showFoot: 'lastPage',
      theme: 'plain',
      styles: { fontSize: 8, cellPadding: { top: 1.2, bottom: 1.2, left: 1.5, right: 1.5 }, textColor: [30, 41, 59], overflow: 'linebreak' },
      headStyles: { fillColor: colors.fill, textColor: colors.text, fontStyle: 'bold', halign: 'center' },
      footStyles: { fillColor: colors.fill, textColor: colors.text, fontStyle: 'bold', fontSize: 9 },
      columnStyles: { 1: { cellWidth: 25 }, 2: { cellWidth: 20, halign: 'center' }, 3: { cellWidth: 18, halign: 'center' }, 4: { cellWidth: 32, halign: 'right' } },
      didParseCell: (data: any) => { if (data.section === 'foot' && data.column.index === 4) data.cell.styles.halign = 'right'; },
      didDrawPage: () => header(),
    });
    y = (doc as any).lastAutoTable.finalY + 9;
  });

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(100, 116, 139);
    doc.text(stamp(input.userName), M, H - 8); doc.text(`Página ${page} de ${pages}`, W - M, H - 8, { align: 'right' });
  }
  previewPdfFile(doc.output('blob'), buildDatedDownloadFileName(['cartera_vencida', 'todos_los_clientes'], 'pdf'));
  return true;
}

/** La misma tabla en Excel; el total es una fórmula que solo suma lo que tiene mora. */
export async function downloadOverdueExcel(input: AllStatementsInput) {
  const groups = await load(input);
  if (!groups.length) return false;
  input.onProgress?.('Armando el Excel…');
  const colors = reportColors(input.primaryColor);
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Cartera vencida', { pageSetup: { fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  sheet.columns = [62, 18, 14, 12, 20].map((width) => ({ width }));
  const logo = await resolvePdfLogo(input.tenantLogo).catch(() => '');
  const extension = /^data:image\/(png|jpe?g)/i.exec(logo)?.[1].toLowerCase().replace('jpg', 'jpeg');
  if (extension) sheet.addImage(workbook.addImage({ base64: logo, extension: extension as 'png' | 'jpeg' }), { tl: { col: 3, row: 0 }, ext: { width: 120, height: 52 } });
  const style = (row: ExcelJS.Row, font: Partial<ExcelJS.Font> = {}, fill?: string) => {
    for (let column = 1; column <= HEAD.length; column += 1) {
      const cell = row.getCell(column);
      cell.font = { name: 'Arial', size: 10, ...font };
      if (fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
    }
    row.getCell(3).alignment = row.getCell(4).alignment = { horizontal: 'center' };
    row.getCell(5).numFmt = '#,##0.00';
  };
  sheet.addRow([input.tenantName]).font = { name: 'Arial', bold: true, size: 14 };
  sheet.addRow([title()]).font = { name: 'Arial', bold: true, size: 11 };
  sheet.addRow([stamp(input.userName)]).font = { name: 'Arial', size: 9 };
  sheet.addRow([NOTE]).font = { name: 'Arial', size: 9, italic: true };

  groups.forEach((group) => {
    const symbol = currencyName(group.currency);
    sheet.addRow([]);
    const head = sheet.addRow(HEAD.map((label) => (label === 'Saldo' ? `Saldo (${symbol})` : label)));
    style(head, { bold: true, color: { argb: colors.textArgb } }, colors.argb);
    group.clients.flatMap(({ client, rows }) => rows.map((row) => ({ client, row }))).forEach(({ client, row }, index) => {
      style(sheet.addRow([client, row.number, shortDate(row.due), row.late, row.balance]), row.late > 0 ? {} : { italic: true, color: { argb: 'FF92640E' } }, index % 2 ? undefined : 'FFF3F4F6');
    });
    const total = sheet.addRow([`Total cartera vencida (${symbol})`, '', '', null, { formula: `SUMIF(D${head.number + 1}:D${sheet.rowCount},">0",E${head.number + 1}:E${sheet.rowCount})`, result: group.balance }]);
    style(total, { bold: true, color: { argb: colors.textArgb } }, colors.argb);
  });
  await previewExcelFile(new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `cartera_vencida_${today()}.xlsx`);
  return true;
}
