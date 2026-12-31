import type { CashMovementCategory, CashMovementRow } from '../services/caja.service';
import { formatCurrencyAmount } from './currency';

export const NO_CATEGORY = 'NONE';
export type CashMovementContent = 'full' | 'summary' | 'list';

export interface CashMovementTotals {
  count: number;
  entriesNIO: number;
  exitsNIO: number;
  entriesUSD: number;
  exitsUSD: number;
}

export interface CashMovementGroup extends CashMovementTotals {
  category: string;
  option: string;
}

const categoryKey = (row: CashMovementRow) => row.categoryId || NO_CATEGORY;
const optionKey = (row: CashMovementRow) => row.optionId || '';

/**
 * Nombres vigentes de categorías y opciones. Lo que ya se borró de la
 * configuración conserva el nombre con el que quedó registrado.
 */
export function movementCatalog(categories: CashMovementCategory[], rows: CashMovementRow[]) {
  const names = new Map<string, string>([[NO_CATEGORY, 'Sin categoría']]);
  const options = new Map<string, { name: string; categoryId: string }>();
  for (const row of rows) {
    if (row.categoryId) names.set(row.categoryId, row.category || 'Categoría');
    if (row.optionId) options.set(row.optionId, { name: row.option || 'Opción', categoryId: categoryKey(row) });
  }
  for (const category of categories) {
    names.set(category.id, category.name);
    for (const option of category.options) options.set(option.id, { name: option.name, categoryId: category.id });
  }
  return { names, options };
}

/**
 * Sin selección entra todo. Elegir opciones recorta su categoría a esas
 * opciones; las categorías elegidas sin opciones marcadas entran completas.
 */
export function filterMovements(
  rows: CashMovementRow[],
  { categoryIds, optionIds, type }: { categoryIds: string[]; optionIds: string[]; type: 'ALL' | 'ENTRY' | 'EXIT' },
  options: Map<string, { categoryId: string }>,
) {
  const narrowed = new Set(optionIds.map((id) => options.get(id)?.categoryId).filter(Boolean));
  return rows.filter((row) => {
    if (type !== 'ALL' && row.type !== type) return false;
    if (!categoryIds.length && !optionIds.length) return true;
    if (optionIds.includes(optionKey(row))) return true;
    return categoryIds.includes(categoryKey(row)) && !narrowed.has(categoryKey(row));
  });
}

const emptyTotals = (): CashMovementTotals => ({ count: 0, entriesNIO: 0, exitsNIO: 0, entriesUSD: 0, exitsUSD: 0 });
const cents = (value: number) => Math.round(value * 1e6) / 1e6;

function add(totals: CashMovementTotals, row: CashMovementRow) {
  totals.count += 1;
  if (row.type === 'ENTRY') {
    totals.entriesNIO = cents(totals.entriesNIO + row.amountNIO);
    totals.entriesUSD = cents(totals.entriesUSD + row.amountUSD);
  } else {
    totals.exitsNIO = cents(totals.exitsNIO + row.amountNIO);
    totals.exitsUSD = cents(totals.exitsUSD + row.amountUSD);
  }
}

/** Indicadores por categoría y por opción (córdobas y dólares nunca se suman). */
export function summarizeMovements(rows: CashMovementRow[], catalog: ReturnType<typeof movementCatalog>) {
  const totals = emptyTotals();
  const byCategory = new Map<string, CashMovementGroup>();
  const byOption = new Map<string, CashMovementGroup>();
  for (const row of rows) {
    const category = catalog.names.get(categoryKey(row)) || 'Sin categoría';
    const group = byCategory.get(categoryKey(row)) || { category, option: '', ...emptyTotals() };
    add(group, row);
    byCategory.set(categoryKey(row), group);
    add(totals, row);
    if (!row.optionId) continue;
    const optionGroup = byOption.get(row.optionId) || { category, option: catalog.options.get(row.optionId)?.name || 'Opción', ...emptyTotals() };
    add(optionGroup, row);
    byOption.set(row.optionId, optionGroup);
  }
  const sorted = (map: Map<string, CashMovementGroup>) => [...map.values()]
    .sort((a, b) => a.category.localeCompare(b.category, 'es') || a.option.localeCompare(b.option, 'es'));
  return { totals, categories: sorted(byCategory), options: sorted(byOption) };
}

const dateTime = (value: string) => new Date(value).toLocaleString('es-NI', { dateStyle: 'short', timeStyle: 'short' });
const typeLabel = (type: string) => (type === 'ENTRY' ? 'Entrada' : 'Salida');

