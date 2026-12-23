'use client';
import SocialsCard from '@/components/admin/SocialsCard';
import CriptoConfig from '@/components/admin/CriptoConfig';
import { useEffect, useRef, useState } from 'react';
import { FaWhatsapp } from 'react-icons/fa';
import { MdCampaign, MdQrCode2, MdVpnKey, MdCheckCircle, MdErrorOutline } from 'react-icons/md';

const card = 'rounded-2xl border border-cyan-400/15 bg-gradient-to-br from-[#122B49] to-[#09192E] p-4 shadow-lg shadow-black/15';
const input = 'mt-1 w-full rounded-xl border border-white/15 bg-[#081A2F]/70 px-4 py-3 text-white outline-none transition focus:border-cyan-400/70 focus:ring-1 focus:ring-cyan-400/20';
const btn = 'w-full rounded-xl bg-gradient-to-r from-[#00D9FF] to-[#007BFF] py-3 font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition active:scale-95 disabled:opacity-40 disabled:shadow-none';

function Head({ icon: Icon, title, hint }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-cyan-400/15 text-cyan-300">
        <Icon className="text-xl" />
      </span>
      <div className="min-w-0">
        <div className="font-semibold leading-tight">{title}</div>
        {hint && <div className="text-xs text-white/50">{hint}</div>}
      </div>
    </div>
  );
}

