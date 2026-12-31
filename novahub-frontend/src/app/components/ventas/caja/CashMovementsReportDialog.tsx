import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { toast } from '@/app/services/toast';
import { useAuth } from '../../../contexts/AuthContext';
import { useTheme } from '../../../contexts/ThemeContext';
import { useCashMovementCategories } from '../../../hooks/useCashMovementCategories';
import { getApiErrorMessage } from '../../../services/api';
import { cajaService } from '../../../services/caja.service';
import {
  exportCashMovementsExcel,
  exportCashMovementsPdf,
  filterMovements,
  movementCatalog,
  summarizeMovements,
  type CashMovementContent,
} from '../../../utils/cashMovementsReport';
import { formatCurrencyAmount } from '../../../utils/currency';
import { formatDateOnly } from '../../../utils/dateFormat';
import { Button } from '../../ui/button';
import { DateField } from '../../ui/DateField';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '../../ui/dialog';
import { MultiSelect } from '../../ui/MultiSelect';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../../ui/select';

const LABEL_CLASS = 'block text-[10px] font-black uppercase tracking-widest text-muted-foreground';

interface Props {
  onClose: () => void;
  /** Con sesión, el reporte es solo de ese turno (sin fechas ni cajas). */
  sessionId?: string;
  initialDateFrom?: string;
  initialDateTo?: string;
  initialRegisterId?: string;
  branchId?: string;
  registers?: { id: string; code: string; name: string }[];
}

