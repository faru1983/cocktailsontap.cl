export type RawMcpItem = {
    productId: string;
    size: string;
    quantity: number;
    variant?: string | null;
};

type AnyRecord = Record<string, unknown>;

export function normalizeText(raw: string): string {
    return raw
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim();
}

function escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Busca una comuna tolerando tildes, mayúsculas, sufijos con coma y espacios faltantes o extra
 * (ej. "Casa Blanca" -> "Casablanca", "ViñaDelMar" -> "Viña del Mar").
 */
export function findComunaMatch<T extends { name: string }>(comunas: T[], query?: string): T | undefined {
    if (!query?.trim()) return undefined;
    const rawFirst = query.includes(',') ? query.split(',')[0] : query;
    const needles = Array.from(new Set([normalizeText(query), normalizeText(rawFirst)].filter(Boolean)));
    for (const needle of needles) {
        const exact = comunas.find((c) => normalizeText(c.name) === needle);
        if (exact) return exact;

        const partial = comunas.find((c) => normalizeText(c.name).includes(needle));
        if (partial) return partial;

        // Ej. "San Pedro de Melipilla" -> "San Pedro", "Santiago Centro" -> "Santiago"
        const containedMatches = comunas
            .filter((c) => {
                const nameNorm = normalizeText(c.name);
                if (!nameNorm) return false;
                return new RegExp(`(^|\\s)${escapeRegExp(nameNorm)}(\\s|$)`).test(needle);
            })
            .sort((a, b) => {
                const aNorm = normalizeText(a.name);
                const bNorm = normalizeText(b.name);
                const aStarts = needle.startsWith(aNorm) ? 1 : 0;
                const bStarts = needle.startsWith(bNorm) ? 1 : 0;
                if (aStarts !== bStarts) return bStarts - aStarts;
                return bNorm.length - aNorm.length;
            });
        if (containedMatches.length > 0) return containedMatches[0];

        // Fallback sin espacios/guiones: "Casa Blanca" <-> "Casablanca", "ViñaDelMar" <-> "Viña del Mar"
        const compactNeedle = needle.replace(/[\s-]+/g, '');
        if (compactNeedle.length >= 4) {
            const exactCompact = comunas.find(
                (c) => normalizeText(c.name).replace(/[\s-]+/g, '') === compactNeedle
            );
            if (exactCompact) return exactCompact;

            const partialCompact = comunas.find((c) => {
                const compactName = normalizeText(c.name).replace(/[\s-]+/g, '');
                return compactName.length >= 4 && compactNeedle.includes(compactName);
            });
            if (partialCompact) return partialCompact;
        }
    }
    return undefined;
}

/**
 * Comunas que también calzan con el texto del cliente cuando la coincidencia principal no es
 * concluyente: "Florida" (La Florida RM / Florida Biobío), "Pinto" (Pinto Ñuble / María Pinto RM),
 * "Paine" (Paine RM / Torres del Paine Magallanes).
 *
 * Devuelve `[]` cuando no hay ambigüedad (incluye siempre la coincidencia principal cuando la hay).
 */
export function findComunaAlternatives<T extends { name: string }>(comunas: T[], query?: string): T[] {
    const matched = findComunaMatch(comunas, query);
    if (!matched || !query?.trim()) return [];
    const rawFirst = query.includes(',') ? query.split(',')[0] : query;
    const needles = Array.from(new Set([normalizeText(query), normalizeText(rawFirst)].filter(Boolean)));
    const matchedNorm = normalizeText(matched.name);
    const alternatives = comunas.filter((c) => {
        const nameNorm = normalizeText(c.name);
        if (!nameNorm || nameNorm === matchedNorm) return false;
        return needles.some((needle) => new RegExp(`(^|\\s)${escapeRegExp(needle)}(\\s|$)`).test(nameNorm));
    });
    return alternatives.length > 0 ? [matched, ...alternatives] : [];
}

function normalizeFieldKey(key: string): string {
    return normalizeText(key).replace(/[\s_-]+/g, '');
}

