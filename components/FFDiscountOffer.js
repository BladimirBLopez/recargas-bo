'use client';

import { useEffect, useRef, useState } from 'react';

function bs(value) {
  return 'Bs ' + Number(value).toLocaleString('es-BO', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function niceLabel(label) {
  const m = String(label || '').match(/^\s*(\d+)\s*\+\s*(\d+)\s*(?:💎)?\s*$/);
  return m ? m[1] + ' + ' + m[2] + ' BONO' : String(label || '');
}

function gemArtwork(label, diamonds) {
  const firstNumber = String(label || '').match(/\d[\d\s.,]*/)?.[0] || '';
  const quantity = Number(diamonds) || Number(firstNumber.replace(/\D/g, '')) || 0;
  const tier = quantity >= 6160 ? 6
    : quantity >= 2398 ? 5
      : quantity >= 572 ? 3
        : quantity >= 341 ? 2
          : 1;
  return `/games/gem-${tier}.png`;
}

export default function FFDiscountOffer({
  playerId,
  nickname = '',
  onAvailable,
  onOrder,
}) {

  const [data, setData] = useState(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [offers, setOffers] = useState(null);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const offersRequest = useRef(null);

  useEffect(() => {
    offersRequest.current?.abort();
    offersRequest.current = null;
    setLoadingOffers(false);
    setData(null);
    setSelected('');
    setMessage('');
    setOffers(null);

    if (!/^\d{8,12}$/.test(playerId)) return;

    const controller = new AbortController();

    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          '/api/ff-descuento/disponibilidad',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ playerId }),
            cache: 'no-store',
            signal: controller.signal,
          }
        );

        const result = await response.json()
          .catch(() => ({}));

        if (!controller.signal.aborted && response.ok) {
          setData({
            ...result,
            playerId,
          });
        }
      } catch {
        // La consulta promocional no afecta
        // a las compras normales.
      }
    }, 650);

    return () => {
      clearTimeout(timer);
      controller.abort();
      offersRequest.current?.abort();
    };
  }, [playerId]);

  const current = data?.playerId === playerId
    ? data
    : null;

  const packages = current?.packages || [];

  useEffect(() => {
    if (typeof onAvailable === 'function') {
      onAvailable(current?.enabled === true && packages.length > 0);
    }
  }, [current, packages.length, onAvailable]);

  useEffect(
    () => () => {
      if (typeof onAvailable === 'function') onAvailable(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const chosenOffer = offers?.offers?.find(
    (offer) => offer.key === selected && offer.configured && offer.eligible
  );
  const chosen = chosenOffer
    ? packages.find((p) => p.id === chosenOffer.discountPriceId)
    : null;

  async function consultarOfertas() {
    if (loadingOffers || !/^\d{8,12}$/.test(String(playerId))) return;
    const controller = new AbortController();
    offersRequest.current = controller;
    setLoadingOffers(true);
    setOffers(null);
    setSelected('');
    setMessage('');
    try {
      const response = await fetch('/api/ff-descuento/ofertas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ playerId }),
        cache: 'no-store',
        signal: controller.signal,
      });
      const result = await response.json().catch(() => ({}));
      if (controller.signal.aborted) return;
      if (!response.ok || !result.ok) {
        const errors = {
          rels_no_configurada: 'La conexión con Rels Store todavía no está configurada.',
          rels_plan_inactivo: 'La consulta de Ofertas por ID no está activa en Rels Store.',
          rels_limite: 'Rels Store alcanzó el límite de consultas. Espera un momento.',
          id_no_valido_en_rels: 'Rels Store no pudo verificar este ID.',
          limite: 'Demasiadas consultas. Espera un minuto antes de volver a intentar.',
          promocion_inactiva: 'La promoción no está disponible ahora.',
          fuera_horario: 'Las ofertas están fuera del horario configurado. Vuelve a consultar más tarde.',
        };
        setMessage(errors[result.error] || 'No se pudieron consultar las ofertas ahora.');
        return;
      }
      setOffers(result);
    } catch {
      if (!controller.signal.aborted) setMessage('Sin conexión. No se pudieron consultar las ofertas.');
    } finally {
      if (offersRequest.current === controller) {
        offersRequest.current = null;
        setLoadingOffers(false);
      }
    }
  }

  async function solicitar() {
    if (!chosen || !chosenOffer?.checkoutToken || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/ff-descuento/pedido', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          playerId,
          discountPriceId: chosen.id,
          checkoutToken: chosenOffer.checkoutToken,
          nickname: offers?.nickname || nickname,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok || !result.order) {
        const errors = {
          promocion_inactiva: 'La promoción ya no está disponible.',
          fuera_horario: 'El horario de la promoción ya cerró. Vuelve a consultar más tarde.',
          beneficio_no_disponible: 'Este ID ya tiene un pedido pendiente o ya usó el beneficio para ese paquete.',
          oferta_vencida: 'La oferta venció. Vuelve a consultarla antes de continuar.',
          precio_actualizado: 'El precio cambió. Actualiza las ofertas y vuelve a elegir.',
          INSUFFICIENT_FUNDS: 'El proveedor no tiene saldo suficiente; no se cobr? al cliente.',
          PRICE_CHANGED: 'El costo del proveedor cambi?. Actualiza las ofertas e int?ntalo de nuevo.',
          INVALID_PLAYER_ID: 'Rels no valid? el ID del jugador.',
          PRODUCT_UNAVAILABLE: 'Este producto no est? disponible en Rels.',
          limite: 'Demasiados intentos. Intenta más tarde.',
        };
        setMessage(errors[result.error] || 'No se pudo preparar el pedido.');
        return;
      }
      setSelected('');
      if (typeof onOrder === 'function') onOrder(result.order);
    } catch {
      setMessage('Sin conexión. No se pudo preparar el pedido.');
    } finally {
      setBusy(false);
    }
  }

  // Promoción apagada: no mostrar ofertas.
  if (current?.enabled !== true) return null;

  return (
    <section aria-label="Ofertas de Free Fire por ID" className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-start">
      <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-yellow-300/20 bg-[#0c1424] shadow-[0_18px_50px_-32px_rgba(250,204,21,0.4)]">
        <div className="border-b border-white/10 bg-gradient-to-r from-yellow-300/[0.09] via-transparent to-orange-400/[0.06] px-4 py-4 sm:px-5">
          <div className="flex items-start gap-3">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-yellow-300/25 bg-yellow-300/10 text-xl" aria-hidden="true">✦</div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-lg font-extrabold text-white sm:text-xl">Ofertas por ID</h3>
                <span className="rounded-full border border-yellow-300/20 bg-yellow-300/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-yellow-200">Free Fire</span>
              </div>
              <p className="mt-1 text-sm leading-5 text-white/60">Consulta las promociones que están activas para tu cuenta.</p>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          <div className="flex gap-3 sm:gap-4">
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-yellow-300/25 bg-yellow-300/10 text-sm font-extrabold text-yellow-200">1</div>
            <div className="min-w-0 flex-1">
              <h4 className="font-display text-base font-bold text-white sm:text-lg">Confirma tu cuenta</h4>
              <p className="mt-1 text-sm leading-5 text-white/55">Consultaremos las ofertas disponibles para este ID en Rels Store.</p>

              <div className="mt-4 flex flex-col gap-3 rounded-xl border border-white/10 bg-[#080d17] p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-emerald-400/10 text-lg text-emerald-300" aria-hidden="true">✓</span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-white/45">ID verificado</p>
                    <p className="truncate font-bold text-white">{nickname || 'Cuenta Free Fire'} <span className="font-normal text-white/45">· {playerId}</span></p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={loadingOffers || !/^\d{8,12}$/.test(String(playerId))}
                  onClick={consultarOfertas}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-yellow-300 to-orange-400 px-5 py-3 font-display font-extrabold text-black shadow-[0_8px_24px_-14px_rgba(251,191,36,0.8)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c1424] disabled:cursor-wait disabled:opacity-60 sm:w-auto"
                >
                  {loadingOffers ? <><span className="h-4 w-4 animate-spin rounded-full border-2 border-black/25 border-t-black" aria-hidden="true" /> Consultando…</> : offers ? 'Actualizar ofertas' : 'Ver mis ofertas'}
                </button>
              </div>
              {message && !offers && <p role="status" aria-live="polite" className="mt-3 rounded-xl border border-amber-200/15 bg-amber-200/[0.05] p-3 text-sm leading-5 text-amber-100/80">{message}</p>}
              <p className="mt-2 text-xs text-white/40">Solo números. No compartas tu contraseña del juego.</p>
            </div>
          </div>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c1424]">
        <div className="border-b border-white/10 px-4 py-4 sm:px-5">
          <div className="flex items-start gap-3">
            <div className={'grid h-9 w-9 shrink-0 place-items-center rounded-full border text-sm font-extrabold ' + (offers ? 'border-emerald-300/30 bg-emerald-300/10 text-emerald-200' : 'border-white/15 bg-white/5 text-white/45')}>2</div>
            <div className="min-w-0">
              <h4 className="font-display text-base font-bold text-white sm:text-lg">Elige tu oferta</h4>
              <p className="mt-1 text-sm leading-5 text-white/55">{offers ? 'Estas son las promociones que encontramos para tu cuenta.' : 'Tus ofertas aparecerán aquí después de consultar el ID.'}</p>
            </div>
          </div>
        </div>

        <div className="p-4 sm:p-5">
          {offers && (
            <div className="mb-4 flex flex-col gap-2 rounded-xl border border-yellow-300/20 bg-yellow-300/[0.06] p-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
              <div className="min-w-0">
                <p className="truncate font-bold text-white">{offers.nickname || nickname || 'Cuenta Free Fire'}</p>
                <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-white/55">
                  <span>ID {offers.playerId}</span>
                  {offers.region && <span>Región {offers.region}</span>}
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-300"><span aria-hidden="true">✓</span>{offers.hayOfertas ? `${offers.offers.length} oferta(s) disponible(s)` : 'Consulta completada'}</span>
            </div>
          )}

          {offers ? (
            offers.hayOfertas && offers.offers.length > 0 ? (
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {offers.offers.map((p) => {
                  const active = selected === p.key;
                  const disabled = !p.configured || !p.eligible || busy;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      disabled={disabled}
                      aria-pressed={active}
                      onClick={() => setSelected(p.key)}
                      className={'group flex min-h-[116px] w-full items-center gap-3 rounded-2xl border p-3 text-left transition duration-200 sm:gap-4 sm:p-4 ' +
                        (active ? 'border-yellow-300/80 bg-yellow-300/[0.08] ring-1 ring-yellow-300/30' : 'border-white/10 bg-[#080d17] hover:border-yellow-300/35 hover:bg-white/[0.035]') +
                        (disabled ? ' cursor-not-allowed opacity-55' : ' focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-200')}
                    >
                      <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/10 bg-[#101a2b] sm:h-[72px] sm:w-[72px]">
                        <img src={p.image || gemArtwork(p.name || p.label, p.diamonds)} alt="" className="h-full w-full object-contain p-1.5" loading="lazy" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 font-display text-sm font-bold leading-5 text-white sm:text-base">{p.name}</p>
                        <p className="mt-1 text-xs text-white/50">
                          {p.diamonds ? `${Number(p.diamonds).toLocaleString('es-BO')} diamantes` : niceLabel(p.label)}
                          {p.discount !== null ? ` · ${p.discount}% de descuento` : ''}
                        </p>
                        <p className={'mt-2 text-[11px] font-semibold ' + (!p.configured ? 'text-amber-200/80' : !p.eligible ? 'text-white/40' : active ? 'text-yellow-200' : 'text-emerald-300/80')}>
                          {!p.configured ? 'Precio pendiente de configurar' : !p.eligible ? 'No disponible para este ID' : active ? 'Oferta seleccionada' : 'Disponible'}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        {p.configured ? <p className="font-display text-lg font-extrabold text-amber-300 sm:text-xl">{bs(p.storePrice)}</p> : <span className="text-white/35">—</span>}
                        {active && <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-yellow-200"><span aria-hidden="true">✓</span>Elegida</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-white/15 bg-[#080d17] px-4 py-8 text-center sm:py-10">
                <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-white/5 text-xl text-white/50" aria-hidden="true">⌕</div>
                <p className="mt-3 font-semibold text-white">No hay ofertas activas para esta cuenta</p>
                <p className="mt-1 text-sm text-white/50">Puedes volver a consultar más tarde. Las ofertas dependen de Rels Store.</p>
              </div>
            )
          ) : (
            <div className="rounded-xl border border-dashed border-white/15 bg-[#080d17] px-4 py-8 text-center sm:py-10">
              <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-yellow-300/[0.08] text-xl text-yellow-200/70" aria-hidden="true">?</div>
              <p className="mt-3 font-semibold text-white">Consulta tu cuenta para ver las ofertas</p>
              <p className="mx-auto mt-1 max-w-md text-sm leading-5 text-white/50">Las ofertas y el precio final se cargan desde Rels Store para este ID. El pago se realiza en la tienda.</p>
            </div>
          )}

        </div>
      </div>
      </div>

      <aside aria-label="Resumen del pedido" className="rounded-2xl border border-white/10 bg-[#0c1424] p-4 shadow-[0_18px_50px_-36px_rgba(250,204,21,0.35)] sm:p-5 lg:sticky lg:top-24">
        <p className="text-xs font-extrabold uppercase tracking-[0.18em] text-white/45">Resumen</p>
        <div className="mt-4 border-b border-white/10 pb-4">
          <p className="font-display text-lg font-bold text-white">{chosenOffer?.name || 'Elige una oferta'}</p>
          <p className="mt-1 text-sm text-white/50">Free Fire - pago seguro</p>
        </div>
        <dl className="space-y-3 border-b border-white/10 py-4 text-sm">
          <div className="flex items-start justify-between gap-4"><dt className="text-white/50">ID del jugador</dt><dd className="max-w-[60%] break-all text-right font-semibold text-white">{playerId || 'Sin verificar'}</dd></div>
          <div className="flex items-start justify-between gap-4"><dt className="text-white/50">Entrega</dt><dd className="text-right font-semibold text-amber-200">Manual, tras confirmar el pago</dd></div>
        </dl>
        <div className="flex items-center justify-between gap-4 py-4">
          <span className="font-bold text-white">Total</span>
          <span className="font-display text-2xl font-extrabold text-amber-300">{chosenOffer && chosen ? bs(chosenOffer.storePrice) : '—'}</span>
        </div>
        <button
          type="button"
          disabled={!chosen || !chosenOffer?.checkoutToken || busy}
          onClick={solicitar}
          className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-yellow-300 to-orange-400 px-5 py-3 font-display font-extrabold text-black shadow-[0_10px_28px_-16px_rgba(251,191,36,0.9)] transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-200 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0c1424] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy ? 'Preparando pedido...' : chosenOffer ? 'Continuar al pago' : 'Elige una oferta'}
          {!busy && <span aria-hidden="true">→</span>}
        </button>
        {message && offers && <p role="status" aria-live="polite" className="mt-3 rounded-xl border border-white/10 bg-white/[0.04] p-3 text-sm leading-5 text-white/75">{message}</p>}
        <p className="mt-3 text-xs leading-5 text-white/40">Paga el precio mostrado. Al confirmar el pago, completaremos la compra de la oferta en Rels Store y actualizaremos el estado aquí.</p>
      </aside>
    </section>
  );
}
