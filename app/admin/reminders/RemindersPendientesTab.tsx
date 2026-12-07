'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { SITE_URL } from '@/lib/config';
import { WhatsappIcon } from '@/components/shared/icons';
import { formatCurrency, formatDateCL, matchesSearchTerms } from '@/lib/utils';
import {
    Calendar,
    Check,
    Clock,
    ExternalLink,
    Filter,
    Mail,
    Search,
    Send,
    X,
} from 'lucide-react';
import {
    buildWhatsappReminderText,
    getLatestSentReminder,
    isWithinDraftGuardWindow,
    shiftYmd,
    type PendingQuoteRow,
    type ReminderAutoChannel,
    type TemplateItem,
} from './remindersShared';

type FilterRange =
    | 'this_month'
    | '7'
    | 'next_month'
    | 'all_upcoming'
    | 'expired'
    | 'all'
    | 'anniv_this_month'
    | 'anniv_next_month';

interface Props {
    quotes: PendingQuoteRow[];
    anniversaryQuotes: PendingQuoteRow[];
    templates: TemplateItem[];
    todayChileYmd: string;
    minDraftAgeDays: number;
    isPending: boolean;
    onSendReminders: (
        quoteIds: string[],
        templateId: string,
        channel: ReminderAutoChannel
    ) => Promise<void>;
    onToast: (msg: string, ok?: boolean) => void;
}

