import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

const STORAGE_KEY = 'tabora_cookie_consent_v1';

type Consent = { choice: 'accepted' | 'rejected'; decidedAt: string; version: 1 };

export const CookieBanner: React.FC = () => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) {
        setIsVisible(true);
        return;
      }
      const consent = JSON.parse(saved) as Partial<Consent>;
      setIsVisible(
        consent.version !== 1 ||
        !['accepted', 'rejected'].includes(String(consent.choice)) ||
        typeof consent.decidedAt !== 'string',
      );
    } catch {
      setIsVisible(true);
    }
  }, []);

  const saveChoice = (choice: Consent['choice']) => {
    const consent: Consent = { choice, decidedAt: new Date().toISOString(), version: 1 };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(consent));
    } catch {
      // The banner still closes for this page session if storage is unavailable.
    } finally {
      setIsVisible(false);
    }
  };

  if (!isVisible) return null;

  return (
    <aside
      aria-label="Preferencias de cookies"
      aria-live="polite"
      className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-5 sm:max-w-sm z-[100] animate-in fade-in slide-in-from-bottom-3 duration-300"
    >
      <div className="p-3.5 sm:p-4 rounded-2xl bg-[var(--surface)]/95 backdrop-blur-md border border-[var(--line-2)] shadow-xl text-[var(--text-main)]">
        <div className="flex items-start gap-3">
          <div className="w-7 h-7 rounded-full bg-[var(--surface-3)] text-[var(--star)] flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="flex-1 text-small leading-relaxed">
            <p className="font-semibold text-sm mb-1">Preferencias de privacidad</p>
            <p className="text-micro text-[var(--text-muted)]">
              Usamos almacenamiento técnico imprescindible para iniciar sesión y proteger tu cuenta.
              Actualmente no activamos analítica ni publicidad. Esta elección se guarda en este dispositivo para respetar tu preferencia si incorporamos herramientas opcionales en el futuro.
            </p>
            <p className="mt-2 text-micro">
              <Link to="/privacy" className="text-[var(--brand)] underline">Política de Privacidad</Link>
              {' · '}
              <Link to="/cookies" className="text-[var(--brand)] underline">Más información</Link>
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              <button type="button" onClick={() => saveChoice('accepted')} className="rounded-full bg-[var(--star)] px-3.5 py-1.5 text-[11px] font-semibold text-[var(--star-ink)]">
                Aceptar opcionales
              </button>
              <button type="button" onClick={() => saveChoice('rejected')} className="rounded-full border border-[var(--line-2)] px-3.5 py-1.5 text-[11px] font-semibold text-[var(--fg)]">
                Rechazar opcionales
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};
