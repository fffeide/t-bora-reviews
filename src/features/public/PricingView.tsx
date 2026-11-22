import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Factory, Store, ArrowRight, Sparkles } from 'lucide-react';

export const PricingView: React.FC = () => {
  const [target, setTarget] = useState<'business' | 'manufacturer'>('business');
  const isManufacturer = target === 'manufacturer';

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--fg)] flex flex-col">
      <header className="w-full border-b border-[var(--line)] bg-[var(--surface)]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <Link to="/" className="font-display text-2xl tracking-tight">tábora <em className="text-[var(--muted)]">reviews</em></Link>
          <div className="flex items-center gap-4 text-xs">
            <Link to="/" className="text-[var(--muted)] hover:text-[var(--fg)]">Inicio</Link>
            <Link to="/ingresar" className="text-[var(--muted)] hover:text-[var(--fg)]">Ingresar</Link>
            <Link to="/registro" className="rounded-full bg-[var(--star)] text-[var(--star-ink)] px-4 py-2 font-semibold">Crear cuenta</Link>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-14 sm:py-20">
        <div className="max-w-2xl mx-auto text-center space-y-4">
          <span className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--star)]"><Sparkles size={14}/> Planes en preparación</span>
          <h1 className="font-display text-4xl sm:text-5xl tracking-tight">Un plan que acompañe tu forma de trabajar.</h1>
          <p className="text-sm sm:text-base text-[var(--muted)] leading-relaxed">Estamos definiendo los límites, funciones y precios de cada plan. No vamos a mostrar tarifas estimadas ni iniciar cobros hasta que las condiciones estén confirmadas.</p>
        </div>

        <div className="mt-10 flex justify-center">
          <div className="inline-flex gap-1 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1">
            <button type="button" onClick={() => setTarget('business')} className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2 ${!isManufacturer ? 'bg-[var(--surface-3)] text-[var(--fg)]' : 'text-[var(--muted)]'}`}><Store size={16}/> Comercio</button>
            <button type="button" onClick={() => setTarget('manufacturer')} className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2 ${isManufacturer ? 'bg-[var(--surface-3)] text-[var(--fg)]' : 'text-[var(--muted)]'}`}><Factory size={16}/> Fabricante</button>
          </div>
        </div>

        <section className="mt-6 rounded-3xl border border-[var(--line)] bg-[var(--surface)] p-6 sm:p-9">
          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="text-xs uppercase tracking-wider font-semibold text-[var(--star)]">{isManufacturer ? 'Taller' : 'Inicial'}</span>
              <h2 className="mt-2 font-display text-3xl">{isManufacturer ? 'Tu red de comercios' : 'Tu comercio, en marcha'}</h2>
            </div>
            {isManufacturer ? <Factory className="text-[var(--muted)]" size={28}/> : <Store className="text-[var(--muted)]" size={28}/>}
          </div>
          <p className="mt-4 max-w-xl text-sm text-[var(--muted)] leading-relaxed">{isManufacturer ? 'Podés crear una cuenta de fabricante y empezar a configurar tu espacio de trabajo.' : 'Podés crear una cuenta de comercio y empezar a configurar tu espacio de trabajo.'} Las condiciones comerciales se informarán antes de que exista cualquier cargo.</p>
          <div className="mt-7 flex flex-col sm:flex-row gap-3">
            <Link to={isManufacturer ? '/registro?tipo=fabricante' : '/registro?tipo=negocio'} className="inline-flex items-center justify-center gap-2 rounded-full bg-[var(--star)] text-[var(--star-ink)] px-5 py-3 text-sm font-semibold">Crear cuenta <ArrowRight size={16}/></Link>
            <span className="inline-flex items-center text-xs text-[var(--muted)]">Sin cobros automáticos habilitados en esta etapa.</span>
          </div>
        </section>

        <p className="mt-6 text-center text-xs text-[var(--faint)]">Los planes Pro y Fábrica se habilitarán cuando estén definidos sus alcances y la integración de pagos esté operativa.</p>
      </main>

      <footer className="border-t border-[var(--line)] py-6">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-wrap justify-center gap-5 text-xs text-[var(--muted)]">
          <Link to="/terms">Términos</Link>
          <Link to="/privacy">Privacidad</Link>
          <Link to="/arrepentimiento">Botón de arrepentimiento</Link>
          <Link to="/status">Estado del sistema</Link>
        </div>
      </footer>
    </div>
  );
};

export default PricingView;
