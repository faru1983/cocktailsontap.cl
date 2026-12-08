import { isMetaPixelHostAllowed, shouldTrackMetaPath } from '@/lib/fpixel';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export interface GaItem {
  item_id: string;
  item_name?: string;
  price?: number;
  quantity?: number;
}

/**
 * Envía un evento a Google Analytics 4 (`gtag`) una sola vez por pestaña.
 * Respeta el mismo filtro de producción que Meta Pixel (solo `cocktailsontap.cl`, sin `/admin`).
 */
export function trackGaOnce(
  onceKey: string,
  eventName: 'generate_lead' | 'purchase',
  params: {
    transaction_id: string;
    value: number;
    currency?: string;
    items?: GaItem[];
    lead_type?: 'event' | 'direct';
  }
): void {
  if (typeof window === 'undefined') return;
  if (!isMetaPixelHostAllowed() || !shouldTrackMetaPath(window.location.pathname)) return;

  const storageKey = `ga_once_${onceKey}`;
  try {
    if (sessionStorage.getItem(storageKey)) return;
    sessionStorage.setItem(storageKey, '1');
  } catch {
    // sessionStorage bloqueado: continuamos igual
  }

  const payload = {
    currency: params.currency || 'CLP',
    ...params,
  };

  if (typeof window.gtag === 'function') {
    window.gtag('event', eventName, payload);
  } else if (Array.isArray(window.dataLayer)) {
    window.dataLayer.push(['event', eventName, payload]);
  }
}
