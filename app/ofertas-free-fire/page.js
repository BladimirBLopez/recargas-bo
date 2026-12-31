import OfertasFF from '@/components/OfertasFF';
import { sql } from '@/lib/db';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Ofertas Free Fire por ID',
  alternates: { canonical: '/ofertas-free-fire' },
};

export default async function Page() {
  let catalogo = [];
  try {
    const rows = await sql()`SELECT p.id, p.label, p.price FROM ff_discount_prices p
      JOIN ff_discount_config c ON c.id = 1 AND c.enabled = true
      WHERE p.active = true AND p.price > 0 ORDER BY p.sort, p.id`;
    catalogo = rows.map((p) => ({ id: p.id, label: p.label, price: Number(p.price) }));
  } catch {}
  return <OfertasFF catalogo={catalogo} />;
}
