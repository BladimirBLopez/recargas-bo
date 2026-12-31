'use client';

import {
  useCallback,
  useEffect,
  useState,
} from 'react';
import FFDiscountConfig from '@/components/admin/FFDiscountConfig';

const card =
  'rounded-2xl border border-white/[0.08] bg-gradient-to-b from-[#111827] to-[#0b1018] p-4 shadow-lg shadow-black/10 sm:p-5';

const btn =
  'inline-flex min-h-11 items-center justify-center rounded-xl bg-gradient-to-r from-yellow-300 to-orange-400 px-4 py-3 text-sm font-extrabold text-black shadow-lg shadow-amber-950/20 transition hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-40';

const mini =
  'inline-flex min-h-11 items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-4 py-3 text-sm font-semibold text-white transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-40';

const LABEL = {
  pendiente: 'Pendiente',
  aprobado: 'Aprobada',
  rechazado: 'No califica',
  vencida: 'Vencida',
};

const COLOR = {
  pendiente: 'border-yellow-300/30 bg-yellow-300/10 text-yellow-300',
  aprobado: 'border-green-400/30 bg-green-400/10 text-green-300',
  rechazado: 'border-red-400/30 bg-red-400/10 text-red-300',
  vencida: 'border-white/20 bg-white/5 text-white/50',
};

function dinero(valor) {
  if (valor === null || valor === undefined) {
    return 'Sin precio';
  }

  return 'Bs ' + Number(valor).toLocaleString(
    'es-BO',
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  );
}

