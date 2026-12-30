import { useState } from 'react';
import { paymentsService } from '../../services/ventas.service';
import { fetchAllReportPages } from '../../utils/reportPagination';
import { buildPortfolioGeneralReport, type ReportPayment, type ReportPortfolio } from '../../utils/portfolioGeneralReportData';
import { exportPortfolioGeneralExcel, exportPortfolioGeneralPdf } from '../../utils/portfolioGeneralReportExport';
import { getApiErrorMessage } from '../../services/api';
import { toast } from '../../services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';

const localDate = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
};

export function ForceSalesPortfolioReportDialog({ format, portfolios, includeUnassigned, onClose }: {
  format: 'excel' | 'pdf' | null;
  portfolios: ReportPortfolio[];
  includeUnassigned: boolean;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { baseCurrency } = useCurrency();
  const [dateFrom, setDateFrom] = useState(localDate);
  const [dateTo, setDateTo] = useState(localDate);
  const [exporting, setExporting] = useState(false);
  const invalid = !dateFrom || !dateTo || dateFrom > dateTo;

  const generate = async () => {
    setExporting(true);
    try {
      const payments = await fetchAllReportPages<ReportPayment>(
        (filters) => paymentsService.getAll(filters),
        { dateFrom, dateTo, report: true, pageSize: 5000, excludeReconciliations: true },
      );
      const report = buildPortfolioGeneralReport(payments, portfolios, { baseCurrency, includeUnassigned });
      const options = { tenantName: user?.sessionBranding?.name || user?.tenantName || 'Mi Empresa', tenantLogo: user?.sessionBranding?.logo || '', userName: user?.name, dateFrom, dateTo, baseCurrency };
      if (format === 'excel') await exportPortfolioGeneralExcel(report, options);
      else await exportPortfolioGeneralPdf(report, options);
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo generar el informe.'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open={format !== null} onOpenChange={(open) => { if (!open && !exporting) onClose(); }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-md">
        <DialogHeader>
          <DialogTitle className="nh-section-title">Informe general en {format === 'excel' ? 'Excel' : 'PDF'}</DialogTitle>
          <DialogDescription>Ingresos, egresos y total recuperado por gestor en las fechas que elijas.</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="min-w-0 space-y-1 text-xs font-bold text-muted-foreground">Desde<Input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
          <label className="min-w-0 space-y-1 text-xs font-bold text-muted-foreground">Hasta<Input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
        </div>
        <DialogFooter className="flex-wrap">
          <Button type="button" variant="outline" onClick={onClose} disabled={exporting}>Cancelar</Button>
          <Button type="button" onClick={() => void generate()} disabled={exporting || invalid}>{exporting ? 'Generando…' : 'Generar informe'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
