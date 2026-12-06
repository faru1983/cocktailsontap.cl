import { describe, expect, it } from 'vitest';
import {
    addBusinessDays,
    addCalendarDays,
    calculateDirectSaleSchedule,
    calculateOffsetReadyDate,
    formatDateYMD,
} from '@/lib/businessDays';

describe('businessDays', () => {
    it('suma días corridos y días hábiles correctamente', () => {
        // 2026-12-04 es viernes
        expect(formatDateYMD(addCalendarDays('2026-12-04', 2))).toBe('2026-12-06');
        expect(formatDateYMD(addBusinessDays('2026-12-04', 2))).toBe('2026-12-08');
    });

    it('calcula anticipación en días hábiles desde fin de semana entrando el lunes', () => {
        // 2026-12-06 es domingo -> entra lunes 07 + 2 hábiles = miércoles 09
        const ready = calculateOffsetReadyDate({
            baseDate: '2026-12-06',
            offsetDays: 2,
            offsetMode: 'business',
        });
        expect(formatDateYMD(ready)).toBe('2026-12-09');
    });

    it('aplica hora de corte en día hábil', () => {
        // Lunes 2026-12-07 15:00 CLT (18:00 UTC en verano -03) con corte 14:00 -> corre a martes 08 + 1 hábil = miércoles 09
        const afterCutoff = new Date('2026-12-07T18:00:00Z');
        const readyAfter = calculateOffsetReadyDate({
            baseDate: afterCutoff,
            offsetDays: 1,
            offsetMode: 'business',
            cutoffEnabled: true,
            cutoffTime: '14:00',
        });
        expect(formatDateYMD(readyAfter)).toBe('2026-12-09');

        const beforeCutoff = new Date('2026-12-07T15:00:00Z'); // 12:00 CLT
        const readyBefore = calculateOffsetReadyDate({
            baseDate: beforeCutoff,
            offsetDays: 1,
            offsetMode: 'business',
            cutoffEnabled: true,
            cutoffTime: '14:00',
        });
        expect(formatDateYMD(readyBefore)).toBe('2026-12-08');
    });

    it('calcula itinerario Blue Express respetando días de tránsito Lun–Vie vs Lun–Sáb', () => {
        // Base miércoles 2026-12-02, +2 hábiles despacho viernes 2026-12-04
        const monFri = calculateDirectSaleSchedule({
            baseDate: '2026-12-02',
            productionBusinessDays: 2,
            transitMinDays: 1,
            transitMaxDays: 2,
            deliveryDaysMode: 'mon_fri',
        });
        expect(monFri.dispatchDate).toBe('2026-12-04');
        expect(monFri.deliveryMinDate).toBe('2026-12-07'); // lunes

        const monSat = calculateDirectSaleSchedule({
            baseDate: '2026-12-02',
            productionBusinessDays: 2,
            transitMinDays: 1,
            transitMaxDays: 2,
            deliveryDaysMode: 'mon_sat',
        });
        expect(monSat.dispatchDate).toBe('2026-12-04');
        expect(monSat.deliveryMinDate).toBe('2026-12-05'); // sábado
    });
});
