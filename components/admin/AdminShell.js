'use client';
import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import { setNames } from '@/components/admin/ui';
import { usePathname } from 'next/navigation';
import { MdMenu, MdClose } from 'react-icons/md';
import { MdDashboard, MdReceiptLong, MdSportsEsports, MdLogout, MdRefresh, MdLock, MdBarChart, MdNotificationsActive, MdNotificationsOff, MdSettings, MdOpenInNew, MdCircle, MdAccountBalanceWallet, MdStorefront, MdImage, MdCampaign, MdTune } from 'react-icons/md';

const Ctx = createContext({ data: null, reload: () => {}, loading: false });
export function useAdmin() {
  return useContext(Ctx);
}

const NAV = [
  ['/admin', 'Inicio', MdDashboard],
  ['/admin/pedidos', 'Pedidos', MdReceiptLong],
  ['/admin/pagos', 'Pagos', MdAccountBalanceWallet],
  ['/admin/juegos', 'Juegos', MdSportsEsports],
  ['/admin/banners', 'Banners', MdImage],
  ['/admin/ff-descuento', 'Primera recarga FF', MdCampaign],
  ['/admin/reportes', 'Reportes', MdBarChart],
  ['/admin/ajustes', 'Configuración', MdTune],
];

const NAV_GROUPS = [
  { title: 'DÍA A DÍA', items: NAV.slice(0, 3) },
  { title: 'TIENDA', items: NAV.slice(3, 6) },
  { title: 'NEGOCIO', items: NAV.slice(6) },
];

const MOBILE_NAV = NAV.slice(0, 4);

function Num({ n, className = '' }) {
  if (!n) return null;
  return <span className={'rounded-full bg-red-500 px-1.5 text-center text-[11px] font-bold leading-[18px] text-white ' + className}>{n > 99 ? '99+' : n}</span>;
}

