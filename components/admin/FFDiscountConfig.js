'use client';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';

const ERR = {
  rels_no_configurada: 'Falta configurar RELS_API_KEY en el servidor.',
  sin_precios_activos: 'Debe quedar al menos un precio activo.',
  horario_invalido: 'Horario no válido: la apertura va antes del cierre (de 0 a 23).',
  vigencia_invalida: 'La vigencia debe ser de 1 a 168 horas.',
  precio_invalido_activo: 'Un precio activo debe ser un número entero mayor que 0. Guarda el precio antes de activarlo.',
  precio_invalido: 'Precio no válido.',
  costo_invalido: 'Costo no válido.',
  etiqueta_invalida: 'El nombre debe tener de 2 a 40 caracteres.',
  paquete_normal_ambiguo: 'Hay dos paquetes normales con esa cantidad; revisa el catálogo.',
  no_autorizado: 'Sesión vencida: vuelve a entrar al panel.',
  paquete_duplicado: 'Ya existe un paquete con ese nombre.',
  paquete_activo: 'Primero desactiva el paquete.',
  paquete_en_uso: 'Este paquete tiene solicitudes o pedidos. No se puede eliminar; dejalo inactivo.',
  no_existe: 'El paquete ya no existe.',
};

const input =
  'w-full min-w-0 rounded-xl border border-white/10 bg-[#090e18] px-3 py-3 text-base text-white outline-none transition placeholder:text-white/30 hover:border-white/20 focus:border-yellow-300/70 focus:ring-2 focus:ring-yellow-300/10';
const btn =
  'inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-yellow-300 to-orange-400 px-4 py-2.5 text-sm font-extrabold text-black shadow-lg shadow-amber-950/20 transition hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-yellow-200 disabled:cursor-not-allowed disabled:opacity-50';
const ghost = 'inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.03] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/[0.07] disabled:cursor-not-allowed disabled:opacity-50';

