import { ArrowLeft, FileSpreadsheet, FileText, Layers } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../ui/table';
import { toast } from '@/app/services/toast';
import { previewPdfFile } from '../../utils/filePreview';
import { generateFastGlobalReportPDF, getPdfDesignSettings } from '../../utils/pdfGenerator';
import { createReportWorkbook } from '../../utils/reportWorkbook';
import { Button } from '../ui/button';
import { Card, CardContent } from '../ui/card';
import type { Rubro, useRubros } from './useRubros';

const PDF_NAME = 'Reporte de rubros.pdf';

export function RubrosReport({ query, onBack }: { query: ReturnType<typeof useRubros>; onBack: () => void }) {
  const rubros = query.data || [];
  const groupNames = (rubro: Rubro) => (rubro.groups.length > 3 ? `${rubro.groups.slice(0, 3).join(', ')} y ${rubro.groups.length - 3} más` : rubro.groups.join(', '));

  const exportReport = async (format: 'pdf' | 'xlsx') => {
    try {
      if (format === 'xlsx') {
        createReportWorkbook({
          fileName: 'Reporte de rubros.xlsx',
          sheets: [{ name: 'Rubros', rows: rubros.map((rubro) => ({ Rubro: rubro.name, Grupos: rubro.groups.length, Sucursales: rubro.branches, Empresas: rubro.groups.join(', ') })) }],
        });
        return;
      }
      const columns = [
        { header: 'Rubro', width: 26, value: (row: Rubro) => row.name },
        { header: 'Grupos', width: 10, value: (row: Rubro) => String(row.groups.length) },
        { header: 'Sucursales', width: 16, value: (row: Rubro) => String(row.branches) },
        { header: 'Empresas', width: 48, value: groupNames },
      ];
      const { blob } = await generateFastGlobalReportPDF({
        targetKey: 'reportes.sales',
        title: `Rubros registrados: ${rubros.length}`,
        format: 'letter',
        tenantName: 'NovaHub Platform',
        settings: await getPdfDesignSettings('reportes.sales'),
        rows: rubros,
        columns,
        fileName: PDF_NAME,
        save: false,
      });
      previewPdfFile(blob, PDF_NAME);
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : 'No se pudo exportar el reporte.');
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <header className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Layers className="size-6" /></div>
          <div className="min-w-0">
            <h1 className="nh-module-title text-foreground">Rubros</h1>
            <p className="mt-1 text-sm text-muted-foreground">{query.isLoading ? 'Cargando rubros...' : `${rubros.length} rubros registrados en los grupos`}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" className="h-10" onClick={onBack}><ArrowLeft className="size-4" />Volver</Button>
          <Button variant="outline" className="h-10" onClick={() => void exportReport('xlsx')} disabled={!rubros.length}><FileSpreadsheet className="size-4 text-primary" />Excel</Button>
          <Button variant="outline" className="h-10" onClick={() => void exportReport('pdf')} disabled={!rubros.length}><FileText className="size-4 text-primary" />PDF</Button>
        </div>
      </header>

      {query.error && <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">No se pudieron cargar los rubros: {query.error.message}</p>}

      <Card className="min-w-0 overflow-hidden rounded-xl border-border/70 shadow-none">
        <CardContent className="p-4">
          <Table aria-label="Rubros registrados" responsiveCards={false} className="w-full min-w-[700px] text-left" containerClassName="rounded-lg border border-border/70">
            <TableHeader className="bg-muted/40">
              <TableRow className="hover:bg-transparent">
                <TableHead className="px-4">Rubro</TableHead>
                <TableHead className="px-3 text-right">Grupos</TableHead>
                <TableHead className="px-3 text-right">Sucursales</TableHead>
                <TableHead className="px-4">Empresas</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rubros.map((rubro) => (
                <TableRow key={rubro.name} className="border-border/60">
                  <TableCell className="px-4 py-3 font-semibold text-foreground">{rubro.name}</TableCell>
                  <TableCell className="px-3 py-3 text-right tabular-nums">{rubro.groups.length}</TableCell>
                  <TableCell className="px-3 py-3 text-right tabular-nums">{rubro.branches}</TableCell>
                  <TableCell className="whitespace-normal break-words px-4 py-3 text-muted-foreground">{groupNames(rubro)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
