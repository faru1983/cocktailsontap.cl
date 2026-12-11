import { describe, expect, it } from 'vitest';
import {
    calculateSmartConfig,
    calculateSummaryData,
    getSizeLiters,
    isEventBarrelCompatibleWithDispenser,
    resolveEventMinLiters,
} from '@/lib/wizardLogic';
import { BLUE_EXPRESS_HOME_RATES } from '@/lib/blueExpress';
import type { CocktailForWizard, Comuna, WizardState } from '@/lib/types';

const makeComuna = (overrides: Partial<Comuna> = {}): Comuna => ({
    name: 'Providencia',
    cost: 0,
    directSaleDeliveryCost: 0,
    freeFrom: null,
    isActive: true,
    regionId: 'r-rm',
    regionCode: 'RM',
    regionName: 'Región Metropolitana',
    regionShortName: 'Metropolitana',
    regionCost: null,
    regionDirectSaleDeliveryCost: null,
    regionFreeFrom: null,
    regionEventMinPortatilLiters: null,
    regionEventMinMuroLiters: null,
    shippingCarrier: 'own',
    blueExpressZone: 'misma_zona',
    regionShippingCarrier: 'own',
    regionBlueExpressZone: 'misma_zona',
    blueExpressRates: BLUE_EXPRESS_HOME_RATES,
    ...overrides,
});

const makeCocktail = (overrides: Partial<CocktailForWizard> = {}): CocktailForWizard => ({
    id: 'p-1',
    name: 'Mojito',
    category: 'Cocktails',
    desc: 'Clásico',
    image: '',
    prices: {
        '5L': { price: 80000, offerPrice: 69990, sizeValue: 5, unit: 'L', unitId: null, isDisposable: false },
        '10L': { price: 130000, offerPrice: 109990, sizeValue: 10, unit: 'L', unitId: null, isDisposable: false },
        '20L': { price: 210000, offerPrice: 169900, sizeValue: 20, unit: 'L', unitId: null, isDisposable: false },
        '30L': { price: 290000, offerPrice: 239990, sizeValue: 30, unit: 'L', unitId: null, isDisposable: false },
        '5L - Desechable': { price: 65000, offerPrice: 49990, sizeValue: 5, unit: 'L', unitId: null, isDisposable: true },
    },
    ...overrides,
});

const baseState = (overrides: Partial<WizardState> = {}): WizardState => ({
    step: 1,
    serviceType: 'event',
    consumption: { guests: 30, drinksPerPerson: 2 },
    dispenser: 'portatil',
    expandedCocktailId: null,
    expandedCategoryId: '',
    selections: [],
    eventData: {
        type: 'Cumpleaños',
        otherType: '',
        date: '2026-12-20',
        startTime: '20:00',
        pickupDate: '2026-12-21',
        pickupTime: '12:00 a 14:00',
    },
    contact: {
        firstName: 'Test',
        lastName: 'User',
        email: 'test@example.com',
        phone: '+56912345678',
        address: 'Av. Providencia 1234',
        comuna: 'Providencia',
        otherComuna: '',
        region: 'RM',
        comments: '',
    },
    ...overrides,
});

