import React from 'react';
import { Link } from 'react-router-dom';
import { LEGAL_CONFIG } from '../../config/legal';

export const SiteFooter: React.FC = () => (
  <footer className="w-full border-t border-[var(--line)] bg-[var(--bg)] px-5 py-9 text-xs text-[var(--muted)]">
    <div className="mx-auto flex max-w-7xl flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div>
        <Link to="/" className="font-display text-2xl leading-none tracking-tight text-[var(--fg)]">tábora <em className="text-[var(--muted)]">reviews</em></Link>
        <p className="mt-2">© {new Date().getFullYear()} {LEGAL_CONFIG.TITULAR}. Buenos Aires, Argentina.</p>
      </div>
      <nav aria-label="Información legal y privacidad" className="flex flex-wrap gap-x-5 gap-y-2">
        <Link to="/privacy" className="hover:text-[var(--fg)] underline-offset-4 hover:underline">Privacidad</Link>
        <Link to="/terms" className="hover:text-[var(--fg)] underline-offset-4 hover:underline">Condiciones del Servicio</Link>
        <Link to="/eula" className="hover:text-[var(--fg)] underline-offset-4 hover:underline">EULA</Link>
        <Link to="/cookies" className="hover:text-[var(--fg)] underline-offset-4 hover:underline">Cookies</Link>
        <a href="https://wa.me/5491173415385" target="_blank" rel="noreferrer" className="hover:text-[var(--fg)] underline-offset-4 hover:underline">Contacto</a>
      </nav>
    </div>
  </footer>
);
