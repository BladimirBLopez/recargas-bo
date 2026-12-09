import { sql } from './db.js';

const BASE = 'https://portal.centraloneglobal.com/api/v1';
const CACHE_TTL_MS = 15 * 60 * 1000;

let catalogCache = null;
let catalogRequest = null;

async function readCatalog() {
  if (catalogCache && Date.now() < catalogCache.expiresAt) {
    return catalogCache.items;
  }

  const key = process.env.CO_API_KEY;
  if (!key) return null;

  if (catalogRequest) return catalogRequest;

  catalogRequest = (async () => {
    try {
      const response = await fetch(BASE + '/catalog', {
        headers: { Authorization: 'Bearer ' + key },
        signal: AbortSignal.timeout(8000),
        cache: 'no-store'
      });

      const data = await response.json().catch(() => null);

      if (!response.ok || !Array.isArray(data?.items)) {
        console.error('co stock catalog unavailable', response.status);
        return null;
      }

      catalogCache = {
        items: data.items,
        expiresAt: Date.now() + CACHE_TTL_MS
      };

      return data.items;
    } catch (error) {
      console.error('co stock catalog error', error?.message || '');
      return null;
    } finally {
      catalogRequest = null;
    }
  })();

  return catalogRequest;
}

export async function attachPackageStock(game) {
  if (!game || !Array.isArray(game.packages) || !game.packages.length) {
    return game;
  }

  if (!process.env.CO_API_KEY) return game;

  try {
    const links = await sql()`
      SELECT package_id, co_product_id
      FROM co_products
    `;

    const byPackage = new Map(
      links.map(row => [
        String(row.package_id),
        String(row.co_product_id)
      ])
    );

    if (!game.packages.some(p => byPackage.has(String(p.id)))) {
      return game;
    }

    const items = await readCatalog();
    if (!items) return game;

    const byProduct = new Map(
      items
        .filter(item => item?.product_id)
        .map(item => [String(item.product_id), item])
    );

    const packages = game.packages.map(p => {
      const productId = byPackage.get(String(p.id));
      if (!productId) return p;

      const item = byProduct.get(productId);
      if (!item) return p;

      if (item.in_stock === false) {
        return { ...p, stock: { status: 'out' } };
      }

      if (item.in_stock !== true) return p;

      if (item.available_stock == null) {
        return { ...p, stock: { status: 'available' } };
      }

      const quantity = Number(item.available_stock);

      if (!Number.isFinite(quantity) || quantity < 0) {
        return p;
      }

      return {
        ...p,
        stock: { status: 'quantity', quantity }
      };
    });

    return { ...game, packages };
  } catch (error) {
    console.error('co package stock mapping error', error?.code || '');
    return game;
  }
}