function fecha(valor) {
  if (!valor) return '—';

  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '—';

  return d.toLocaleString('es-BO', {
    timeZone: 'America/La_Paz',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function DescuentoFreeFire() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const [filter, setFilter] = useState('pendiente');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch(
        '/api/admin/ff-descuento',
        { cache: 'no-store' }
      );

      const json = await res.json()
        .catch(() => ({}));

      if (!res.ok) {
        setError(
          res.status === 401
            ? 'Sesión administrativa vencida.'
            : 'Error al cargar solicitudes.'
        );
        return;
      }

      setData(json);
      setError('');
    } catch {
      setError('Sin conexión. Reintenta.');
    }
  }, []);

  useEffect(() => {
    load();

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        load();
      }
    }, 15000);

    return () => clearInterval(timer);
  }, [load]);

  async function decidir(solicitud, action) {
    const aprobar = action === 'aprobar';

    const pregunta = aprobar
      ? '¿Aprobar solicitud #' + solicitud.id +
        '? Esto NO crea un pedido ni confirma un pago.'
      : '¿Marcar solicitud #' + solicitud.id +
        ' como NO CALIFICA?';

    if (!window.confirm(pregunta)) return;

    setBusy(solicitud.id);
    setMsg('');
    setError('');

    try {
      const res = await fetch(
        '/api/admin/ff-descuento',
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: solicitud.id,
            action,
          }),
        }
      );

      const json = await res.json()
        .catch(() => ({}));

      if (res.ok && json.ok) {
        setMsg(
          aprobar
            ? 'Solicitud aprobada. Aún no se generó pedido.'
            : 'Solicitud marcada como no califica.'
        );
      } else {
        setError(
          json.error === 'solicitud_no_disponible'
            ? 'La solicitud venció, ya fue procesada o la promoción o el paquete están desactivados.'
            : 'No se pudo guardar la decisión. Revisa la conexión y vuelve a intentarlo.'
        );
      }
    } catch {
      setError('Sin conexión al guardar.');
    } finally {
      setBusy('');
      await load();
    }
  }

  async function crearPedido(solicitud) {
    if (
      !window.confirm(
        '¿Crear pedido manual para solicitud #' +
        solicitud.id +
        '? No confirma ningún pago.'
      )
    ) return;

    setBusy(solicitud.id);
    setMsg('');
    setError('');

    try {
      const res = await fetch(
        '/api/admin/ff-descuento/crear-pedido',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            id: solicitud.id,
          }),
        }
      );

      const json = await res.json()
        .catch(() => ({}));

      if (res.ok && json.ok) {
        setMsg(
          'Pedido ' + json.code +
          ' creado por ' + dinero(json.price) +
          '. PAGO MANUAL PENDIENTE. No usar QR de Takenos.'
        );
      } else {
        const errores = {
          cobro_manual_no_configurado:
            'El cobro manual independiente no está habilitado.',
          solicitud_no_disponible:
            'La solicitud venció o ya tiene un pedido.',
          codigo_repetido:
            'No se pudo generar el código. Reintenta.',
        };

        setError(
          errores[json.error] ||
          'No se pudo crear el pedido.'
        );
      }
    } catch {
      setError('Sin conexión al crear el pedido.');
    } finally {
      setBusy('');
      await load();
    }
  }

  async function copiar(id) {
    try {
      await navigator.clipboard.writeText(id);
      setMsg('ID copiado: ' + id);
    } catch {
      setMsg('Mantén pulsado el ID para copiarlo.');
    }
  }

  const counts = data?.counts || {};
  const activa = data?.config?.enabled === true;
  const manualReady =
    data?.config?.manualPaymentsReady === true;

  const solicitudes = [
    ...(data?.requests || []),
  ].sort((a, b) => {
    const x = a.estado_visible === 'pendiente' ? 0 : 1;
    const y = b.estado_visible === 'pendiente' ? 0 : 1;
    return x - y;
  });
  const visibles = solicitudes.filter((r) => {
    const estado = r.estado_visible || r.status;
    const matchesStatus = filter === 'todas' || estado === filter;
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || [r.player_id, r.nickname, r.package_label, r.id]
      .some((value) => String(value ?? '').toLowerCase().includes(term));
    return matchesStatus && matchesSearch;
  });

  return (
    <div className="mx-auto max-w-6xl space-y-5 pb-24">
      <div className="relative overflow-hidden rounded-2xl border border-amber-200/15 bg-gradient-to-br from-[#172033] via-[#101724] to-[#0b1018] p-5 shadow-xl shadow-black/20 sm:p-6">
      <div className="pointer-events-none absolute -right-10 -top-14 h-48 w-48 rounded-full bg-amber-300/[0.06] blur-3xl" />
      <div className="relative flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
      <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border border-amber-200/15 bg-amber-300/[0.08] text-2xl text-amber-200" aria-hidden="true">◇</div>
      <div>
        <p className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.22em] text-amber-200/60">Panel de operaciones</p>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
          Descuento Free Fire
        </h1>

        <p className="text-sm text-white/60">
          Configura ofertas y precios. Las compras nuevas pasan por el checkout y se envían a Rels tras confirmar el pago; revisa su entrega en Pedidos.
        </p>


      </div>
      </div>
      <span className={'inline-flex w-fit items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-bold ' + (activa ? 'border-emerald-300/20 bg-emerald-300/[0.06] text-emerald-200' : 'border-amber-300/20 bg-amber-300/[0.06] text-amber-200')}>
        <span className={'h-1.5 w-1.5 rounded-full ' + (activa ? 'bg-emerald-300' : 'bg-amber-300')} />{activa ? 'Tienda activa' : 'Tienda pausada'}
      </span>
      </div>
      </div>

      {!activa && (
        <p className="rounded-xl border border-yellow-300/20 bg-yellow-300/5 p-3 text-xs text-yellow-200">
          Las aprobaciones están bloqueadas mientras
          la promoción permanezca apagada.
        </p>
      )}

      {!manualReady && (
        <p className="rounded-xl border border-yellow-300/20 bg-yellow-300/5 p-3 text-xs text-yellow-200">
          El flujo de pedidos manuales anterior está desactivado. Las compras nuevas se crean desde el checkout automático.
        </p>
      )}

      <section aria-label="Bandeja de solicitudes" className="space-y-3 rounded-2xl border border-white/[0.07] bg-[#0c121c] p-3 sm:p-4">
        <div className="flex items-center justify-between gap-3 px-1 pt-1">
          <div><h2 className="font-display text-lg font-extrabold text-white">Solicitudes anteriores</h2><p className="mt-0.5 text-xs text-white/40">Historial del flujo manual anterior; los pedidos nuevos se gestionan desde Pedidos.</p></div>
          <span className="shrink-0 rounded-full border border-amber-200/10 bg-amber-200/[0.04] px-2.5 py-1 text-xs font-semibold text-amber-100/70">{counts.pendientes ?? 0} pendientes</span>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Buscar solicitud por ID, nombre o paquete</span>
            <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-white/35" aria-hidden="true">⌕</span>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por ID, nombre o paquete"
              className="min-h-11 w-full rounded-xl border border-white/10 bg-[#080d15] pl-9 pr-3 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-amber-200/40 focus:ring-2 focus:ring-amber-200/10"
            />
          </label>
          <button type="button" className={mini + ' w-full sm:w-auto'} onClick={load}>
            <span className="mr-2" aria-hidden="true">↻</span>Actualizar
          </button>
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar solicitudes por estado">
          {[
            ['todas', 'Todas', solicitudes.length],
            ['pendiente', 'Pendientes', counts.pendientes ?? 0],
            ['aprobado', 'Aprobadas', counts.aprobadas ?? 0],
            ['rechazado', 'No califican', counts.rechazadas ?? 0],
            ['vencida', 'Vencidas', counts.vencidas ?? 0],
          ].map(([value, label, count]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={'inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full border px-3 text-xs font-bold transition ' + (filter === value ? 'border-amber-200/30 bg-amber-200/[0.09] text-amber-100' : 'border-white/[0.07] bg-white/[0.02] text-white/50 hover:bg-white/[0.06] hover:text-white/75')}
            >
              {label}<span className="rounded-full bg-black/20 px-1.5 py-0.5 text-[10px]">{count}</span>
            </button>
          ))}
        </div>
        <p className="text-xs text-white/40">Mostrando {visibles.length} de {solicitudes.length}</p>
      </section>

      {msg && (
        <p className="rounded-xl bg-green-400/10 p-3 text-sm text-green-200">
          {msg}
        </p>
      )}

      {error && (
        <p className="rounded-xl bg-red-400/10 p-3 text-sm text-red-200">
          {error}
        </p>
      )}

      {!data && !error && (
        <div className="skeleton h-32 rounded-2xl" />
      )}

      {data && solicitudes.length === 0 && (
        <div className={card + ' text-center text-sm text-white/50'}>
          Todavía no hay solicitudes.
        </div>
      )}

      {data && solicitudes.length > 0 && visibles.length === 0 && (
        <div className={card + ' text-center text-sm text-white/50'}>No hay solicitudes que coincidan con la búsqueda o el filtro.</div>
      )}

      <div className="grid gap-3 xl:grid-cols-2">
      {visibles.map((r) => {
        const estado = r.estado_visible || r.status;
        const pendiente = estado === 'pendiente';

        const aprobar =
          pendiente &&
          activa &&
          r.package_active === true &&
          Number(r.price) > 0;

        return (
          <div
            key={r.id}
            className={card + ' space-y-4'}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-white/50">
                Solicitud #{r.id}
              </p>

              <span className={
                'rounded-full border px-3 py-1 text-xs font-bold ' +
                (COLOR[estado] || COLOR.vencida)
              }>
                {LABEL[estado] || estado}
              </span>
            </div>

            <div>
              <p className="text-xs text-white/50">
                ID del jugador
              </p>

              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 select-all break-all font-mono text-lg font-bold">
                  {r.player_id}
                </p>

                <button
                  type="button"
                  className={mini}
                  onClick={() => copiar(r.player_id)}
                >
                  Copiar
                </button>
              </div>

              <p className="text-xs text-white/50">
                Nombre indicado (sin verificar):{' '}
                {r.nickname || 'No indicado'}
              </p>
            </div>

            <div className="rounded-xl border border-white/[0.06] bg-black/20 p-4">
              <p className="font-semibold">
                {r.package_label || r.discount_price_id}
              </p>

              <p className="font-display text-2xl font-bold text-yellow-300">
                {dinero(r.price)}
              </p>

              {r.approved_price !== null &&
                r.approved_price !== undefined && (
                <p className="text-xs text-green-300">
                  Precio autorizado: {dinero(r.approved_price)}
                </p>
              )}
            </div>

            <div className="space-y-1 text-xs text-white/50">
              <p>Solicitada: {fecha(r.created_at)}</p>
              <p>Vence: {fecha(r.expires_at)}</p>

              {r.decided_at && (
                <p>Decisión: {fecha(r.decided_at)}</p>
              )}

              {r.order_id && (
                <p>
                  Pedido: {r.order_code || '#' + r.order_id}
                  {' · '}
                  {r.order_status || 'Estado no disponible'}
                  {' · '}
                  {r.order_payment_mode === 'MANUAL'
                    ? 'Pago manual'
                    : 'Verificar tipo de pago'}
                </p>
              )}
            </div>

            {estado === 'aprobado' &&
              !r.order_id &&
              manualReady && (
              <button
                type="button"
                className={btn + ' w-full'}
                disabled={
                  !activa ||
                  busy !== '' ||
                  !(Number(r.approved_price) > 0) ||
                  !r.expires_at ||
                  !(new Date(r.expires_at).getTime() > Date.now())
                }
                onClick={() => crearPedido(r)}
              >
                {busy === r.id
                  ? 'Creando pedido...'
                  : 'Crear pedido manual'}
              </button>
            )}

            {pendiente && (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className={btn}
                  disabled={!aprobar || busy !== ''}
                  onClick={() => decidir(r, 'aprobar')}
                >
                  {busy === r.id
                    ? 'Guardando...'
                    : 'Aprobar'}
                </button>

                <button
                  type="button"
                  className={mini}
                  disabled={busy !== ''}
                  onClick={() => decidir(r, 'rechazar')}
                >
                  No califica
                </button>
              </div>
            )}
          </div>
        );
      })}
      </div>

      <details className="group overflow-hidden rounded-2xl border border-white/[0.07] bg-[#0b1018]">
        <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 transition hover:bg-white/[0.025] sm:px-5 [&::-webkit-details-marker]:hidden">
          <span className="flex min-w-0 items-center gap-3">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-white/[0.05] text-amber-200" aria-hidden="true">⚙</span>
            <span className="min-w-0"><span className="block font-bold text-white">Configuración</span><span className="mt-0.5 block truncate text-xs text-white/45">Rels Store · horario y paquetes</span></span>
          </span>
          <span className="shrink-0 text-xs font-semibold text-white/45 group-open:hidden">Mostrar</span>
          <span className="hidden shrink-0 text-xs font-semibold text-white/45 group-open:inline">Ocultar</span>
        </summary>
        <div className="border-t border-white/[0.07] p-2 sm:p-3"><FFDiscountConfig /></div>
      </details>

      <p className="text-center text-xs text-white/40">
        Flujo actual: pago automático y entrega por Rels · Los registros de arriba son solicitudes antiguas.
      </p>
    </div>
  );
}
