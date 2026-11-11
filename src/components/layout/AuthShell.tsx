import React from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../ui/Avatar';
import '../../styles/auth-shell.css';

const STAR = 'M12 2l3 7 7 .6-5.3 4.7 1.7 7.2L12 17.8 5.6 21.5l1.7-7.2L2 9.6 9 9z';

/** Marco de ingreso/registro: panel de marca (solo desktop) + columna del formulario. */
export const AuthShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="aurora-stage min-h-screen lg:grid lg:grid-cols-[minmax(0,.95fr)_minmax(0,1.05fr)] selection:bg-white/20 selection:text-white">
    <aside className="auth-brand hidden lg:flex flex-col justify-between p-12 relative overflow-hidden text-white">
      <Link to="/" aria-label="Ir al inicio" className="relative z-10 inline-flex w-fit"><BrandLogo showToqueBadge={false} /></Link>
      <div className="relative z-10">
        <div className="auth-stars" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => <svg key={i} viewBox="0 0 24 24" style={{ animationDelay: `${i * 0.25}s` }}><path d={STAR} /></svg>)}
        </div>
        <h2 className="mt-7 text-4xl xl:text-5xl font-extrabold leading-[1.08] tracking-tight font-display">Tus clientes salen contentos. Que lo cuenten en Google.</h2>
        <p className="mt-5 max-w-md text-white/80">Un cartel en tu mostrador, un toque, y tu cliente cae directo a tu ficha de reseñas. Vos ves los números en vivo.</p>
      </div>
      <p className="relative z-10 text-xs text-white/70">Hecho en Argentina · Ingreso sin contraseñas</p>
      <i className="auth-wave" /><i className="auth-wave" style={{ animationDelay: '1.4s' }} />
    </aside>
    <main className="flex items-center justify-center p-4 sm:p-8">{children}</main>
  </div>
);
