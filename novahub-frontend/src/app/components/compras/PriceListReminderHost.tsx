import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '../../contexts/AuthContext';
import { useTenantQuery } from '../../hooks/useTenantQuery';
import { getApiErrorMessage } from '../../services/api';
import { supplierPriceListsService } from '../../services/supplier-price-lists.service';
import { Button } from '../ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '../ui/dialog';

/**
 * Recordatorio de actualizar las listas de precios de proveedor. El servidor decide si hay uno vencido, así que
 * aparece igual a quien ya está dentro (consulta cada minuto) y a quien inicia sesión después de la hora.
 */
export function PriceListReminderHost() {
  const { user, canPerform } = useAuth();
  const client = useQueryClient();
  const eligible = Boolean(user && user.userType !== 'customer_portal' && !user.isPlatformAdmin && !user.isPlatformSupportAgent)
    && canPerform('PURCHASES_PRICE_LISTS', 'view');
  const reminder = useTenantQuery(['purchases', 'price-list-reminder', user?.id], () => supplierPriceListsService.reminder(), {
    enabled: eligible, refetchInterval: 60_000, refetchIntervalInBackground: false, refetchOnWindowFocus: true, staleTime: 20_000, retry: false,
  });
  const occurrence = reminder.data?.due ? reminder.data.occurrence : null;
  const [closed, setClosed] = useState<string | null>(null);

  if (!eligible || !occurrence) return null;
  // La vista de gestores no tiene el menú de Compras al que saltar.
  const canOpen = user?.userType !== 'manager' && user?.role !== 'manager';

  const dismiss = async () => {
    setClosed(occurrence);
    try {
      await supplierPriceListsService.acknowledgeReminder();
      await client.invalidateQueries({ queryKey: ['tenant-module'] });
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'No se pudo cerrar el recordatorio; volverá a aparecer.'));
    }
  };

  const openLists = () => {
    void dismiss();
    window.dispatchEvent(new CustomEvent('navigate-module', { detail: { module: 'compras', subModule: 'listas-proveedor' } }));
  };

  return (
    <Dialog open={closed !== occurrence} onOpenChange={(open) => { if (!open) void dismiss(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Actualiza las listas de precios</DialogTitle>
          <DialogDescription>Toca revisar los precios de tus proveedores para que las compras usen valores vigentes.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => void dismiss()}>Entendido</Button>
          {canOpen && <Button type="button" onClick={openLists}>Ir a las listas</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
