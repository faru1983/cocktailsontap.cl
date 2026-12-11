'use client';

import { useState, useCallback, useMemo, useEffect } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import type { CocktailForWizard, Comuna, WizardState, WizardSelection } from '@/lib/types';
import { DEFAULT_REGION_CODE } from '@/lib/types';
import { calculateSmartConfig, calculateSummaryData, buildWhatsAppMessage, getWhatsAppUrl, isEventBarrelSizeLabelCompatible } from '@/lib/wizardLogic';
import { getMinDateString } from '@/lib/wizardLogic';
import { isValidPhoneE164 } from '@/lib/phone';
import { MURO_MIN_LITERS, PORTATIL_MIN_LITERS } from '@/lib/config';

export { calculateSmartConfig };

// No persistence key needed as we revert to start-over on refresh

const INITIAL_STATE: WizardState = {
    step: 1,
    serviceType: '',
    eventData: {
        type: '',
        otherType: '',
        date: '',
        startTime: '',
        pickupDate: '',
        pickupTime: '',
        glasswareType: '',
        glasswareQuantity: 0,
    },
    consumption: {
        guests: 0,
        drinksPerPerson: 0,
    },
    contact: {
        firstName: '',
        lastName: '',
        email: '',
        phone: '',
        address: '',
        region: DEFAULT_REGION_CODE,
        comuna: '',
        otherComuna: '',
        comments: '',
    },
    selections: [],
    dispenser: '',
    expandedCocktailId: null,
    expandedCategoryId: '',
};

