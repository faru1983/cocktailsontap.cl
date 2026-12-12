import { describe, it, expect } from 'vitest';
import { normalizeMetaCityForHash, normalizeMetaNameForHash } from '@/lib/services/metaCapiService';
import { normalizeFBUserData } from '@/lib/fpixel';

describe('Meta CAPI & Pixel EMQ normalization alignment', () => {
    it('normalizes Chilean cities identically between CAPI and Pixel (no spaces, accents or punctuation)', () => {
        const samples = [
            ['Las Condes', 'lascondes'],
            ['Ñuñoa', 'nunoa'],
            ['Peñalolén', 'penalolen'],
            ['Viña del Mar', 'vinadelmar'],
            ['Estación Central', 'estacioncentral'],
            ['San José de Maipo', 'sanjosedemaipo'],
        ] as const;

        for (const [raw, expected] of samples) {
            expect(normalizeMetaCityForHash(raw)).toBe(expected);
            expect(normalizeFBUserData({ ct: raw }).ct).toBe(expected);
        }
    });

    it('normalizes first/last names identically between CAPI and Pixel', () => {
        expect(normalizeMetaNameForHash('  José-María  ')).toBe('josemaria');
        expect(normalizeFBUserData({ fn: '  José-María  ' }).fn).toBe('josemaria');
        expect(normalizeMetaNameForHash('Álvarez O’Higgins')).toBe('alvarez ohiggins');
        expect(normalizeFBUserData({ ln: 'Álvarez O’Higgins' }).ln).toBe('alvarez ohiggins');
    });
});