function asRecord(val: unknown): AnyRecord | undefined {
    if (!val || typeof val !== 'object' || Array.isArray(val)) return undefined;
    return val as AnyRecord;
}

/**
 * Busca el primer campo no vacío entre varios alias (insensible a mayúsculas, tildes, `_` o `-`).
 */
function pickField(obj: AnyRecord | undefined, aliases: string[]): unknown {
    if (!obj) return undefined;
    const map = new Map<string, unknown>();
    for (const [k, v] of Object.entries(obj)) {
        if (v === undefined || v === null || v === '') continue;
        map.set(normalizeFieldKey(k), v);
    }
    for (const alias of aliases) {
        const hit = map.get(normalizeFieldKey(alias));
        if (hit !== undefined && hit !== null && hit !== '') return hit;
    }
    return undefined;
}

function pickString(sources: (AnyRecord | undefined)[], aliases: string[]): string | undefined {
    for (const src of sources) {
        const val = pickField(src, aliases);
        if (typeof val === 'string') {
            const trimmed = val.trim();
            if (trimmed) return trimmed;
        } else if (typeof val === 'number' && Number.isFinite(val)) {
            return String(val);
        }
    }
    return undefined;
}

function pickBoolean(sources: (AnyRecord | undefined)[], aliases: string[]): boolean | undefined {
    for (const src of sources) {
        const val = pickField(src, aliases);
        if (typeof val === 'boolean') return val;
        if (typeof val === 'string') {
            const norm = normalizeText(val);
            if (norm === 'true' || norm === 'si' || norm === '1') return true;
            if (norm === 'false' || norm === 'no' || norm === '0') return false;
        }
    }
    return undefined;
}

export function extractQuoteToken(raw: string): string {
    const trimmed = raw.trim();
    const match = trimmed.match(/\/cotizar\/([a-zA-Z0-9_-]+)/);
    return match ? match[1] : trimmed;
}

export function normalizeMcpNumber(raw: unknown): number | undefined {
    if (typeof raw === 'number') {
        return Number.isFinite(raw) ? raw : undefined;
    }
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim().replace(',', '.');
    if (!trimmed) return undefined;
    const direct = Number(trimmed);
    if (Number.isFinite(direct)) return direct;
    const match = trimmed.match(/(\d+(?:\.\d+)?)/);
    if (!match) return undefined;
    const parsed = Number(match[1]);
    return Number.isFinite(parsed) ? parsed : undefined;
}

export function normalizeMcpDateTime(raw: unknown): { date?: string; time?: string } {
    if (typeof raw !== 'string') return {};
    const trimmed = raw.trim();
    if (!trimmed) return {};

    // YYYY-MM-DD[T| ]HH:mm...
    const isoMatch = trimmed.match(
        /^(\d{4})-(\d{2})-(\d{2})(?:[T\s]+(\d{1,2}:\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/i
    );
    if (isoMatch) {
        const date = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
        const time = isoMatch[4] ? isoMatch[4].padStart(5, '0') : undefined;
        return { date, time };
    }

    // DD/MM/YYYY o DD-MM-YYYY con hora opcional
    const clMatch = trimmed.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:[T\s]+(\d{1,2}:\d{2})(?::\d{2})?)?$/);
    if (clMatch) {
        const day = clMatch[1].padStart(2, '0');
        const month = clMatch[2].padStart(2, '0');
        const year = clMatch[3];
        const dNum = Number(day);
        const mNum = Number(month);
        if (mNum >= 1 && mNum <= 12 && dNum >= 1 && dNum <= 31) {
            const time = clMatch[4] ? clMatch[4].padStart(5, '0') : undefined;
            return { date: `${year}-${month}-${day}`, time };
        }
    }

    return {};
}

export function normalizeMcpSize(raw: unknown): string | undefined {
    if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) {
        return `${raw}L`;
    }
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const numericOnly = trimmed.match(/^(\d+(?:[.,]\d+)?)\s*(?:l|lt|lts|litro|litros)?$/i);
    if (numericOnly) {
        return `${numericOnly[1].replace(',', '.')}L`;
    }
    return trimmed;
}