describe('wizardLogic', () => {
    it('extrae litros de labels de tamaño y valida compatibilidad con dispensador', () => {
        expect(getSizeLiters('5L')).toBe(5);
        expect(getSizeLiters('10L')).toBe(10);
        expect(getSizeLiters('5L Desechable')).toBe(5);
        expect(getSizeLiters('Servicio')).toBe(0);

        expect(isEventBarrelCompatibleWithDispenser(10, 'portatil')).toBe(true);
        expect(isEventBarrelCompatibleWithDispenser(20, 'portatil')).toBe(false);
        expect(isEventBarrelCompatibleWithDispenser(20, 'muro')).toBe(true);
        expect(isEventBarrelCompatibleWithDispenser(10, 'muro')).toBe(false);
    });

    it('resuelve mínimos por región y cae en los globales si es null', () => {
        const rm = makeComuna();
        const valpo = makeComuna({
            name: 'Viña del Mar',
            regionCode: 'V',
            regionName: 'Valparaíso',
            regionShortName: 'Valparaíso',
            regionEventMinPortatilLiters: 20,
            regionEventMinMuroLiters: 80,
        });

        expect(resolveEventMinLiters({ comunaName: 'Providencia', comunas: [rm, valpo] })).toEqual({
            minPortatilLiters: 10,
            minMuroLiters: 60,
        });
        expect(resolveEventMinLiters({ comunaName: 'Viña del Mar', comunas: [rm, valpo] })).toEqual({
            minPortatilLiters: 20,
            minMuroLiters: 80,
        });
    });

    it('calcula smart config respetando formatos compatibles y mínimo', () => {
        const portatil = calculateSmartConfig(25, 2, false, 'portatil');
        expect(portatil.liters).toBeGreaterThanOrEqual(10);
        expect(portatil.counts?.[20]).toBe(0);
        expect(portatil.counts?.[30]).toBe(0);

        const muro = calculateSmartConfig(80, 2, false, 'muro');
        expect(muro.liters).toBeGreaterThanOrEqual(60);
        expect(muro.counts?.[5]).toBe(0);
        expect(muro.counts?.[10]).toBe(0);
    });

    it('calcula totales de evento con Muro ($50.000 instalación) y envío gratis sobre freeFrom en litros', () => {
        const cocktail = makeCocktail();
        const comuna = makeComuna({ cost: 15000, freeFrom: 50 });
        const summary = calculateSummaryData(
            baseState({
                dispenser: 'muro',
                selections: [{ id: cocktail.id, size: '30L', quantity: 2 }],
            }),
            [cocktail],
            [comuna]
        );

        expect(summary.totalLiters).toBe(60);
        expect(summary.canHaveMuro).toBe(true);
        expect(summary.canHavePortatil).toBe(false);
        expect(summary.installationCost).toBe(50000);
        expect(summary.shippingCost).toBe(0);
        expect(summary.totalOfferPrice).toBe(479980);
        expect(summary.totalPrice).toBe(479980 + 50000);
    });

    it('calcula costo adicional de vasos PET desechables ($200 c/u) precargando invitados y soportando edición manual sin afectar envío gratis', () => {
        const cocktail = makeCocktail();
        const comuna = makeComuna({ cost: 20000, freeFrom: 200000 });

        // 1. Por defecto con 200 invitados y vasos desechables (sin cantidad explícita) -> 200 * $200 = $40.000
        const withDefaultQty = calculateSummaryData(
            baseState({
                consumption: { guests: 200, drinksPerPerson: 2 },
                selections: [{ id: cocktail.id, size: '10L', quantity: 1 }], // 109.990 (< 200.000 freeFrom)
                eventData: {
                    type: 'Cumpleaños',
                    otherType: '',
                    date: '2026-12-20',
                    startTime: '20:00',
                    pickupDate: '2026-12-21',
                    pickupTime: '12:00 a 14:00',
                    glasswareType: 'disposable_pet',
                },
            }),
            [cocktail],
            [comuna]
        );

        expect(withDefaultQty.glasswareQuantity).toBe(200);
        expect(withDefaultQty.glasswareCost).toBe(40000);
        expect(withDefaultQty.shippingCost).toBe(20000); // envío gratis se evalúa solo sobre cócteles
        expect(withDefaultQty.totalPrice).toBe(109990 + 20000 + 40000);

        // 2. Cantidad editada manualmente a 250 vasos -> 250 * $200 = $50.000
        const withManualQty = calculateSummaryData(
            baseState({
                consumption: { guests: 200, drinksPerPerson: 2 },
                selections: [{ id: cocktail.id, size: '10L', quantity: 1 }],
                eventData: {
                    type: 'Cumpleaños',
                    otherType: '',
                    date: '2026-12-20',
                    startTime: '20:00',
                    pickupDate: '2026-12-21',
                    pickupTime: '12:00 a 14:00',
                    glasswareType: 'disposable_pet',
                    glasswareQuantity: 250,
                },
            }),
            [cocktail],
            [comuna]
        );

        expect(withManualQty.glasswareQuantity).toBe(250);
        expect(withManualQty.glasswareCost).toBe(50000);
        expect(withManualQty.totalPrice).toBe(109990 + 20000 + 50000);

        // 3. Vasos reutilizables -> $0
        const withReusable = calculateSummaryData(
            baseState({
                consumption: { guests: 200, drinksPerPerson: 2 },
                selections: [{ id: cocktail.id, size: '10L', quantity: 1 }],
                eventData: {
                    type: 'Cumpleaños',
                    otherType: '',
                    date: '2026-12-20',
                    startTime: '20:00',
                    pickupDate: '2026-12-21',
                    pickupTime: '12:00 a 14:00',
                    glasswareType: 'reusable',
                    glasswareQuantity: 250,
                },
            }),
            [cocktail],
            [comuna]
        );

        expect(withReusable.glasswareQuantity).toBe(0);
        expect(withReusable.glasswareCost).toBe(0);
        expect(withReusable.totalPrice).toBe(109990 + 20000);
    });
});