export default function AdminShell({ children }) {
  const path = usePathname() || '/admin';
  useEffect(() => { setMobileOpen(false); }, [path]);
  const [authed, setAuthed] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [pw, setPw] = useState('');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [err, setErr] = useState('');
  const [sound, setSound] = useState(false);
  const [alertN, setAlertN] = useState(0);
  const prevPend = useRef(null);
  const audioRef = useRef(null);
  const reloadInFlight = useRef(null);

  useEffect(() => {
    try {
      setSound(localStorage.getItem('rb_admin_sound') === '1');
    } catch (e) {}
  }, []);

  function beep() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!audioRef.current) audioRef.current = new AC();
      const ac = audioRef.current;
      if (ac.state === 'suspended') ac.resume();
      [0, 0.2].forEach((t, i) => {
        const o = ac.createOscillator();
        const g = ac.createGain();
        o.type = 'sine';
        o.frequency.value = i ? 1175 : 880;
        g.gain.setValueAtTime(0.0001, ac.currentTime + t);
        g.gain.exponentialRampToValueAtTime(0.35, ac.currentTime + t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + t + 0.18);
        o.connect(g);
        g.connect(ac.destination);
        o.start(ac.currentTime + t);
        o.stop(ac.currentTime + t + 0.2);
      });
    } catch (e) {}
  }

  function toggleSound() {
    const next = !sound;
    setSound(next);
    try {
      localStorage.setItem('rb_admin_sound', next ? '1' : '0');
    } catch (e) {}
    if (next) {
      beep();
      try {
        navigator.vibrate && navigator.vibrate(150);
      } catch (e) {}
    }
  }

  useEffect(() => {
    if (!data) return;
    const n = data.counts?.PENDIENTE || 0;
    if (prevPend.current !== null && n > prevPend.current) {
      setAlertN((a) => a + (n - prevPend.current));
      if (sound) {
        beep();
        try {
          navigator.vibrate && navigator.vibrate([200, 100, 200]);
        } catch (e) {}
      }
    }
    prevPend.current = n;
  }, [data, sound]);

  useEffect(() => {
    if (!alertN) return;
    const t = setTimeout(() => setAlertN(0), 8000);
    return () => clearTimeout(t);
  }, [alertN]);

  const reload = useCallback(() => {
    if (reloadInFlight.current) {
      return reloadInFlight.current;
    }

    const request = (async () => {
      setLoading(true);
      try {
        const r = await fetch('/api/admin/resumen', { cache: 'no-store' });
        if (r.status === 401) {
          setAuthed(false);
        } else if (r.ok) {
          const d = await r.json();
          setNames(d.names);
          setData(d);
          setAuthed(true);
        } else {
          setAuthed((a) => (a === null ? false : a));
          setErr('Error al cargar el resumen (' + r.status + ')');
        }
      } catch (e) {
        setErr('Sin conexión');
        setAuthed((a) => (a === null ? false : a));
      } finally {
        setLoading(false);
        reloadInFlight.current = null;
      }
    })();

    reloadInFlight.current = request;
    return request;
  }, []);

  useEffect(() => {
    reload();
    const t = setInterval(() => {
      if (document.visibilityState === 'visible') reload();
    }, 15000);
    return () => clearInterval(t);
  }, [reload]);

  useEffect(() => {
    const n = data?.counts?.PENDIENTE || 0;
    document.title = (n ? '(' + n + ') ' : '') + 'Admin · Flakito Gaming';
  }, [data]);

  async function login() {
    setErr('');
    try {
      const r = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pw }),
      });
      if (r.ok) {
        setPw('');
        await reload();
      } else if (r.status === 429) setErr('Demasiados intentos. Espera un minuto.');
      else if (r.status === 500) setErr('Falta configurar ADMIN_PASSWORD en Vercel.');
      else setErr('Clave incorrecta');
    } catch (e) {
      setErr('Sin conexión');
    }
  }

  async function logout() {
    try {
      await fetch('/api/admin/login', { method: 'DELETE' });
    } catch (e) {}
    setData(null);
    setAuthed(false);
  }

  if (authed === null) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="skeleton h-10 w-40 rounded-2xl" />
      </div>
    );
  }

  if (authed === false) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-white">
        <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-zinc-950/80 p-6">
          <div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-r from-yellow-300 to-orange-400 text-black">
            <MdLock className="text-2xl" />
          </div>
          <h1 className="font-display text-2xl font-bold uppercase tracking-wide">Panel de control</h1>
          <p className="mb-5 mt-1 text-sm text-white/50">Ingresa tu clave de administrador.</p>
          <input
            type="password"
            value={pw}
            onChange={(e) => setPw(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') login();
            }}
            placeholder="Clave"
            className="mb-3 w-full rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-white outline-none focus:border-yellow-300/60"
          />
          <button
            onClick={login}
            className="w-full rounded-2xl bg-gradient-to-r from-yellow-300 to-orange-400 px-4 py-3 font-bold text-black shadow-lg shadow-orange-500/30"
          >
            Entrar
          </button>
          {err && <p className="mt-3 text-sm text-red-300">{err}</p>}
        </div>
      </div>
    );
  }

  const active = (href) =>
    href === '/admin'
      ? path === '/admin'
      : path === href || path.startsWith(href + '/') || (href === '/admin/banners' && path === '/admin/detalle-banners');
  const current = NAV.find(([h]) => active(h)) || NAV[0];
  // Lo que necesita una accion del administrador, no los pedidos que aun no se pagan.
  const badge = { '/admin/pedidos': data?.counts?.PAGADO || 0, '/admin/pagos': data?.porRevisar || 0 };

  return (
    <Ctx.Provider value={{ data, reload, loading }}>
      <div className="min-h-screen text-white md:pl-64">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r barra p-4 md:flex">
          <div className="mb-8 flex items-center gap-3 border-b border-white/10 pb-6">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-[#00D9FF] to-[#007BFF] text-slate-950 shadow-lg shadow-cyan-500/20">
              <MdSportsEsports className="text-2xl" />
            </div>
            <div className="leading-tight">
              <div className="font-display text-lg font-bold uppercase tracking-wide">Flakito Gaming</div>
              <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.2em] text-[#00D9FF]">Admin Console</div>
            </div>
          </div>
          <nav aria-label="Navegación administrativa" className="min-h-0 flex-1 space-y-5 overflow-y-auto pb-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.title}>
                <div className="mb-2 px-4 text-[10px] font-bold uppercase tracking-[0.2em] text-white/35">
                  {group.title}
                </div>
                <div className="space-y-1">
                  {group.items.map(([href, label, Icon]) => (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active(href) ? 'page' : undefined}
                      className={
                        'flex items-center gap-3 rounded-xl border px-3 py-2.5 text-sm font-semibold transition ' +
                        (active(href)
                          ? 'border-cyan-400/50 bg-cyan-400/15 text-cyan-200'
                          : 'border-transparent text-slate-400 hover:bg-white/5 hover:text-white')
                      }
                    >
                      <Icon className="shrink-0 text-xl" />
                      <span className="min-w-0 flex-1">{label}</span>
                      <Num n={badge[href]} />
                    </Link>
                  ))}
                </div>
              </div>
            ))}
          </nav>
          <div className="mt-auto space-y-3 border-t border-white/10 pt-4">
            <Link href="/" target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-slate-400 transition hover:bg-white/5 hover:text-white">
              <MdOpenInNew className="text-xl" /> Ver tienda
            </Link>
          <button
            onClick={logout}
            className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold text-slate-400 transition hover:bg-red-500/10 hover:text-red-300"
          >
            <MdLogout className="text-xl" /> Cerrar sesión
          </button>
          </div>
        </aside>

        <header className="barra sticky top-0 z-20 border-b">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 md:px-7">
            <h1 className="min-w-0 truncate text-xl font-bold tracking-tight text-white">{current[1]}</h1>
            <div className="flex shrink-0 gap-1">
              <button
                onClick={toggleSound}
                aria-label={sound ? 'Apagar sonido de avisos' : 'Activar sonido de avisos'}
                className={'grid h-11 w-11 place-items-center rounded-xl transition active:scale-95 ' + (sound ? 'bg-cyan-400/10 text-[#00D9FF]' : 'text-slate-400')}
              >
                {sound ? <MdNotificationsActive className="text-xl" /> : <MdNotificationsOff className="text-xl" />}
              </button>
              <ThemeToggle className="h-11 w-11 rounded-xl text-slate-400" />
              <button onClick={reload} aria-label="Actualizar" className="grid h-11 w-11 place-items-center rounded-xl text-slate-400 transition active:scale-95">
                <MdRefresh className={'text-xl ' + (loading ? 'animate-spin' : '')} />
              </button>
            </div>
          </div>
        </header>

        {mobileOpen && (
          <button type="button" aria-label="Cerrar menú" onClick={() => setMobileOpen(false)} className="fixed inset-0 z-40 bg-black/60 md:hidden" />
        )}
        {mobileOpen && (
          <nav
            id="admin-mobile-menu"
            aria-label="Menú administrativo móvil"
            className="barra fixed inset-x-0 bottom-[calc(60px+env(safe-area-inset-bottom))] z-50 max-h-[75vh] overflow-y-auto rounded-t-3xl border-t p-4 md:hidden"
          >
            {NAV_GROUPS.map((group) => (
              <div key={group.title} className="mb-4 last:mb-0">
                <div className="mb-2 px-3 text-[10px] font-bold tracking-widest text-cyan-300/70">
                  {group.title}
                </div>
                {group.items.map(([href, label, Icon]) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileOpen(false)}
                    aria-current={active(href) ? 'page' : undefined}
                    className={
                      'flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-semibold ' +
                      (active(href)
                        ? 'bg-cyan-400/15 text-cyan-200'
                        : 'text-slate-300 hover:bg-white/5')
                    }
                  >
                    <Icon className="text-xl" />
                    <span className="flex-1">{label}</span>
                    <Num n={badge[href]} />
                  </Link>
                ))}
              </div>
            ))}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Link href="/" target="_blank" rel="noopener noreferrer" className="flex items-center justify-center gap-2 rounded-xl bg-white/5 py-3 text-sm font-semibold text-slate-300">
                <MdOpenInNew className="text-lg" /> Ver tienda
              </Link>
              <button onClick={logout} className="flex items-center justify-center gap-2 rounded-xl bg-red-400/10 py-3 text-sm font-semibold text-red-300">
                <MdLogout className="text-lg" /> Cerrar sesión
              </button>
            </div>
          </nav>
        )}

        {alertN > 0 && (
          <Link
            href="/admin/pedidos"
            onClick={() => setAlertN(0)}
            className="fixed inset-x-3 top-3 z-50 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-[#00E5FF] to-[#009DFF] px-4 py-3 text-sm font-bold text-slate-950 shadow-xl shadow-cyan-500/30 md:left-[17rem]"
          >
            <MdNotificationsActive className="text-2xl" />
            {alertN === 1 ? 'Nuevo pedido pendiente' : alertN + ' pedidos nuevos pendientes'}
            <span className="ml-auto text-xs">Ver</span>
          </Link>
        )}
        <main className="mx-auto max-w-7xl px-4 pb-28 pt-6 md:px-7 md:pb-10 md:pt-8">{children}</main>

        <nav aria-label="Navegación principal" className="barra fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t pb-[env(safe-area-inset-bottom)] md:hidden">
          {MOBILE_NAV.map(([href, label, Icon]) => (
            <Link
              key={href}
              href={href}
              aria-current={active(href) ? 'page' : undefined}
              className={'relative flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors ' + (active(href) && !mobileOpen ? 'text-[#00D9FF]' : 'text-slate-400')}
            >
              <Icon className="text-2xl" />
              {label}
              <Num n={badge[href]} className="absolute left-1/2 top-1.5 ml-1.5" />
            </Link>
          ))}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-expanded={mobileOpen}
            aria-controls="admin-mobile-menu"
            className={'flex min-h-[60px] flex-col items-center justify-center gap-1 text-[11px] font-semibold ' + (mobileOpen || !MOBILE_NAV.some(([h]) => active(h)) ? 'text-[#00D9FF]' : 'text-slate-400')}
          >
            {mobileOpen ? <MdClose className="text-2xl" /> : <MdMenu className="text-2xl" />}
            Más
          </button>
        </nav>
      </div>
    </Ctx.Provider>
  );
}