export function useWizard(cocktails: CocktailForWizard[], comunas: Comuna[], categories: string[], initialServiceType: '' | 'event' | 'direct' = '') {
    const searchParams = useSearchParams();
    const router = useRouter();
    const pathname = usePathname();

    // Obtener el paso inicial de la URL si existe, de lo contrario usar 1
    const urlStep = useMemo(() => {
        const step = parseInt(searchParams.get('step') || '1', 10);
        return isNaN(step) ? 1 : step;
    }, [searchParams]);

    const [state, setState] = useState<WizardState>({
        ...INITIAL_STATE,
        serviceType: initialServiceType,
        dispenser: initialServiceType === 'direct' ? 'desechable' : '',
        step: urlStep
    });

    // Seguridad: Si se refresca la página en un paso > 1, pero no hay datos (estado inicial), volver al paso 1
    useEffect(() => {
        if (state.step > 1) {
            const isMissingCriticalData = state.serviceType === 'event' 
                ? state.consumption.guests === 0
                : !state.eventData.date.trim();

            if (isMissingCriticalData) {
                // Forzar redirección al paso 1
                const params = new URLSearchParams(searchParams.toString());
                params.set('step', '1');
                router.replace(`${pathname}?${params.toString()}`);
                setState(prev => ({ ...prev, step: 1 }));
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []); // Solo al montar

    // Sincronizar el estado interno si la URL cambia (ej: botón Atrás del navegador)
    useEffect(() => {
        if (urlStep !== state.step) {
            setState(prev => ({ ...prev, step: urlStep }));
        }
    }, [urlStep, state.step]);

    const initCategory = useCallback((cats: string[]) => {
        if (cats.length > 0) setState(prev => ({ ...prev, expandedCategoryId: prev.expandedCategoryId || cats[0] }));
    }, []);

    const updateEventData = useCallback(<K extends keyof WizardState['eventData']>(key: K, value: WizardState['eventData'][K]) => {
        setState((prev) => ({ ...prev, eventData: { ...prev.eventData, [key]: value } }));
    }, []);

    const updateConsumption = useCallback((key: keyof WizardState['consumption'], value: number) => {
        setState((prev) => ({ ...prev, consumption: { ...prev.consumption, [key]: value } }));
    }, []);

    const updateDeliveryEstimate = useCallback((estimate: WizardState['deliveryEstimate']) => {
        setState((prev) => ({ ...prev, deliveryEstimate: estimate }));
    }, []);

    const updateContact = useCallback((key: keyof WizardState['contact'], value: string) => {
        setState((prev) => ({ ...prev, contact: { ...prev.contact, [key]: value } }));
    }, []);

    const updateQuantity = useCallback((id: string, size: string, delta: number, variant?: string | null) => {
        setState((prev) => {
            const normVar = variant ?? null;
            const idx = prev.selections.findIndex((s) => s.id === id && s.size === size && (s.variant ?? null) === normVar);
            let next: WizardSelection[];
            if (idx >= 0) {
                next = [...prev.selections];
                next[idx] = { ...next[idx], quantity: next[idx].quantity + delta };
                if (next[idx].quantity <= 0) next.splice(idx, 1);
            } else if (delta > 0) {
                next = [...prev.selections, { id, size, quantity: 1, ...(normVar ? { variant: normVar } : {}) }];
            } else {
                next = prev.selections;
            }
            return { ...prev, selections: next };
        });
    }, []);

    const setSelections = useCallback((selections: WizardSelection[]) => {
        setState((prev) => ({ ...prev, selections }));
    }, []);

    const toggleCocktail = useCallback((id: string) => {
        setState((prev) => ({ ...prev, expandedCocktailId: prev.expandedCocktailId === id ? null : id }));
    }, []);

    const toggleCategory = useCallback((id: string) => {
        setState((prev) => ({ ...prev, expandedCategoryId: prev.expandedCategoryId === id ? '' : id }));
    }, []);

    const updateServiceType = useCallback((type: 'event' | 'direct') => {
        setState((prev) => ({ 
            ...prev,
            ...INITIAL_STATE,
            serviceType: type, 
            dispenser: type === 'direct' ? 'desechable' : '',
            step: 1
        }));
        
        const params = new URLSearchParams(searchParams.toString());
        params.set('step', '1');
        router.push(`${pathname}?${params.toString()}`, { scroll: false });
        
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, [searchParams, router, pathname]);

    const updateDispenser = useCallback((id: 'portatil' | 'muro' | 'desechable') => {
        setState((prev) => {
            let newSelections = prev.selections;
            if (id === 'muro') {
                newSelections = newSelections.filter(s => isEventBarrelSizeLabelCompatible(s.size, 'muro'));
            }
            if (id === 'portatil') {
                newSelections = newSelections.filter(s => isEventBarrelSizeLabelCompatible(s.size, 'portatil'));
            }
            return { ...prev, dispenser: id, selections: newSelections };
        });
    }, []);

    const goToStep = useCallback((step: number, opts?: { mode?: 'cotizacion' | 'reserva' | null }) => {
        setState((prev) => ({ ...prev, step }));
        
        // Actualizar URL
        const params = new URLSearchParams(searchParams.toString());
        params.set('step', step.toString());
        if (opts?.mode) {
            params.set('mode', opts.mode);
        } else {
            params.delete('mode');
        }
        router.push(`${pathname}?${params.toString()}`, { scroll: false });
        
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }, [searchParams, router, pathname]);

    const reset = useCallback(() => {
        setState({ 
            ...INITIAL_STATE, 
            serviceType: initialServiceType, 
            dispenser: initialServiceType === 'direct' ? 'desechable' : '', 
            expandedCategoryId: categories[0] || '' 
        });
        router.push(pathname); // Limpiar query params
    }, [categories, initialServiceType, router, pathname]);

    function validateStep(step: number): { valid: boolean; message?: string } {
        if (step === 0) {
            if (!state.serviceType) return { valid: false, message: 'Selecciona una modalidad para continuar.' };
        }
        if (step === 1) {
            if (state.serviceType === 'event') {
                if (state.consumption.guests < 1) return { valid: false, message: 'Indica la cantidad de invitados para tu evento.' };
            } else {
                const e = state.eventData;
                if (!e.date.trim()) return { valid: false, message: 'Indica la fecha de entrega.' };
            }
        }
        if (step === 2) {
            if (state.serviceType === 'event') {
                if (state.consumption.drinksPerPerson < 1) return { valid: false, message: 'Indica la cantidad de cócteles por persona.' };
            }
        }
        if (step === 3) {
            // Propuesta sugerida (pantalla informativa)
            return { valid: true };
        }
        if (step === 4) {
            if (state.serviceType === 'event' && !state.dispenser) {
                return { valid: false, message: 'Selecciona un formato de dispensador.' };
            }
        }
        if (step === 5) {
            // Catálogo: validar mínimo de litros en evento
            if (state.serviceType === 'event') {
                const totalLiters = state.selections.reduce((sum, sel) => {
                    const product = cocktails.find(p => p.id === sel.id);
                    const selectedPrice = product?.prices?.[sel.size];
                    const sizeValue = selectedPrice?.sizeValue ?? 0;
                    return sum + (sizeValue > 0 ? sizeValue * sel.quantity : 0);
                }, 0);

                const minRequired = state.dispenser === 'muro' ? MURO_MIN_LITERS : PORTATIL_MIN_LITERS;
                if (totalLiters < minRequired) {
                    return {
                        valid: false,
                        message: `El pedido mínimo es de ${minRequired} litros para ${state.dispenser === 'muro' ? 'el Muro de Coctelería' : 'el Dispensador Portátil'}.`
                    };
                }
            }
        }
        if (step === 6 || step === 50) {
            // Formulario final de Checkout (Datos de contacto + Fecha y Temática para eventos)
            if (state.serviceType === 'event') {
                const e = state.eventData;
                const minAllowedDate = getMinDateString(1);
                if (!e.date.trim()) return { valid: false, message: 'Indica la fecha de tu evento.' };
                if (e.date < minAllowedDate) {
                    return { valid: false, message: 'La fecha del evento debe ser desde mañana en adelante.' };
                }
                if (!e.type.trim()) return { valid: false, message: 'Selecciona la temática del evento.' };
                if (e.type === 'Otro' && !e.otherType.trim()) return { valid: false, message: 'Especifica la temática del evento.' };
            }
            const c = state.contact;
            if (!c.firstName.trim()) return { valid: false, message: 'El nombre es obligatorio.' };
            if (!c.lastName.trim()) return { valid: false, message: 'El apellido es obligatorio.' };
            if (!c.email.trim()) return { valid: false, message: 'El email es obligatorio para enviarte el resumen de la cotización.' };
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email)) {
                return { valid: false, message: 'El formato del email no es válido.' };
            }
            if (!isValidPhoneE164(c.phone)) {
                return { valid: false, message: 'Ingresa un celular válido (ej: +56 9 1234 5678).' };
            }
            if (!c.comuna.trim()) return { valid: false, message: 'Selecciona la comuna.' };
        }
        return { valid: true };
    }

    // Delegate to pure business logic functions
    const calculateSummaryDataBound = useCallback(
        () => calculateSummaryData(state, cocktails, comunas),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [state, cocktails, comunas]
    );

    /** URL lista para `<a href>` — no usar window.open (lo bloquean los browsers). */
    function getWhatsAppQuoteUrl(token?: string) {
        const data = calculateSummaryData(state, cocktails, comunas);
        return getWhatsAppUrl(buildWhatsAppMessage(state, data, token));
    }

    return {
        state, updateEventData, updateConsumption, updateContact,
        updateQuantity, setSelections, toggleCocktail, toggleCategory, goToStep, reset,
        validateStep, calculateSummaryData: calculateSummaryDataBound, calculateSmartConfig, getWhatsAppQuoteUrl,
        initCategory, updateDispenser, updateServiceType, updateDeliveryEstimate
    };
}
