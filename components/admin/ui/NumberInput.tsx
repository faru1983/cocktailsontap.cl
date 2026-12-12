'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
    clampNumber,
    formatDecimalDisplay,
    parseDecimalDraft,
    parseIntegerDraft,
    sanitizeDecimalDraft,
    sanitizeIntegerDraft,
} from '@/lib/numberInput';

export interface NumberInputProps
    extends Omit<
        React.InputHTMLAttributes<HTMLInputElement>,
        'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'
    > {
    /** Modo entero (invitados, barriles, días) o decimal (stock, recetas, reglas). */
    mode?: 'integer' | 'decimal';
    /** Valor numérico controlado. */
    value?: number | null;
    /** Valor numérico inicial en modo no controlado (FormData o edición inline). */
    defaultValue?: number | null;
    /** Callback en vivo mientras el usuario escribe (`null` cuando queda vacío). */
    onValueChange?: (value: number | null) => void;
    /** Callback al salir del campo o presionar Enter si `commitOnEnter`. */
    onCommit?: (value: number | null) => void;
    /** Callback al presionar Escape (cancela la edición sin disparar `onCommit`). */
    onCancel?: () => void;
    /** Si es true, presionar Enter dispara `blur()` para guardar inline. */
    commitOnEnter?: boolean;
    /**
     * Qué hacer al salir del campo (`blur`) si quedó vacío:
     * - `'zero'` (default): fija `0`.
     * - `'min'`: fija `min ?? 0`.
     * - `'null'`: mantiene `null` (vacío).
     * - `'revert'`: restaura el valor previo al foco.
     */
    emptyBehavior?: 'zero' | 'min' | 'null' | 'revert';
    /** Si es true y el valor en reposo es `0`, muestra vacío para dejar visible el placeholder. */
    emptyZero?: boolean;
    /** Mínimo aplicado al salir del campo y en validación nativa del formulario. */
    min?: number;
    /** Máximo aplicado al salir del campo. */
    max?: number;
    /** Cantidad máxima de decimales permitidos en `mode="decimal"`. */
    maxDecimals?: number;
    /** Ref opcional hacia el `<input>` visible. */
    inputRef?: React.Ref<HTMLInputElement>;
}

function assignRef<T>(ref: React.Ref<T> | undefined, node: T | null) {
    if (!ref) return;
    if (typeof ref === 'function') {
        ref(node);
    } else {
        (ref as React.MutableRefObject<T | null>).current = node;
    }
}

export default function NumberInput(props: NumberInputProps) {
    const hasValueProp = Object.prototype.hasOwnProperty.call(props, 'value');
    const {
        mode = 'integer',
        value,
        defaultValue = null,
        onValueChange,
        onCommit,
        onCancel,
        commitOnEnter = false,
        emptyBehavior = 'zero',
        emptyZero = false,
        min,
        max,
        maxDecimals,
        name,
        required,
        inputRef,
        onFocus,
        onBlur,
        onKeyDown,
        className,
        ...rest
    } = props;

    const innerRef = useRef<HTMLInputElement | null>(null);
    const preFocusValueRef = useRef<number | null>(hasValueProp ? (value ?? null) : (defaultValue ?? null));
    const cancelledRef = useRef(false);

    const [uncontrolledValue, setUncontrolledValue] = useState<number | null>(defaultValue ?? null);
    const [isFocused, setIsFocused] = useState(false);
    const [focusedDraft, setFocusedDraft] = useState<string>(() =>
        formatDecimalDisplay(hasValueProp ? value : defaultValue, { emptyZero, maxDecimals })
    );

    const numericValue = hasValueProp ? (value ?? null) : uncontrolledValue;
    const restingDisplay = formatDecimalDisplay(numericValue, { emptyZero, maxDecimals });
    const displayValue = isFocused ? focusedDraft : restingDisplay;

    const parseDraft = (raw: string): number | null =>
        mode === 'decimal' ? parseDecimalDraft(raw) : parseIntegerDraft(raw);

    // Validación nativa cuando el campo participa en un `<form>` con `min`/`max`
    useEffect(() => {
        const el = innerRef.current;
        if (!el) return;
        const current = isFocused
            ? mode === 'decimal'
                ? parseDecimalDraft(focusedDraft)
                : parseIntegerDraft(focusedDraft)
            : numericValue;
        if (current !== null && min !== undefined && current < min) {
            el.setCustomValidity(`Ingresa un valor mínimo de ${min}`);
        } else if (current !== null && max !== undefined && current > max) {
            el.setCustomValidity(`Ingresa un valor máximo de ${max}`);
        } else {
            el.setCustomValidity('');
        }
    }, [focusedDraft, isFocused, numericValue, min, max, mode]);

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
        cancelledRef.current = false;
        preFocusValueRef.current = numericValue;
        setFocusedDraft(restingDisplay);
        setIsFocused(true);
        onFocus?.(e);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const sanitized =
            mode === 'decimal'
                ? sanitizeDecimalDraft(e.target.value, { maxDecimals })
                : sanitizeIntegerDraft(e.target.value);
        setFocusedDraft(sanitized);
        const parsed = parseDraft(sanitized);
        if (!hasValueProp) {
            setUncontrolledValue(parsed);
        }
        onValueChange?.(parsed);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        const el = e.currentTarget;

        if (e.key === 'Escape' && onCancel) {
            e.preventDefault();
            cancelledRef.current = true;
            const prev = preFocusValueRef.current;
            setFocusedDraft(formatDecimalDisplay(prev, { emptyZero, maxDecimals }));
            if (!hasValueProp) setUncontrolledValue(prev);
            setIsFocused(false);
            onCancel();
            el.blur();
            return;
        }

        if (e.key === 'Enter' && commitOnEnter) {
            if (!e.nativeEvent.isComposing) {
                e.preventDefault();
                el.blur();
            }
            return;
        }

        onKeyDown?.(e);
    };

    const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
        setIsFocused(false);
        if (cancelledRef.current) {
            cancelledRef.current = false;
            onBlur?.(e);
            return;
        }

        const parsed = parseDraft(focusedDraft);
        let finalValue: number | null;
        if (parsed === null) {
            if (emptyBehavior === 'null') {
                finalValue = null;
            } else if (emptyBehavior === 'revert') {
                finalValue = preFocusValueRef.current;
            } else if (emptyBehavior === 'min') {
                finalValue = min ?? 0;
            } else {
                finalValue = min !== undefined && min > 0 ? min : 0;
            }
        } else {
            finalValue = clampNumber(parsed, min, max);
        }

        if (!hasValueProp) {
            setUncontrolledValue(finalValue);
        }
        if (finalValue !== parsed) {
            onValueChange?.(finalValue);
        }
        onCommit?.(finalValue);
        onBlur?.(e);
    };

    const hiddenValue = (() => {
        const current = isFocused ? parseDraft(focusedDraft) : numericValue;
        return current === null ? '' : String(current);
    })();

    return (
        <>
            <input
                {...rest}
                ref={(node) => {
                    innerRef.current = node;
                    assignRef(inputRef, node);
                }}
                type="text"
                inputMode={mode === 'decimal' ? 'decimal' : 'numeric'}
                autoComplete="off"
                spellCheck={false}
                required={required}
                value={displayValue}
                onFocus={handleFocus}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                onBlur={handleBlur}
                className={className ? `${className} tabular-nums` : 'tabular-nums'}
            />
            {name ? <input type="hidden" name={name} value={hiddenValue} /> : null}
        </>
    );
}
