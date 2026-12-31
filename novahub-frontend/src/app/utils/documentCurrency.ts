import { resolveGlobalExchangeRate, roundDecimal } from './currency';
import { getLegacySalesExtraCostFields, getSalesExtraChargesPayload, normalizeSalesExtraCharges } from './salesCharges';

/**
 * Importes de un documento de venta convertidos al cambiar su moneda (C$ ↔ $): precios de línea, costes extra y
 * delivery. Cambiar solo la moneda dejaba el mismo número con otro símbolo. Los totales los recalcula cada vista.
 * Las tasas se expresan en córdobas por dólar; 6 decimales es la precisión del precio de línea en la base de datos.
 */
export function convertSalesDocumentAmounts(doc: any, nextCurrency: string, globalRate: unknown) {
  const previousCurrency = String(doc?.currency || 'NIO').toUpperCase();
  const documentRate = Number(doc?.exchangeRate);
  // Al volver a córdobas manda la tasa con la que se pactó el documento.
  const rate = previousCurrency === 'USD' && documentRate > 1 ? documentRate : resolveGlobalExchangeRate(globalRate);
  const convert = (value: unknown) => {
    const amount = Number(value || 0);
    if (previousCurrency === nextCurrency) return amount;
    return roundDecimal(nextCurrency === 'USD' ? amount / rate : amount * rate, 6);
  };
  const extraCharges = normalizeSalesExtraCharges(doc).map((charge) => ({ ...charge, amount: convert(charge.amount) }));

  return {
    items: (doc?.items || []).map((item: any) => ({ ...item, unitPrice: convert(item.unitPrice) })),
    extraCharges,
    ...getLegacySalesExtraCostFields(getSalesExtraChargesPayload({ extraCharges })),
    deliveryAmount: convert(doc?.deliveryAmount),
  };
}
