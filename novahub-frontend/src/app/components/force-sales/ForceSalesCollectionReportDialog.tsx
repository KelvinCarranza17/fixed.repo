import { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import type { CollectionCount } from '../../utils/collectionCount';
import { exportCollectionCountExcel, exportCollectionCountPdf, exportCollectionDay } from '../../utils/collectionCountExport';
import { getApiErrorMessage } from '../../services/api';
import { toast } from '../../services/toast';
import { useAuth } from '../../contexts/AuthContext';
import { useCurrency } from '../../contexts/CurrencyContext';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';
import { Input } from '../ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';

export function ForceSalesCollectionReportDialog({ counts, initialDate, onClose }: {
  counts: CollectionCount[];
  initialDate: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const { baseCurrency } = useCurrency();
  const [type, setType] = useState<'INDIVIDUAL' | 'GENERAL'>('GENERAL');
  const [date, setDate] = useState(initialDate);
  const [countId, setCountId] = useState('');
  const [responsible, setResponsible] = useState(user?.name || '');
  const [exporting, setExporting] = useState(false);
  const ofDate = counts.filter((count) => count.date === date).sort((a, b) => a.manager.localeCompare(b.manager, 'es', { numeric: true }));
  const selected = ofDate.find((count) => count.id === countId);
  const pending = ofDate.filter((count) => count.status === 'PENDING').map((count) => count.manager);
  const ready = type === 'GENERAL' ? ofDate.length > 0 : Boolean(selected);

  const generate = async (format: 'pdf' | 'excel') => {
    setExporting(true);
    const options = { tenantName: user?.sessionBranding?.name || user?.tenantName || 'Mi Empresa', tenantLogo: user?.sessionBranding?.logo || '', userName: user?.name, responsible, baseCurrency };
    try {
      if (type === 'GENERAL') await exportCollectionDay(counts, date, format, options);
      else if (selected) await (format === 'pdf' ? exportCollectionCountPdf : exportCollectionCountExcel)(selected, options);
      onClose();
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo generar el reporte.'));
    } finally {
      setExporting(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !exporting) onClose(); }}>
      <DialogContent className="w-[calc(100vw-1rem)] max-w-md">
        <DialogHeader>
          <DialogTitle className="nh-section-title">Reporte de arqueo</DialogTitle>
          <DialogDescription>Elige el tipo de arqueo y la fecha.</DialogDescription>
        </DialogHeader>
        <label className="min-w-0 space-y-1 text-xs font-bold text-muted-foreground">Tipo de arqueo
          <Select value={type} onValueChange={(value) => setType(value as 'INDIVIDUAL' | 'GENERAL')}>
            <SelectTrigger aria-label="Tipo de arqueo"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="GENERAL">General · todas las rutas del día</SelectItem>
              <SelectItem value="INDIVIDUAL">Individual · una ruta</SelectItem>
            </SelectContent>
          </Select>
        </label>
        <label className="min-w-0 space-y-1 text-xs font-bold text-muted-foreground">Fecha<Input type="date" value={date} onChange={(event) => { setDate(event.target.value); setCountId(''); }} /></label>
        {type === 'INDIVIDUAL' && <>
          <label className="min-w-0 space-y-1 text-xs font-bold text-muted-foreground">Ruta o gestor
            <Select value={countId} onValueChange={setCountId} disabled={!ofDate.length}>
              <SelectTrigger aria-label="Ruta o gestor"><SelectValue placeholder="Seleccionar ruta" /></SelectTrigger>
              <SelectContent>{ofDate.map((count) => <SelectItem key={count.id} value={count.id}>{count.manager} · Arqueo {count.code}</SelectItem>)}</SelectContent>
            </Select>
          </label>
          <label className="min-w-0 space-y-1 text-xs font-bold text-muted-foreground">Responsable de operaciones (firma)<Input value={responsible} onChange={(event) => setResponsible(event.target.value)} /></label>
        </>}
        {!ofDate.length && <p className="text-sm text-muted-foreground" role="status">No hay arqueos registrados en esa fecha.</p>}
        {type === 'GENERAL' && pending.length > 0 && <p className="text-sm text-amber-700 dark:text-amber-300" role="status">Incluye arqueos sin finalizar: {pending.join(', ')}.</p>}
        <DialogFooter className="flex-wrap">
          <Button type="button" variant="outline" onClick={onClose} disabled={exporting}>Cancelar</Button>
          <Button type="button" variant="outline" onClick={() => void generate('excel')} disabled={exporting || !ready}><FileSpreadsheet className="mr-2 size-4" />Excel</Button>
          <Button type="button" onClick={() => void generate('pdf')} disabled={exporting || !ready}><FileText className="mr-2 size-4" />PDF</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
