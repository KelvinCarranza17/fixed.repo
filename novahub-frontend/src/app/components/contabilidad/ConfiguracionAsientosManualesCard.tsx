import { useState } from 'react';
import { PenLine } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Card, CardContent } from '../ui/card';
import { Switch } from '../ui/switch';
import { toast } from '@/app/services/toast';
import { contabilidadService } from '../../services/contabilidad.service';
import { useAuth } from '../../contexts/AuthContext';
import { useManualJournalsEnabled } from '../../hooks/useManualJournalsEnabled';

export function ConfiguracionAsientosManualesCard() {
  const { canPerform } = useAuth();
  const enabled = useManualJournalsEnabled();
  const queryClient = useQueryClient();
  const [saving, setSaving] = useState(false);

  const toggle = async (next: boolean) => {
    setSaving(true);
    try {
      await contabilidadService.updateConfig({ manualJournalsViewEnabled: next });
      await queryClient.invalidateQueries({ queryKey: ['accounting'] });
      toast.success(next ? 'Vista de asientos manuales activada' : 'Vista de asientos manuales desactivada');
    } catch (error: any) {
      toast.error(error?.message || 'No se pudo guardar la opción.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="rounded-2xl">
      <CardContent className="flex min-w-0 items-center gap-3 p-4">
        <PenLine className="size-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">Asientos manuales</p>
          <p className="text-xs text-muted-foreground">Agrega una vista para digitar asientos eligiendo cuentas, centro de costo, debe y haber, e imprimir su comprobante. Al apagarla, los asientos creados siguen en el Libro Diario.</p>
        </div>
        <Switch
          checked={enabled === true}
          disabled={saving || enabled === undefined || !canPerform('ACCOUNTING_CONFIG', 'edit')}
          onCheckedChange={(next) => { void toggle(next); }}
          aria-label="Activar la vista de asientos manuales"
        />
      </CardContent>
    </Card>
  );
}
