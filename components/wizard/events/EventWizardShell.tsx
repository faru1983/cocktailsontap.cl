'use client';

import { useState, useEffect, useMemo } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useWizard } from '@/hooks/useWizard';
import { AlertCircle, ArrowLeft, RotateCcw } from 'lucide-react';
import type { CocktailForWizard, EventType, Comuna, Region } from '@/lib/types';
import { createQuote } from '@/app/actions/createQuote';
import { validateConfirmNowState } from '@/lib/confirmNowValidation';
import { calculateLiveQuoterSuggestion } from '@/lib/wizardLogic';
import { MURO_MIN_LITERS } from '@/lib/config';

import EventStepGuests from './EventStepGuests';
import EventStepDrinks from './EventStepDrinks';
import EventStepProposal from './EventStepProposal';
import EventWizardCatalog from './EventWizardCatalog';
import EventWizardCheckoutModal from './EventWizardCheckoutModal';
import EventStepQuickQuote from './EventStepQuickQuote';
import EventWizardReserveFlow from './EventWizardReserveFlow';
import EventWizardSuccess from './EventWizardSuccess';
import { getClientMetaAttribution } from '@/lib/attribution';

interface Props {
    cocktails: CocktailForWizard[];
    eventTypes: EventType[];
    comunas: Comuna[];
    regions: Region[];
    categories: string[];
    initialServiceType?: '' | 'event' | 'direct';
}

type SendStatus = 'idle' | 'saving' | 'saved' | 'error';

