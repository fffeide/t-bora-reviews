import React from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../ui/Avatar';
import '../../styles/auth-shell.css';

const STAR = 'M12 2l3 7 7 .6-5.3 4.7 1.7 7.2L12 17.8 5.6 21.5l1.7-7.2L2 9.6 9 9z';

export const AuthShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="auth-shell">
    <aside className="auth-brand">
      <Link to="/" aria-label="Ir al inicio" className="auth-brand-logo">
        <BrandLogo size="lg" showToqueBadge={false} />
        <span className="auth-brand-product">reviews</span>
      </Link>
      <div className="auth-brand-copy">
        <div className="auth-stars" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => <svg key={i} viewBox="0 0 24 24"><path d={STAR} /></svg>)}
        </div>
        <h2>Tus clientes están contentos. <em>Que lo digan en Google.</em></h2>
        <p>Un cartel en tu mostrador, un toque y tu cliente cae directo a dejar su reseña. Vos ves los números en vivo.</p>
      </div>
      <p className="auth-brand-foot">Hecho en Argentina · Sin contraseñas · Ley 25.326</p>
      <i className="auth-wave" aria-hidden="true" />
      <i className="auth-wave auth-wave-delay" aria-hidden="true" />
    </aside>
    <main className="auth-main">
      <div className="auth-mobile-logo">
        <Link to="/" aria-label="Ir al inicio"><BrandLogo size="md" showToqueBadge={false} /></Link>
        <span>reviews</span>
      </div>
      {children}
    </main>
  </div>
);
