'use client';
import { useEffect, useState } from 'react';

// null = cargando. Si falla la consulta, USDT no se ofrece.
export function useCripto() {
  const [c, setC] = useState(null);
  useEffect(() => {
    let stop = false;
    fetch('/api/pago/cripto', { cache: 'no-store' })
      .then((r) => r.json())
      .then((d) => { if (!stop) setC(d); })
      .catch(() => { if (!stop) setC({ activo: false }); });
    return () => { stop = true; };
  }, []);
  return c;
}
export const aceptaCripto = (c, precio) => Boolean(c?.activo && Number(precio) >= c.minBs);
