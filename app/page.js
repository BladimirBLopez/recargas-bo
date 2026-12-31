import GameSearch from '@/components/GameSearch';
import { getGames } from '@/lib/games-state';
import { sql } from '@/lib/db';

export const metadata = { alternates: { canonical: '/' } };

export const dynamic = 'force-dynamic';

export default async function Home() {
  const games = await getGames();

  // Tarjeta aparte: solo aparece si la promoción está encendida en el panel.
  let ofertas = false;
  try {
    const [cfg] = await sql()`SELECT enabled FROM ff_discount_config WHERE id = 1`;
    ofertas = cfg?.enabled === true;
  } catch {}
  const tarjeta = {
    slug: 'ofertas-free-fire',
    href: '/ofertas-free-fire',
    name: 'Ofertas FF por ID',
    image: games.find((g) => g.slug === 'free-fire')?.image || '/games/free-fire.svg',
    kind: 'directa',
    popular: true,
    badge: 'nuevo',
    color: 'from-yellow-500 to-red-600',
    packages: [],
  };
  return (
    <>
      <h1 className="sr-only">Recargas de juegos en Bolivia con pago por QR</h1>
      <GameSearch games={ofertas ? [tarjeta, ...games] : games} />
    </>
  );
}
