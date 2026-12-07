'use client';

import { useState } from 'react';
import type { ReminderSuppression } from '@/lib/services/reminderService';
import { WhatsappIcon } from '@/components/shared/icons';
import PhoneInput from '@/components/ui/PhoneInput';
import { Mail, Trash2 } from 'lucide-react';

interface Props {
    suppressions: ReminderSuppression[];
    isPending: boolean;
    onAddSuppression: (input: { email?: string; phone?: string; note?: string }) => Promise<boolean>;
    onDeleteSuppression: (id: string) => void;
}

export default function RemindersSuppressTab({
    suppressions,
    isPending,
    onAddSuppression,
    onDeleteSuppression,
}: Props) {
    const [email, setEmail] = useState('');
    const [phone, setPhone] = useState('');
    const [note, setNote] = useState('');

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const ok = await onAddSuppression({
            email: email.trim() || undefined,
            phone: phone.trim() || undefined,
            note: note.trim() || undefined,
        });
        if (ok) {
            setEmail('');
            setPhone('');
            setNote('');
        }
    };

    return (
        <div className="max-w-3xl">
            <p className="text-admin-fg-secondary text-sm mb-6">
                Los contactos en esta lista no reciben recordatorios automáticos ni envíos masivos,
                ni por <strong className="text-admin-fg">Correo</strong> ni por{' '}
                <strong className="text-admin-fg">WhatsApp</strong>.
            </p>

            <form
                onSubmit={handleSubmit}
                className="bg-admin-surface rounded-2xl border border-admin-border p-6 mb-6 space-y-4"
            >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2">
                            Email a omitir (opcional)
                        </label>
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg text-sm outline-none focus:border-[#E2A049]"
                            placeholder="cliente@email.com"
                        />
                    </div>
                    <div>
                        <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2">
                            WhatsApp a omitir (opcional)
                        </label>
                        <PhoneInput
                            value={phone}
                            onChange={setPhone}
                            placeholder="+56 9 1234 5678"
                            className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg text-sm outline-none focus:border-[#E2A049]"
                        />
                    </div>
                </div>
                <div>
                    <label className="block text-admin-muted text-[10px] font-black uppercase tracking-widest mb-2">
                        Motivo / Nota (opcional)
                    </label>
                    <input
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        className="w-full bg-admin-elevated/70 border border-admin-border rounded-xl px-4 py-3 text-admin-fg text-sm outline-none focus:border-[#E2A049]"
                        placeholder="Ej: Pidió no recibir recordatorios"
                    />
                </div>
                <button
                    type="submit"
                    disabled={isPending || (!email.trim() && !phone.trim())}
                    className="bg-[#E2A049] text-black px-5 py-2.5 rounded-xl font-black text-sm disabled:opacity-40 cursor-pointer border-none"
                >
                    Agregar a Omitidos
                </button>
            </form>

            <div className="space-y-2">
                {suppressions.length === 0 ? (
                    <p className="text-admin-muted text-sm italic">Lista vacía.</p>
                ) : (
                    suppressions.map((s) => (
                        <div
                            key={s.id}
                            className="flex items-center justify-between gap-3 bg-admin-surface border border-admin-border rounded-xl px-4 py-3"
                        >
                            <div className="min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-3">
                                    {s.email && (
                                        <span className="inline-flex items-center gap-1.5 text-admin-fg text-sm font-bold truncate">
                                            <Mail size={13} className="text-sky-700 admin-dark:text-sky-300 shrink-0" />
                                            {s.email}
                                        </span>
                                    )}
                                    {s.phone && (
                                        <span className="inline-flex items-center gap-1.5 text-admin-fg text-sm font-bold">
                                            <WhatsappIcon className="w-3.5 h-3.5 text-emerald-700 admin-dark:text-emerald-300 shrink-0" />
                                            {s.phone}
                                        </span>
                                    )}
                                </div>
                                {s.note && (
                                    <div className="text-admin-muted text-xs truncate">{s.note}</div>
                                )}
                            </div>
                            <button
                                type="button"
                                onClick={() => onDeleteSuppression(s.id)}
                                className="p-2 text-rose-700 admin-dark:text-rose-300 hover:bg-rose-500/10 rounded-lg cursor-pointer bg-transparent border-none shrink-0"
                                title="Quitar de omitidos"
                            >
                                <Trash2 size={16} />
                            </button>
                        </div>
                    ))
                )}
            </div>
        </div>
    );
}