export function normalizeMcpDispenser(raw: unknown): 'portatil' | 'muro' | undefined {
    if (typeof raw !== 'string') return undefined;
    const norm = normalizeText(raw);
    if (!norm) return undefined;
    if (norm.includes('muro')) return 'muro';
    if (norm.includes('portatil') || norm.includes('dispensador') || norm.includes('portable')) return 'portatil';
    return undefined;
}

export function normalizeMcpServiceType(raw: unknown): 'event' | 'direct' | 'all' | undefined {
    if (typeof raw !== 'string') return undefined;
    const norm = normalizeText(raw);
    if (!norm) return undefined;
    if (norm === 'event' || norm.startsWith('evento')) return 'event';
    if (
        norm === 'direct' ||
        norm.startsWith('directo') ||
        norm.includes('barril') ||
        norm.includes('desechable')
    ) {
        return 'direct';
    }
    if (norm === 'all' || norm === 'todos' || norm === 'todo') return 'all';
    return undefined;
}

export function normalizeMcpEmail(raw: unknown): string | undefined {
    if (typeof raw !== 'string') return undefined;
    const cleaned = raw.trim().replace(/^[,.;:\s]+|[,.;:\s]+$/g, '').toLowerCase();
    return cleaned || undefined;
}

export function normalizeMcpClientName(input: {
    firstName?: string;
    lastName?: string;
    name?: string;
    fallbackFirstName?: string;
}): { firstName: string; lastName: string } {
    const rawFirst = (input.firstName ?? '').trim();
    const rawLast = (input.lastName ?? '').trim();
    if (rawFirst) {
        return { firstName: rawFirst, lastName: rawLast };
    }
    const rawFull = (input.name ?? '').trim();
    if (rawFull) {
        if (rawLast) {
            return { firstName: rawFull, lastName: rawLast };
        }
        const parts = rawFull.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) {
            return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
        }
        return { firstName: rawFull, lastName: '' };
    }
    return { firstName: input.fallbackFirstName ?? '', lastName: rawLast };
}

function parseItemFromString(raw: string): RawMcpItem | null {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    // Ej: "2x Mojito Tradicional 10L" o "Mojito Tradicional 10 litros"
    let rest = trimmed;
    let qty = 1;
    const qtyPrefix = rest.match(/^(\d+)\s*[x×]\s+(.+)$/i);
    if (qtyPrefix) {
        qty = Math.max(1, Number(qtyPrefix[1]));
        rest = qtyPrefix[2].trim();
    }
    const sizeMatch = rest.match(/^(.*?)\s+(\d+(?:[.,]\d+)?)\s*(?:l|lt|lts|litro|litros)\b(.*)$/i);
    if (!sizeMatch) return null;
    const productId = sizeMatch[1].trim();
    const size = `${sizeMatch[2].replace(',', '.')}L`;
    const tailQty = sizeMatch[3].match(/[x×]\s*(\d+)/i);
    if (tailQty) qty = Math.max(1, Number(tailQty[1]));
    if (!productId) return null;
    return { productId, size, quantity: qty };
}

