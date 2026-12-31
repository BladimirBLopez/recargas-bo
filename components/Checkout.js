'use client';
import { useState, useEffect } from 'react';
import {
  MdQrCode2,
  MdAccountBalanceWallet,
  MdChevronRight,
  MdKeyboardArrowDown,
  MdDescription,
  MdListAlt,
  MdLock,
} from 'react-icons/md';
import { motion } from 'framer-motion';
import OrderPay from '@/components/OrderPay';
import { useCripto, aceptaCripto } from '@/components/useCripto';
import GameImg from '@/components/GameImg';
import FFDiscountOffer from '@/components/FFDiscountOffer';
import styles from './CheckoutPackages.module.css';

const inputCls =
  'w-full rounded-2xl border-2 border-white/15 bg-zinc-950 px-4 py-3.5 text-base outline-none placeholder:text-white/40 focus:border-yellow-300 focus:shadow-[0_0_18px_-4px_rgb(var(--accent)/0.7)]';
const PAGE = 8;

function Step({ n, title, action, children, className }) {
  return (
    <section className={className}>
      <div className="mb-3 flex items-center gap-3">
        <span className="grid h-8 w-9 -skew-x-12 place-items-center rounded-md bg-yellow-300 font-display text-lg font-extrabold italic text-black shadow-[0_0_14px_rgb(var(--accent)/0.6)]">
          {n}
        </span>
        <h2 className="font-display text-xl font-extrabold uppercase italic">{title}</h2>
        <span className="h-px flex-1 bg-gradient-to-r from-yellow-300/60 to-transparent" />
        {action}
      </div>
      {children}
    </section>
  );
}

function Acc({ icon: Icon, title, children }) {
  return (
    <details className="group border-b border-white/10 last:border-0">
      <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-4 font-semibold [&::-webkit-details-marker]:hidden">
        {Icon && (
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-yellow-300/15 text-yellow-300">
            <Icon size={20} />
          </span>
        )}
        <span className="flex-1">{title}</span>
        <MdKeyboardArrowDown size={22} className="text-white/60 transition group-open:rotate-180" />
      </summary>
      <div className="space-y-1 px-4 pb-4 text-sm text-white/70">{children}</div>
    </details>
  );
}

function parse(label) {
  const m = label.match(/^(\d[\d.,]*(?:\s*\+\s*\d[\d.,]*)?)\s*(.*)$/);
  if (!m) return { big: label, unit: '', num: false };
  const hasGem = m[2].includes('💎');
  const unit = m[2].replace('💎', '').trim() || (hasGem ? 'DIAMANTES' : '');
  return { big: m[1], unit: unit.toUpperCase(), num: true };
}

const isPass = (p) => /pase/i.test(p.label);

