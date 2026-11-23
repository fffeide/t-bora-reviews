import { useEffect, useRef } from 'react';

type TiltOptions = {
  /** true = el elemento reacciona al puntero en TODA la pantalla (como el cartel del hero). false = solo con el puntero encima. */
  global?: boolean;
  /** Suavizado (0.05 lento … 0.3 rápido). Por defecto 0.2. */
  ease?: number;
};

/**
 * Inclinación 3D + "presión" según dónde se toca.
 * Escribe --rx, --ry, --s, --px y --py con style.setProperty (permitido por la CSP; nunca style="").
 * Funciona con mouse y con dedo. Se apaga si el usuario pidió reducir movimiento.
 */
export function useTilt<T extends HTMLElement>(max = 10, options: TiltOptions = {}) {
  const { global = false, ease = 0.2 } = options;
  const ref = useRef<T>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let tx = 0, ty = 0, ts = 1;   // objetivo
    let cx = 0, cy = 0, cs = 1;   // actual
    let raf = 0;
    let pressed = false;

    const loop = () => {
      cx += (tx - cx) * ease;
      cy += (ty - cy) * ease;
      cs += (ts - cs) * (ease + 0.05);
      el.style.setProperty('--rx', cy.toFixed(2) + 'deg');
      el.style.setProperty('--ry', cx.toFixed(2) + 'deg');
      el.style.setProperty('--s', cs.toFixed(3));
      const falta = Math.abs(tx - cx) + Math.abs(ty - cy) + Math.abs(ts - cs) * 50;
      raf = falta > 0.02 ? requestAnimationFrame(loop) : 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };

    // Apunta al punto tocado/hovereado DENTRO del elemento. El lado del puntero se "hunde".
    const aimLocal = (e: PointerEvent, fuerza: number) => {
      const r = el.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5;   // -0.5 … 0.5
      const ny = (e.clientY - r.top) / r.height - 0.5;
      tx = nx * 2 * max * fuerza;
      ty = -ny * 2 * max * fuerza;
      el.style.setProperty('--px', ((nx + 0.5) * 100).toFixed(1) + '%');
      el.style.setProperty('--py', ((ny + 0.5) * 100).toFixed(1) + '%');
      kick();
    };

    // Modo local: solo con el puntero encima del elemento.
    const hover = (e: PointerEvent) => aimLocal(e, pressed ? 1.8 : 1);
    const leave = () => { pressed = false; tx = 0; ty = 0; ts = 1; kick(); };

    // Modo global (cartel): sigue al mouse en toda la pantalla. El dedo no lo mueve (evita pelear con el scroll).
    const track = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      if (pressed) { aimLocal(e, 1.8); return; }
      tx = (e.clientX / window.innerWidth - 0.5) * max * 2;
      ty = -(e.clientY / window.innerHeight - 0.5) * max * 1.5;
      kick();
    };

    const down = (e: PointerEvent) => { pressed = true; ts = 0.96; aimLocal(e, 1.8); };
    const up = (e: PointerEvent) => {
      if (!pressed) return;
      pressed = false; ts = 1;
      if (e.pointerType === 'touch') { tx = 0; ty = 0; kick(); return; }
      if (global) track(e); else aimLocal(e, 1);
    };

    el.addEventListener('pointerdown', down);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    if (global) {
      window.addEventListener('pointermove', track);
    } else {
      el.addEventListener('pointerenter', hover);
      el.addEventListener('pointermove', hover);
      el.addEventListener('pointerleave', leave);
    }
    return () => {
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('pointermove', track);
      el.removeEventListener('pointerenter', hover);
      el.removeEventListener('pointermove', hover);
      el.removeEventListener('pointerleave', leave);
      cancelAnimationFrame(raf);
    };
  }, [max, global, ease]);

  return ref;
}
