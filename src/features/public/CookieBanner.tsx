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
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-md z-[100] animate-in fade-in slide-in-from-bottom-3 duration-300"
    >
      <div className="p-5 rounded-3xl bg-[var(--surface)]/95 backdrop-blur-md border border-[var(--line-2)] shadow-2xl text-[var(--text-main)]">
        <div className="flex items-start gap-3">
          <div className="w-8 h-8 rounded-full bg-[var(--surface-3)] text-[var(--star)] flex items-center justify-center shrink-0 mt-0.5">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <div className="flex-1 text-small leading-relaxed">
            <p className="font-semibold text-body mb-1">Tu privacidad importa</p>
            <p className="text-micro text-[var(--text-muted)]">
              Usamos almacenamiento técnico imprescindible para iniciar sesión y proteger tu cuenta.
              No cargamos analítica ni publicidad en esta versión. Las cookies o herramientas no esenciales
              permanecerán bloqueadas salvo que las aceptes.
            </p>
            <p className="mt-2 text-micro">
              <Link to="/privacy" className="text-[var(--brand)] underline">Política de Privacidad</Link>
              {' · '}
              <Link to="/cookies" className="text-[var(--brand)] underline">Más información</Link>
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => saveChoice('accepted')} className="rounded-full bg-[var(--star)] px-4 py-2 text-xs font-semibold text-[var(--star-ink)]">
                Aceptar opcionales
              </button>
              <button type="button" onClick={() => saveChoice('rejected')} className="rounded-full border border-[var(--line-2)] px-4 py-2 text-xs font-semibold text-[var(--fg)]">
                Rechazar opcionales
              </button>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
};
