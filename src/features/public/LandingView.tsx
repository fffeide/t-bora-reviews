import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, BarChart3, Check, ExternalLink, MapPin, Plus, QrCode, Radio, RefreshCw, ScanLine, ShieldCheck, Star, Store } from 'lucide-react';
import { RedirectExperience } from '../../components/public/RedirectExperience';
import { useAuth } from '../../lib/authContext';
import { RatingStars } from '../../components/layout/AuthShell';
import '../../styles/landing-tabora.css';

const FAQ = [
  ['¿El cliente tiene que bajar una app?', 'No. Escanea el QR con la cámara o acerca el celular al cartel NFC. Tábora reconoce el cartel y lo redirige a la ficha de Google.'],
  ['¿Puedo cambiar el enlace de Google?', 'Sí. El cartel usa un enlace dinámico. Actualizás el destino desde tu panel sin reimprimirlo.'],
  ['¿Puedo ver cuántas veces lo escanearon?', 'Sí. Podés consultar los escaneos y el canal usado. Un escaneo no significa que se haya publicado una reseña.'],
  ['¿Se pueden filtrar las reseñas negativas?', 'No. Todos llegan al mismo destino de Google, sin seleccionar personas según su opinión.'],
  ['¿Cómo empiezo?', 'Creás tu cuenta, vinculás tu comercio, cargás el enlace de Google y activás tus carteles.'],
];

const BENEFITS = [
  { icon: QrCode, title: 'QR + NFC', text: 'Dos formas de llegar al mismo lugar. Sin bajar nada.' },
  { icon: BarChart3, title: 'Estadísticas claras', text: 'Mirá cuántos escanean y qué cartel rinde más. Sin adivinar.' },
  { icon: RefreshCw, title: 'Enlace editable', text: 'Si cambia tu link de Google, lo actualizás en el panel. No hay que reimprimir.' },
  { icon: ShieldCheck, title: 'Sin filtrar opiniones', text: 'Todos van a Google, piensen lo que piensen. Es la regla de Google y la nuestra.' },
];