export default function Ajustes() {
  const [sec, setSec] = useState('pagos');
  const [wa, setWa] = useState('');
  const [notice, setNotice] = useState('');
  const [orig, setOrig] = useState({ wa: '', notice: '' });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [qr, setQr] = useState('/qr-pago.png');
  const [qrBusy, setQrBusy] = useState(false);
  const [qrMsg, setQrMsg] = useState('');
  const qrFile = useRef(null);
  const [currentPw, setCurrentPw] = useState('');
  const [nextPw, setNextPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState('');

  useEffect(() => {
    fetch('/api/admin/ajustes', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => {
        setWa(d.whatsapp || '');
        setNotice(d.notice || '');
        setQr(d.payment_qr || '/qr-pago.png');
        setOrig({ wa: d.whatsapp || '', notice: d.notice || '' });
      })
      .catch(() => setMsg({ ok: false, t: 'No se pudo cargar' }))
      .finally(() => setLoading(false));
  }, []);

  const saveQr = async (url) => {
    const r = await fetch('/api/admin/ajustes', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'payment_qr', payment_qr: url }),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || 'No se pudo guardar');
    setQr(d.payment_qr);
  };

  const uploadQr = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      setQrMsg('Solo PNG o JPG');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setQrMsg('Máximo 5 MB');
      return;
    }
    setQrBusy(true);
    setQrMsg('Subiendo QR…');
    try {
      const s = await fetch('/api/admin/subir', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ folder: 'payments' }),
      });
      const sd = await s.json();
      if (!s.ok) throw new Error(sd.error || 'Error al autorizar subida');

      const fd = new FormData();
      fd.append('file', file);
      fd.append('api_key', sd.apiKey);
      fd.append('timestamp', sd.timestamp);
      fd.append('asset_folder', sd.folder);
      fd.append('public_id_prefix', sd.folder);
      fd.append('signature', sd.signature);

      const u = await fetch(
        'https://api.cloudinary.com/v1_1/' + sd.cloudName + '/image/upload',
        { method: 'POST', body: fd }
      );
      const ud = await u.json();
      if (!u.ok) throw new Error(ud.error?.message || 'Error al subir QR');

      await saveQr(ud.secure_url);
      setQrMsg('QR guardado correctamente');
    } catch (err) {
      setQrMsg(err.message || 'Error al subir QR');
    } finally {
      setQrBusy(false);
    }
  };

  const restoreQr = async () => {
    if (!confirm('¿Restaurar el QR original?')) return;
    setQrBusy(true);
    setQrMsg('');
    try {
      await saveQr('/qr-pago.png');
      setQrMsg('QR original restaurado');
    } catch (err) {
      setQrMsg(err.message || 'Error');
    } finally {
      setQrBusy(false);
    }
  };

  const changePw = async (e) => {
    e.preventDefault();
    setPwMsg('');
    if (nextPw.length < 12) {
      setPwMsg('La nueva contraseña debe tener al menos 12 caracteres');
      return;
    }
    if (nextPw !== confirmPw) {
      setPwMsg('Las contraseñas nuevas no coinciden');
      return;
    }
    setPwBusy(true);
    try {
      const r = await fetch('/api/admin/clave', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ current: currentPw, next: nextPw }),
      });
      const d = await r.json();
      if (!r.ok) {
        const errors = {
          clave_actual_incorrecta: 'La contraseña actual es incorrecta',
          clave_repetida: 'La nueva contraseña debe ser diferente',
          longitud_invalida: 'Utiliza entre 12 y 128 caracteres',
          cambio_simultaneo: 'La contraseña cambió. Vuelve a iniciar sesión',
          no_autorizado: 'Tu sesión expiró. Vuelve a iniciar sesión',
        };
        throw new Error(errors[d.error] || 'No se pudo cambiar la contraseña');
      }
      setCurrentPw('');
      setNextPw('');
      setConfirmPw('');
      window.location.assign('/admin');
    } catch (err) {
      setPwMsg(err.message || 'Error de conexión');
    } finally {
      setPwBusy(false);
    }
  };

  const dirty = wa !== orig.wa || notice !== orig.notice;
  const waClean = wa.replace(/\D/g, '');
  const waOk = waClean.length >= 8 && waClean.length <= 15;

  const save = async () => {
    setSaving(true);
    setMsg(null);
    try {
      const r = await fetch('/api/admin/ajustes', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ whatsapp: wa, notice }),
      });
      const d = await r.json();
      if (r.ok) {
        setWa(d.whatsapp);
        setNotice(d.notice);
        setOrig({ wa: d.whatsapp, notice: d.notice });
        setMsg({ ok: true, t: 'Cambios guardados' });
      } else {
        setMsg({
          ok: false,
          t: d.error === 'whatsapp_invalido' ? 'Número inválido (con código de país, solo dígitos)' : 'Error al guardar',
        });
      }
    } catch (e) {
      setMsg({ ok: false, t: 'Error de red' });
    }
    setSaving(false);
  };

  return (
    <div className="space-y-4 pb-24">
      <div role="tablist" aria-label="Secciones de configuración" className="grid grid-cols-3 gap-1 rounded-2xl border border-white/10 bg-zinc-950/80 p-1">
        {[['pagos', 'Pagos'], ['tienda', 'Tienda'], ['seguridad', 'Seguridad']].map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={sec === k} onClick={() => setSec(k)}
            className={'min-h-[44px] rounded-xl text-sm font-bold ' + (sec === k ? 'bg-gradient-to-r from-[#00D9FF] to-[#007BFF] text-slate-950' : 'text-white/70')}>
            {l}
          </button>
        ))}
      </div>

      <div className={'space-y-4 ' + (sec === 'tienda' ? '' : 'hidden')}>

      <div className="grid gap-4 md:grid-cols-2">
        <div className={card}>
          <Head icon={FaWhatsapp} title="WhatsApp de atención" hint="Botón flotante, ayuda y comprobantes" />
          <label className="block text-sm font-medium text-white/70">
            Número con código de país, sin +
            <input
              className={input}
              inputMode="numeric"
              value={wa}
              onChange={(e) => setWa(e.target.value)}
              placeholder="59169356292"
              disabled={loading}
            />
          </label>
          {waOk && (
            <a
              href={'https://wa.me/' + waClean}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-block text-sm font-bold text-yellow-300"
            >
              Probar enlace ›
            </a>
          )}
        </div>

        <div className={card}>
          <Head icon={MdCampaign} title="Aviso global" hint="Franja arriba de la tienda. Vacío = sin aviso" />
          <label className="block text-sm font-medium text-white/70">
            Mensaje
            <textarea
              className={input}
              rows={3}
              maxLength={160}
              value={notice}
              onChange={(e) => setNotice(e.target.value)}
              placeholder="Ej: Hoy atendemos hasta las 22:00"
              disabled={loading}
            />
          </label>
          <div className="mt-1 text-right text-xs text-white/40">{notice.length}/160</div>
          {notice.trim() && (
            <div className="mt-2 rounded-xl border border-yellow-300/30 bg-yellow-300/10 px-3 py-2 text-center text-sm font-semibold text-yellow-300">
              {notice}
            </div>
          )}
        </div>
      </div>

      <div className={card}>
        <button className={btn} onClick={save} disabled={saving || loading || !dirty}>
          {saving ? 'Guardando…' : dirty ? 'Guardar cambios' : 'Sin cambios'}
        </button>
        {dirty && !saving && <p className="mt-2 text-center text-xs text-yellow-300">Tienes cambios sin guardar</p>}
        {msg && (
          <p className={'mt-2 flex items-center justify-center gap-1.5 text-sm ' + (msg.ok ? 'text-emerald-300' : 'text-red-300')}>
            {msg.ok ? <MdCheckCircle /> : <MdErrorOutline />}
            {msg.t}
          </p>
        )}
      </div>

      <SocialsCard />
      </div>

      <div className={'space-y-4 ' + (sec === 'pagos' ? '' : 'hidden')}>
      <CriptoConfig />

      <div className={card}>
        <Head icon={MdQrCode2} title="QR bancario de cobro" hint="Imagen utilizada para recibir pagos" />
        <div className="mx-auto mb-4 w-52 rounded-xl bg-white p-3">
          <img src={qr} alt="QR de cobro actual" className="w-full" />
        </div>
        <input
          ref={qrFile}
          type="file"
          accept="image/png,image/jpeg"
          className="hidden"
          onChange={uploadQr}
        />
        <button
          className={btn}
          disabled={qrBusy || loading}
          onClick={() => qrFile.current?.click()}
        >
          {qrBusy ? 'Procesando…' : 'Subir o cambiar QR'}
        </button>
        <button
          className="mt-3 w-full rounded-xl border border-white/20 py-3 text-sm font-semibold disabled:opacity-40"
          disabled={qrBusy || loading || qr === '/qr-pago.png'}
          onClick={restoreQr}
        >
          Restaurar QR original
        </button>
        {qrMsg && <p className="mt-3 text-center text-sm" role="status">{qrMsg}</p>}
        <p className="mt-2 text-center text-xs text-white/50">
          PNG o JPG, máximo 5 MB. Los QR anteriores se conservan en Cloudinary.
        </p>
      </div>

      </div>

      <div className={sec === 'seguridad' ? '' : 'hidden'}>
      <div className={card}>
        <Head icon={MdVpnKey} title="Contraseña del administrador"
          hint="Al cambiarla se cerrarán las sesiones anteriores" />
        <form onSubmit={changePw} className="space-y-3">
          <label className="block text-sm text-white/70">
            Contraseña actual
            <input type="password" autoComplete="current-password"
              className={input} value={currentPw}
              onChange={(e) => setCurrentPw(e.target.value)}
              required disabled={pwBusy} />
          </label>
          <label className="block text-sm text-white/70">
            Nueva contraseña (mínimo 12 caracteres)
            <input type="password" autoComplete="new-password"
              className={input} value={nextPw} minLength={12} maxLength={128}
              onChange={(e) => setNextPw(e.target.value)}
              required disabled={pwBusy} />
          </label>
          <label className="block text-sm text-white/70">
            Confirmar nueva contraseña
            <input type="password" autoComplete="new-password"
              className={input} value={confirmPw} minLength={12} maxLength={128}
              onChange={(e) => setConfirmPw(e.target.value)}
              required disabled={pwBusy} />
          </label>
          <button type="submit" className={btn} disabled={pwBusy}>
            {pwBusy ? 'Actualizando…' : 'Cambiar contraseña'}
          </button>
          {pwMsg && <p role="alert" className="text-center text-sm text-red-300">{pwMsg}</p>}
        </form>
      </div>
      </div>
    </div>
  );
}