export function normalizeMcpItems(
    raw: unknown
): { items: RawMcpItem[]; error: null } | { items: null; error: string } {
    let list: unknown[] | null = null;

    if (Array.isArray(raw)) {
        list = raw;
    } else if (typeof raw === 'string') {
        const trimmed = raw.trim();
        if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
            try {
                const parsed = JSON.parse(trimmed);
                list = Array.isArray(parsed) ? parsed : [parsed];
            } catch {
                list = [trimmed];
            }
        } else if (trimmed) {
            list = [trimmed];
        }
    } else if (asRecord(raw)) {
        list = [raw];
    }

    if (!list || list.length === 0) {
        return { items: null, error: 'Faltan productos en items (indica al menos un cóctel con su tamaño).' };
    }

    const normalized: RawMcpItem[] = [];
    for (const entry of list) {
        if (typeof entry === 'string') {
            const parsedStr = parseItemFromString(entry);
            if (!parsedStr) {
                return {
                    items: null,
                    error: `No pude interpretar el ítem "${entry}". Indica producto y tamaño (ej. "10L").`,
                };
            }
            normalized.push(parsedStr);
            continue;
        }

        const item = asRecord(entry);
        if (!item) {
            return { items: null, error: 'Formato inválido en uno de los ítems.' };
        }

        const productKey = pickString([item], [
            'productId',
            'productName',
            'product',
            'id',
            'name',
            'nombre',
            'producto',
            'cocktail',
            'coctel',
            'variedad',
            'variety',
            'item',
            'barril',
            'slug',
        ]);
        if (!productKey) {
            return {
                items: null,
                error: 'Falta productId (nombre exacto o UUID del cóctel) en uno de los ítems.',
            };
        }

        const rawSize = pickField(item, [
            'size',
            'liters',
            'litros',
            'format',
            'formato',
            'tamano',
            'tamaño',
            'volumen',
            'capacidad',
            'sizeLiters',
            'barrelSize',
        ]);
        const resolvedSize = normalizeMcpSize(rawSize);
        if (!resolvedSize) {
            return {
                items: null,
                error: `Falta size ("5L", "10L", "20L" o "30L") para "${productKey}".`,
            };
        }

        const rawQty = pickField(item, ['quantity', 'qty', 'cantidad', 'unidades', 'count']);
        const qty = rawQty === undefined ? 1 : normalizeMcpNumber(rawQty);
        if (qty === undefined || !Number.isInteger(qty) || qty < 1 || qty > 50) {
            return {
                items: null,
                error: `Cantidad inválida para "${productKey}" (${resolvedSize}). Indica quantity entre 1 y 50.`,
            };
        }

        const resolvedVariant = pickString([item], ['variant', 'variante', 'mezclador', 'bebida', 'mixer']);

        normalized.push({
            productId: productKey,
            size: resolvedSize,
            quantity: qty,
            ...(resolvedVariant ? { variant: resolvedVariant } : {}),
        });
    }

    return { items: normalized, error: null };
}

export type NormalizedCreateEventQuoteArgs = {
    confirmNow: boolean;
    client: {
        firstName: string;
        lastName: string;
        email: string;
        phone?: string;
        address: string;
        region?: string;
        comuna: string;
        otherComuna?: string;
        comments?: string;
    };
    event: {
        type?: string;
        otherType?: string;
        date: string;
        startTime?: string;
        pickupDate?: string;
        pickupTime?: string;
    };
    consumption?: {
        guests?: number;
        drinksPerPerson?: number;
    };
    dispenser: 'portatil' | 'muro';
    items: RawMcpItem[];
    ctwaClid?: string;
    fbc?: string;
    fbp?: string;
};

