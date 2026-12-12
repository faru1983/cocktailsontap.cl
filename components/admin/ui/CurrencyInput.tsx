'use client';

import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    clampNumber,
    computeClpCaretPosition,
    DEFAULT_MAX_CLP,
    formatClpInput,
    parseClpInput,
} from '@/lib/numberInput';

export interface CurrencyInputProps
    extends Omit<
        React.InputHTMLAttributes<HTMLInputElement>,
        'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max'
    > {
    /** Valor numérico controlado (CLP entero puro). Pasar `null` o `undefined` para vacío. */
    value?: number | null;
    /** Valor numérico inicial en modo no controlado (formularios FormData o edición inline). */
    defaultValue?: number | null;
    /** Se dispara mientras el usuario escribe (número puro o `null` si dejó el campo vacío). */
    onValueChange?: (value: number | null) => void;
    /** Se dispara al confirmar (al salir del campo o presionar Enter si `commitOnEnter`). */
    onCommit?: (value: number | null) => void;
    /** Se dispara al presionar Escape (cancela la edición sin ejecutar `onCommit`). */
    onCancel?: () => void;
    /** Si es true, presionar Enter confirma haciendo `blur()` (ideal en edición inline). */
    commitOnEnter?: boolean;
    /**
     * Comportamiento al salir del campo (`blur`) cuando quedó vacío:
     * - `'zero'` (default): fija `0` (o `min` si `min > 0`).
     * - `'null'`: mantiene `null` (vacío).
     * - `'revert'`: restaura el valor previo al foco.
     */
    emptyBehavior?: 'zero' | 'null' | 'revert';
    /** Si es true y el valor en reposo es `0`, muestra vacío para dejar visible el placeholder. */
    emptyZero?: boolean;
    /** Mínimo aplicado al salir del campo y en validación nativa del formulario. */
    min?: number;
    /** Máximo permitido al escribir y al salir (default `999.999.999`). */
    max?: number;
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

export default function CurrencyInput(props: CurrencyInputProps) {
    const hasValueProp = Object.prototype.hasOwnProperty.call(props, 'value');
    const {
        value,
        defaultValue = null,
        onValueChange,
        onCommit,
        onCancel,
        commitOnEnter = false,
        emptyBehavior = 'zero',
        emptyZero = false,
        min = 0,
        max = DEFAULT_MAX_CLP,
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
    const pendingCaretRef = useRef<number | null>(null);
    const preFocusValueRef = useRef<number | null>(hasValueProp ? (value ?? null) : (defaultValue ?? null));
    const cancelledRef = useRef(false);

    const [uncontrolledValue, setUncontrolledValue] = useState<number | null>(defaultValue ?? null);
    const [isFocused, setIsFocused] = useState(false);
    const [focusedDraft, setFocusedDraft] = useState<string>(() =>
        formatClpInput(hasValueProp ? value : defaultValue, { emptyZero })
    );

    const numericValue = hasValueProp ? (value ?? null) : uncontrolledValue;
    const restingDisplay = formatClpInput(numericValue, { emptyZero });
    const displayValue = isFocused ? focusedDraft : restingDisplay;

    // Restaurar la posición del cursor de forma síncrona tras el render del texto formateado
    useLayoutEffect(() => {
        if (!isFocused || pendingCaretRef.current === null) return;
        const el = innerRef.current;
        if (el && document.activeElement === el) {
            const pos = Math.min(pendingCaretRef.current, el.value.length);
            try {
                el.setSelectionRange(pos, pos);
            } catch {
                // Algunos navegadores bloquean setSelectionRange en estados transitorios
            }
        }
        pendingCaretRef.current = null;
    }, [focusedDraft, isFocused]);

    // Validación nativa para formularios `<form>` cuando `min > 0` (ej. monto > 0 en gastos/pagos)
    useEffect(() => {
        const el = innerRef.current;
        if (!el) return;
        const currentParsed = isFocused ? parseClpInput(focusedDraft, { max }) : numericValue;
        if (currentParsed !== null && min !== undefined && currentParsed < min) {
            el.setCustomValidity(`Ingresa un monto mínimo de $${formatClpInput(min)}`);
        } else {
            el.setCustomValidity('');
        }
    }, [focusedDraft, isFocused, numericValue, min, max]);

    const applyRawChange = (raw: string, caret: number | null) => {
        const parsed = parseClpInput(raw, { max });
        if (parsed === null) {
            pendingCaretRef.current = 0;
            setFocusedDraft('');
            if (!hasValueProp) setUncontrolledValue(null);
            onValueChange?.(null);
            return;
        }
        const formatted = formatClpInput(parsed);
        pendingCaretRef.current = computeClpCaretPosition(raw, caret, formatted);
        setFocusedDraft(formatted);
        if (!hasValueProp) setUncontrolledValue(parsed);
        onValueChange?.(parsed);
    };

    const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
        cancelledRef.current = false;
        preFocusValueRef.current = numericValue;
        setFocusedDraft(restingDisplay);
        setIsFocused(true);
        onFocus?.(e);
    };

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        applyRawChange(e.target.value, e.target.selectionStart);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        const el = e.currentTarget;

        if (e.key === 'Escape' && onCancel) {
            e.preventDefault();
            cancelledRef.current = true;
            const prev = preFocusValueRef.current;
            setFocusedDraft(formatClpInput(prev, { emptyZero }));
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

        // Si el usuario presiona Backspace justo después de un punto separador ("10.|000"),
        // borramos el dígito anterior al punto para que no se sienta "trabado" en el punto.
        if (
            e.key === 'Backspace' &&
            el.selectionStart !== null &&
            el.selectionStart === el.selectionEnd &&
            el.selectionStart > 1 &&
            el.value[el.selectionStart - 1] === '.'
        ) {
            e.preventDefault();
            const pos = el.selectionStart;
            const nextRaw = el.value.slice(0, pos - 2) + el.value.slice(pos - 1);
            applyRawChange(nextRaw, pos - 2);
            return;
        }

        // Si presiona Delete justo antes de un punto separador ("10|.000"),
        // borramos el dígito siguiente al punto.
        if (
            e.key === 'Delete' &&
            el.selectionStart !== null &&
            el.selectionStart === el.selectionEnd &&
            el.selectionStart < el.value.length - 1 &&
            el.value[el.selectionStart] === '.'
        ) {
            e.preventDefault();
            const pos = el.selectionStart;
            const nextRaw = el.value.slice(0, pos + 1) + el.value.slice(pos + 2);
            applyRawChange(nextRaw, pos);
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

        const parsed = parseClpInput(focusedDraft, { max });
        let finalValue: number | null;
        if (parsed === null) {
            if (emptyBehavior === 'null') {
                finalValue = null;
            } else if (emptyBehavior === 'revert') {
                finalValue = preFocusValueRef.current;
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
        const current = isFocused ? parseClpInput(focusedDraft, { max }) : numericValue;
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
                inputMode="numeric"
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