export default function EventWizardShell({
    cocktails,
    eventTypes,
    comunas,
    regions,
    categories,
    initialServiceType,
}: Props) {
    const router = useRouter();
    const searchParams = useSearchParams();
    const wizard = useWizard(cocktails, comunas, categories, initialServiceType);
    const { state, updateConsumption, updateDispenser, goToStep } = wizard;

    const [validationError, setValidationError] = useState('');
    const [sendStatus, setSendStatus] = useState<SendStatus>('idle');
    const [quoteToken, setQuoteToken] = useState<string | null>(null);
    const [quoteStatus, setQuoteStatus] = useState<string | null>(null);
    const [saveError, setSaveError] = useState('');
    const [isModalOpen, setIsModalOpen] = useState(false);

    useEffect(() => {
        wizard.initCategory(categories);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [categories]);

    // Flujo de 5 pasos sincronizados con URL (?step=1..5 y ?step=5&mode=cotizacion|reserva):
    // 1: Invitados
    // 2: Tragos p/p
    // 3: Propuesta Sugerida + Formato Dispensador
    // 4: Catálogo de Cócteles
    // 5: Datos finales (Cotización o Reserva paso a paso)
    const currentStep = Math.min(5, Math.max(1, state.step));
    const urlMode = searchParams.get('mode') === 'reserva' ? 'reserva' : 'cotizacion';
    const progress = (currentStep / 5) * 100;

    useEffect(() => {
        setValidationError('');
        if (sendStatus === 'error') {
            setSendStatus('idle');
            setSaveError('');
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentStep, urlMode, state.selections, isModalOpen]);

    // Protección: si alguien entra a step=5 sin selecciones, devolver al catálogo (step 4)
    useEffect(() => {
        if (currentStep === 5 && state.selections.length === 0 && state.consumption.guests > 0) {
            goToStep(4);
        }
    }, [currentStep, state.selections.length, state.consumption.guests, goToStep]);

    const suggestedLiters = useMemo(() => {
        const res = calculateLiveQuoterSuggestion(
            state.consumption.guests,
            state.consumption.drinksPerPerson
        );
        return res.recommendedLiters;
    }, [state.consumption.guests, state.consumption.drinksPerPerson]);

    const handleNextFromGuests = (guestsOverride?: number) => {
        const guests = guestsOverride !== undefined ? guestsOverride : state.consumption.guests;
        if (guests < 1) {
            setValidationError('Indica la cantidad de invitados para tu evento.');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        if (guestsOverride !== undefined) {
            updateConsumption('guests', guestsOverride);
        }
        setValidationError('');
        goToStep(2);
    };

    const handleNextFromDrinks = (drinksOverride?: number) => {
        const drinks =
            drinksOverride !== undefined ? drinksOverride : state.consumption.drinksPerPerson;
        if (drinks < 1) {
            setValidationError('Indica la cantidad de cócteles por persona.');
            window.scrollTo({ top: 0, behavior: 'smooth' });
            return;
        }
        if (drinksOverride !== undefined) {
            updateConsumption('drinksPerPerson', drinksOverride);
        }
        setValidationError('');
        goToStep(3);
    };

    const handleNextFromProposal = (dispenserOverride?: 'portatil' | 'muro') => {
        const nextDispenser =
            dispenserOverride ||
            (state.dispenser && state.dispenser !== 'desechable'
                ? state.dispenser
                : suggestedLiters >= MURO_MIN_LITERS
                  ? 'muro'
                  : 'portatil');
        updateDispenser(nextDispenser);
        setValidationError('');
        goToStep(4);
    };

    const handleOpenCheckout = () => {
        setValidationError('');
        setIsModalOpen(true);
    };

    const handleSubmitEvent = async (confirmNow: boolean) => {
        const resultVal = wizard.validateStep(6);
        if (!resultVal.valid) {
            setValidationError(resultVal.message ?? '');
            return;
        }
        if (confirmNow) {
            const confirmErr = validateConfirmNowState(state);
            if (confirmErr) {
                setValidationError(confirmErr);
                return;
            }
        }

        setSendStatus('saving');
        setSaveError('');
        setQuoteToken(null);
        setQuoteStatus(null);

        const attribution = getClientMetaAttribution();
        const result = await createQuote({
            state,
            confirmNow,
            fbc: attribution.fbc,
            fbp: attribution.fbp,
        });

        if (result.success && result.token) {
            setQuoteToken(result.token);
            setQuoteStatus(result.status || (confirmNow ? 'confirmed' : 'draft'));
            setSendStatus('saved');
            setIsModalOpen(false);
            const q =
                result.status === 'confirmed'
                    ? result.purchaseReportedByCrm
                        ? '?new=true&confirmed=1&crm_purchase=1'
                        : '?new=true&confirmed=1'
                    : '?new=true';
            router.push(`/cotizar/${result.token}${q}`);
        } else {
            setSaveError(result.error ?? 'Error guardando la cotización.');
            setSendStatus('error');
        }
    };

    const handleReset = () => {
        setSendStatus('idle');
        setQuoteToken(null);
        setQuoteStatus(null);
        setValidationError('');
        setIsModalOpen(false);
        wizard.reset();
        window.location.href = '/cotizar';
    };

    const handleRestartEventos = () => {
        setSendStatus('idle');
        setQuoteToken(null);
        setQuoteStatus(null);
        setValidationError('');
        setIsModalOpen(false);
        wizard.reset();
        window.location.href = '/eventos';
    };

    const handleBackStep = () => {
        if (currentStep > 1) {
            goToStep(currentStep - 1);
        } else {
            handleReset();
        }
    };

    return (
        <div className="flex flex-col min-h-[600px] relative">
            {/* Header / Navegación Superior */}
            <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 mb-4 flex items-center justify-between">
                <button
                    type="button"
                    onClick={handleBackStep}
                    className="group inline-flex items-center gap-2.5 text-brand-text-muted no-underline font-semibold text-xs sm:text-sm transition-all hover:text-primary bg-transparent border-none p-0 cursor-pointer"
                >
                    <div className="p-2 sm:p-2.5 rounded-full bg-white border border-brand-border group-hover:border-primary/30 group-hover:bg-primary/5 transition-all shadow-sm group-hover:shadow-md">
                        <ArrowLeft className="w-4 h-4 text-brand-text-muted group-hover:text-primary transition-transform group-hover:-translate-x-0.5" />
                    </div>
                    <span className="border-b border-transparent group-hover:border-primary/30 pb-0.5">
                        {currentStep === 1 && 'Volver al inicio'}
                        {currentStep === 2 && 'Cambiar invitados'}
                        {currentStep === 3 && 'Cambiar tragos p/p'}
                        {currentStep === 4 && 'Volver a propuesta'}
                        {currentStep === 5 && 'Volver al catálogo'}
                    </span>
                </button>

                {currentStep > 1 && (
                    <button
                        type="button"
                        onClick={handleRestartEventos}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-text-muted hover:text-brand-text transition-colors cursor-pointer bg-transparent border-none p-0"
                    >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Reiniciar</span>
                    </button>
                )}
            </div>

            {/* Progress Bar Dinámica (5 pasos) */}
            <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 mb-6">
                <div className="bg-brand-border h-2 w-full rounded-full overflow-hidden shadow-inner">
                    <div
                        className="h-full bg-gradient-to-r from-primary via-[#f4a261] to-primary transition-all duration-700 ease-in-out relative origin-left"
                        style={{ width: `${progress}%` }}
                    >
                        <div className="absolute inset-0 bg-white/20 animate-pulse" />
                    </div>
                </div>
            </div>

            {/* Content Area */}
            <div className="w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-2 md:py-6 flex-1">
                {validationError && (
                    <div className="bg-red-50 border border-red-200 text-red-600 rounded-2xl px-5 py-4 mb-8 font-semibold flex items-center gap-4 text-[0.95rem] shadow-sm animate-slide-up max-w-2xl mx-auto">
                        <div className="p-2 bg-red-100 rounded-lg">
                            <AlertCircle className="w-5 h-5" />
                        </div>
                        <span className="flex-1">{validationError}</span>
                    </div>
                )}

                {sendStatus === 'error' && saveError && (
                    <div className="bg-amber-50 border border-amber-200 text-amber-800 rounded-2xl px-5 py-4 mb-6 text-[0.9rem] animate-slide-up max-w-2xl mx-auto">
                        <strong>Nota:</strong> {saveError}
                        <div className="mt-3">
                            <a
                                href={wizard.getWhatsAppQuoteUrl()}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#25D366] hover:bg-[#128c7e] text-white text-xs font-black no-underline transition-all active:scale-95"
                            >
                                Enviar por WhatsApp
                            </a>
                        </div>
                    </div>
                )}

                <div className="animate-fade-in pb-12">
                    {sendStatus === 'saved' && quoteToken ? (
                        <EventWizardSuccess
                            token={quoteToken}
                            clientEmail={state.contact.email}
                            onReset={handleReset}
                            confirmed={quoteStatus === 'confirmed'}
                        />
                    ) : currentStep === 5 && urlMode === 'cotizacion' ? (
                        <EventStepQuickQuote
                            wizard={wizard}
                            comunas={comunas}
                            regions={regions}
                            eventTypes={eventTypes}
                            onOpenBarSummary={() => setIsModalOpen(true)}
                            onSwitchToReserve={() => goToStep(5, { mode: 'reserva' })}
                            onBackToCatalog={() => goToStep(4)}
                            onSubmitQuote={() => void handleSubmitEvent(false)}
                            sendStatus={sendStatus}
                            saveError={saveError || validationError}
                        />
                    ) : currentStep === 5 && urlMode === 'reserva' ? (
                        <EventWizardReserveFlow
                            wizard={wizard}
                            comunas={comunas}
                            regions={regions}
                            eventTypes={eventTypes}
                            onOpenBarSummary={() => setIsModalOpen(true)}
                            onSwitchToQuote={() => goToStep(5, { mode: 'cotizacion' })}
                            onBackToCatalog={() => goToStep(4)}
                            onSubmitReserve={() => void handleSubmitEvent(true)}
                            sendStatus={sendStatus}
                            saveError={saveError || validationError}
                        />
                    ) : (
                        <>
                            {currentStep === 1 && (
                                <EventStepGuests
                                    currentGuests={state.consumption.guests}
                                    onSelectGuests={(g) => updateConsumption('guests', g)}
                                    onNext={handleNextFromGuests}
                                />
                            )}

                            {currentStep === 2 && (
                                <EventStepDrinks
                                    guests={state.consumption.guests}
                                    currentDrinks={state.consumption.drinksPerPerson}
                                    onSelectDrinks={(d) => updateConsumption('drinksPerPerson', d)}
                                    onNext={handleNextFromDrinks}
                                    onBack={() => goToStep(1)}
                                />
                            )}

                            {currentStep === 3 && (
                                <EventStepProposal
                                    guests={state.consumption.guests}
                                    drinksPerPerson={state.consumption.drinksPerPerson}
                                    cocktails={cocktails}
                                    selectedDispenser={state.dispenser}
                                    onSelectDispenser={(disp) => updateDispenser(disp)}
                                    onNext={handleNextFromProposal}
                                    onBack={() => goToStep(2)}
                                />
                            )}

                            {currentStep === 4 && (
                                <EventWizardCatalog
                                    wizard={wizard}
                                    cocktails={cocktails}
                                    categories={categories}
                                    onOpenCheckout={handleOpenCheckout}
                                    onBack={() => goToStep(3)}
                                />
                            )}
                        </>
                    )}
                </div>
            </div>

            {/* Modal limpio de Resumen de Barra (sin formularios) */}
            {isModalOpen && sendStatus !== 'saved' && (
                <EventWizardCheckoutModal
                    wizard={wizard}
                    comunas={comunas}
                    regions={regions}
                    onClose={() => setIsModalOpen(false)}
                    onChooseQuote={() => {
                        setIsModalOpen(false);
                        goToStep(5, { mode: 'cotizacion' });
                    }}
                    onChooseReserve={() => {
                        setIsModalOpen(false);
                        goToStep(5, { mode: 'reserva' });
                    }}
                />
            )}
        </div>
    );
}
