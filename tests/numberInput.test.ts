import { describe, expect, it } from 'vitest';
import {
    clampNumber,
    computeClpCaretPosition,
    formatClpInput,
    formatDecimalDisplay,
    parseClpInput,
    parseDecimalDraft,
    parseIntegerDraft,
    sanitizeDecimalDraft,
    sanitizeIntegerDraft,
} from '@/lib/numberInput';

describe('formatClpInput', () => {
    it('formatea montos con puntos de miles chilenos', () => {
        expect(formatClpInput(0)).toBe('0');
        expect(formatClpInput(500)).toBe('500');
        expect(formatClpInput(1000)).toBe('1.000');
        expect(formatClpInput(10000)).toBe('10.000');
        expect(formatClpInput(150000)).toBe('150.000');
        expect(formatClpInput(1250990)).toBe('1.250.990');
    });

    it('respeta emptyZero y valores nulos/indefinidos', () => {
        expect(formatClpInput(0, { emptyZero: true })).toBe('');
        expect(formatClpInput(null)).toBe('');
        expect(formatClpInput(undefined)).toBe('');
        expect(formatClpInput(Number.NaN)).toBe('');
    });
});

describe('parseClpInput', () => {
    it('acepta montos con o sin puntos y texto pegado', () => {
        expect(parseClpInput('10000')).toBe(10000);
        expect(parseClpInput('10.000')).toBe(10000);
        expect(parseClpInput('1.250.000')).toBe(1250000);
        expect(parseClpInput('$ 150.000')).toBe(150000);
        expect(parseClpInput('$150.000 CLP')).toBe(150000);
        expect(parseClpInput('150,000')).toBe(150000);
        expect(parseClpInput('$ 150.000,00')).toBe(150000);
    });

    it('normaliza ceros a la izquierda y vacíos', () => {
        expect(parseClpInput('0')).toBe(0);
        expect(parseClpInput('000')).toBe(0);
        expect(parseClpInput('05000')).toBe(5000);
        expect(parseClpInput('')).toBeNull();
        expect(parseClpInput('   ')).toBeNull();
        expect(parseClpInput('abc')).toBeNull();
    });

    it('respeta el tope máximo configurado', () => {
        expect(parseClpInput('500000', { max: 100000 })).toBe(100000);
    });
});

describe('computeClpCaretPosition', () => {
    it('mantiene el cursor en el dígito correcto al insertar en medio', () => {
        // "105.000" -> insertar "2" tras "105" produce prevRaw="1052.000", caret=4, next="1.052.000"
        expect(computeClpCaretPosition('1052.000', 4, '1.052.000')).toBe(5);
    });

    it('coloca el cursor correctamente al reemplazar un cero inicial', () => {
        // Campo en "0", usuario escribe "5" -> prevRaw="05", caret=2, next="5"
        expect(computeClpCaretPosition('05', 2, '5')).toBe(1);
    });

    it('maneja vacío y cursor al inicio', () => {
        expect(computeClpCaretPosition('', 0, '')).toBe(0);
        expect(computeClpCaretPosition('.052.000', 0, '52.000')).toBe(0);
    });
});

describe('enteros (sanitizeIntegerDraft / parseIntegerDraft)', () => {
    it('permite vacío y elimina ceros iniciales redundantes', () => {
        expect(sanitizeIntegerDraft('')).toBe('');
        expect(sanitizeIntegerDraft('0')).toBe('0');
        expect(sanitizeIntegerDraft('00')).toBe('0');
        expect(sanitizeIntegerDraft('05')).toBe('5');
        expect(sanitizeIntegerDraft('12abc3')).toBe('123');
        expect(parseIntegerDraft('')).toBeNull();
        expect(parseIntegerDraft('05')).toBe(5);
    });
});

describe('decimales (sanitizeDecimalDraft / parseDecimalDraft / formatDecimalDisplay)', () => {
    it('acepta coma y punto como separador decimal y permite borrar', () => {
        expect(sanitizeDecimalDraft('')).toBe('');
        expect(sanitizeDecimalDraft('0,5')).toBe('0,5');
        expect(sanitizeDecimalDraft('0.5')).toBe('0.5');
        expect(sanitizeDecimalDraft('05,25')).toBe('5,25');
        expect(sanitizeDecimalDraft('1,2,3')).toBe('1,23');
        expect(sanitizeDecimalDraft('1.2.3')).toBe('1.23');
        expect(sanitizeDecimalDraft('1,2345', { maxDecimals: 2 })).toBe('1,23');
    });

    it('parsea correctamente a número JS o null', () => {
        expect(parseDecimalDraft('')).toBeNull();
        expect(parseDecimalDraft(',')).toBeNull();
        expect(parseDecimalDraft('.')).toBeNull();
        expect(parseDecimalDraft('1,5')).toBe(1.5);
        expect(parseDecimalDraft('1.5')).toBe(1.5);
        expect(parseDecimalDraft(',5')).toBe(0.5);
        expect(parseDecimalDraft('0')).toBe(0);
    });

    it('formatea y acota valores correctamente', () => {
        expect(formatDecimalDisplay(1.5)).toBe('1.5');
        expect(formatDecimalDisplay(0, { emptyZero: true })).toBe('');
        expect(formatDecimalDisplay(1.23456, { maxDecimals: 2 })).toBe('1.23');
        expect(clampNumber(-5, 0, 100)).toBe(0);
        expect(clampNumber(150, 0, 100)).toBe(100);
        expect(clampNumber(42, 0, 100)).toBe(42);
    });
});
