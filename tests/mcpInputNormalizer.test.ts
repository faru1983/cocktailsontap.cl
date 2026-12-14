import { describe, expect, it } from 'vitest';
import {
    findComunaMatch,
    findComunaAlternatives,
    normalizeAvailabilityArgs,
    normalizeCalculateProposalArgs,
    normalizeCatalogArgs,
    normalizeCreateEventQuoteArgs,
    normalizeGetActiveQuoteArgs,
    normalizeCancelDraftQuoteArgs,
    normalizeMcpItems,
    normalizeUpdateEventQuoteArgs,
} from '@/lib/mcp/mcpInputNormalizer';

describe('mcpInputNormalizer', () => {
    it('rescata fecha y hora juntas en el caso real de Xime e ignora campos sobrantes', () => {
        const res = normalizeCreateEventQuoteArgs(
            {
                lead_id: 'a49689b2-a6db-4dc5-be7e-4e1a6c559324',
                total_estimado: 179980,
                client: {
                    firstName: 'Xime',
                    email: 'Jimenahernaez363@gmail.com ',
                    comuna: 'La Florida',
                    etiqueta_extra: 'whatsapp',
                },
                event: {
                    type: 'Despedida',
                    date: '2027-01-10 16:30',
                },
                consumption: {
                    guests: '35 personas',
                    drinksPerPerson: '2',
                },
                dispenser: 'Dispensador Portátil',
                items: [
                    { productId: 'Mojito Tradicional', size: 10, quantity: 1 },
                    { nombre: 'Sangría', litros: '5 litros', cantidad: '1' },
                ],
            },
            { contactPhone: '+56942193595' }
        );

        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.data.event.date).toBe('2027-01-10');
        expect(res.data.event.startTime).toBe('16:30');
        expect(res.data.client.email).toBe('jimenahernaez363@gmail.com');
        expect(res.data.client.phone).toBe('+56942193595');
        expect(res.data.consumption?.guests).toBe(35);
        expect(res.data.consumption?.drinksPerPerson).toBe(2);
        expect(res.data.dispenser).toBe('portatil');
        expect(res.data.items).toEqual([
            { productId: 'Mojito Tradicional', size: '10L', quantity: 1 },
            { productId: 'Sangría', size: '5L', quantity: 1 },
        ]);
    });

    it('acepta payload completamente plano y en español con fechas DD/MM/YYYY', () => {
        const res = normalizeCreateEventQuoteArgs({
            nombre: 'Paola Andrea',
            correo: 'paola@example.com',
            comuna: 'Providencia',
            fecha: '15/02/2027 20:00',
            invitados: '50',
            tragosPorPersona: '2,5',
            dispensador: 'Muro Blanco',
            tipo: 'Matrimonio',
            productos: [
                { coctel: 'Aperol Spritz', formato: '20 litros', unidades: 1 },
                '2x Mojito Frambuesa 5L',
            ],
            notas_internas: 'ignorar',
        });

        expect(res.ok).toBe(true);
        if (!res.ok) return;
        expect(res.data.client.firstName).toBe('Paola');
        expect(res.data.client.lastName).toBe('Andrea');
        expect(res.data.event.date).toBe('2027-02-15');
        expect(res.data.event.startTime).toBe('20:00');
        expect(res.data.dispenser).toBe('muro');
        expect(res.data.consumption?.guests).toBe(50);
        expect(res.data.consumption?.drinksPerPerson).toBe(2.5);
        expect(res.data.items).toEqual([
            { productId: 'Aperol Spritz', size: '20L', quantity: 1 },
            { productId: 'Mojito Frambuesa', size: '5L', quantity: 2 },
        ]);
    });

    it('reemplaza nombre de 1 letra por Cliente en cotizaciones borrador y reporta faltantes claros', () => {
        const okShort = normalizeCreateEventQuoteArgs({
            client: { firstName: 'X', email: 'x@example.com', comuna: 'Ñuñoa' },
            event: { date: '2027-03-01' },
            items: [{ variedad: 'Pisco Sour', tamano: '10' }],
        });
        expect(okShort.ok).toBe(true);
        if (okShort.ok) {
            expect(okShort.data.client.firstName).toBe('Cliente');
        }

        const missingEmail = normalizeCreateEventQuoteArgs({
            client: { firstName: 'Carlos', comuna: 'Santiago' },
            event: { date: '2027-03-01' },
            items: [{ nombre: 'Mojito Tradicional', litros: 10 }],
        });
        expect(missingEmail.ok).toBe(false);
        if (!missingEmail.ok) {
            expect(missingEmail.error).toContain('correo electrónico');
        }
    });

    it('normaliza ítems en distintos formatos (objeto único, JSON string o claves variadas)', () => {
        const fromSingle = normalizeMcpItems({ producto: 'Ramazzotti Spritz', tamaño: 10, variante: 'Normal' });
        expect(fromSingle.error).toBeNull();
        expect(fromSingle.items).toEqual([
            { productId: 'Ramazzotti Spritz', size: '10L', quantity: 1, variant: 'Normal' },
        ]);

        const fromJson = normalizeMcpItems('[{"coctel":"Caipiriña","litros":"5L"}]');
        expect(fromJson.error).toBeNull();
        expect(fromJson.items).toEqual([{ productId: 'Caipiriña', size: '5L', quantity: 1 }]);
    });

    it('normaliza calculate_event_proposal, update_event_quote, availability, catalog y get_active_quote', () => {
        const calc = normalizeCalculateProposalArgs({
            invitados: '80',
            tragosPorPersona: '2',
            tipoServicio: 'eventos',
            dispensador: 'Portátil',
            extra_ia: true,
        });
        expect(calc.ok).toBe(true);
        if (calc.ok) {
            expect(calc.data.guests).toBe(80);
            expect(calc.data.serviceType).toBe('event');
            expect(calc.data.dispenser).toBe('portatil');
        }

        const upd = normalizeUpdateEventQuoteArgs({
            url: 'https://cocktailsontap.cl/cotizar/abc123token',
            fecha: '2027-04-10T18:00:00Z',
            invitados: '40',
        });
        expect(upd.ok).toBe(true);
        if (upd.ok) {
            expect(upd.data.token).toBe('abc123token');
            expect(upd.data.eventDate).toBe('2027-04-10');
            expect(upd.data.guests).toBe(40);
        }

        const avail = normalizeAvailabilityArgs({ fecha: '2027-01-10 16:30', barriles: '3' });
        expect(avail.ok).toBe(true);
        if (avail.ok) {
            expect(avail.data.date).toBe('2027-01-10');
            expect(avail.data.kegCount).toBe(3);
        }

        const cat = normalizeCatalogArgs({ tipoServicio: 'desechables', buscar: 'mojito' });
        expect(cat.serviceType).toBe('direct');
        expect(cat.search).toBe('mojito');

        const active = normalizeGetActiveQuoteArgs({
            enlace: 'https://cocktailsontap.cl/cotizar/tok999',
            correo: 'TEST@Example.com',
        });
        expect(active.token).toBe('tok999');
        expect(active.email).toBe('test@example.com');
    });

    it('detecta comunas escritas separadas o juntas (ej. Casa Blanca -> Casablanca, ViñaDelMar -> Viña del Mar)', () => {
        const comunas = [
            { id: '1', name: 'Casablanca' },
            { id: '2', name: 'Viña del Mar' },
            { id: '3', name: 'San Pedro' },
            { id: '4', name: 'Santiago' },
        ];

        expect(findComunaMatch(comunas, 'Casa Blanca')?.id).toBe('1');
        expect(findComunaMatch(comunas, 'casa blanca, Valparaíso')?.id).toBe('1');
        expect(findComunaMatch(comunas, 'ViñaDelMar')?.id).toBe('2');
        expect(findComunaMatch(comunas, 'San Pedro de Melipilla')?.id).toBe('3');
        expect(findComunaMatch(comunas, 'Santiago Centro')?.id).toBe('4');
    });

    it('marca como ambigua la comuna cuando el nombre corto choca con otra comuna (Florida -> La Florida / Florida)', () => {
        const comunas = [
            { id: 'bio', name: 'Florida' },
            { id: 'rm', name: 'La Florida' },
            { id: 'paine', name: 'Paine' },
            { id: 'torres', name: 'Torres del Paine' },
            { id: 'nuble', name: 'Pinto' },
            { id: 'maria', name: 'María Pinto' },
            { id: 'prov', name: 'Providencia' },
        ];

        expect(findComunaAlternatives(comunas, 'Florida').map((c) => c.id)).toEqual(['bio', 'rm']);
        expect(findComunaAlternatives(comunas, 'Pinto').map((c) => c.id)).toEqual(['nuble', 'maria']);
        expect(findComunaAlternatives(comunas, 'Paine').map((c) => c.id)).toEqual(['paine', 'torres']);
        expect(findComunaAlternatives(comunas, 'La Florida')).toEqual([]);
        expect(findComunaAlternatives(comunas, 'Florida, Región del Biobío').map((c) => c.id)).toEqual(['bio', 'rm']);
        expect(findComunaAlternatives(comunas, 'Providencia')).toEqual([]);
        expect(findComunaAlternatives(comunas, 'Ñuñoa')).toEqual([]);
    });

    it('normaliza argumentos de cancel_event_quote_draft con alias en español y motivo por defecto', () => {
        const res = normalizeCancelDraftQuoteArgs({
            enlace: 'https://cocktailsontap.cl/cotizar/abc123xyz',
            celular: '+56 9 8888 7777',
            correo: 'CLIENTE@Test.CL',
            motivo: 'Se suspendió la fiesta',
        });
        expect(res.token).toBe('abc123xyz');
        expect(res.phone).toBe('+56 9 8888 7777');
        expect(res.email).toBe('cliente@test.cl');
        expect(res.reason).toBe('Se suspendió la fiesta');

        const fallback = normalizeCancelDraftQuoteArgs({ codigo: 'tok777' });
        expect(fallback.token).toBe('tok777');
        expect(fallback.reason).toBe('Cliente desistió por WhatsApp');
    });
});
