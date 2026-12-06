import { describe, expect, it } from 'vitest';
import {
    getPostgrestSearchTokens,
    matchesSearchTerms,
    normalizeSearchText,
} from '@/lib/utils';

describe('searchUtils', () => {
    it('normalizes accents, uppercase, and extra whitespace', () => {
        expect(normalizeSearchText('  José   Peña  ')).toBe('jose pena');
        expect(normalizeSearchText('ÑUÑOA')).toBe('nunoa');
        expect(normalizeSearchText('Piña Colada')).toBe('pina colada');
        expect(normalizeSearchText('')).toBe('');
        expect(normalizeSearchText(null)).toBe('');
    });

    it('extracts safe PostgREST search tokens without diacritics or wildcards', () => {
        expect(getPostgrestSearchTokens('José Pérez (Maipú)')).toEqual([
            'jose',
            'perez',
            'maipu',
        ]);
        expect(getPostgrestSearchTokens('a,b.c%d_e')).toEqual(['a', 'b', 'c', 'd', 'e']);
        expect(getPostgrestSearchTokens('1 2 3 4 5 6')).toEqual(['1', '2', '3', '4', '5']);
    });

    it('matches multi-word queries regardless of accents or word order', () => {
        expect(matchesSearchTerms('jose perez', 'José', 'Pérez', 'Maipú')).toBe(true);
        expect(matchesSearchTerms('perez maipu', 'José Pérez', 'Maipú')).toBe(true);
        expect(matchesSearchTerms('José', 'Jose Gonzalez')).toBe(true);
        expect(matchesSearchTerms('nunoa', 'Ñuñoa')).toBe(true);
        expect(matchesSearchTerms('david', 'Emolio Cofre')).toBe(false);
        expect(matchesSearchTerms('   ', 'Cualquier texto')).toBe(true);
    });
});
