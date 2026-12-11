/**
 * Configuración centralizada del proyecto.
 * Importar desde aquí en vez de leer process.env directamente en cada archivo.
 * 
 * NOTA DE SEGURIDAD: Los valores reales deben estar en el archivo .env.local 
 * o en las variables de entorno de Vercel. Los valores aquí son solo fallbacks genéricos.
 */

/** URL base del sitio. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://ejemplo.cl';

/**
 * URL del logo, forzando siempre la URL de producción para emails
 */
export const LOGO_URL = SITE_URL.includes('localhost')
    ? 'https://cocktailsontap.cl/assets/logo2.webp'
    : `${SITE_URL}/assets/logo2.webp`;

/** Datos de contacto y administración (Leídos de env) */
export const CONTACT_EMAIL = process.env.ADMIN_EMAIL ?? 'contacto@ejemplo.cl';
export const ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@ejemplo.cl';
export const FROM_EMAIL = `Cocktails on Tap <${ADMIN_EMAIL}>`;

/** WhatsApp Business */
export const WHATSAPP_NUMBER = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? '56900000000';
export const WHATSAPP_URL = `https://wa.me/${WHATSAPP_NUMBER}`;
const waLocal8 = WHATSAPP_NUMBER.slice(-8);
export const WHATSAPP_LABEL = `+56 9 ${waLocal8.slice(0, 4)} ${waLocal8.slice(4)}`;

/** Instagram & códigos QR impresos (/qr y /qr/activacion) */
export const INSTAGRAM_USERNAME = 'cocktailsontap.chile';
export const INSTAGRAM_PROFILE_URL = `https://www.instagram.com/${INSTAGRAM_USERNAME}/`;
export const QR_ACTIVACION_REEL_SHORTCODE = 'DfIICbCANvA';
export const QR_ACTIVACION_REEL_URL = `https://www.instagram.com/reels/${QR_ACTIVACION_REEL_SHORTCODE}/`;

/** Costo de instalación del Muro de Coctelería (en CLP) */
export const MURO_INSTALLATION_COST = 50_000;

/** Costo unitario de vaso PET desechable 360 ml en eventos (en CLP) */
export const DISPOSABLE_CUP_UNIT_PRICE = 200;

/** Cantidad mínima permitida al elegir vasos PET desechables en eventos */
export const MIN_DISPOSABLE_CUPS = 10;

/** Litros mínimos para poder elegir el Muro de Coctelería */
export const MURO_MIN_LITERS = 60;

/** Litros mínimos para poder elegir el Dispensador Portátil */
export const PORTATIL_MIN_LITERS = 10;

/** Litros mínimos generales para eventos (determinado por el dispensador portátil) */
export const EVENT_MIN_LITERS = 10;

/** Tamaños compatibles con el Muro (en litros). Solo 20L y 30L. */
export const MURO_COMPATIBLE_SIZES = [20, 30];

/** Tamaños compatibles con el Dispensador Portátil (en litros). Solo 5L y 10L. */
export const PORTATIL_COMPATIBLE_SIZES = [5, 10];

/** Rendimiento comercial: cócteles por litro (200 ml c/u). Usado en catálogo y landing. */
export const COCKTAILS_PER_LITER = 5;

/** Timezone del proyecto (Chile) */
export const PROJECT_TIMEZONE = 'America/Santiago';

/**
 * API key para integraciones externas (/api/v1/*).
 * Solo server-side — leer process.env.INTEGRATION_API_KEY en lib/integrationAuth.ts.
 * No exportar el valor al client.
 */
export const INTEGRATION_API_KEY_ENV = 'INTEGRATION_API_KEY';

/**
 * Secret para cron de Vercel (`/api/cron/*`).
 * Solo server-side — leer process.env.CRON_SECRET en la ruta del cron.
 */
export const CRON_SECRET_ENV = 'CRON_SECRET';

/**
 * Mailrelay API v1 — solo server-side.
 * Leer process.env.MAILRELAY_API_KEY y process.env.MAILRELAY_API_URL en lib/services/mailrelayService.ts.
 * Nunca exportar el valor del token al cliente.
 */
export const MAILRELAY_API_KEY_ENV = 'MAILRELAY_API_KEY';
export const MAILRELAY_API_URL_ENV = 'MAILRELAY_API_URL';

/** Meta Pixel ID (público; también en lib/fpixel.ts). */
export const META_PIXEL_ID = process.env.NEXT_PUBLIC_META_PIXEL_ID ?? '1739547250109039';

/** Campo parseado de datos bancarios (etiqueta + valor). */
export type BankTransferField = { label: string; value: string };

const DEFAULT_BANK_TRANSFER_BLOCK = `Banco: Banco de Chile
Cuenta Corriente: 00-000-00000-00
Nombre: Cocktails on Tap SpA
RUT: 77.000.000-0
E-mail: contacto@cocktailsontap.cl`;

function parseBankTransferBlock(raw: string): BankTransferField[] {
    return raw
        .replace(/\\n/g, '\n')
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
            const colon = line.indexOf(':');
            if (colon === -1) return { label: line, value: '' };
            return {
                label: line.slice(0, colon).trim(),
                value: line.slice(colon + 1).trim(),
            };
        });
}

/**
 * Datos bancarios para transferencias (link único, wizard, emails).
 * Fuente: `NEXT_PUBLIC_BANK_TRANSFER` — una línea por campo, formato `Etiqueta: valor`.
 * Separador de líneas: `\\n` en .env o saltos reales en el fallback.
 */
export const BANK_TRANSFER_FIELDS: BankTransferField[] = parseBankTransferBlock(
    process.env.NEXT_PUBLIC_BANK_TRANSFER?.trim() || DEFAULT_BANK_TRANSFER_BLOCK
);

/** Texto plano para copiar al portapapeles. */
export function getBankTransferCopyText(): string {
    return BANK_TRANSFER_FIELDS.map((f) => `${f.label}: ${f.value}`).join('\n');
}

/** Etiquetas que se muestran con fuente monoespaciada / select-all (cuenta, RUT). */
export function isBankTransferMonoField(label: string): boolean {
    return /cuenta|rut|n[º°]\s*cuenta/i.test(label);
}

/**
 * Meta Conversions API — solo server-side.
 * Leer process.env en lib/services/metaCapiService.ts (no exportar el token aquí;
 * un const a nivel de módulo se inlinea vacío en el build de Vercel).
 */


/** Google Maps / Places API Key (pública, restringida por dominio HTTP referrer). */
export const GOOGLE_MAPS_API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim() ?? '';
