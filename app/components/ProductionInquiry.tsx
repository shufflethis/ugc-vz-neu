'use client';

import { useRef, useState, type FormEvent } from 'react';
import { ArrowRight, X } from 'lucide-react';
import { trackPlausibleGoal } from '@/app/lib/analytics';
import { productionEstimate, MANAGED_PRICE } from '@/app/lib/production-offer';

const field = 'mt-1 block w-full rounded-lg border border-[#DCE2EA] bg-white px-3 py-2.5 text-base font-normal text-[#202124] focus:ring-2 focus:ring-[#06458F]';

export default function ProductionInquiry({ surface }: { surface: 'home' | 'brands' | 'preise' }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const submissionId = useRef('');
  const [count, setCount] = useState(1);
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const quantity = count === 10 ? '10 oder mehr Videos' : count === 1 ? '1 Video' : `${count} Videos`;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status !== 'idle') return;
    const data = new FormData(event.currentTarget);
    const value = (key: string) => String(data.get(key) || '').trim();
    if (!value('name') || !value('message')) {
      setError('Bitte gib deinen Namen und ein paar Worte zum Produkt an.');
      return;
    }

    setError('');
    setStatus('sending');
    submissionId.current ||= globalThis.crypto?.randomUUID?.() || `production-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      const response = await fetch('/api/submit-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: 'contact',
          creatorIds: [],
          clientInfo: {
            requestType: 'general_contact',
            subject: `Betreute UGC-Produktion mit famefact · ${quantity}`,
            message: `${quantity} · ${productionEstimate(count)}\n\n${value('message')}`,
            name: value('name'),
            email: value('email'),
            company: value('company'),
            website: value('website'),
            submissionId: submissionId.current,
            sourcePath: window.location.pathname,
            sourceUrl: window.location.origin + window.location.pathname + '#videopakete',
          },
        }),
      });
      const result = await response.json();
      if (!response.ok || !result.success) {
        setError(result.message || 'Die Anfrage konnte nicht bestätigt werden. Bitte versuche es erneut.');
        setStatus('idle');
        return;
      }
      setStatus('sent');
      submissionId.current = '';
      trackPlausibleGoal('production_inquiry_sent', { surface, quantity });
      dialog.current?.scrollTo(0, 0);
    } catch {
      setStatus('idle');
      setError('Die Verbindung ist fehlgeschlagen. Bitte versuche es erneut.');
    }
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setStatus('idle');
          setError('');
          dialog.current?.showModal();
          dialog.current?.scrollTo(0, 0);
          trackPlausibleGoal('production_inquiry_open', { surface });
        }}
        className="mt-auto inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#EBF2FA] px-4 text-sm font-bold text-[#06458F] hover:bg-white"
      >
        Produktion anfragen <ArrowRight size={16} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="production-title"
        onCancel={event => { if (status === 'sending') event.preventDefault(); }}
        className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 text-[#202124] shadow-xl backdrop:bg-slate-950/60 sm:p-7"
      >
        <div className="flex items-start justify-between gap-2">
          <h2 id="production-title" className="font-display text-2xl font-bold">
            {status === 'sent' ? 'Anfrage erhalten' : 'Produktion anfragen'}
          </h2>
          <button type="button" aria-label="Schließen" disabled={status === 'sending'} onClick={() => dialog.current?.close()} className="-mr-2 -mt-2 rounded-lg p-2 hover:bg-[#F5F7FA]">
            <X size={22} />
          </button>
        </div>
        {status === 'sent' ? (
          <p role="status" className="mt-4">Vielen Dank! Wir melden uns per E-Mail zu deiner Produktion. Du hast noch nichts gebucht.</p>
        ) : (
          <form method="post" onSubmit={submit} className="mt-3 space-y-4 text-sm">
            <p className="leading-5 text-[#5C6470]">Betreuung durch famefact {MANAGED_PRICE}. Du erhältst ein individuelles Angebot ohne zusätzliche Plattformgebühr.</p>
            <fieldset disabled={status === 'sending'} className="space-y-3 font-medium">
              <input type="text" name="website" tabIndex={-1} aria-hidden="true" autoComplete="off" className="sr-only" />
              <div className="flex flex-wrap items-end justify-between gap-2 rounded-xl bg-[#F5F7FA] p-3">
                <label>Anzahl der Videos
                  <select className={field} value={count} onChange={event => setCount(Number(event.target.value))}>
                    {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i === 9 ? '10 oder mehr' : i + 1}</option>)}
                  </select>
                </label>
                <output className="pb-2 text-base font-bold text-[#06458F]" aria-live="polite">{productionEstimate(count)}</output>
              </div>
              <label className="block">Produkt und Wunsch für das Video
                <textarea className={field} required name="message" rows={3} maxLength={1400} placeholder="Produktlink, Zielgruppe, Einsatz der Videos und gewünschter Termin" />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label>Dein Name<input className={field} name="name" autoComplete="name" required maxLength={100} /></label>
                <label>Firma (optional)<input className={field} name="company" autoComplete="organization" maxLength={120} /></label>
              </div>
              <label className="block">Geschäftliche E-Mail<input className={field} type="email" name="email" autoComplete="email" required maxLength={160} /></label>
            </fieldset>
            {error && <p role="alert" className="text-[#C90522]">{error} Alternativ erreichst du uns unter <a className="underline" href="mailto:hi@ugc-vz.de">hi@ugc-vz.de</a>.</p>}
            <p className="text-xs text-[#5C6470]">Wir nutzen deine Angaben zur Bearbeitung deiner Anfrage. <a href="/datenschutz" target="_blank" rel="noopener noreferrer" className="underline">Datenschutz</a></p>
            <button type="submit" disabled={status === 'sending'} className="min-h-12 w-full rounded-xl bg-[#06458F] px-3 font-bold text-white hover:bg-[#053673] disabled:opacity-60">
              {status === 'sending' ? 'Wird gesendet ...' : 'Unverbindlich anfragen'}
            </button>
          </form>
        )}
      </dialog>
    </>
  );
}