export function normalizeCreateEventQuoteArgs(
    raw: AnyRecord,
    ctx: { contactPhone?: string } = {}
): { ok: true; data: NormalizedCreateEventQuoteArgs } | { ok: false; error: string } {
    const clientObj = asRecord(pickField(raw, ['client', 'cliente']));
    const eventObj = asRecord(pickField(raw, ['event', 'evento']));
    const consumptionObj = asRecord(pickField(raw, ['consumption', 'consumo']));

    const confirmNow = pickBoolean([raw], ['confirmNow', 'confirmar']) ?? false;

    const rawItems = pickField(raw, ['items', 'productos', 'variedades', 'cocteles', 'barrels', 'barriles']);
    const itemsRes = normalizeMcpItems(rawItems);
    if (itemsRes.error !== null) {
        return { ok: false, error: itemsRes.error };
    }

    const rawFirstName = pickString([clientObj, raw], ['firstName', 'nombreCliente', 'first_name']);
    const rawLastName = pickString([clientObj, raw], ['lastName', 'apellido', 'last_name']) ?? '';
    const rawFullName = pickString([clientObj, raw], ['name', 'nombre', 'fullName']);
    let { firstName, lastName } = normalizeMcpClientName({
        firstName: rawFirstName,
        lastName: rawLastName,
        name: rawFullName,
        fallbackFirstName: confirmNow ? '' : 'Cliente',
    });
    if (!confirmNow && firstName.length === 1) {
        firstName = 'Cliente';
    }

    const email = normalizeMcpEmail(pickString([clientObj, raw], ['email', 'correo', 'mail', 'correoElectronico']));
    if (!email) {
        return { ok: false, error: 'Falta el correo electrónico del cliente (client.email).' };
    }

    const rawPhone = pickString([clientObj, raw], ['phone', 'telefono', 'celular', 'whatsapp']) ?? ctx.contactPhone;
    const comuna = pickString([clientObj, eventObj, raw], ['comuna', 'comunaEvento', 'commune', 'city']) ?? '';
    const address = pickString([clientObj, eventObj, raw], ['address', 'direccion']) ?? '';
    const region = pickString([clientObj, raw], ['region']);
    const otherComuna = pickString([clientObj, raw], ['otherComuna', 'otraComuna']);
    const comments = pickString([clientObj, raw], ['comments', 'comentarios', 'notas']);

    const rawDate = pickString(
        [eventObj, raw],
        ['date', 'eventDate', 'fecha', 'fechaEvento']
    );
    const parsedDateTime = normalizeMcpDateTime(rawDate);
    if (!parsedDateTime.date) {
        return { ok: false, error: 'Falta la fecha del evento en formato YYYY-MM-DD (ej. "2027-01-10").' };
    }

    const startTime =
        pickString([eventObj, raw], ['startTime', 'eventTime', 'hora', 'horaInicio']) ?? parsedDateTime.time;
    const eventType = pickString([eventObj, raw], ['type', 'eventType', 'celebracion', 'tipo', 'tipoEvento']);
    const otherType = pickString([eventObj, raw], ['otherType', 'otroTipo']);
    const pickupDate = normalizeMcpDateTime(pickString([eventObj, raw], ['pickupDate', 'fechaRetiro'])).date;
    const pickupTime = pickString([eventObj, raw], ['pickupTime', 'horaRetiro']);

    const rawGuests = pickField(consumptionObj ?? raw, ['guests', 'invitados', 'personas', 'asistentes']) ??
        pickField(raw, ['guests', 'invitados', 'personas', 'asistentes']);
    const guests = rawGuests !== undefined ? normalizeMcpNumber(rawGuests) : undefined;
    const rawDrinks = pickField(consumptionObj ?? raw, ['drinksPerPerson', 'tragosPorPersona', 'coctelesPorPersona']) ??
        pickField(raw, ['drinksPerPerson', 'tragosPorPersona', 'coctelesPorPersona']);
    const drinksPerPerson = rawDrinks !== undefined ? normalizeMcpNumber(rawDrinks) : undefined;

    const rawDispenser = pickString([raw, eventObj], ['dispenser', 'dispensador', 'formatoBarra', 'formato']);
    const dispenser = rawDispenser ? normalizeMcpDispenser(rawDispenser) : 'portatil';
    if (!dispenser) {
        return { ok: false, error: 'Dispensador inválido. Usa "portatil" o "muro".' };
    }

    return {
        ok: true,
        data: {
            confirmNow,
            client: {
                firstName,
                lastName,
                email,
                ...(rawPhone ? { phone: rawPhone } : {}),
                address,
                ...(region ? { region } : {}),
                comuna,
                ...(otherComuna ? { otherComuna } : {}),
                ...(comments ? { comments } : {}),
            },
            event: {
                ...(eventType ? { type: eventType } : {}),
                ...(otherType ? { otherType } : {}),
                date: parsedDateTime.date,
                ...(startTime ? { startTime } : {}),
                ...(pickupDate ? { pickupDate } : {}),
                ...(pickupTime ? { pickupTime } : {}),
            },
            ...((guests !== undefined || drinksPerPerson !== undefined)
                ? {
                      consumption: {
                          ...(guests !== undefined ? { guests: Math.round(guests) } : {}),
                          ...(drinksPerPerson !== undefined ? { drinksPerPerson } : {}),
                      },
                  }
                : {}),
            dispenser,
            items: itemsRes.items,
            ctwaClid: pickString([raw], ['ctwaClid']),
            fbc: pickString([raw], ['fbc']),
            fbp: pickString([raw], ['fbp']),
        },
    };
}

