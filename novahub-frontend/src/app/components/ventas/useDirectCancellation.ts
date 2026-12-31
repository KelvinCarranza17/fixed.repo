import { useEffect, useState } from 'react';
import { paymentsService } from '../../services/ventas.service';

/** Sin Contabilidad la factura se anula al momento, sin solicitud ni revisión. */
export function useDirectCancellation() {
  const [direct, setDirect] = useState(false);
  useEffect(() => {
    let active = true;
    paymentsService.getIntegrationPolicy()
      .then((policy) => { if (active) setDirect(policy?.accountingEnabled === false); })
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  return direct;
}