export default function Checkout({ game }) {
  const [pkgId, setPkgId] = useState(null);
  const [playerId, setPlayerId] = useState('');
  const [tab, setTab] = useState('rec');
  const [all, setAll] = useState(false);
  const [order, setOrder] = useState(null);
  const [payMethod, setPayMethod] = useState('bank');
  const [verif, setVerif] = useState(null);
  const [creating, setCreating] = useState(false);
  const [err, setErr] = useState('');
  const [zone, setZone] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [discAvail, setDiscAvail] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem('rb_order');
      if (!raw) return;
      const o = JSON.parse(raw);
      if (o.slug === game.slug && Date.now() - o.ts < 2 * 60 * 60 * 1000) {
        setOrder(o);
        // Si ese pedido ya no esta PENDIENTE (pagado, entregado, cancelado, expirado o inexistente), se descarta.
        if (o.code) {
          fetch('/api/pedido/estado?code=' + encodeURIComponent(o.code), { cache: 'no-store' })
            .then((r) => (r.ok || r.status === 404 ? r.json() : null))
            .then((d) => {
              if (!d) return;
              if ((d.status && d.status !== 'PENDIENTE') || d.error === 'no_existe') {
                try {
                  const cur = JSON.parse(localStorage.getItem('rb_order') || 'null');
                  if (cur && cur.code === o.code) localStorage.removeItem('rb_order');
                } catch (e) {}
                setOrder((x) => (x && x.code === o.code ? null : x));
              }
            })
            .catch(() => {});
        }
      }
    } catch (e) {}
  }, [game.slug]);

  const pkg = game.packages.find((p) => p.id === pkgId);
  const cripto = useCripto();
  const criptoOk = pkg ? aceptaCripto(cripto, pkg.price) : Boolean(cripto?.activo);
  const metodo = (payMethod === 'usdt' && criptoOk) || (payMethod === 'binance' && cripto?.binance) ? payMethod : 'bank';
  const secName = (id, d) => (game.sections || []).find((s) => s.id === id)?.name || d;
  const sectionTabs = [
    {
      id: 'rec',
      name: secName('rec', 'Recargas'),
      packages: game.packages.filter(
        p => p.sectionId === 'rec' || (!p.sectionId && !isPass(p))
      )
    },
    {
      id: 'pass',
      name: secName('pass', 'Pases'),
      packages: game.packages.filter(
        p => p.sectionId === 'pass' || (!p.sectionId && isPass(p))
      )
    },
    ...(game.sections || [])
      .filter(s => s.active && s.id !== 'rec' && s.id !== 'pass')
      .map(s => ({
        id: s.id,
        name: s.name,
        packages: game.packages.filter(
          p => p.sectionId === s.id
        )
      }))
  ].filter(s => s.packages.length > 0);

  const isFragmentPackage = (p) => /fragment|caja/i.test(String(p.label || ''));
  const fragmentPackages = game.slug === 'free-fire'
    ? game.packages.filter(isFragmentPackage)
    : [];
  if (fragmentPackages.length) {
    for (const section of sectionTabs) {
      section.packages = section.packages.filter((p) => !isFragmentPackage(p));
    }
    sectionTabs.push({
      id: 'fragmentos',
      name: 'Fragmentos',
      packages: fragmentPackages,
    });
  }

  const hasTabs = sectionTabs.length > 1;
  const active = sectionTabs.some(s => s.id === tab)
    ? tab
    : sectionTabs[0]?.id || 'rec';
  const list = sectionTabs.find(
    s => s.id === active
  )?.packages || [];
  const shown = list;

  const isFF = game.slug === 'free-fire';
  const activeName = sectionTabs.find((s) => s.id === active)?.name || '';
  const isLikes = /like/i.test(String(active)) || /like/i.test(activeName);
  const isRbx = game.slug === 'roblox';
  const hasVerif = isFF || isRbx || game.slug === 'mobile-legends';
  const id = playerId.trim();
  const idFormatOk = /^\d{8,12}$/.test(id);
  const isML = game.slug === 'mobile-legends';
  const useArtworkCards = !isML;
  const isMagic = game.slug === 'magic-chess-gogo';
  const needsZone = isML || isMagic;
  const zoneT = zone.trim();
  const formatOk = isRbx ? /^[A-Za-z0-9_]{3,20}$/.test(id) : isML ? /^\d{5,12}$/.test(id) && /^\d{1,5}$/.test(zoneT) : /^\d{8,12}$/.test(id);
  const mlOk = /^\d{5,12}$/.test(id) && /^\d{1,5}$/.test(zoneT);
  const isPubg = game.slug === 'pubg-mobile';
  const pubgOk = /^\d{7,14}$/.test(id);
  // Cuentas sin nombre verificado: el cliente confirma sus datos antes de comprar.
  const softUnverified = (isML && mlOk && verif?.state === 'unknown') || (isPubg && pubgOk) || (isMagic && mlOk);
  const unverifiedTitle = (isPubg || isMagic) ? 'Sin verificación automática' : 'No pudimos confirmar el nombre de esta cuenta';
  const fullId = needsZone ? `${id} (${zoneT})` : id;

  useEffect(() => {
    if (!hasVerif || !formatOk) {
      setVerif(null);
      return;
    }
    setVerif({ state: 'loading' });
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/verificar-id?game=${game.slug}&id=${id}&zone=${encodeURIComponent(zoneT)}`, { signal: ctrl.signal });
        const d = await r.json();
        if (d.ok) setVerif({ state: 'ok', nickname: d.nickname, username: d.username || '', region: d.region, avatar: d.avatar || '' });
        else if (d.code === 'INVALID_PLAYER') setVerif({ state: 'invalid' });
        else setVerif({ state: 'unknown' });
      } catch (e) {
        if (!ctrl.signal.aborted) setVerif({ state: 'unknown' });
      }
    }, 600);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [id, zoneT, hasVerif, formatOk, game.slug]);

  useEffect(() => {
    setConfirmed(false);
  }, [id, zoneT]);

  const idReady = isMagic
    ? mlOk && confirmed
    : isML
    ? mlOk && (verif?.state === 'ok' || (softUnverified && confirmed))
    : isPubg
      ? pubgOk && confirmed
      : hasVerif
      ? formatOk && (verif?.state === 'ok' || verif?.state === 'unknown')
      : id.length > 3;
  const ready = Boolean(pkg) && idReady;
  const showCard = hasVerif && verif?.state === 'ok';
  const discOn = isFF && idReady && discAvail;
  const discTab = discOn && tab === 'disc';
  useEffect(() => {
    if (tab === 'disc' && !discOn) setTab(sectionTabs[0]?.id || 'rec');
  }, [tab, discOn]);
  const hint = !idReady
    ? isMagic
      ? (mlOk ? 'Confirma tus datos' : 'Escribe tu ID y Zona')
      : isML
      ? mlOk && verif?.state === 'loading'
        ? 'Verificando tu cuenta…'
        : softUnverified
          ? 'Confirma tus datos'
          : 'Escribe tu ID y Zona'
      : isPubg && pubgOk
        ? 'Confirma tus datos'
        : 'Escribe tu ID'
    : !pkg
      ? 'Elige un paquete'
      : '';

  async function createOrder() {
    if (creating || !ready) return;
    setCreating(true);
    setErr('');
    try {
      const r = await fetch('/api/pedido', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug: game.slug,
          packageId: pkg.id,
          playerId: fullId,
          nickname: verif?.state === 'ok' ? verif.nickname : undefined,
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.code) {
        setErr('No pudimos crear tu pedido. Intenta otra vez en unos segundos.');
        return;
      }
      setOrder({
        code: d.code,
        orderId: d.orderId,
        slug: game.slug,
        ts: Date.now(),
        game: game.name,
        pkg: d.pkg || pkg.label,
        price: d.price,
        idLabel: game.idLabel,
        id: fullId,
        nick: verif?.state === 'ok' ? verif.nickname : undefined,
      });
    } catch (e) {
      setErr('Sin conexión. Revisa tu internet e intenta otra vez.');
    } finally {
      setCreating(false);
    }
  }

  if (order) {
    return (
      <>
        <style>{'#mas-juegos{display:none}'}</style>
        <OrderPay order={order} initialMethod={metodo} onBack={() => setOrder(null)} />
      </>
    );
  }

  return (
    <div className="space-y-8 pb-32">
      <Step
        n="1"
        title={needsZone ? 'ID de usuario y Zona' : game.idLabel}
        action={
          showCard && (
            <button
              onClick={() => {
                setPlayerId('');
                setZone('');
                setVerif(null);
              }}
              className="rounded-xl border border-yellow-300 px-3 py-1 font-display text-sm font-bold uppercase text-yellow-300"
            >
              Cambiar
            </button>
          )
        }
      >
        <div className="space-y-3">
          {!showCard && (
            <div className={needsZone ? 'grid grid-cols-[1fr_7.5rem] gap-3' : ''}>
              <input
                value={playerId}
                onChange={(e) => setPlayerId(e.target.value)}
                placeholder={needsZone ? 'ID de usuario' : game.idLabel}
                inputMode={game.kind === 'tarjeta' ? 'text' : 'numeric'}
                className={inputCls}
              />
              {needsZone && (
                <input
                  value={zone}
                  onChange={(e) => setZone(e.target.value.replace(/\D/g, '').slice(0, 5))}
                  placeholder="Zona"
                  inputMode="numeric"
                  className={inputCls}
                />
              )}
            </div>
          )}
          
          {needsZone && id !== '' && zoneT !== '' && !mlOk && (
            <p className="text-sm text-red-400">El ID debe tener solo números (5 a 12 dígitos) y la Zona hasta 5 dígitos.</p>
          )}
          {!hasVerif && !isPubg && !isMagic && idReady && !showCard && (
            <div className="rounded-2xl border border-l-4 border-white/15 border-l-yellow-300 bg-black p-4 text-sm">
              <p className="text-white/50">Se recargará a:</p>
              <p className="mt-1 font-bold text-white">
                {game.name} · {needsZone ? `ID ${id} · Zona ${zoneT}` : `${game.idLabel}: ${id}`}
              </p>
              {verif?.state === 'unknown' && (
                <p className="mt-2 text-xs text-yellow-300">No pudimos verificar el nombre ahora. Revisa bien tus datos antes de comprar.</p>
              )}
            </div>
          )}
          {hasVerif && verif?.state === 'loading' && <p className="text-sm text-white/60">{isRbx ? 'Verificando usuario...' : 'Verificando ID...'}</p>}
          {showCard && (
            <div className="rounded-3xl border border-white/15 bg-black p-5">
              <div className="flex items-center gap-4">
                <div
                  className={`flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-gradient-to-br ${game.color} text-3xl`}
                >
                  {verif.avatar ? (
                    <img
                      src={verif.avatar}
                      alt="Avatar del jugador"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                        e.currentTarget.parentElement?.querySelector('[data-avatar-fallback]')?.classList.remove('hidden');
                      }}
                    />
                  ) : null}
                  <span
                    data-avatar-fallback
                    className={verif.avatar ? 'hidden' : ''}
                  >
                    {game.emoji}
                  </span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xl font-bold text-white">{game.name}</p>
                  <div className="mt-1 flex justify-between gap-3 text-sm">
                    <span className="text-white/50">{isRbx ? 'Nombre:' : 'Usuario:'}</span>
                    <span className="truncate font-bold text-white">{verif.nickname}</span>
                  </div>
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="text-white/50">{isRbx ? 'Usuario Roblox:' : 'ID del juego:'}</span>
                    <span className="truncate font-bold text-white">{isRbx ? '@' + (verif.username || id) : isML ? id + ' (' + zoneT + ')' : id}</span>
                  </div>
                </div>
              </div>
              <div className="mt-4 flex items-center gap-3 border-t border-white/15 pt-4 text-sm text-white/50">
                <MdLock size={20} className="shrink-0 text-green-400" />
                <span>{isRbx ? 'Confirma que esta es tu cuenta. La entrega se coordina por WhatsApp.' : isML ? 'Tu recarga irá a esta cuenta y no se puede revertir. Revisa que sea la tuya.' : 'Tu recarga será entregada directamente a esta cuenta.'}</span>
              </div>
            </div>
          )}
          {hasVerif && verif?.state === 'invalid' && (
            <p className="text-sm text-red-400">{isRbx ? 'No encontramos ese usuario en Roblox. Revísalo.' : 'No encontramos ese ID en Free Fire. Revísalo.'}</p>
          )}
          {hasVerif && !isML && verif?.state === 'unknown' && (
            <p className="text-sm text-yellow-300">No pudimos verificar el ID ahora. Revísalo bien antes de continuar.</p>
          )}
          {id !== '' && hasVerif && !isML && !formatOk && (
            <p className="text-sm text-red-400">{isRbx ? 'El usuario debe tener 3 a 20 caracteres: letras, números o _ (sin espacios).' : 'El ID debe tener solo números (8 a 12 dígitos).'}</p>
          )}
          {isPubg && id !== '' && !pubgOk && (
            <p className="text-sm text-red-400">El ID debe tener solo números (de 7 a 14 dígitos).</p>
          )}
          {softUnverified && (
            <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm">
              <p className="font-display text-base font-bold uppercase tracking-wide text-amber-600">{unverifiedTitle}</p>
              <p className="mt-1 text-white/70">
                {isPubg
                  ? 'Revisa tu ID en tu perfil de PUBG Mobile: si te equivocas, la recarga va a otra cuenta y no se puede revertir.'
                  : 'Revisa tu ID y tu Zona (el número entre paréntesis en tu perfil): si te equivocas, la recarga va a otra cuenta y no se puede revertir.'}
              </p>
              <p className="mt-2 font-semibold text-white">
                {game.name} · {needsZone ? `ID ${id} · Zona ${zoneT}` : `ID ${id}`}
              </p>
              <label className="mt-3 flex cursor-pointer items-start gap-3 text-white">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="mt-0.5 h-5 w-5 shrink-0 accent-[rgb(var(--accent))]"
                />
                <span>Confirmo que mis datos son correctos</span>
              </label>
            </div>
          )}
          {game.slug === 'call-of-duty-mobile-india' && (
            <div className="rounded-2xl border border-yellow-300/40 bg-yellow-300/10 p-4 text-sm text-white/80">
              <p className="font-bold text-yellow-300">Solo versión India</p>
              <p className="mt-1">Esta recarga es solo para cuentas de Call of Duty Mobile versión India. Si tu cuenta es de otra versión, la recarga no llegará y no se puede revertir.</p>
            </div>
          )}
          {!(showCard && isML) && !softUnverified && (
            <p className="text-xs text-white/50">
              {game.kind === 'tarjeta'
                ? showCard
                  ? 'Revisa bien tu usuario antes de continuar.'
                  : 'Revisa bien tu usuario de Roblox. La entrega de la tarjeta se coordina por WhatsApp.'
                : `Revisa bien tu ID${isML ? ' y Zona' : ''}: si te equivocas, la recarga va a otra cuenta y no se puede revertir.`}
            </p>
          )}
        </div>
      </Step>

      <Step n="2" title="Elige tu paquete" className={styles.wrap}>
        {(hasTabs || discOn) && (
          <div className={`${styles.tabs} mb-4 grid gap-3 ${
  sectionTabs.length +
  (discOn ? 1 : 0) > 3
    ? 'grid-flow-col auto-cols-[minmax(112px,1fr)] overflow-x-auto'
    : sectionTabs.length + (discOn ? 1 : 0) === 3
      ? 'grid-cols-3'
      : 'grid-cols-2'
}`}>
            {(hasTabs || discOn ? sectionTabs : []).map(s => (
              <button
                type="button"
                key={s.id}
                onClick={() => {
                  setTab(s.id);
                  setPkgId(null);
                  setAll(false);
                }}
                className={`rounded-xl border-2 py-2.5 font-display text-base font-bold uppercase tracking-wide transition ${
                  active === s.id && !discTab
                    ? 'border-yellow-300 bg-gradient-to-r from-yellow-300 to-orange-400 text-black shadow-[0_0_16px_-4px_rgb(var(--accent)/0.7)]'
                    : 'border-white/10 bg-zinc-950 text-white/70'
                }`}
              >
                {s.name}
              </button>
            ))}

            {discOn && (
              <button
                type="button"
                onClick={() => {
                  setTab(discTab ? active : 'disc');
                  setPkgId(null);
                  setAll(false);
                }}
                aria-pressed={discTab}
                className={`rounded-xl border-2 py-2.5 font-display text-base font-bold uppercase tracking-wide transition ${
                  discTab
                    ? 'border-yellow-300 bg-gradient-to-r from-yellow-300 to-orange-400 text-black shadow-[0_0_16px_-4px_rgb(var(--accent)/0.7)]'
                    : 'border-yellow-300/40 bg-zinc-950 text-yellow-200'
                }`}
              >
                Ofertas ID
              </button>
            )}
          </div>
        )}

        {isFF && active === 'fragmentos' && (
          <div className="mb-4 rounded-2xl border border-cyan-300/20 bg-gradient-to-r from-cyan-400/[0.08] via-slate-900/70 to-blue-500/[0.08] p-4 sm:flex sm:items-center sm:justify-between sm:gap-5">
            <div className="min-w-0">
              <p className="font-display text-base font-extrabold text-white sm:text-lg">Fragmentos y cajas</p>
              <p className="mt-1 text-sm leading-5 text-white/60">Elige una presentacion disponible. El precio y el stock corresponden al paquete seleccionado.</p>
            </div>
            <div className="mt-3 flex shrink-0 flex-wrap gap-2 sm:mt-0">
              <span className="rounded-lg border border-cyan-200/15 bg-black/20 px-2.5 py-1.5 text-xs font-semibold text-cyan-100">{shown.filter((p) => /caja/i.test(String(p.label || ''))).length} opciones de cajas</span>
              <span className="rounded-lg border border-blue-200/15 bg-black/20 px-2.5 py-1.5 text-xs font-semibold text-blue-100">{shown.filter((p) => /fragment/i.test(String(p.label || '')) && !/caja/i.test(String(p.label || ''))).length} paquetes de fragmentos</span>
            </div>
          </div>
        )}

        {isFF && idReady && (
          <div className={discTab ? 'mb-4' : 'hidden'}>
            <FFDiscountOffer
              playerId={id}
              nickname={verif?.state === 'ok' ? verif.nickname : ''}
              onAvailable={setDiscAvail}
              onOrder={setOrder}
            />
          </div>
        )}

        <div className={`${styles.cards} ${useArtworkCards ? styles.artCards : ""}`}>
          {(discTab ? [] : shown).map((p) => {
            const { big, unit, num } = parse(p.label);
            const on = pkgId === p.id;
            const gemN = parseInt(String(big).replace(/\D/g, ''), 10) || 0;
            const gemSize = gemN >= 2000 ? 62 : gemN >= 500 ? 50 : gemN >= 300 ? 42 : 34;
            const memImg = /caja/i.test(String(p.label)) && /fragmento/i.test(String(p.label)) ? '/games/caja-fragmentos-evo.png' : /booyah/i.test(String(p.label)) ? '/games/pase-booyah-premium.png' : /tarjeta/i.test(String(p.label)) ? (/semanal/i.test(String(p.label)) ? '/games/mem-semanal.png' : /mensual/i.test(String(p.label)) ? '/games/mem-mensual.png' : /b[aá]sica/i.test(String(p.label)) ? '/games/mem-basica.png' : null) : null;
            const bonusText = p.bonus ? String(p.bonus).replace(/^\+?\s*/, '+ ').replace(/\s+/g, ' ').trim().toUpperCase() : '';
            const displayUnit = isFF && bonusText && num
              ? ''
              : unit || (isFF && num ? 'DIAMANTES' : '');
            const displayLabel = [
              bonusText && num ? `(${big} ${bonusText})` : big,
              displayUnit
            ].filter(Boolean).join(' ');

            const stockText = p.stock?.status === 'out'
              ? 'Agotado'
              : p.stock?.status === 'quantity'
              ? p.stock.quantity <= 5
                ? `Quedan ${p.stock.quantity}`
                : `${p.stock.quantity} disponibles`
              : p.stock?.status === 'available'
              ? 'Disponible'
              : p.stock?.status === 'unavailable'
              ? 'Stock no verificado'
              : '';

            const stockClass = p.stock?.status === 'out'
              ? 'text-red-300'
              : p.stock?.status === 'unavailable'
              ? 'text-amber-300'
              : p.stock?.status === 'quantity' && p.stock.quantity <= 5
              ? 'text-amber-300'
              : 'text-emerald-300';

            return (
              <button
                key={p.id}
                disabled={
                  p.stock?.status === 'out' ||
                  p.stock?.status === 'unavailable'
                }
                onClick={() => setPkgId(p.id)}
                aria-pressed={on}
                className={`relative w-full min-w-0 border-2 text-left transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                  useArtworkCards
                    ? `${styles.artCard} ${p.recommended ? styles.artCardRecommended : ''}`
                    : `flex flex-col rounded-2xl p-3 sm:p-4 ${
                        on
                          ? 'border-yellow-300 bg-gradient-to-br from-yellow-300/25 to-yellow-300/5 shadow-[0_0_26px_-4px_rgb(var(--accent)/0.8)]'
                          : p.recommended
                          ? 'border-yellow-300/40 bg-zinc-950'
                          : 'border-white/10 bg-zinc-950 motion-safe:hover:-translate-y-0.5 hover:border-yellow-300/50'
                      }`
                }`}
              >
                {useArtworkCards ? (
                  <>
                    <div className={styles.artCardVisual} aria-hidden="true">
                      {isFF ? (
                        (gemN > 0 || memImg) ? (
                          <span className={styles.artCardGem}>
                            <img src={memImg || (isLikes ? '/games/likes.png' : `/games/gem-${gemN >= 6160 ? 6 : gemN >= 2398 ? 5 : gemN >= 572 ? 3 : gemN >= 341 ? 2 : 1}.png`)} alt="" className={styles.artCardGemImg} />
                          </span>
                        ) : (
                          <span className={styles.artCardGem} style={{ fontSize: gemSize }}>💎</span>
                        )
                      ) : (
                        <GameImg game={game} className={styles.artCardImage} />
                      )}
                    </div>

                    <div className={styles.artCardContent}>
                      <div
                        className={styles.artCardTitle}
                        title={displayLabel}
                        aria-label={displayLabel}
                      >
                        {displayLabel}
                      </div>

                      {stockText && (
                        <div className={`mt-1 text-xs font-semibold ${stockClass}`}>
                          {stockText}
                        </div>
                      )}

                      <div className={styles.artCardPrice}>
                        <small>Bs</small> {p.price}
                      </div>
                    </div>

                    {p.recommended && (
                      <span className={styles.artCardBadge}>
                        POPULAR
                      </span>
                    )}
                  </>
                ) : (
                  <>
                    {p.recommended && (
                      <span className="absolute -top-px right-3 rounded-b-lg bg-yellow-300 px-2 py-0.5 text-[10px] font-bold text-black">
                        RECOMENDADO
                      </span>
                    )}

                    <div className="w-full min-w-0">
                      <div
                        className={`${styles.packageTitle} font-display font-extrabold leading-tight uppercase text-white`}
                        title={displayLabel}
                        aria-label={displayLabel}
                      >
                        {displayLabel}
                      </div>

                      {stockText && (
                        <div className={`mt-1 text-xs font-semibold ${stockClass}`}>
                          {stockText}
                        </div>
                      )}
                    </div>

                    <div className="mt-auto flex w-full items-center justify-start pt-2">
                      <span className={`${styles.price} font-display font-extrabold`}>
                        Bs {p.price}
                      </span>
                    </div>
                  </>
                )}
              </button>
            );
          })}
        </div>

      </Step>

      <Step n="3" title="Método de pago">
        <div className="space-y-3">
          <div onClick={() => setPayMethod('bank')} className={'flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-4 ' + (metodo === 'bank' ? 'border-yellow-300 bg-yellow-300/10' : 'border-white/10 bg-zinc-950')}>
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-yellow-300 text-black">
              <MdQrCode2 size={26} />
            </span>
            <span className="flex-1">
              <span className="block font-display text-lg font-bold uppercase">QR bancario</span>
              <span className="block text-sm text-white/60">Paga desde la app de cualquier banco de Bolivia</span>
            </span>
            <span className={'grid h-6 w-6 place-items-center rounded-full border-2 ' + (metodo === 'bank' ? 'border-yellow-300' : 'border-white/20')}>
              {metodo === 'bank' && <span className="h-3 w-3 rounded-full bg-yellow-300" />}
            </span>
          </div>
          {cripto?.binance && (
          <div onClick={() => setPayMethod('binance')} className={'flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-4 ' + (metodo === 'binance' ? 'border-yellow-300 bg-yellow-300/10' : 'border-white/10 bg-zinc-950')}>
            <span className={'grid h-11 w-11 place-items-center rounded-xl text-xl font-extrabold ' + (metodo === 'binance' ? 'bg-yellow-300 text-black' : 'bg-white/10')}>B</span>
            <span className="flex-1">
              <span className="block font-display text-lg font-bold uppercase">Binance</span>
              <span className="block text-sm text-white/60">Envía USDT a nuestro Binance ID, sin comisión</span>
            </span>
            <span className={'grid h-6 w-6 place-items-center rounded-full border-2 ' + (metodo === 'binance' ? 'border-yellow-300' : 'border-white/20')}>
              {metodo === 'binance' && <span className="h-3 w-3 rounded-full bg-yellow-300" />}
            </span>
          </div>
          )}
          {criptoOk && (
          <div onClick={() => setPayMethod('usdt')} className={'flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-4 ' + (metodo === 'usdt' ? 'border-yellow-300 bg-yellow-300/10' : 'border-white/10 bg-zinc-950')}>
            <span className={'grid h-11 w-11 place-items-center rounded-xl text-xl font-extrabold ' + (metodo === 'usdt' ? 'bg-yellow-300 text-black' : 'bg-white/10')}>₮</span>
            <span className="flex-1">
              <span className="block font-display text-lg font-bold uppercase">USDT (BEP20)</span>
              <span className="block text-sm text-white/60">Paga desde cualquier billetera, por la red BSC</span>
            </span>
            <span className={'grid h-6 w-6 place-items-center rounded-full border-2 ' + (metodo === 'usdt' ? 'border-yellow-300' : 'border-white/20')}>
              {metodo === 'usdt' && <span className="h-3 w-3 rounded-full bg-yellow-300" />}
            </span>
          </div>
          )}
          {cripto?.activo && pkg && !criptoOk && (
            <p className="px-1 text-xs text-white/50">El pago con USDT está disponible en recargas desde Bs {cripto.minBs}.</p>
          )}
          <div className="flex items-center gap-3 rounded-2xl border-2 border-white/10 bg-zinc-950 p-4 opacity-50">
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-white/10">
              <MdAccountBalanceWallet size={24} />
            </span>
            <span className="flex-1">
              <span className="block font-display text-lg font-bold uppercase">Saldo</span>
              <span className="block text-sm text-white/60">Próximamente</span>
            </span>
          </div>
        </div>
        {err && <p className="mt-3 text-sm text-red-400">{err}</p>}
      </Step>

      <section>
        <h2 className="mb-3 font-display text-xl font-extrabold uppercase italic">Información</h2>
        <div className="rounded-3xl border border-white/10 bg-zinc-950/80">
          <Acc icon={MdDescription} title={`Sobre ${game.name}`}>
            <p>
              {game.kind === 'tarjeta'
                ? game.about || `Compra tarjetas de ${game.name} en Bolivia. La entrega se coordina por WhatsApp.`
                : game.about || `Recarga ${game.name} en Bolivia usando solo tu ${game.idLabel}.`}
            </p>
          </Acc>
          <Acc icon={MdListAlt} title="Cómo comprar">
            <p>1. Escribe tu {game.idLabel}.</p>
            <p>2. Elige tu paquete.</p>
            <p>3. Toca COMPRAR AHORA y paga el QR por el monto exacto.</p>
            <p>4. Envía tu comprobante por WhatsApp.</p>
            <p>5. {game.kind === 'tarjeta' ? 'Te enviamos tu código por WhatsApp apenas confirmemos el pago.' : 'Entregamos tu recarga apenas confirmemos el pago.'}</p>
          </Acc>
        </div>
      </section>

      <section>
        <h2 className="mb-3 font-display text-xl font-extrabold uppercase italic">Preguntas frecuentes</h2>
        <div className="rounded-3xl border border-white/10 bg-zinc-950/80">
          <Acc title="¿Dónde encuentro mi ID?">
            <p>
              {isML
                ? (game.idHelp || 'Toca tu avatar arriba a la izquierda en el juego. Verás tu ID y, entre paréntesis, tu Zona (ej. 123456789 (1234)). Escribe cada número en su campo.')
                : game.slug === 'roblox'
                ? (game.idHelp || 'Es tu nombre de usuario de Roblox (no el nombre visible). Lo ves en tu perfil.')
                : (game.idHelp || 'Abre el juego y entra a tu perfil: ahí aparece tu ID. Cópialo para no equivocarte.')}
            </p>
          </Acc>
          <Acc title="¿Necesitan mi contraseña?">
            <p>No. Solo necesitamos tu {needsZone ? 'ID y Zona' : game.slug === 'roblox' ? 'usuario' : 'ID'}. Nunca te pediremos tu contraseña.</p>
          </Acc>
        </div>
      </section>

      <div style={discTab ? { display: 'none' } : undefined} className="buybar fixed inset-x-0 bottom-0 z-10 border-t-2 border-yellow-300/60 bg-gradient-to-t from-black via-black/95 to-zinc-950/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3">
          <div className="min-w-0 text-sm">
            {pkg ? (
              <>
                <div className="truncate font-semibold">{pkg.label}</div>
                <motion.div
                  key={pkg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="inline-block rounded-lg bg-yellow-300/15 px-2.5 py-0.5 font-display text-xl font-bold text-yellow-300"
                >
                  Bs {pkg.price}
                </motion.div>
              </>
            ) : (
              <span className="text-white/60">Ningún paquete elegido</span>
            )}
            {pkg && hint && <div className="text-xs text-white/50">{hint}</div>}
          </div>
          <button
            disabled={!ready || creating}
            onClick={createOrder}
            className={`group relative flex items-center gap-1 overflow-hidden rounded-xl px-5 py-3 font-display text-lg font-extrabold uppercase ${
              ready ? 'bg-gradient-to-r from-yellow-300 to-orange-400 text-black shadow-[0_6px_20px_-6px_rgb(var(--accent)/0.8)] active:scale-95' : 'bg-white/10 text-white/40'
            }`}
          >
            {ready && !creating && (
              <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-[shine_2.6s_ease-in-out_infinite] bg-gradient-to-r from-transparent via-white/40 to-transparent" />
            )}
            <span className="relative flex items-center gap-1">
              Comprar ahora <MdChevronRight size={22} />
            </span>
          </button>
        </div>
      </div>

      {creating && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/80 backdrop-blur-sm">
          <div className="space-y-4 text-center">
            <div className="mx-auto h-14 w-14 animate-spin rounded-full border-4 border-white/20 border-t-yellow-300" />
            <p className="font-display text-2xl font-bold uppercase italic">Procesando tu pedido...</p>
          </div>
        </div>
      )}
    </div>
  );
}