export function normalizeUpdateEventQuoteArgs(raw: AnyRecord):
    | {
          ok: true;
          data: {
              token: string;
              comuna?: string;
              eventDate?: string;
              eventType?: string;
              guests?: number;
              dispenser?: 'portatil' | 'muro';
              email?: string;
              items?: RawMcpItem[];
          };
      }
    | { ok: false; error: string } {
    const rawToken = pickString([raw], ['token', 'url', 'enlace', 'link', 'cotizacionToken']);
    if (!rawToken) {
        return { ok: false, error: 'Falta el token o enlace /cotizar/<token> de la cotización.' };
    }
    const token = extractQuoteToken(rawToken);

    const rawDate = pickString([raw], ['eventDate', 'date', 'fecha', 'fechaEvento']);
    let eventDate: string | undefined;
    if (rawDate) {
        eventDate = normalizeMcpDateTime(rawDate).date;
        if (!eventDate) {
            return { ok: false, error: 'Fecha inválida. Usa formato YYYY-MM-DD.' };
        }
    }

    const rawDispenser = pickString([raw], ['dispenser', 'dispensador', 'formato']);
    let dispenser: 'portatil' | 'muro' | undefined;
    if (rawDispenser) {
        dispenser = normalizeMcpDispenser(rawDispenser);
        if (!dispenser) {
            return { ok: false, error: 'Dispensador inválido. Usa "portatil" o "muro".' };
        }
    }

    const rawGuests = pickField(raw, ['guests', 'invitados', 'personas']);
    let guests: number | undefined;
    if (rawGuests !== undefined) {
        const num = normalizeMcpNumber(rawGuests);
        if (num === undefined || num < 1 || num > 5000) {
            return { ok: false, error: 'Cantidad de invitados inválida (1 a 5000).' };
        }
        guests = Math.round(num);
    }

    const rawItems = pickField(raw, ['items', 'productos', 'variedades', 'cocteles']);
    let items: RawMcpItem[] | undefined;
    if (rawItems !== undefined) {
        const itemsRes = normalizeMcpItems(rawItems);
        if (itemsRes.error !== null) {
            return { ok: false, error: itemsRes.error };
        }
        items = itemsRes.items;
    }

    return {
        ok: true,
        data: {
            token,
            comuna: pickString([raw], ['comuna', 'commune', 'city']),
            eventDate,
            eventType: pickString([raw], ['eventType', 'type', 'celebracion', 'tipo']),
            guests,
            dispenser,
            email: normalizeMcpEmail(pickString([raw], ['email', 'correo', 'mail'])),
            items,
        },
    };
}

