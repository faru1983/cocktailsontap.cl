/**
 * Utilidades puras y deterministas (SSR = cliente) para normalizar, parsear
 * y formatear montos CLP y campos numéricos (enteros / decimales) en `/admin`.
 */

export const DEFAULT_MAX_CLP = 999_999_999;

/**
 * Formatea un monto entero CLP con puntos de miles (`10000` -> `"10.000"`).
 * Determinista sin depender de `Intl` / ICU para evitar diferencias SSR vs navegador.
 */
export function formatClpInput(
    value: number | null | undefined,
    options?: { emptyZero?: boolean }
): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '';
    const rounded = Math.round(Math.abs(value));
    if (rounded === 0 && options?.emptyZero) return '';
    return String(rounded).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/**
 * Parsea un monto CLP desde texto libre escrito o pegado:
 * - `"10000"` -> `10000`
 * - `"10.000"` -> `10000`
 * - `"$ 150.000"` / `"150.000 CLP"` / `"150,000"` -> `150000`
 * - `"150.000,00"` -> `150000` (descarta centavos chilenos tras coma)
 * - `"05000"` -> `5000`
 * - `""` / `"   "` -> `null`
 */
export function parseClpInput(
    raw: string | null | undefined,
    options?: { max?: number }
): number | null {
    if (!raw || typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;

    // Si viene pegado con formato contable chileno con centavos (ej. "$ 150.000,00"),
    // descartamos los centavos antes de extraer dígitos para no multiplicar por 100.
    const withoutCents = /\.\d{3},\d{1,2}\s*[a-zA-Z$]*$/.test(trimmed)
        ? trimmed.replace(/,\d{1,2}(\s*[a-zA-Z$]*)$/, '$1')
        : trimmed;

    const digits = withoutCents.replace(/\D/g, '');
    if (!digits) return null;

    const max = options?.max ?? DEFAULT_MAX_CLP;
    const maxDigits = Math.max(1, String(Math.floor(Math.abs(max))).length);
    const trimmedLeading = digits.replace(/^0+(?=\d)/, '');
    const boundedDigits = trimmedLeading.slice(0, maxDigits);
    const parsed = parseInt(boundedDigits, 10);
    if (!Number.isFinite(parsed)) return null;
    return Math.min(max, Math.max(0, parsed));
}

/**
 * Calcula la posición exacta del cursor tras reformatear un monto CLP con puntos de miles.
 */
export function computeClpCaretPosition(
    prevRaw: string,
    prevCaret: number | null,
    nextFormatted: string
): number {
    if (!nextFormatted) return 0;
    if (prevCaret === null || prevCaret < 0) return nextFormatted.length;

    const clampedCaret = Math.min(prevCaret, prevRaw.length);

    // Detectar ceros iniciales que se eliminaron (ej. "05" -> "5") para no desplazar el cursor
    const leadingDigitsMatch = prevRaw.match(/^[^0-9]*(0+)(?=\d)/);
    let strippedLeadingZerosBeforeCaret = 0;
    if (leadingDigitsMatch) {
        const zerosStr = leadingDigitsMatch[1];
        const zerosStart = leadingDigitsMatch[0].length - zerosStr.length;
        const zerosEnd = zerosStart + zerosStr.length;
        if (clampedCaret > zerosStart) {
            strippedLeadingZerosBeforeCaret = Math.min(clampedCaret, zerosEnd) - zerosStart;
        }
    }

    let digitsBeforeCaret = 0;
    for (let i = 0; i < clampedCaret; i++) {
        if (prevRaw[i] >= '0' && prevRaw[i] <= '9') {
            digitsBeforeCaret++;
        }
    }

    const targetDigits = Math.max(0, digitsBeforeCaret - strippedLeadingZerosBeforeCaret);
    if (targetDigits === 0) return 0;

    let seenDigits = 0;
    for (let i = 0; i < nextFormatted.length; i++) {
        if (nextFormatted[i] >= '0' && nextFormatted[i] <= '9') {
            seenDigits++;
            if (seenDigits === targetDigits) {
                return i + 1;
            }
        }
    }
    return nextFormatted.length;
}

/**
 * Sanitiza un borrador de número entero durante la escritura.
 * Permite vacío (`""`) y elimina ceros a la izquierda innecesarios (`"05"` -> `"5"`).
 */
export function sanitizeIntegerDraft(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    return digits.replace(/^0+(?=\d)/, '');
}

/**
 * Parsea un borrador entero a `number | null`.
 */
export function parseIntegerDraft(raw: string | null | undefined): number | null {
    if (!raw || typeof raw !== 'string') return null;
    const cleaned = sanitizeIntegerDraft(raw);
    if (!cleaned) return null;
    const n = parseInt(cleaned, 10);
    return Number.isFinite(n) ? n : null;
}

/**
 * Sanitiza un borrador decimal durante la escritura:
 * - Acepta dígitos y un único separador decimal (`.` o `,`).
 * - Permite vacío (`""`), `"0,"`, `"0."`, `",5"` mientras se escribe.
 * - Elimina ceros a la izquierda redundantes en la parte entera (`"05,2"` -> `"5,2"`).
 */
export function sanitizeDecimalDraft(
    raw: string,
    options?: { maxDecimals?: number }
): string {
    let result = '';
    let hasSep = false;
    let sepChar = '';

    for (const ch of raw) {
        if (ch >= '0' && ch <= '9') {
            result += ch;
        } else if ((ch === '.' || ch === ',') && !hasSep) {
            hasSep = true;
            sepChar = ch;
            result += ch;
        }
    }

    if (!result) return '';

    if (hasSep) {
        const sepIdx = result.indexOf(sepChar);
        const intPartRaw = result.slice(0, sepIdx);
        let fracPart = result.slice(sepIdx + 1);
        const intPart = intPartRaw.replace(/^0+(?=\d)/, '');
        if (options?.maxDecimals !== undefined) {
            fracPart = fracPart.slice(0, Math.max(0, options.maxDecimals));
        }
        return `${intPart}${sepChar}${fracPart}`;
    }

    return result.replace(/^0+(?=\d)/, '');
}

/**
 * Parsea un borrador decimal (con `,` o `.`) a `number | null`.
 */
export function parseDecimalDraft(raw: string | null | undefined): number | null {
    if (!raw || typeof raw !== 'string') return null;
    const sanitized = sanitizeDecimalDraft(raw.trim());
    if (!sanitized || sanitized === '.' || sanitized === ',') return null;
    const normalized = sanitized.replace(',', '.');
    const n = Number(normalized);
    return Number.isFinite(n) ? n : null;
}

/**
 * Formatea un número entero o decimal para mostrar en un input editable.
 */
export function formatDecimalDisplay(
    value: number | null | undefined,
    options?: { emptyZero?: boolean; maxDecimals?: number }
): string {
    if (value === null || value === undefined || !Number.isFinite(value)) return '';
    if (value === 0 && options?.emptyZero) return '';
    if (options?.maxDecimals !== undefined) {
        const factor = Math.pow(10, Math.max(0, options.maxDecimals));
        const rounded = Math.round(value * factor) / factor;
        return String(rounded);
    }
    return String(value);
}

/**
 * Acota un número entre `min` y `max` opcionales.
 */
export function clampNumber(value: number, min?: number, max?: number): number {
    let next = value;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    return next;
}
