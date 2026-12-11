import { describe, expect, it } from 'vitest';
import {
    DEFAULT_AGENDA_CHECKLIST_CONFIG,
    calculateOrderBreakdown,
    type AgendaProductCatalogItem,
    type AgendaQuoteInput,
} from '@/lib/agendaChecklist';

const catalog = new Map<string, AgendaProductCatalogItem>([
    ['p-mojito', { id: 'p-mojito', name: 'Mojito', categoryName: 'Cocktails', isActive: true, hideFromRecipes: false }],
    ['p-sour', { id: 'p-sour', name: 'Pisco Sour', categoryName: 'Cocktails', isActive: true, hideFromRecipes: false }],
    ['p-sangria', { id: 'p-sangria', name: 'Sangría', categoryName: 'Cocktails', isActive: true, hideFromRecipes: false }],
    ['p-spritz', { id: 'p-spritz', name: 'Aperol Spritz', categoryName: 'Cocktails', isActive: true, hideFromRecipes: false }],
]);

const makeQuote = (overrides: Partial<AgendaQuoteInput> = {}): AgendaQuoteInput => ({
    id: 'q-1',
    token: 'tok-1',
    status: 'confirmed',
    service_type: 'event',
    dispenser: 'portatil',
    glassware_type: 'disposable_pet',
    event_date: '2026-12-20',
    start_time: '20:00',
    pickup_date: '2026-12-21',
    pickup_time: '12:00 a 14:00',
    client_name: 'Cliente',
    client_lastname: 'Test',
    client_phone: '+56912345678',
    client_address: 'Av 1',
    comuna_name: 'Providencia',
    comuna_other: null,
    region_name: 'Metropolitana',
    guests: 40,
    comments: null,
    total_price: 200000,
    total_liters: 15,
    payments: [],
    dispatch_mode: null,
    dispatch_carrier_name: null,
    dispatch_tracking_number: null,
    quote_items: [],
    ...overrides,
});

describe('agendaChecklist', () => {
    it('calcula vasos PET por invitados y equipos para dispensador portátil', () => {
        const res = calculateOrderBreakdown(
            makeQuote({
                guests: 35,
                quote_items: [
                    { id: 'i1', product_id: 'p-mojito', product_name: 'Mojito', size: '10L', size_value: 10, quantity: 1, is_disposable: false, variant: null },
                    { id: 'i2', product_id: 'p-sour', product_name: 'Pisco Sour', size: '5L', size_value: 5, quantity: 1, is_disposable: false, variant: null },
                ],
            }),
            DEFAULT_AGENDA_CHECKLIST_CONFIG,
            catalog
        );

        expect(res.totalLiters).toBe(15);
        expect(res.totalKegs).toBe(2);
        expect(res.equipment.dispensers).toBe(1);
        expect(res.glasses.pet360).toBe(35);
        expect(res.iceFrappeKg).toBeGreaterThan(0);
        expect(res.iceCuboKg).toBe(0);
        expect(res.iceDispenserKg).toBe(6);
    });

    it('unifica Sangría + Copas en copa_480 cuando son reutilizables sin otros cócteles de vaso', () => {
        const res = calculateOrderBreakdown(
            makeQuote({
                guests: 50,
                glassware_type: 'reusable',
                quote_items: [
                    { id: 'i1', product_id: 'p-sangria', product_name: 'Sangría', size: '10L', size_value: 10, quantity: 1, is_disposable: false, variant: null },
                    { id: 'i2', product_id: 'p-spritz', product_name: 'Aperol Spritz', size: '10L', size_value: 10, quantity: 1, is_disposable: false, variant: null },
                ],
            }),
            DEFAULT_AGENDA_CHECKLIST_CONFIG,
            catalog
        );

        expect(res.glasses.copa480).toBe(50);
        expect(res.glasses.vaso450).toBe(0);
    });

    it('usa glassware_quantity exacto para vasos PET desechables cuando está definido', () => {
        const res = calculateOrderBreakdown(
            makeQuote({
                guests: 200,
                glassware_type: 'disposable_pet',
                glassware_quantity: 250,
                quote_items: [
                    {
                        id: 'i-1',
                        product_id: 'p-mojito',
                        product_name: 'Mojito',
                        size: '10L',
                        size_value: 10,
                        quantity: 2,
                        is_disposable: false,
                        variant: null,
                    },
                ],
            }),
            DEFAULT_AGENDA_CHECKLIST_CONFIG,
            catalog
        );

        expect(res.glasses.mode).toBe('disposable_pet');
        expect(res.glasses.pet360).toBe(250);
    });
});