export function normalizeCalculateProposalArgs(raw: AnyRecord):
    | {
          ok: true;
          data: {
              guests: number;
              drinksPerPerson: number;
              serviceType: 'event' | 'direct';
              comuna?: string;
              dispenser?: 'portatil' | 'muro';
              items?: RawMcpItem[];
          };
      }
    | { ok: false; error: string } {
    const rawGuests = pickField(raw, ['guests', 'invitados', 'personas', 'asistentes']);
    const guestsNum = normalizeMcpNumber(rawGuests);
    if (guestsNum === undefined || guestsNum < 1 || guestsNum > 5000) {
        return { ok: false, error: 'Indica una cantidad válida de invitados (guests entre 1 y 5000).' };
    }

    const rawDrinks = pickField(raw, ['drinksPerPerson', 'tragosPorPersona', 'coctelesPorPersona', 'drinks']);
    const drinksNum = rawDrinks !== undefined ? normalizeMcpNumber(rawDrinks) : 3;
    const drinksPerPerson =
        drinksNum !== undefined && drinksNum >= 1 && drinksNum <= 15 ? drinksNum : 3;

    const rawServiceType = pickString([raw], ['serviceType', 'tipoServicio', 'service', 'tipo']);
    let serviceType: 'event' | 'direct' = 'event';
    if (rawServiceType) {
        const norm = normalizeMcpServiceType(rawServiceType);
        if (norm === 'event' || norm === 'direct') {
            serviceType = norm;
        }
    }

    const rawDispenser = pickString([raw], ['dispenser', 'dispensador', 'formato']);
    const dispenser = rawDispenser ? normalizeMcpDispenser(rawDispenser) : undefined;

    const rawItems = pickField(raw, ['items', 'productos', 'variedades', 'cocteles']);
    let items: RawMcpItem[] | undefined;
    if (rawItems !== undefined) {
        const itemsRes = normalizeMcpItems(rawItems);
        if (itemsRes.error !== null) {
            return { ok: false, error: itemsRes.error };
        }
        items = itemsRes.items;
    }

    return {
        ok: true,
        data: {
            guests: Math.round(guestsNum),
            drinksPerPerson,
            serviceType,
            comuna: pickString([raw], ['comuna', 'commune', 'city']),
            dispenser,
            items,
        },
    };
}

export function normalizeAvailabilityArgs(raw: AnyRecord):
    | {
          ok: true;
          data: {
              date: string;
              endDate?: string;
              dispenser: 'portatil' | 'muro';
              kegCount?: number;
          };
      }
    | { ok: false; error: string } {
    const rawDate = pickString([raw], ['date', 'fecha', 'eventDate', 'fechaEvento']);
    const date = normalizeMcpDateTime(rawDate).date;
    if (!date) {
        return { ok: false, error: 'Indica una fecha válida en formato YYYY-MM-DD (ej. "2027-01-10").' };
    }

    const rawEnd = pickString([raw], ['endDate', 'fechaFin']);
    let endDate: string | undefined;
    if (rawEnd) {
        endDate = normalizeMcpDateTime(rawEnd).date;
        if (!endDate) {
            return { ok: false, error: 'Fecha final inválida. Usa formato YYYY-MM-DD.' };
        }
    }

    const rawDispenser = pickString([raw], ['dispenser', 'dispensador', 'formato']);
    const dispenser = rawDispenser ? (normalizeMcpDispenser(rawDispenser) ?? 'portatil') : 'portatil';

    const rawKegCount = pickField(raw, ['kegCount', 'barriles', 'cantidadBarriles']);
    const kegNum = rawKegCount !== undefined ? normalizeMcpNumber(rawKegCount) : undefined;
    const kegCount =
        kegNum !== undefined && kegNum >= 1 && kegNum <= 50 ? Math.round(kegNum) : undefined;

    return {
        ok: true,
        data: { date, endDate, dispenser, kegCount },
    };
}

export function normalizeCatalogArgs(raw: AnyRecord): {
    category?: string;
    serviceType: 'event' | 'direct' | 'all';
    search?: string;
    comuna?: string;
} {
    const rawService = pickString([raw], ['serviceType', 'tipoServicio', 'service', 'tipo']);
    const serviceType = (rawService ? normalizeMcpServiceType(rawService) : undefined) ?? 'all';
    return {
        category: pickString([raw], ['category', 'categoria']),
        serviceType,
        search: pickString([raw], ['search', 'buscar', 'query', 'filtro']),
        comuna: pickString([raw], ['comuna', 'commune', 'city']),
    };
}

export function normalizeGetActiveQuoteArgs(raw: AnyRecord): {
    token?: string;
    phone?: string;
    email?: string;
} {
    const rawToken = pickString([raw], ['token', 'url', 'enlace', 'link']);
    return {
        token: rawToken ? extractQuoteToken(rawToken) : undefined,
        phone: pickString([raw], ['phone', 'telefono', 'celular']),
        email: normalizeMcpEmail(pickString([raw], ['email', 'correo', 'mail'])),
    };
}

