import React from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../ui/Avatar';
import '../../styles/auth-shell.css';

const STAR = 'M12 2l3 7 7 .6-5.3 4.7 1.7 7.2L12 17.8 5.6 21.5l1.7-7.2L2 9.6 9 9z';

export const AuthShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="tr-auth-shell">
    <aside className="tr-auth-brand">
      <Link to="/" aria-label="Ir al inicio" className="tr-auth-logo">
        <BrandLogo showToqueBadge={false} />
        <span className="tr-auth-product">reviews</span>
      </Link>
      <div className="tr-auth-brand-copy">
        <div className="tr-auth-stars" aria-hidden="true">
          {[0, 1, 2, 3, 4].map((i) => <svg key={i} viewBox="0 0 24 24" style={{ animationDelay: `${i * 0.25}s` }}><path d={STAR} /></svg>)}
        </div>
        <h2>Tus clientes salen contentos. <em>Que lo cuenten en Google.</em></h2>
        <p>Un cartel en tu mostrador, un toque, y tu cliente llega directo a tu ficha de reseñas. Vos ves los números en vivo.</p>
      </div>
      <p className="tr-auth-footnote">Hecho en Argentina · Sin contraseñas</p>
      <span className="tr-auth-wave" aria-hidden="true" />
    </aside>
    <main className="tr-auth-main">
      <div className="tr-auth-mobile-logo"><BrandLogo showToqueBadge={false} /><span>reviews</span></div>
      {children}
    </main>
  </div>
);