function buildSections(rows: CashMovementRow[], catalog: ReturnType<typeof movementCatalog>, content: CashMovementContent) {
  const { totals, categories, options } = summarizeMovements(rows, catalog);
  const sections: { title: string; headers: string[]; widths: number[]; rows: (string | number)[][] }[] = [];
  const hasUSD = rows.some((row) => row.amountUSD);
  const money = (value: number) => formatCurrencyAmount(value, 'NIO');
  const usd = (value: number) => formatCurrencyAmount(value, 'USD');
  const figureHeaders = ['Movimientos', 'Total entradas C$', 'Total salidas C$', ...(hasUSD ? ['Total entradas $', 'Total salidas $'] : [])];
  const figures = (group: CashMovementTotals) => [
    group.count, money(group.entriesNIO), money(group.exitsNIO),
    ...(hasUSD ? [usd(group.entriesUSD), usd(group.exitsUSD)] : []),
  ];

  if (content !== 'list') {
    sections.push({
      title: 'Resumen por categoría',
      headers: ['Categoría', ...figureHeaders],
      widths: hasUSD ? [28, 12, 15, 15, 15, 15] : [40, 16, 22, 22],
      rows: [...categories.map((group) => [group.category, ...figures(group)]), ['TOTAL', ...figures(totals)]],
    });
    if (options.length) {
      sections.push({
        title: 'Resumen por opción',
        headers: ['Categoría', 'Opción', ...figureHeaders],
        widths: hasUSD ? [18, 16, 10, 14, 14, 14, 14] : [28, 24, 12, 18, 18],
        rows: options.map((group) => [group.category, group.option, ...figures(group)]),
      });
    }
  }
  if (content !== 'summary') {
    sections.push({
      title: 'Listado de movimientos',
      headers: ['Fecha', 'Caja', 'Categoría', 'Descripción', 'Tipo', 'Monto C$', ...(hasUSD ? ['Monto $'] : [])],
      widths: hasUSD ? [13, 11, 17, 26, 8, 13, 12] : [14, 12, 19, 31, 9, 15],
      rows: rows.map((row) => [
        dateTime(row.createdAt),
        row.register,
        [catalog.names.get(categoryKey(row)), row.optionId ? catalog.options.get(row.optionId)?.name : ''].filter(Boolean).join(' · '),
        row.reference ? `${row.description} (Ref. ${row.reference})` : row.description,
        typeLabel(row.type),
        money(row.amountNIO),
        ...(hasUSD ? [usd(row.amountUSD)] : []),
      ]),
    });
  }
  return sections;
}

export interface CashMovementExportInput {
  rows: CashMovementRow[];
  catalog: ReturnType<typeof movementCatalog>;
  content: CashMovementContent;
  periodLabel: string;
  tenantName: string;
  tenantLogo?: string | null;
}

const TITLE = 'REPORTE DE MOVIMIENTOS DE CAJA';
const fileStamp = () => new Date().toISOString().slice(0, 10);

export async function exportCashMovementsPdf({ rows, catalog, content, periodLabel, tenantName, tenantLogo }: CashMovementExportInput) {
  const { generateConfiguredReportSectionsPDF } = await import('./pdfGenerator');
  await generateConfiguredReportSectionsPDF({
    targetKey: 'ventas.cash-historical-report',
    title: TITLE,
    tenantName,
    tenantLogo,
    periodLabel,
    sections: buildSections(rows, catalog, content),
    fileName: `movimientos_de_caja_${fileStamp()}.pdf`,
  });
}

export async function exportCashMovementsExcel({ rows, catalog, content, periodLabel, tenantName }: CashMovementExportInput) {
  const [ExcelJS, { previewExcelFile }] = await Promise.all([import('exceljs').then((module) => module.default), import('./filePreview')]);
  const workbook = new ExcelJS.Workbook();
  for (const section of buildSections(rows, catalog, content)) {
    const sheet = workbook.addWorksheet(section.title);
    sheet.addRow([`${tenantName} · ${TITLE}`]).font = { bold: true, size: 14 };
    sheet.addRow([periodLabel]);
    const head = sheet.addRow(section.headers);
    head.eachCell((cell) => {
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F2937' } };
    });
    section.rows.forEach((row) => {
      const line = sheet.addRow(row);
      line.alignment = { vertical: 'top', wrapText: true };
      if (row[0] === 'TOTAL') line.font = { bold: true };
    });
    section.widths.forEach((width, index) => { sheet.getColumn(index + 1).width = Math.max(12, width * 1.3); });
    sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
  }
  await previewExcelFile(
    new Blob([await workbook.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `movimientos_de_caja_${fileStamp()}.xlsx`,
  );
}