export default function RemindersPendientesTab({
    quotes,
    anniversaryQuotes,
    templates,
    todayChileYmd,
    minDraftAgeDays,
    isPending,
    onSendReminders,
    onToast,
}: Props) {
    const [filterType, setFilterType] = useState<FilterRange>('this_month');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedIds, setSelectedIds] = useState<string[]>([]);

    const [sendModal, setSendModal] = useState<{
        show: boolean;
        targetQuote: PendingQuoteRow | null;
        targetIds: string[];
        templateId: string;
        sendEmail: boolean;
        sendWhatsapp: boolean;
    }>({
        show: false,
        targetQuote: null,
        targetIds: [],
        templateId: '',
        sendEmail: true,
        sendWhatsapp: true,
    });

    const isAnniversaryFilter =
        filterType === 'anniv_this_month' || filterType === 'anniv_next_month';

    const filteredQuotes = useMemo(() => {
        const currentYm = todayChileYmd.slice(0, 7);
        const [ty, tm] = currentYm.split('-').map(Number);
        const nextMonthNum = tm === 12 ? 1 : tm + 1;
        const nextYearNum = tm === 12 ? ty + 1 : ty;
        const nextYm = `${nextYearNum}-${String(nextMonthNum).padStart(2, '0')}`;
        const limit7Ymd = shiftYmd(todayChileYmd, 7);

        let list: PendingQuoteRow[];
        if (isAnniversaryFilter) {
            list = anniversaryQuotes.filter((q) => {
                const annYmd = q.anniversary_date || q.event_date;
                const annYm = annYmd.slice(0, 7);
                return filterType === 'anniv_this_month' ? annYm === currentYm : annYm === nextYm;
            });
        } else {
            list = quotes.filter((q) => {
                const ev = q.event_date;
                if (!ev) return false;
                if (filterType === 'all') return true;
                if (filterType === 'expired') return ev < todayChileYmd;
                if (filterType === 'all_upcoming') return ev >= todayChileYmd;
                if (filterType === '7') return ev >= todayChileYmd && ev <= limit7Ymd;
                if (filterType === 'this_month') return ev >= todayChileYmd && ev.slice(0, 7) === currentYm;
                if (filterType === 'next_month') return ev.slice(0, 7) === nextYm;
                return true;
            });
        }

        if (!searchQuery.trim()) return list;
        return list.filter((q) => {
            const comuna = (q.comuna_name === 'Otra' ? q.comuna_other : q.comuna_name) || '';
            return matchesSearchTerms(
                searchQuery,
                q.client_name,
                q.client_lastname,
                q.client_email,
                q.client_phone,
                comuna
            );
        });
    }, [quotes, anniversaryQuotes, filterType, isAnniversaryFilter, todayChileYmd, searchQuery]);

    const toggleSelect = (id: string) => {
        setSelectedIds((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
    };

    const toggleSelectAll = () => {
        if (selectedIds.length === filteredQuotes.length && filteredQuotes.length > 0) {
            setSelectedIds([]);
        } else {
            setSelectedIds(filteredQuotes.map((q) => q.id));
        }
    };

    const openBatchSendModal = () => {
        if (selectedIds.length === 0) {
            onToast('Selecciona al menos una cotización', false);
            return;
        }
        const defaultTpl = templates[0];
        setSendModal({
            show: true,
            targetQuote: null,
            targetIds: selectedIds,
            templateId: defaultTpl?.id || '',
            sendEmail: true,
            sendWhatsapp: true,
        });
    };

    const openSingleSendModal = (quote: PendingQuoteRow) => {
        const defaultTpl = templates[0];
        const hasEmail = Boolean(quote.client_email?.trim());
        const hasPhone = Boolean(quote.client_phone?.trim());
        setSendModal({
            show: true,
            targetQuote: quote,
            targetIds: [quote.id],
            templateId: defaultTpl?.id || '',
            sendEmail: hasEmail,
            sendWhatsapp: hasPhone,
        });
    };

    const closeSendModal = () => {
        setSendModal((prev) => ({ ...prev, show: false, targetQuote: null, targetIds: [] }));
    };

    const handleConfirmSend = async () => {
        if (!sendModal.templateId || sendModal.targetIds.length === 0) return;
        if (!sendModal.sendEmail && !sendModal.sendWhatsapp) {
            onToast('Activa al menos un canal (Correo o WhatsApp)', false);
            return;
        }

        const channel: ReminderAutoChannel =
            sendModal.sendEmail && sendModal.sendWhatsapp
                ? 'both'
                : sendModal.sendEmail
                  ? 'email'
                  : 'whatsapp';

        const idsToSend = sendModal.targetIds;
        const tplId = sendModal.templateId;
        const wasBatch = !sendModal.targetQuote;

        closeSendModal();
        await onSendReminders(idsToSend, tplId, channel);
        if (wasBatch) setSelectedIds([]);
    };

    const modalPreviewText = useMemo(() => {
        const tpl = templates.find((t) => t.id === sendModal.templateId);
        if (!tpl) return '';
        if (sendModal.targetQuote) {
            return buildWhatsappReminderText(sendModal.targetQuote, tpl);
        }
        return tpl.content.replace(/\\n/g, '\n');
    }, [sendModal.targetQuote, sendModal.templateId, templates]);

    const singleMissingEmail =
        Boolean(sendModal.targetQuote) && !sendModal.targetQuote?.client_email?.trim();
    const singleMissingPhone =
        Boolean(sendModal.targetQuote) && !sendModal.targetQuote?.client_phone?.trim();

    return (
        <div>
            <div className="flex flex-wrap items-center gap-3 mb-6">
                <div className="flex-1 min-w-[200px] relative">
                    <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-muted" size={16} />
                    <select
                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl pl-10 pr-4 py-2.5 text-admin-fg outline-none focus:border-[#E2A049] text-sm appearance-none"
                        value={filterType}
                        onChange={(e) => {
                            setFilterType(e.target.value as FilterRange);
                            setSelectedIds([]);
                        }}
                    >
                        <option value="this_month">Drafts de este mes (vigentes)</option>
                        <option value="7">Drafts próximos 7 días</option>
                        <option value="next_month">Drafts del próximo mes</option>
                        <option value="all_upcoming">Todos los drafts vigentes</option>
                        <option value="expired">Drafts vencidos</option>
                        <option value="all">Todos (incluidos vencidos)</option>
                        <option value="anniv_this_month">Aniversarios este mes</option>
                        <option value="anniv_next_month">Aniversarios próximo mes</option>
                    </select>
                </div>

                <div className="relative min-w-[190px] flex-1 sm:flex-none">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-admin-muted" size={15} />
                    <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Buscar cliente, comuna..."
                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl pl-9 pr-3 py-2.5 text-admin-fg outline-none focus:border-[#E2A049] text-sm"
                    />
                </div>

                <span className="text-admin-muted text-xs font-bold uppercase tracking-tight">
                    {filteredQuotes.length} {isAnniversaryFilter ? 'aniversarios' : 'borradores'}
                </span>

                {selectedIds.length > 0 && (
                    <button
                        type="button"
                        onClick={openBatchSendModal}
                        disabled={isPending || templates.length === 0}
                        className="bg-[#E2A049] text-black px-4 py-2.5 rounded-xl font-black text-xs flex items-center gap-2 active:scale-95 cursor-pointer border-none disabled:opacity-50"
                    >
                        <Send size={14} /> Enviar recordatorio ({selectedIds.length})
                    </button>
                )}

                <label className="flex items-center gap-2 text-admin-muted text-xs font-bold cursor-pointer hover:text-admin-fg-secondary ml-auto md:ml-0">
                    <input
                        type="checkbox"
                        className="w-4 h-4 rounded border-admin-border bg-admin-elevated/70 accent-[#E2A049]"
                        checked={
                            selectedIds.length === filteredQuotes.length && filteredQuotes.length > 0
                        }
                        onChange={toggleSelectAll}
                    />
                    Todos
                </label>
            </div>

            {/* Desktop table */}
            <div className="hidden md:block bg-admin-surface rounded-2xl border border-admin-border overflow-hidden">
                <table className="w-full border-collapse">
                    <thead>
                        <tr className="bg-white/[0.02]">
                            <th className="py-4 px-5 text-left border-b border-admin-border">
                                <input
                                    type="checkbox"
                                    className="w-4 h-4 rounded accent-[#E2A049]"
                                    checked={
                                        selectedIds.length === filteredQuotes.length &&
                                        filteredQuotes.length > 0
                                    }
                                    onChange={toggleSelectAll}
                                />
                            </th>
                            <th className="text-left py-4 px-5 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border">
                                Cliente
                            </th>
                            <th className="text-left py-4 px-5 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border">
                                {isAnniversaryFilter ? 'Aniversario' : 'Fecha Evento'}
                            </th>
                            <th className="text-left py-4 px-5 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border">
                                Comuna
                            </th>
                            <th className="text-left py-4 px-5 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border">
                                Total
                            </th>
                            <th className="text-left py-4 px-5 text-admin-muted text-[11px] font-bold uppercase tracking-widest border-b border-admin-border">
                                Último Envío
                            </th>
                            <th className="text-right py-4 px-5 border-b border-admin-border" />
                        </tr>
                    </thead>
                    <tbody>
                        {filteredQuotes.length === 0 ? (
                            <tr>
                                <td colSpan={7} className="py-16 text-center text-admin-muted text-sm italic">
                                    {isAnniversaryFilter
                                        ? 'No hay aniversarios para este filtro.'
                                        : 'No hay borradores para este filtro.'}
                                </td>
                            </tr>
                        ) : (
                            filteredQuotes.map((q) => {
                                const latest = getLatestSentReminder(q.reminder_logs, templates);
                                const inGuard =
                                    !isAnniversaryFilter &&
                                    isWithinDraftGuardWindow(q.created_at, minDraftAgeDays);
                                const isExpired = !isAnniversaryFilter && q.event_date < todayChileYmd;
                                const canContact = Boolean(
                                    q.client_email?.trim() || q.client_phone?.trim()
                                );
                                return (
                                    <tr
                                        key={q.id}
                                        className="border-t border-white/[0.03] hover:bg-white/[0.01]"
                                    >
                                        <td className="py-4 px-5">
                                            <input
                                                type="checkbox"
                                                className="w-4 h-4 rounded accent-[#E2A049]"
                                                checked={selectedIds.includes(q.id)}
                                                onChange={() => toggleSelect(q.id)}
                                            />
                                        </td>
                                        <td className="py-4 px-5">
                                            <Link
                                                href={`/admin/quotes/${q.id}`}
                                                className="text-admin-fg font-bold text-sm hover:text-admin-accent no-underline block"
                                            >
                                                {q.client_name} {q.client_lastname}
                                            </Link>
                                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                                {inGuard && (
                                                    <span
                                                        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-700 admin-dark:text-sky-300"
                                                        title={`Creada hace menos de ${minDraftAgeDays} día(s). El cron esperará para enviar recordatorios.`}
                                                    >
                                                        <Clock size={10} /> Resguardo {minDraftAgeDays}d
                                                    </span>
                                                )}
                                                {isExpired && (
                                                    <span className="inline-flex items-center text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-700 admin-dark:text-rose-300">
                                                        Vencida
                                                    </span>
                                                )}
                                            </div>
                                        </td>
                                        <td className="py-4 px-5 text-admin-fg-secondary text-sm">
                                            {isAnniversaryFilter ? (
                                                <div>
                                                    <div className="text-admin-fg font-bold">
                                                        {formatDateCL(
                                                            (q.anniversary_date || q.event_date) + 'T12:00:00'
                                                        )}
                                                    </div>
                                                    <div className="text-[10px] text-admin-muted mt-0.5">
                                                        Última: {formatDateCL(q.event_date + 'T12:00:00')}
                                                        {q.anniversary_kind === 'direct'
                                                            ? ' · barriles'
                                                            : ' · evento'}
                                                    </div>
                                                </div>
                                            ) : (
                                                formatDateCL(q.event_date + 'T12:00:00')
                                            )}
                                        </td>
                                        <td className="py-4 px-5 text-admin-fg-secondary text-sm">
                                            {q.comuna_name === 'Otra' && q.comuna_other
                                                ? q.comuna_other
                                                : q.comuna_name || '—'}
                                        </td>
                                        <td className="py-4 px-5 text-admin-accent font-black text-sm">
                                            {formatCurrency(q.total_price)}
                                        </td>
                                        <td className="py-4 px-5">
                                            {latest ? (
                                                <div className="flex flex-col">
                                                    <span
                                                        className="text-emerald-700 admin-dark:text-emerald-300 text-xs font-bold flex items-center gap-1.5"
                                                        title={`Enviado por ${latest.channels.map((c) => (c === 'email' ? 'Correo' : 'WhatsApp')).join(' y ')}`}
                                                    >
                                                        {formatDateCL(latest.sentAt)}
                                                        {latest.channels.includes('email') && (
                                                            <Mail size={12} className="text-sky-700 admin-dark:text-sky-300" />
                                                        )}
                                                        {latest.channels.includes('whatsapp') && (
                                                            <WhatsappIcon className="w-3 h-3 text-emerald-700 admin-dark:text-emerald-300" />
                                                        )}
                                                    </span>
                                                    <span className="text-[10px] text-admin-muted truncate max-w-[140px]">
                                                        {latest.templateName}
                                                    </span>
                                                </div>
                                            ) : (
                                                <span className="text-admin-muted text-xs italic">Nunca</span>
                                            )}
                                        </td>
                                        <td className="py-4 px-5 text-right">
                                            <div className="flex items-center justify-end gap-2">
                                                <button
                                                    type="button"
                                                    disabled={!canContact || templates.length === 0}
                                                    onClick={() => openSingleSendModal(q)}
                                                    className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#E2A049]/15 text-admin-accent hover:bg-[#E2A049]/25 rounded-xl font-bold text-xs disabled:opacity-30 cursor-pointer border-none"
                                                    title="Enviar recordatorio (Correo / WhatsApp)"
                                                >
                                                    <Send size={13} /> Enviar
                                                </button>
                                                {q.token && (
                                                    <a
                                                        href={`${SITE_URL}/cotizar/${q.token}`}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="p-2.5 bg-admin-elevated text-admin-fg-secondary hover:text-admin-fg rounded-xl"
                                                        title="Enlace público"
                                                    >
                                                        <ExternalLink size={15} />
                                                    </a>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            {/* Mobile cards */}
            <div className="flex flex-col gap-3 mt-4 md:hidden">
                {filteredQuotes.map((q) => {
                    const latest = getLatestSentReminder(q.reminder_logs, templates);
                    const inGuard =
                        !isAnniversaryFilter &&
                        isWithinDraftGuardWindow(q.created_at, minDraftAgeDays);
                    const canContact = Boolean(
                        q.client_email?.trim() || q.client_phone?.trim()
                    );
                    return (
                        <div
                            key={q.id}
                            className="bg-admin-surface rounded-2xl border border-admin-border p-5 relative overflow-hidden"
                        >
                            <div className="flex justify-between items-start mb-4">
                                <div className="flex gap-3">
                                    <input
                                        type="checkbox"
                                        className="w-5 h-5 rounded accent-[#E2A049] mt-1"
                                        checked={selectedIds.includes(q.id)}
                                        onChange={() => toggleSelect(q.id)}
                                    />
                                    <div>
                                        <Link
                                            href={`/admin/quotes/${q.id}`}
                                            className="text-admin-fg font-black text-base hover:text-admin-accent no-underline block"
                                        >
                                            {q.client_name} {q.client_lastname}
                                        </Link>
                                        <div className="text-admin-accent font-black text-sm mt-1">
                                            {formatCurrency(q.total_price)}
                                        </div>
                                        {inGuard && (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-500/10 text-sky-700 admin-dark:text-sky-300 mt-1">
                                                <Clock size={10} /> Resguardo {minDraftAgeDays}d
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {q.token && (
                                    <a
                                        href={`${SITE_URL}/cotizar/${q.token}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="p-2.5 bg-admin-elevated text-admin-fg-secondary rounded-xl"
                                    >
                                        <ExternalLink size={16} />
                                    </a>
                                )}
                            </div>
                            <div className="grid grid-cols-3 gap-4 pt-4 border-t border-admin-border">
                                <div>
                                    <span className="block text-[9px] text-admin-muted font-black uppercase tracking-widest mb-1">
                                        {isAnniversaryFilter ? 'Aniversario' : 'Evento'}
                                    </span>
                                    <span className="text-admin-fg-secondary text-xs font-bold flex items-center gap-1.5">
                                        <Calendar size={12} className="text-emerald-500" />
                                        {formatDateCL(
                                            (isAnniversaryFilter
                                                ? q.anniversary_date || q.event_date
                                                : q.event_date) + 'T12:00:00'
                                        )}
                                    </span>
                                </div>
                                <div className="text-center">
                                    <span className="block text-[9px] text-admin-muted font-black uppercase tracking-widest mb-1">
                                        Comuna
                                    </span>
                                    <span className="text-admin-fg-secondary text-xs font-bold truncate block">
                                        {q.comuna_name === 'Otra' && q.comuna_other
                                            ? q.comuna_other
                                            : q.comuna_name || '—'}
                                    </span>
                                </div>
                                <div className="text-right">
                                    <span className="block text-[9px] text-admin-muted font-black uppercase tracking-widest mb-1">
                                        Envío
                                    </span>
                                    <span className="text-admin-fg-secondary text-xs font-bold">
                                        {latest ? formatDateCL(latest.sentAt) : '—'}
                                    </span>
                                </div>
                            </div>
                            <button
                                type="button"
                                disabled={!canContact || templates.length === 0}
                                onClick={() => openSingleSendModal(q)}
                                className="w-full mt-4 py-3 bg-[#E2A049] text-slate-950 font-black text-xs rounded-xl flex items-center justify-center gap-2 disabled:opacity-30 cursor-pointer border-none"
                            >
                                <Send size={14} /> Enviar recordatorio
                            </button>
                        </div>
                    );
                })}
            </div>

            {/* Unified Send Modal (1 o N cotizaciones · Correo + WhatsApp Agente) */}
            {sendModal.show && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    <div
                        className="absolute inset-0 bg-black/80 backdrop-blur-md"
                        onClick={closeSendModal}
                    />
                    <div className="relative w-full max-w-lg bg-admin-surface border border-admin-border rounded-3xl p-7 shadow-2xl max-h-[90vh] overflow-y-auto">
                        <div className="flex justify-between items-center mb-1.5">
                            <h2 className="text-admin-fg text-xl font-black flex items-center gap-2.5">
                                <Send className="text-admin-accent" size={20} /> Enviar Recordatorio
                            </h2>
                            <button
                                type="button"
                                onClick={closeSendModal}
                                className="text-admin-muted hover:text-admin-fg p-1.5 rounded-full hover:bg-admin-elevated cursor-pointer bg-transparent border-none"
                            >
                                <X size={18} />
                            </button>
                        </div>

                        {sendModal.targetQuote ? (
                            <p className="text-admin-fg-secondary text-sm mb-5">
                                Para{' '}
                                <span className="text-admin-fg font-bold">
                                    {sendModal.targetQuote.client_name}{' '}
                                    {sendModal.targetQuote.client_lastname || ''}
                                </span>
                            </p>
                        ) : (
                            <p className="text-admin-fg-secondary text-sm mb-5">
                                Enviar a{' '}
                                <span className="text-admin-fg font-black">
                                    {sendModal.targetIds.length}
                                </span>{' '}
                                cotizaciones seleccionadas (contactos en Omitidos se saltan).
                            </p>
                        )}

                        <div className="space-y-4 mb-5">
                            <div>
                                <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2 ml-1">
                                    Plantilla
                                </label>
                                <select
                                    className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg outline-none focus:border-[#E2A049] text-sm font-bold"
                                    value={sendModal.templateId}
                                    onChange={(e) =>
                                        setSendModal((m) => ({ ...m, templateId: e.target.value }))
                                    }
                                >
                                    {templates.map((t) => (
                                        <option key={t.id} value={t.id}>
                                            {t.name}
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2 ml-1">
                                    Canales de envío
                                </label>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                    <button
                                        type="button"
                                        disabled={singleMissingEmail}
                                        onClick={() =>
                                            setSendModal((m) => ({ ...m, sendEmail: !m.sendEmail }))
                                        }
                                        className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                            sendModal.sendEmail && !singleMissingEmail
                                                ? 'bg-sky-500/15 border-sky-500/40 text-admin-fg'
                                                : 'bg-admin-elevated/70 border-admin-border text-admin-fg-secondary'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <Mail
                                                size={16}
                                                className={
                                                    sendModal.sendEmail && !singleMissingEmail
                                                        ? 'text-sky-700 admin-dark:text-sky-300 shrink-0'
                                                        : 'text-admin-muted shrink-0'
                                                }
                                            />
                                            <div className="min-w-0">
                                                <div className="text-xs font-extrabold">Correo</div>
                                                <div className="text-[10px] text-admin-fg-secondary truncate">
                                                    {sendModal.targetQuote
                                                        ? sendModal.targetQuote.client_email ||
                                                          'Sin correo'
                                                        : 'Vía Resend'}
                                                </div>
                                            </div>
                                        </div>
                                        <span
                                            className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                                                sendModal.sendEmail && !singleMissingEmail
                                                    ? 'bg-sky-500 border-sky-500 text-slate-950'
                                                    : 'border-admin-border bg-admin-elevated/70'
                                            }`}
                                        >
                                            {sendModal.sendEmail && !singleMissingEmail && (
                                                <Check size={13} strokeWidth={3} />
                                            )}
                                        </span>
                                    </button>

                                    <button
                                        type="button"
                                        disabled={singleMissingPhone}
                                        onClick={() =>
                                            setSendModal((m) => ({
                                                ...m,
                                                sendWhatsapp: !m.sendWhatsapp,
                                            }))
                                        }
                                        className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                                            sendModal.sendWhatsapp && !singleMissingPhone
                                                ? 'bg-emerald-500/15 border-emerald-500/40 text-admin-fg'
                                                : 'bg-admin-elevated/70 border-admin-border text-admin-fg-secondary'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <WhatsappIcon
                                                className={`w-4 h-4 shrink-0 ${
                                                    sendModal.sendWhatsapp && !singleMissingPhone
                                                        ? 'text-emerald-700 admin-dark:text-emerald-300'
                                                        : 'text-admin-muted'
                                                }`}
                                            />
                                            <div className="min-w-0">
                                                <div className="text-xs font-extrabold">WhatsApp</div>
                                                <div className="text-[10px] text-admin-fg-secondary truncate">
                                                    {sendModal.targetQuote
                                                        ? sendModal.targetQuote.client_phone ||
                                                          'Sin teléfono'
                                                        : 'Agente DeskcommCRM'}
                                                </div>
                                            </div>
                                        </div>
                                        <span
                                            className={`w-5 h-5 rounded-md flex items-center justify-center border shrink-0 ${
                                                sendModal.sendWhatsapp && !singleMissingPhone
                                                    ? 'bg-emerald-500 border-emerald-500 text-slate-950'
                                                    : 'border-admin-border bg-admin-elevated/70'
                                            }`}
                                        >
                                            {sendModal.sendWhatsapp && !singleMissingPhone && (
                                                <Check size={13} strokeWidth={3} />
                                            )}
                                        </span>
                                    </button>
                                </div>
                            </div>

                            {modalPreviewText && (
                                <div>
                                    <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-1.5 ml-1">
                                        {sendModal.targetQuote
                                            ? 'Vista previa del mensaje'
                                            : 'Contenido de la plantilla'}
                                    </label>
                                    <div className="bg-admin-elevated/70 border border-admin-border rounded-xl p-3.5 text-xs text-admin-fg-secondary whitespace-pre-wrap max-h-40 overflow-y-auto leading-relaxed">
                                        {modalPreviewText}
                                    </div>
                                </div>
                            )}
                        </div>

                        <button
                            type="button"
                            className="w-full bg-[#E2A049] hover:bg-[#e7ad5e] text-slate-950 py-3.5 rounded-2xl font-black text-sm flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer border-none"
                            onClick={handleConfirmSend}
                            disabled={
                                isPending ||
                                !sendModal.templateId ||
                                (!sendModal.sendEmail && !sendModal.sendWhatsapp)
                            }
                        >
                            <Send size={16} />
                            {isPending
                                ? 'Enviando…'
                                : sendModal.targetQuote
                                  ? 'Enviar ahora'
                                  : `Enviar a ${sendModal.targetIds.length} seleccionados`}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