export const LandingView: React.FC = () => {
  const { user, isAuthenticated } = useAuth();
  const dashboardPath = user?.role === 'platform_admin' ? '/admin' : ['manufacturer_admin', 'manufacturer_staff', 'manufacturer_viewer'].includes(user?.role || '') ? '/fabricante' : '/resumen';
  const [demoStep, setDemoStep] = useState<'camera' | 'redirect' | 'google'>('camera');
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const [scans, setScans] = useState(0);
  const [opens, setOpens] = useState(0);
  const root = useRef<HTMLElement>(null);
  const sign = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [taps, setTaps] = useState(128);
  const [pulse, setPulse] = useState(0);

  // Reveal al entrar en pantalla. El estado oculto solo existe cuando JS ya corrió (data-js).
  useEffect(() => {
    setReady(true);
    const els = root.current?.querySelectorAll('.tb-rv');
    if (!els) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('tb-in'); io.unobserve(e.target); } }), { threshold: 0.15 });
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, []);

  // Inclinación del cartel con el puntero (lerp 0.12). Se apaga en touch y con movimiento reducido.
  useEffect(() => {
    const el = sign.current;
    if (!el) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) return;
    if (window.matchMedia('(hover: none)').matches) {
      el.classList.add('tb-sign-mobile-drift');
      return () => el.classList.remove('tb-sign-mobile-drift');
    }
    let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
    const loop = () => {
      cx += (tx - cx) * 0.12; cy += (ty - cy) * 0.12;
      el.style.setProperty('--rx', cy.toFixed(2) + 'deg');
      el.style.setProperty('--ry', cx.toFixed(2) + 'deg');
      raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.02 ? requestAnimationFrame(loop) : 0;
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
    const move = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth - 0.5) * 16;
      ty = -(e.clientY / window.innerHeight - 0.5) * 12;
      kick();
    };
    window.addEventListener('pointermove', move);
    return () => { window.removeEventListener('pointermove', move); cancelAnimationFrame(raf); };
  }, []);

  const tapSign = () => { setTaps((n) => n + 1); setPulse((n) => n + 1); };
  const conv = scans ? Math.round((opens / scans) * 100) : 0;

  return (
    <main className="tb" ref={root} data-js={ready ? 'on' : undefined}>
      <nav className="tb-nav"><div className="tb-nav-inner">
        <Link className="tb-brand" to="/" aria-label="Tábora Reviews, inicio"><span className="tb-brand-mark"><Star size={16} fill="currentColor"/></span><span className="tb-brand-word">tábora<i> reviews</i></span></Link>
        <div className="tb-nav-links"><a href="#como-funciona">Cómo funciona</a><a href="#demo">Demo</a><a href="#preguntas">Preguntas</a><Link to="/precios">Precios</Link><Link to="/ingresar">Ingresar</Link></div>
        <Link className="tb-button tb-button-primary tb-nav-cta" to={isAuthenticated ? dashboardPath : "/registro"}>{isAuthenticated ? "Dashboard" : "Crear cuenta"} <span className="tb-arrow"><ArrowUpRight size={14}/></span></Link>
      </div></nav>

      <header className="tb-hero">
        <div className="tb-wrap tb-hero-grid">
          <div className="tb-hero-copy">
            <div className="tb-eyebrow tb-e1"><span className="tb-pulse"/> Hecho en Argentina · Cartel QR + NFC</div>
            <h1>
              <span className="tb-line"><span className="tb-l1">Tus clientes</span></span>
              <span className="tb-line"><span className="tb-l2">salen contentos.</span></span>
              <span className="tb-line tb-muted"><span className="tb-l3"><em>Que lo cuenten</em></span></span>
              <span className="tb-line tb-muted"><span className="tb-l4"><em>en Google.</em></span></span>
            </h1>
            <p className="tb-lead tb-e2">Un cartel en tu mostrador: apoyan el celu o escanean el QR y caen directo a tu ficha de reseñas. Vos ves cuántos lo usan, en un panel clarito.</p>
            <div className="tb-hero-actions tb-e3"><Link className="tb-button tb-button-primary" to="/registro">Empezar con Tábora <span className="tb-arrow"><ArrowRight size={15}/></span></Link><a className="tb-button tb-button-ghost" href="#demo"><ScanLine size={16}/> Probar la demo</a></div>
            <div className="tb-trust-row tb-e4"><span><Check size={14}/> Sin bajar nada</span><span><Check size={14}/> QR + NFC</span><span><Check size={14}/> Datos claros</span></div>
          </div>

          <div className="tb-hero-art" aria-label="Cartel QR y NFC interactivo">
            <div className="tb-sign" ref={sign}>
              <div className="tb-sign-body">
                <div className="tb-acrylic-shine"/>
                <div className="tb-sign-top"><span className="tb-sign-mark"><Star size={12} fill="currentColor"/></span><b>tábora</b><small>REVIEWS</small></div>
                <div className="tb-sign-stars" aria-hidden="true">{[0,1,2,3,4].map((i)=><Star key={i} size={22} fill="currentColor" strokeWidth={0}/>)}</div>
                <strong className="tb-sign-title">Tu opinión<br/><em>nos ayuda a crecer</em></strong>
                <button type="button" className="tb-nfc" onClick={tapSign} aria-label="Tocar el cartel: suma un toque de ejemplo">
                  <span key={pulse} className={pulse ? 'tb-ring tb-ring-on' : 'tb-ring'}/>
                  <span className="tb-ring tb-ring-2"/>
                  <Radio size={30}/>
                </button>
                <div className="tb-sign-bottom"><span className="tb-acrylic-caption">APOYÁ O ESCANEÁ</span><div className="tb-qr-art"><QrCode size={34}/></div></div>
              </div>
            </div>
            <div className="tb-counter" aria-live="polite"><span className="tb-live-dot"/><small>Toques hoy · ejemplo</small><strong key={taps} className="tb-bump">{taps}</strong></div>
            <p className="tb-art-hint">Tocá el cartel. Es una demostración: no registra escaneos reales.</p>
          </div>
        </div>
      </header>
      <div className="tb-marquee" aria-hidden="true"><div>{[0,1].map((k)=><React.Fragment key={k}>{['Cafés','Peluquerías','Talleres','Kioscos','Gimnasios','Veterinarias','Panaderías','Heladerías','Librerías'].map((r)=><span key={r+k}>{r} <i>✦</i></span>)}</React.Fragment>)}</div></div>

      <section className="tb-section tb-problem"><div className="tb-wrap">
        <div className="tb-section-heading"><span className="tb-kicker">EL PROBLEMA</span><h2>El que se enoja, escribe. El que la pasó bien, se va.</h2><p>Tu local labura bien, pero en Google parece que no. Casi nadie se acuerda de dejar su reseña cuando ya salió por la puerta.</p></div>
        <div className="tb-vs">
          <article className="tb-stat tb-rv"><small>HOY</small><strong>Buscar, encontrar, escribir…</strong><p>Para opinar tienen que encontrar tu perfil y adivinar dónde. Muchos lo dejan para después, y ese después no llega.</p><div className="tb-bar tb-bar-14"><i/></div></article>
          <article className="tb-stat tb-stat-hi tb-rv"><small>CON TÁBORA</small><strong>Un toque y estás en tu ficha</strong><p>El cartel está justo donde pagan. Sin buscar nada y sin instalar apps: el camino ya está servido.</p><div className="tb-bar tb-bar-82"><i/></div></article>
        </div>
      </div></section>

      <section className="tb-section tb-demo-section" id="demo" aria-label="Ejemplo de Gran Café Tortoni. Tábora no está afiliada a este comercio."><div className="tb-wrap">
        <div className="tb-section-heading"><span className="tb-kicker">PROBALO VOS</span><h2>Así funciona cuando escanean tu cartel.</h2><p>La pantalla del teléfono replica el flujo actual de Tábora Reviews. El comercio es un ejemplo ilustrativo, no un cliente real.</p></div>
        <div className="tb-demo-grid">
          <div className="tb-demo-phone-wrap">
            <div className="tb-demo-label"><span className="tb-demo-dot"/> DEMO INTERACTIVA</div>
            <div className="tb-phone">
              <div className="tb-phone-status"><span>9:41</span><span>●●●　▰</span></div>
              {demoStep === 'camera' ? <div className="tb-camera-screen">
                <div className="tb-camera-top"><span>Cámara</span><span>●　◉　⚙</span></div>
                <div className="tb-camera-view tb-camera-view-tortoni">
                  <div className="tb-camera-focus">
                    <img className="tb-tortoni-logo tb-tortoni-logo-camera" src="https://copperbridge.org/wp-content/uploads/2019/10/logo-rectangular-01.jpg" alt="Logotipo de Café Tortoni" onError={(event)=>{event.currentTarget.style.display='none';}}/>
                    <b>Gran Café Tortoni</b><small>Mostrador · Cartel QR + NFC</small>
                  </div>
                  <div className="tb-camera-corners"/>
                  <div className="tb-camera-scanline"/>
                </div>
                <div className="tb-camera-detected"><QrCode size={18}/><span><b>QR detectado</b><small>reviews.tabora.ar/r/•••••</small></span></div>
                <button className="tb-phone-demo-button" onClick={()=>{setScans((n)=>n+1);setDemoStep('redirect');}} type="button">Abrir enlace <ArrowRight size={15}/></button>
                <p className="tb-camera-note">Con NFC, el enlace se abre directamente.</p>
              </div> : demoStep === 'redirect' ? <RedirectExperience compact cartelName="Mostrador" actionLabel="Ir a reseñas ahora" onAction={()=>{setOpens((n)=>n+1);setDemoStep('google');}}/> : <div className="tb-google-screen">
                <div className="tb-google-top"><span className="tb-google-g">G</span><b>Google Maps</b><span>⋮</span></div>
                <div className="tb-google-map-art"><MapPin size={30}/><span>Av. de Mayo</span></div>
                <div className="tb-google-place">
                  <img className="tb-tortoni-logo" src="https://copperbridge.org/wp-content/uploads/2019/10/logo-rectangular-01.jpg" alt="Logotipo de Café Tortoni" onError={(event)=>{event.currentTarget.style.display='none';}}/>
                  <div><h3>Gran Café Tortoni</h3><p>Av. de Mayo 825 · Buenos Aires</p><small>Cafetería · Sitio histórico de Buenos Aires</small></div>
                </div>
                <div className="tb-google-actions"><span>Cómo llegar</span><span>Guardar</span><span>Compartir</span></div>
                <a className="tb-google-open" href="https://www.google.com/maps/search/Lunch%2Bat%2BCaf%C3%A9+Tortoni%2C%2BBuenos+Aires%2C%2BArgentina" target="_blank" rel="noreferrer">Ver ficha en Google Maps <ExternalLink size={13}/></a>
                <button className="tb-google-retry" onClick={()=>setDemoStep('camera')} type="button">Volver a probar</button>
              </div>}
            </div>

          </div>
          <div className="tb-demo-explain">
            <div className="tb-demo-step"><span>01</span><div><b>Escaneás el QR</b><p>La cámara detecta el enlace único del cartel. Con NFC, el celular abre ese enlace directamente.</p></div></div>
            <div className="tb-demo-step"><span>02</span><div><b>Tábora procesa el cartel</b><p>Registra el escaneo y prepara la redirección al destino configurado por el comercio.</p></div></div>
            <div className="tb-demo-step"><span>03</span><div><b>Llegás a Google Maps</b><p>El cliente termina en la ficha del comercio para consultar o dejar su reseña.</p></div></div>
            <div className="tb-live" aria-live="polite"><div className="tb-live-head"><b>Así lo ve el dueño</b><span><i/> en vivo · ejemplo</span></div>
              <div className="tb-live-grid"><div key={`s${scans}`} className="tb-bump"><small>Toques al cartel</small><strong>{scans}</strong></div><div key={`o${opens}`} className="tb-bump"><small>Fueron a reseñar</small><strong>{opens}</strong></div><div><small>Conversión</small><strong>{conv}%</strong></div></div>
              <p>Recorré la demo del celu y mirá cómo se mueven los números.</p></div>

          </div>
        </div>
      </div></section>

      <section className="tb-section" id="como-funciona"><div className="tb-wrap">
        <div className="tb-section-heading"><span className="tb-kicker">HECHO PARA EL DÍA A DÍA</span><h2>Fácil para tu cliente. Útil para vos.</h2></div>
        <div className="tb-benefit-grid">{BENEFITS.map(({icon:Icon,title,text})=><article className="tb-benefit" key={title}><span className="tb-benefit-icon"><Icon size={22}/></span><h3>{title}</h3><p>{text}</p></article>)}</div>
      </div></section>

      <section className="tb-section tb-steps-section"><div className="tb-wrap">
        <div className="tb-section-heading"><span className="tb-kicker">ARRANCÁS EN TRES PASOS</span><h2>Tu comercio, conectado.</h2></div>
        <div className="tb-steps"><article><span>01</span><div><Store size={22}/><h3>Registrá tu comercio</h3><p>Creá tu cuenta y vinculá tu ficha de Google.</p></div></article><article><span>02</span><div><QrCode size={22}/><h3>Activá tus carteles</h3><p>Vinculá cada cartel al comercio y elegí dónde ubicarlo.</p></div></article><article><span>03</span><div><BarChart3 size={22}/><h3>Seguí la actividad</h3><p>Consultá los escaneos y el rendimiento desde tu panel.</p></div></article></div>
      </div></section>

      <section className="tb-section tb-faq-section" id="preguntas"><div className="tb-wrap tb-faq-wrap">
        <div><span className="tb-kicker">PREGUNTAS FRECUENTES</span><h2>Lo que está bueno saber.</h2><p className="tb-section-copy">Sin vueltas ni letra chica.</p></div>
        <div className="tb-faq-list">{FAQ.map(([q,a],i)=><div className="tb-faq-item" key={q}><button type="button" aria-expanded={faqOpen===i} onClick={()=>setFaqOpen(faqOpen===i?null:i)}><span>{q}</span><Plus size={18}/></button>{faqOpen===i&&<p>{a}</p>}</div>)}</div>
      </div></section>

      <section className="tb-final-section"><div className="tb-wrap tb-final-card"><RatingStars className="tb-final-stars" label="Elegí una calificación de ejemplo"/><span className="tb-kicker">TÁBORA REVIEWS</span><h2>Hacé que sea fácil dejar una reseña.</h2><p>Creá tu cuenta y empezá a conectar tus carteles con tu comercio.</p><Link className="tb-button tb-button-primary tb-button-lg" to="/registro">Crear mi cuenta <span className="tb-arrow"><ArrowRight size={16}/></span></Link></div></section>

    </main>
  );
};
export default LandingView;
