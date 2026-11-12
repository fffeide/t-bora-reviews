import React from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from '../ui/Avatar';
import '../../styles/auth-shell.css';

const STAR = 'M12 2l3 7 7 .6-5.3 4.7 1.7 7.2L12 17.8 5.6 21.5l1.7-7.2L2 9.6 9 9z';

export const AuthShell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-screen bg-black text-[#f1f1ee] lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
    <aside className="auth-brand hidden lg:flex flex-col justify-between p-12 border-r border-[#242426] bg-[#111113] relative overflow-hidden">
      <Link to="/" aria-label="Ir al inicio" className="relative z-10 inline-flex w-fit"><BrandLogo showToqueBadge={false} /></Link>
      <div className="relative z-10">
        <div className="auth-stars" aria-hidden="true">{[0,1,2,3,4].map(i=><svg key={i} viewBox="0 0 24 24" style={{animationDelay:`${i*.25}s`}}><path d={STAR}/></svg>)}</div>
        <h2 className="mt-8 text-4xl xl:text-5xl font-extrabold leading-[1.08] tracking-tight" style={{fontFamily:"'Sora','Inter',sans-serif"}}>Tus clientes están contentos. <span className="text-[#bec8ff]">Que lo digan en Google.</span></h2>
        <p className="mt-5 max-w-md text-[#9c9c98]">Un cartel en tu mostrador, un toque y tu cliente cae directo a dejar su reseña. Vos ves los números en vivo.</p>
      </div>
      <p className="text-xs text-[#9c9c98] relative z-10">Hecho en Argentina · Sin contraseñas · Ley 25.326</p>
      <i className="auth-wave"/><i className="auth-wave auth-wave-delayed"/>
    </aside>
    <main className="flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-12">{children}</main>
  </div>
);