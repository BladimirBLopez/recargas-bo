'use client';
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
  const [cfg, setCfg] = useState({ open: '', close: '', valid: '' });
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
        valid: String(d.config?.valid_hours ?? ''),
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
  const note = (k) =>
    msg[k] ? <p className={'mt-2 text-sm ' + (msg[k].ok ? 'text-green-400' : 'text-red-400')}>{msg[k].t}</p> : null;
  const num2 = (e) => e.target.value.replace(/\D/g, '');

  return (
    <div className="space-y-5 rounded-2xl border border-white/10 bg-gradient-to-b from-[#111827] to-[#090d15] p-4 shadow-xl shadow-black/20 sm:p-5 lg:p-6">
      <div>
        <h2 className="text-lg font-bold text-white">Configuración del descuento</h2>
        <p className="mt-1 text-sm text-white/60">
          Los precios activos se cobran en Bs. El horario aplica al checkout automático; la vigencia conserva compatibilidad con solicitudes antiguas.
        </p>
      </div>

      <div className="rounded-xl border border-sky-400/20 bg-sky-400/5 p-4">
        <h3 className="font-bold text-sky-200">Ofertas por ID de Rels Store</h3>
        <p className="mt-1 text-sm text-white/65">
          Al consultar un ID, las ofertas se comparan con estos paquetes. Configura el nombre como 100+10 o 5600+560 y define tu precio en Bs.
        </p>
        <p className="mt-2 text-xs text-white/55">
          API key del servidor: {data.relsApiConfigured ? 'configurada' : 'falta RELS_API_KEY'} · agrega RELS_API_KEY como variable secreta; no reemplaces las credenciales de Google. Rels requiere tener activo el plan Ofertas por ID.
        </p>
        <div className="mt-3 grid gap-2 rounded-lg border border-white/10 bg-black/20 p-3 text-xs sm:grid-cols-2">
          <p className="text-white/65"><span className="font-bold text-sky-200">Consulta:</span> ofertas personales de Rels Store y catalogo de productos.</p>
          <p className="text-white/65"><span className="font-bold text-amber-200">Flujo:</span> El aviso de pago automatizado confirma el cobro; Rels procesa la entrega usando el saldo de tu cuenta.</p>
        </div>
        <p className="mt-2 text-xs text-white/45">
          Rels cobra su costo de proveedor en PEN desde tu saldo. El precio configurado aqui es lo que paga el cliente en Bs. Si el proveedor devuelve o rechaza el pedido, quedara visible para revision y devolucion al cliente.
        </p>
        <p className="mt-2 text-xs text-white/55">Webhook: {data.relsWebhookConfigured ? 'secreto configurado' : 'opcional; agrega RELS_WEBHOOK_SECRET para actualizaciones en tiempo real'} - La tienda tambien consulta el estado automaticamente.</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-zinc-900 p-4">
        <div>
          <div className={'font-bold ' + (on ? 'text-emerald-300' : 'text-amber-300')}>
            {on ? 'Promocion encendida' : 'Promocion apagada'}
          </div>
          {!data.relsApiConfigured && <p className="mt-1 text-xs text-amber-300">Para encenderla falta configurar RELS_API_KEY.</p>}
        </div>
        <button
          type="button"
          className={on ? ghost : btn}
          disabled={busy === 'promo'}
          onClick={() => send('promo', { action: 'config', enabled: !on }, 'cfg')}
        >
          {busy === 'promo' ? 'Un momento...' : on ? 'Apagar' : 'Encender'}
        </button>
      </div>
      {note('promo')}

      <div className="rounded-2xl border border-white/[0.08] bg-[#0b111b] p-4 sm:p-5">
      <div className="mb-3"><p className="text-sm font-bold text-white">Horario del checkout</p><p className="mt-1 text-xs text-white/45">Controla cuándo se pueden consultar y comprar ofertas · hora de Bolivia</p></div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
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
        <label className="text-xs font-medium text-white/70">
          Vigencia (horas)
          <input
            className={input + ' mt-1'}
            inputMode="numeric"
            value={cfg.valid}
            onChange={(e) => setCfg((c) => ({ ...c, valid: num2(e).slice(0, 3) }))}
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
            { action: 'config', open_hour: Number(cfg.open), close_hour: Number(cfg.close), valid_hours: Number(cfg.valid) },
            'cfg'
          )
        }
      >
        {busy === 'cfg' ? 'Guardando...' : 'Guardar horario'}
      </button>
      {note('cfg')}
      </div>


      <div className="space-y-3 rounded-2xl border border-amber-200/15 bg-[#0b111b] p-4 sm:p-5">
        <h3 className="font-bold text-yellow-300">
          Agregar nuevo paquete de descuento
        </h3>
        <p className="text-xs text-white/60">
          Se crea inactivo. Precio entero en Bs.
          No modifica los paquetes existentes.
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

      {note('removed')}
      <div className="space-y-3">
        <div className="flex flex-wrap items-end justify-between gap-2"><div><h3 className="font-display text-lg font-bold text-white">Paquetes y precios</h3><p className="mt-1 text-xs text-white/45">Los nombres deben coincidir con la oferta que informa Rels Store.</p></div><span className="rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-white/50">{data.prices.length} paquetes</span></div>
        <div className="grid gap-3 xl:grid-cols-2">
        {data.prices.map((p) => {
          const d = rows[p.id] || draftOf(p);
          const k = 'p-' + p.id;
          const set = (f, v) => setRows((r) => ({ ...r, [p.id]: { ...d, [f]: v } }));
          return (
            <div key={p.id} className="rounded-2xl border border-white/[0.08] bg-[#0b111b] p-4 transition hover:border-white/[0.14] sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-white/40">Paquete #{p.id}</span>
                <button
                  type="button"
                  disabled={busy === k}
                  onClick={() => send(k, { action: 'precio', id: p.id, active: !p.active }, p.id)}
                  className={
                    'rounded-full border px-3 py-1 text-xs font-bold ' +
                    (p.active ? 'border-emerald-400/50 text-emerald-300' : 'border-white/20 text-white/60')
                  }
                >
                  {p.active ? 'Activo' : 'Inactivo'}
                </button>
              </div>
              <input
                className={input + ' mt-2'}
                aria-label="Nombre del paquete"
                value={d.label}
                onChange={(e) => set('label', e.target.value)}
              />
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  className={input}
                  inputMode="decimal"
                  placeholder="Precio Bs"
                  aria-label="Precio en Bs"
                  value={d.price}
                  onChange={(e) => set('price', e.target.value)}
                />
                <input
                  className={input}
                  inputMode="decimal"
                  placeholder="Costo Bs"
                  aria-label="Costo en Bs"
                  value={d.cost}
                  onChange={(e) => set('cost', e.target.value)}
                />
              </div>
              <button
                type="button"
                className={btn + ' mt-3 w-full sm:w-auto'}
                disabled={busy === k}
                onClick={() => send(k, { action: 'precio', id: p.id, label: d.label, price: d.price, cost: d.cost }, p.id)}
              >
                {busy === k ? 'Guardando...' : 'Guardar cambios'}
              </button>

              <button
                type="button"
                disabled={p.active || busy !== ''}
                onClick={() => removePackage(p)}
                className="mt-2 rounded-xl border border-red-300/15 px-4 py-2.5 text-sm font-bold text-red-200/80 transition hover:bg-red-300/[0.06] disabled:cursor-not-allowed disabled:opacity-35 sm:ml-2"
              >
                {busy === k ? 'Procesando...' : 'Eliminar paquete'}
              </button>
              {p.active && (
                <p className="mt-2 text-xs text-white/50">
                  Desactiva el paquete antes de eliminarlo.
                </p>
              )}
              {note(k)}
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
}