export function normalizeCancelDraftQuoteArgs(raw: AnyRecord): {
    token?: string;
    phone?: string;
    email?: string;
    reason: string;
} {
    const rawToken = pickString([raw], ['token', 'url', 'enlace', 'link', 'codigo', 'code']);
    const rawReason = pickString([raw], ['reason', 'motivo', 'razon', 'comentario', 'note']);
    return {
        token: rawToken ? extractQuoteToken(rawToken) : undefined,
        phone: pickString([raw], ['phone', 'telefono', 'celular']),
        email: normalizeMcpEmail(pickString([raw], ['email', 'correo', 'mail'])),
        reason: rawReason?.slice(0, 300) || 'Cliente desistió por WhatsApp',
    };
}

export function normalizeCreateDirectSaleArgs(
    raw: AnyRecord,
    ctx: { contactPhone?: string } = {}
):
    | {
          ok: true;
          data: {
              client: {
                  firstName: string;
                  lastName: string;
                  email?: string;
                  phone?: string;
                  address: string;
                  region?: string;
                  comuna: string;
                  otherComuna?: string;
                  comments?: string;
              };
              event: {
                  date: string;
                  startTime?: string;
              };
              items: RawMcpItem[];
              comments?: string;
              ctwaClid?: string;
              fbc?: string;
              fbp?: string;
          };
      }
    | { ok: false; error: string } {
    const clientObj = asRecord(pickField(raw, ['client', 'cliente']));
    const eventObj = asRecord(pickField(raw, ['event', 'evento', 'delivery', 'despacho']));

    const rawItems = pickField(raw, ['items', 'productos', 'variedades', 'barriles']);
    const itemsRes = normalizeMcpItems(rawItems);
    if (itemsRes.error !== null) {
        return { ok: false, error: itemsRes.error };
    }

    const { firstName, lastName } = normalizeMcpClientName({
        firstName: pickString([clientObj, raw], ['firstName', 'nombreCliente']),
        lastName: pickString([clientObj, raw], ['lastName', 'apellido']) ?? '',
        name: pickString([clientObj, raw], ['name', 'nombre', 'fullName']),
    });

    const rawDate = pickString([eventObj, raw], ['date', 'fecha', 'deliveryDate', 'fechaEntrega']);
    const parsedDate = normalizeMcpDateTime(rawDate);
    if (!parsedDate.date) {
        return { ok: false, error: 'Falta la fecha de entrega en formato YYYY-MM-DD.' };
    }

    const startTime =
        pickString([eventObj, raw], ['startTime', 'hora', 'horaEntrega']) ?? parsedDate.time;
    const rawPhone = pickString([clientObj, raw], ['phone', 'telefono', 'celular']) ?? ctx.contactPhone;

    return {
        ok: true,
        data: {
            client: {
                firstName,
                lastName,
                email: normalizeMcpEmail(pickString([clientObj, raw], ['email', 'correo', 'mail'])),
                ...(rawPhone ? { phone: rawPhone } : {}),
                address: pickString([clientObj, eventObj, raw], ['address', 'direccion']) ?? '',
                region: pickString([clientObj, raw], ['region']),
                comuna: pickString([clientObj, eventObj, raw], ['comuna', 'commune', 'city']) ?? '',
                otherComuna: pickString([clientObj, raw], ['otherComuna', 'otraComuna']),
                comments: pickString([clientObj, raw], ['comments', 'comentarios']),
            },
            event: {
                date: parsedDate.date,
                ...(startTime ? { startTime } : {}),
            },
            items: itemsRes.items,
            comments: pickString([raw], ['comments', 'comentarios']),
            ctwaClid: pickString([raw], ['ctwaClid']),
            fbc: pickString([raw], ['fbc']),
            fbp: pickString([raw], ['fbp']),
        },
    };
}
