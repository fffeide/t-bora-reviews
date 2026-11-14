import React from 'react';
import { Link } from 'react-router-dom';
import { Star } from 'lucide-react';
import '../../styles/auth-shell.css';

export const AuthShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="approved-auth">
    <div className="au">
      <aside className="brand">
        <Link to="/" className="logo" aria-label="Tábora Reviews, inicio">
          <i aria-hidden="true" />tábora <span style={{ opacity: .6, fontWeight: 600 }}>reviews</span>
        </Link>
        <div>
          <div className="st" aria-hidden="true">
            {[0,1,2,3,4].map(i => <Star key={i} strokeWidth={0} />)}
          </div>
          <h2>Tus clientes salen contentos. <em>Que lo cuenten en Google.</em></h2>
          <p>Un cartel en tu mostrador, un toque, y tu cliente cae directo a tu ficha de reseñas. Vos ves los números en vivo.</p>
        </div>
        <small style={{ color: 'var(--mu)' }}>Hecho en Argentina · Ingreso sin contraseñas</small>
        <i className="wv" aria-hidden="true" />
      </aside>
      <main className="fm">{children}</main>
    </div>
  </div>
);
