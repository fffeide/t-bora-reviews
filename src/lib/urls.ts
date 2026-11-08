/**
 * Enlaces permanentes de Tábora Reviews.
 * En producción los códigos impresos siempre usan r.tabora.ar; en preview/local
 * conservamos /r/:shortCode para poder probar sin depender del dominio productivo.
 */
function permanentBase(shortCode: string): string {
  const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  if (host === 'tabora.ar' || host.endsWith('.tabora.ar')) {
    return `https://r.tabora.ar/${encodeURIComponent(shortCode)}`;
  }
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/r/${encodeURIComponent(shortCode)}`;
  }
  return `/r/${encodeURIComponent(shortCode)}`;
}

export const getShortUrl = (shortCode: string): string => permanentBase(shortCode);
export const getQrUrl = (shortCode: string): string => `${permanentBase(shortCode)}?via=qr`;
export const getNfcUrl = (shortCode: string): string => `${permanentBase(shortCode)}?via=nfc`;

export const getShortUrlDisplay = (shortCode: string): string => {
  const host = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  if (host === 'tabora.ar' || host.endsWith('.tabora.ar')) return `r.tabora.ar/${shortCode}`;
  if (typeof window !== 'undefined' && window.location?.host) return `${window.location.host}/r/${shortCode}`;
  return `r.tabora.ar/${shortCode}`;
};
