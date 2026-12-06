import { describe, expect, it } from 'vitest';
import {
    BLUE_EXPRESS_HOME_RATES,
    barrelsFromLiters,
    formatBlueExpressPacks,
    quoteBlueExpressHome,
    splitBlueExpressPacks,
} from '@/lib/blueExpress';

describe('blueExpress', () => {
    it('convierte litros a barriles de 5L correctamente', () => {
        expect(barrelsFromLiters(0)).toBe(0);
        expect(barrelsFromLiters(5)).toBe(1);
        expect(barrelsFromLiters(15)).toBe(3);
    });

    it('arma paquetes M (1 barril) y L (2 a 4 barriles) de forma óptima', () => {
        expect(splitBlueExpressPacks(0)).toEqual({ m: 0, l: 0 });
        expect(splitBlueExpressPacks(1)).toEqual({ m: 1, l: 0 });
        expect(splitBlueExpressPacks(2)).toEqual({ m: 0, l: 1 });
        expect(splitBlueExpressPacks(4)).toEqual({ m: 0, l: 1 });
        expect(splitBlueExpressPacks(5)).toEqual({ m: 1, l: 1 });
        expect(formatBlueExpressPacks(splitBlueExpressPacks(5))).toBe('1× L + 1× M');
    });

    it('calcula tarifa domicilio por zona y paquetes', () => {
        const q1 = quoteBlueExpressHome(1, 'misma_zona');
        expect(q1.cost).toBe(BLUE_EXPRESS_HOME_RATES.misma_zona.M);

        const q5 = quoteBlueExpressHome(5, 'centro');
        expect(q5.cost).toBe(BLUE_EXPRESS_HOME_RATES.centro.L + BLUE_EXPRESS_HOME_RATES.centro.M);

        const q2Ext = quoteBlueExpressHome(2, 'extremo');
        expect(q2Ext.cost).toBe(BLUE_EXPRESS_HOME_RATES.extremo.L);
    });
});