export function CashMovementsReportDialog({ onClose, sessionId, initialDateFrom = '', initialDateTo = '', initialRegisterId, branchId, registers = [] }: Props) {
  const { user } = useAuth();
  const { themeConfig } = useTheme();
  const [dateFrom, setDateFrom] = useState(initialDateFrom);
  const [dateTo, setDateTo] = useState(initialDateTo);
  const [registerIds, setRegisterIds] = useState<string[]>(initialRegisterId ? [initialRegisterId] : []);
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [optionIds, setOptionIds] = useState<string[]>([]);
  const [type, setType] = useState<'ALL' | 'ENTRY' | 'EXIT'>('ALL');
  const [content, setContent] = useState<CashMovementContent>('full');
  const [generating, setGenerating] = useState(false);

  const categories = useCashMovementCategories().data || [];
  const filters = sessionId
    ? { sessionId }
    : { dateFrom, dateTo, branchId: branchId || undefined, registerIds: registerIds.join(',') || undefined };
  const movements = useQuery({
    queryKey: ['caja', 'movement-report', user?.clientTenantId || user?.tenantId, filters],
    queryFn: () => cajaService.getCashMovementReport(filters),
    enabled: Boolean(sessionId || (dateFrom && dateTo)),
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const allRows = movements.data?.rows || [];
  const catalog = movementCatalog(categories, allRows);
  const rows = filterMovements(allRows, { categoryIds, optionIds, type }, catalog.options);
  const { totals } = summarizeMovements(rows, catalog);
  // Con categorías elegidas, solo se ofrecen sus opciones.
  const optionChoices = [...catalog.options.entries()]
    .filter(([, option]) => !categoryIds.length || categoryIds.includes(option.categoryId))
    .map(([value, option]) => ({ value, label: option.name, description: catalog.names.get(option.categoryId) }));

  const changeCategories = (next: string[]) => {
    setCategoryIds(next);
    if (next.length) setOptionIds((current) => current.filter((id) => next.includes(catalog.options.get(id)?.categoryId || '')));
  };

  const generate = async (format: 'pdf' | 'excel') => {
    if (generating || !rows.length) return;
    setGenerating(true);
    try {
      const periodLabel = sessionId
        ? 'Turno actual de caja'
        : `${formatDateOnly(dateFrom)} al ${formatDateOnly(dateTo)}`;
      const input = {
        rows,
        catalog,
        content,
        periodLabel,
        tenantName: user?.sessionBranding?.name || themeConfig?.tenantName || user?.tenantName || 'Nuestra Empresa',
        tenantLogo: themeConfig?.logo || user?.sessionBranding?.logo || user?.clientTenant?.logo || null,
      };
      if (format === 'excel') await exportCashMovementsExcel(input); else await exportCashMovementsPdf(input);
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo generar el reporte.'));
    } finally {
      setGenerating(false);
    }
  };

  const busy = generating || movements.isFetching;

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !generating) onClose(); }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] w-[calc(100%-1.5rem)] overflow-y-auto sm:!max-w-2xl">
        <DialogHeader>
          <DialogTitle>Reporte de movimientos de caja</DialogTitle>
          <DialogDescription>Entradas y salidas. Lo que dejes vacío incluye todo.</DialogDescription>
        </DialogHeader>

        <div className="grid min-w-0 gap-4 sm:grid-cols-2">
          {!sessionId && <>
            <div className="min-w-0 space-y-1.5">
              <span className={LABEL_CLASS}>Desde</span>
              <DateField value={dateFrom} onChange={setDateFrom} maxDate={dateTo || undefined} title="Fecha desde" placeholder="Fecha desde" />
            </div>
            <div className="min-w-0 space-y-1.5">
              <span className={LABEL_CLASS}>Hasta</span>
              <DateField value={dateTo} onChange={setDateTo} minDate={dateFrom || undefined} title="Fecha hasta" placeholder="Fecha hasta" />
            </div>
            <div className="min-w-0 space-y-1.5 sm:col-span-2">
              <span className={LABEL_CLASS}>Cajas</span>
              <MultiSelect
                options={registers.map((register) => ({ value: register.id, label: register.name, description: register.code }))}
                selected={registerIds} onChange={setRegisterIds} disabled={generating}
                placeholder="Todas las cajas" searchPlaceholder="Buscar caja..." emptyMessage="No hay cajas."
              />
            </div>
          </>}
          <div className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Categorías</span>
            <MultiSelect
              options={[...catalog.names.entries()].map(([value, label]) => ({ value, label }))}
              selected={categoryIds} onChange={changeCategories} disabled={generating}
              placeholder="Todas las categorías" searchPlaceholder="Buscar categoría..." emptyMessage="No hay categorías."
            />
          </div>
          <div className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Opciones</span>
            <MultiSelect
              options={optionChoices} selected={optionIds} onChange={setOptionIds} disabled={generating || !optionChoices.length}
              placeholder="Todas las opciones" searchPlaceholder="Buscar opción..." emptyMessage="No hay opciones."
            />
          </div>
          <div className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Tipo de movimiento</span>
            <Select value={type} onValueChange={(value) => setType(value as typeof type)}>
              <SelectTrigger aria-label="Tipo de movimiento" className="h-10 w-full rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL">Entradas y salidas</SelectItem>
                <SelectItem value="ENTRY">Solo entradas</SelectItem>
                <SelectItem value="EXIT">Solo salidas</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="min-w-0 space-y-1.5">
            <span className={LABEL_CLASS}>Contenido</span>
            <Select value={content} onValueChange={(value) => setContent(value as CashMovementContent)}>
              <SelectTrigger aria-label="Contenido del reporte" className="h-10 w-full rounded-xl"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="full">Indicadores y listado</SelectItem>
                <SelectItem value="summary">Solo indicadores por categoría</SelectItem>
                <SelectItem value="list">Solo listado</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {movements.isError ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-destructive">
            {getApiErrorMessage(movements.error, 'No se pudieron cargar los movimientos.')}
            <Button type="button" variant="outline" size="sm" onClick={() => void movements.refetch()}>Reintentar</Button>
          </div>
        ) : (
          <div role="status" className="rounded-xl border border-border/50 bg-muted/20 p-3 text-xs">
            {movements.isFetching ? 'Cargando movimientos…' : !rows.length ? 'No hay movimientos con esos filtros.' : <>
              <p className="font-bold">{totals.count} movimiento{totals.count === 1 ? '' : 's'}</p>
              <p className="mt-1 text-muted-foreground">Entradas {formatCurrencyAmount(totals.entriesNIO, 'NIO')} · {formatCurrencyAmount(totals.entriesUSD, 'USD')}</p>
              <p className="text-muted-foreground">Salidas {formatCurrencyAmount(totals.exitsNIO, 'NIO')} · {formatCurrencyAmount(totals.exitsUSD, 'USD')}</p>
            </>}
          </div>
        )}
        {Boolean(movements.data?.hiddenSessions) && <p className="text-xs font-bold text-amber-600">No se incluyen turnos con arqueo a ciegas pendiente de conteo.</p>}
        {movements.data && !movements.data.complete && <p className="text-xs font-bold text-amber-600">El rango es demasiado grande y el reporte quedaría incompleto: acorta las fechas.</p>}

        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" className="h-16 flex-col gap-2" disabled={busy || !rows.length || movements.data?.complete === false} onClick={() => void generate('pdf')}><FileText className="size-5" /> PDF</Button>
          <Button type="button" variant="outline" className="h-16 flex-col gap-2" disabled={busy || !rows.length || movements.data?.complete === false} onClick={() => void generate('excel')}><FileSpreadsheet className="size-5" /> Excel</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