async function call(method, body) {
  const r = await fetch('/api/admin/ff-descuento/config', {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const d = await r.json().catch(() => ({}));
  return { ok: r.ok, d };
}

const draftOf = (p) => ({
  label: p.label,
  price: p.price === null ? '' : String(p.price),
  cost: p.cost === null ? '' : String(p.cost),
});

export default function FFDiscountConfig() {
  const [data, setData] = useState(null);
  const [cfg, setCfg] = useState({ open: '', close: '' });
  const [rows, setRows] = useState({});
  const [busy, setBusy] = useState('');
  const [msg, setMsg] = useState({});
  const [loadErr, setLoadErr] = useState('');
  const [newPack, setNewPack] = useState({
    label: '', price: '', cost: ''
  });
  const [adding, setAdding] = useState(false);
  const [addMsg, setAddMsg] = useState(null);

  const apply = useCallback((d, mode) => {
    setData(d);
    if (mode === 'all' || mode === 'cfg') {
      setCfg({
        open: String(d.config?.open_hour ?? ''),
        close: String(d.config?.close_hour ?? ''),
      });
    }
    setRows((old) => {
      const next = { ...old };
      for (const p of d.prices) {
        if (mode === 'all' || mode === p.id || !next[p.id]) next[p.id] = draftOf(p);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    let on = true;
    (async () => {
      try {
        const { ok, d } = await call('GET');
        if (!on) return;
        if (ok && d.config) apply(d, 'all');
        else setLoadErr(ERR[d.error] || 'No se pudo cargar la configuración.');
      } catch (e) {
        if (on) setLoadErr('Sin conexión.');
      }
    })();
    return () => {
      on = false;
    };
  }, [apply]);

  async function send(key, body, mode) {
    setBusy(key);
    setMsg((m) => ({ ...m, [key]: null }));
    try {
      const { ok, d } = await call('PATCH', body);
      if (ok && d.config) {
        apply(d, mode);
        setMsg((m) => ({ ...m, [key]: { ok: true, t: 'Guardado' } }));
      } else {
        setMsg((m) => ({ ...m, [key]: { ok: false, t: d.mensaje || ERR[d.error] || 'No se pudo guardar.' } }));
      }
    } catch (e) {
      setMsg((m) => ({ ...m, [key]: { ok: false, t: 'Sin conexión.' } }));
    }
    setBusy('');
  }


  async function addPackage() {
    if (adding) return;
    setAdding(true);
    setAddMsg(null);
    try {
      const { ok, d } = await call('POST', newPack);
      if (ok && d.config) {
        apply(d, 'all');
        setNewPack({ label: '', price: '', cost: '' });
        setAddMsg({
          ok: true,
          t: 'Paquete agregado como inactivo. Revisa y activa cuando quieras.'
        });
      } else {
        setAddMsg({
          ok: false,
          t: d.mensaje || ERR[d.error] || 'No se pudo agregar el paquete.'
        });
      }
    } catch {
      setAddMsg({ ok: false, t: 'Sin conexión.' });
    } finally {
      setAdding(false);
    }
  }


  async function removePackage(p) {
    if (busy) return;

    const confirmed = window.confirm(
      '¿Eliminar definitivamente "' + p.label + '"?\n\n' +
      'Solo se eliminara si no tiene solicitudes ni pedidos.'
    );

    if (!confirmed) return;

    const key = 'p-' + p.id;

    setBusy(key);
    setMsg((m) => ({
      ...m,
      [key]: null,
      removed: null
    }));

    try {
      const { ok, d } = await call('DELETE', {
        id: p.id
      });

      if (ok && d.config) {
        apply(d, 'all');
        setMsg((m) => ({
          ...m,
          removed: {
            ok: true,
            t: 'Paquete eliminado correctamente.'
          }
        }));
      } else {
        setMsg((m) => ({
          ...m,
          [key]: {
            ok: false,
            t: ERR[d.error] || 'No se pudo eliminar.'
          }
        }));
      }
    } catch {
      setMsg((m) => ({
        ...m,
        [key]: {
          ok: false,
          t: 'Sin conexion.'
        }
      }));
    } finally {
      setBusy('');
    }
  }

  if (loadErr) {
    return <div className="rounded-2xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-sm text-red-200">{loadErr}</div>;
  }
  if (!data) return <div className="skeleton h-40 rounded-2xl" />;

  const on = data.config.enabled === true;
  const activePackages = data.prices.filter((p) => p.active).length;
  const belowCostPackages = data.prices.filter((p) => p.active && p.cost !== null && Number(p.price) < Number(p.cost)).length;
  const note = (k) =>
    msg[k] ? <p className={'mt-2 text-sm ' + (msg[k].ok ? 'text-green-400' : 'text-red-400')}>{msg[k].t}</p> : null;
  const num2 = (e) => e.target.value.replace(/\D/g, '');

  return (
    <div className="space-y-5 rounded-2xl border border-white/10 bg-gradient-to-b from-[#111827] to-[#090d15] p-4 shadow-xl shadow-black/20 sm:p-5 lg:p-6">
      <div className="relative overflow-hidden rounded-2xl border border-sky-300/15 bg-gradient-to-br from-[#0c1d30] via-[#0b1422] to-[#111827] p-4 sm:p-5">
        <div className="pointer-events-none absolute -right-10 -top-16 h-44 w-44 rounded-full bg-cyan-400/[0.08] blur-3xl" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-cyan-200/65">Rels Store · Free Fire</p>
            <h2 className="mt-1 font-display text-xl font-extrabold text-white">Entrega de Ofertas por ID</h2>
            <p className="mt-1 max-w-2xl text-sm leading-5 text-white/60">La API consulta ofertas y valida el ID. La compra de la oferta se completa manualmente en Rels Store después de confirmar el pago.</p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              <span className={'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ' + (data.relsApiConfigured ? 'border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-200' : 'border-amber-300/20 bg-amber-300/[0.06] text-amber-200')}>
              <span className={'h-1.5 w-1.5 rounded-full ' + (data.relsApiConfigured ? 'bg-emerald-300' : 'bg-amber-300')} />{data.relsApiConfigured ? 'Clave configurada' : 'Falta llave API'}
            </span>
              <span className={'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ' + (data.relsWebhookConfigured ? 'border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-200' : 'border-white/10 bg-white/[0.03] text-white/55')}>
              <span className={'h-1.5 w-1.5 rounded-full ' + (data.relsWebhookConfigured ? 'bg-emerald-300' : 'bg-white/30')} />{data.relsWebhookConfigured ? 'Secreto webhook configurado' : 'Consulta de estado'}
            </span>
          </div>
        </div>
        {!data.relsApiConfigured && <p className="relative mt-3 rounded-xl border border-amber-300/15 bg-amber-300/[0.05] px-3 py-2 text-xs text-amber-200">Agrega RELS_API_KEY en las variables de servidor. No reemplaces las credenciales de Google.</p>}
        <div className="relative mt-3 flex flex-col gap-2 rounded-xl border border-amber-300/15 bg-amber-300/[0.045] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs leading-relaxed text-amber-100/75">La entrega automática de ofertas por ID no está habilitada. Confirma el pago, completa la compra en Rels y registra la entrega en Pedidos.</p>
          <Link href="/admin/pedidos?tab=PAGADO" className="inline-flex min-h-9 shrink-0 items-center justify-center rounded-lg border border-amber-200/20 bg-amber-100/[0.06] px-3 text-xs font-bold text-amber-100 hover:bg-amber-100/[0.1]">
            Ver {data.manualFulfillmentPending || 0} por entregar
          </Link>
        </div>
      </div>

      {on && belowCostPackages > 0 && <div role="alert" className="rounded-xl border border-rose-300/20 bg-rose-300/[0.06] px-4 py-3 text-sm leading-relaxed text-rose-100/85"><b className="text-rose-200">Revisa precios antes de vender:</b> {belowCostPackages} paquete(s) activo(s) tienen el costo estimado por encima del precio al cliente. Ajusta el precio/costo o desactívalos para evitar vender con pérdida.</div>}

      <div className="grid gap-3 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-900 p-4 sm:p-5">
        <div>
          <div className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/40">Estado de venta</div>
          <div className={'mt-1 font-display text-lg font-extrabold ' + (on ? 'text-emerald-300' : 'text-amber-300')}>
            {on ? 'Promoción activa' : 'Promoción pausada'}
          </div>
          <p className="mt-1 max-w-sm text-xs text-white/50">{on ? 'Los clientes pueden consultar ofertas dentro del horario.' : 'La consulta y compra de ofertas está desactivada.'}</p>
        </div>
        <button
          type="button"
          className={on ? ghost : btn}
          disabled={busy === 'promo'}
          onClick={() => send('promo', { action: 'config', enabled: !on }, 'cfg')}
        >
          {busy === 'promo' ? 'Un momento...' : on ? 'Apagar' : 'Encender'}
        </button>
        {note('promo')}
      </div>

      <div className="rounded-2xl border border-white/[0.08] bg-[#0b111b] p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-bold text-white">Horario de venta</p><p className="mt-1 text-xs text-white/45">Hora de Bolivia · fuera de este rango no se consulta ni se compra.</p></div><span className="rounded-lg border border-sky-300/15 bg-sky-300/[0.05] px-2.5 py-1.5 text-[10px] font-bold text-sky-200">{String(cfg.open || '--').padStart(2, '0')}:00 – {String(cfg.close || '--').padStart(2, '0')}:00</span></div>
      <div className="grid grid-cols-2 gap-2 sm:gap-3">
        <label className="text-xs font-medium text-white/70">
          Apertura (hora)
          <input
            className={input + ' mt-1'}
            inputMode="numeric"
            value={cfg.open}
            onChange={(e) => setCfg((c) => ({ ...c, open: num2(e).slice(0, 2) }))}
          />
        </label>
        <label className="text-xs font-medium text-white/70">
          Cierre (hora)
          <input
            className={input + ' mt-1'}
            inputMode="numeric"
            value={cfg.close}
            onChange={(e) => setCfg((c) => ({ ...c, close: num2(e).slice(0, 2) }))}
          />
        </label>
      </div>
      <button
        type="button"
        className={btn + ' mt-3 w-full'}
        disabled={busy === 'cfg'}
        onClick={() =>
          send(
            'cfg',
            { action: 'config', open_hour: Number(cfg.open), close_hour: Number(cfg.close) },
            'cfg'
          )
        }
      >
        {busy === 'cfg' ? 'Guardando...' : 'Guardar horario'}
      </button>
      {note('cfg')}
      </div>
      </div>


      <details className="group overflow-hidden rounded-2xl border border-amber-200/15 bg-[#0b111b]">
        <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 transition hover:bg-amber-200/[0.025] sm:px-5 [&::-webkit-details-marker]:hidden">
          <span><span className="block font-bold text-yellow-200">Agregar paquete</span><span className="mt-0.5 block text-xs text-white/45">Los paquetes nuevos se crean inactivos.</span></span>
          <span className="text-xs font-semibold text-white/45 group-open:hidden">Abrir</span>
          <span className="hidden text-xs font-semibold text-white/45 group-open:inline">Cerrar</span>
        </summary>
        <div className="space-y-3 border-t border-white/[0.07] p-4 sm:p-5">
        <p className="text-xs text-white/60">
          Precio entero en Bs. No modifica paquetes existentes.
        </p>

        <input
          className={input}
          placeholder="Ejemplo: 100+10 💎"
          aria-label="Nombre del nuevo paquete"
          maxLength={40}
          value={newPack.label}
          onChange={(e) => setNewPack((p) => ({
            ...p, label: e.target.value
          }))}
        />

        <div className="grid grid-cols-2 gap-2">
          <input
            className={input}
            inputMode="numeric"
            placeholder="Precio Bs"
            aria-label="Precio del nuevo paquete"
            value={newPack.price}
            onChange={(e) => setNewPack((p) => ({
              ...p, price: e.target.value
            }))}
          />
          <input
            className={input}
            inputMode="decimal"
            placeholder="Costo Bs (opcional)"
            aria-label="Costo del nuevo paquete"
            value={newPack.cost}
            onChange={(e) => setNewPack((p) => ({
              ...p, cost: e.target.value
            }))}
          />
        </div>

        <button
          type="button"
          className={btn}
          disabled={adding || !newPack.label.trim() || !newPack.price.trim()}
          onClick={addPackage}
        >
          {adding ? 'Agregando...' : 'Agregar paquete'}
        </button>

        {addMsg && (
          <p className={
            'text-sm ' +
            (addMsg.ok ? 'text-green-400' : 'text-red-400')
          }>
            {addMsg.t}
          </p>
        )}
        </div>
      </details>

      {note('removed')}
      <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b111b]">
        <div className="flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.07] px-4 py-4 sm:px-5">
          <div>
            <h3 className="font-display text-lg font-bold text-white">Catálogo de ofertas</h3>
            <p className="mt-1 text-xs text-white/45">Edita precio de venta, costo estimado en Bs y disponibilidad.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-semibold text-white/65"><b className="text-emerald-300">{activePackages}</b> activos <span className="mx-1 text-white/25">/</span> {data.prices.length} total</span>
            {belowCostPackages > 0 && <span className="rounded-xl border border-rose-300/20 bg-rose-300/[0.06] px-3 py-2 text-xs font-bold text-rose-200">{belowCostPackages} bajo costo</span>}
          </div>
        </div>

        <div className="hidden grid-cols-[minmax(180px,1.5fr)_minmax(120px,.75fr)_minmax(120px,.75fr)_100px_minmax(170px,auto)] gap-3 border-b border-white/[0.06] bg-white/[0.02] px-4 py-2.5 text-[10px] font-extrabold uppercase tracking-[0.14em] text-white/35 lg:grid lg:px-5">
          <span>Paquete Rels</span><span>Venta · Bs</span><span>Costo · Bs</span><span>Estado</span><span className="text-right">Acciones</span>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {data.prices.map((p) => {
            const d = rows[p.id] || draftOf(p);
            const k = 'p-' + p.id;
            const set = (f, v) => setRows((r) => ({ ...r, [p.id]: { ...d, [f]: v } }));
            return (
              <div key={p.id} className="grid grid-cols-2 items-center gap-3 px-4 py-4 transition hover:bg-white/[0.015] sm:grid-cols-[minmax(0,1.4fr)_minmax(110px,.7fr)_minmax(110px,.7fr)_auto] lg:grid-cols-[minmax(180px,1.5fr)_minmax(120px,.75fr)_minmax(120px,.75fr)_100px_minmax(170px,auto)] lg:px-5">
                <label className="col-span-2 min-w-0 sm:col-span-1">
                  <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-white/35 lg:sr-only">Nombre del paquete</span>
                  <input className={input + ' py-2.5'} aria-label={'Nombre de paquete ' + p.id} value={d.label} onChange={(e) => set('label', e.target.value)} />
                </label>
                <label className="min-w-0">
                  <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-white/35 lg:sr-only">Venta · Bs</span>
                  <input className={input + ' py-2.5'} inputMode="decimal" placeholder="Precio Bs" aria-label={'Precio de venta ' + p.id} value={d.price} onChange={(e) => set('price', e.target.value)} />
                </label>
                <label className="min-w-0">
                  <span className="mb-1 block text-[10px] font-bold uppercase tracking-wide text-white/35 lg:sr-only">Costo estimado · Bs</span>
                  <input className={input + ' py-2.5'} inputMode="decimal" placeholder="Costo Bs" aria-label={'Costo ' + p.id} value={d.cost} onChange={(e) => set('cost', e.target.value)} />
                </label>
                <button
                  type="button"
                  aria-pressed={p.active}
                  aria-label={(p.active ? 'Desactivar ' : 'Activar ') + d.label}
                  disabled={busy === k}
                  onClick={() => send(k, { action: 'precio', id: p.id, active: !p.active }, p.id)}
                  className={'col-span-2 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition sm:col-span-1 ' + (p.active ? 'border-emerald-300/20 bg-emerald-300/[0.05] text-emerald-200 hover:bg-emerald-300/[0.1]' : 'border-white/10 bg-white/[0.03] text-white/55 hover:bg-white/[0.07]')}
                >
                  <span className={'h-1.5 w-1.5 rounded-full ' + (p.active ? 'bg-emerald-300' : 'bg-white/30')} />{p.active ? 'Activo' : 'Inactivo'}
                </button>
                <div className="col-span-2 flex flex-wrap justify-end gap-2 sm:col-span-4 lg:col-span-1">
                  <button type="button" className={btn + ' min-h-10 px-3 py-2 text-xs'} disabled={busy === k} onClick={() => send(k, { action: 'precio', id: p.id, label: d.label, price: d.price, cost: d.cost }, p.id)}>
                    {busy === k ? 'Guardando…' : 'Guardar'}
                  </button>
                  <button type="button" disabled={p.active || busy !== ''} onClick={() => removePackage(p)} className="inline-flex min-h-10 items-center rounded-xl border border-white/10 px-3 text-xs font-bold text-white/50 transition hover:border-red-300/25 hover:bg-red-300/[0.05] hover:text-red-200 disabled:cursor-not-allowed disabled:opacity-30" aria-label={'Eliminar ' + d.label}>
                    Eliminar
                  </button>
                </div>
                <div className="col-span-2 sm:col-span-4 lg:col-span-5">
                  {d.price !== '' && d.cost !== '' && Number(d.cost) > Number(d.price) && <p className="text-[11px] font-semibold text-rose-300">El costo estimado supera el precio de venta por Bs {(Number(d.cost) - Number(d.price)).toFixed(2)}. Revisa el precio o costo antes de vender.</p>}
                  {p.active && <p className="text-[11px] text-white/35">Para eliminarlo, desactívalo primero.</p>}
                  {note(k)}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
