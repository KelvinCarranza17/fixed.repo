import { resolveGlobalExchangeRate, roundCurrencyNumber } from './currency';
import { getLegacySalesExtraCostFields, getSalesExtraChargesPayload, normalizeSalesExtraCharges } from './salesCharges';

/**
 * Importes de un documento de venta convertidos al cambiar su moneda (C$ ↔ $): precios de línea, costes extra y
 * delivery. Cambiar solo la moneda dejaba el mismo número con otro símbolo. Los totales los recalcula cada vista.
 * Las tasas se expresan en córdobas por dólar. El resultado se redondea a los decimales de la moneda.
 */
export function convertSalesDocumentAmounts(doc: any, nextCurrency: string, globalRate: unknown) {
  const previousCurrency = String(doc?.currency || 'NIO').toUpperCase();
  const documentRate = Number(doc?.exchangeRate);
  // Al volver a córdobas manda la tasa con la que se pactó el documento.
  const rate = previousCurrency === 'USD' && documentRate > 1 ? documentRate : resolveGlobalExchangeRate(globalRate);
  const convert = (value: unknown) => {
    const amount = Number(value || 0);
    if (previousCurrency === nextCurrency) return amount;
    return roundCurrencyNumber(nextCurrency === 'USD' ? amount / rate : amount * rate);
  };
  const extraCharges = normalizeSalesExtraCharges(doc).map((charge) => ({ ...charge, amount: convert(charge.amount) }));

  return {
    items: (doc?.items || []).map((item: any) => ({ ...item, unitPrice: convert(item.unitPrice) })),
    extraCharges,
    ...getLegacySalesExtraCostFields(getSalesExtraChargesPayload({ extraCharges })),
    deliveryAmount: convert(doc?.deliveryAmount),
  };
}
