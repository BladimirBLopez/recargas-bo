import { sql } from './db.js';

const BASE = 'https://portal.centraloneglobal.com/api/v1';
const CACHE_TTL_MS = 15 * 60 * 1000;

let catalogCache = null;
let catalogRequest = null;

const EVO_PACKAGE_IDS = new Set([
  'cp-886bda6412b8ea65',
  'cp-c9091bac8258466c',
  'cp-473738ae49e1f092',
  'cp-6900a33e6291187c',
  'cp-fe9d2f18031d8353',
  'cp-918eca970ef8b1e9',
  'cp-454b14d70bb46769'
]);

function markEvoUnavailable(game) {
  return {
    ...game,
    packages: game.packages.map(p =>
      EVO_PACKAGE_IDS.has(String(p.id))
        ? { ...p, stock: { status: 'unavailable' } }
        : p
    )
  };
}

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


export async function getEvoPackageStock(packageId) {
  const id = String(packageId ?? '');

  if (!EVO_PACKAGE_IDS.has(id)) {
    return { status: 'not_managed' };
  }

  if (!process.env.CO_API_KEY) {
    return { status: 'unavailable' };
  }

  try {
    const links = await sql()`
      SELECT co_product_id
      FROM co_products
      WHERE package_id = ${id}
      LIMIT 1
    `;

    const productId = links[0]?.co_product_id;
    if (!productId) return { status: 'unlinked' };

    const items = await readCatalog();
    if (!items) return { status: 'unavailable' };

    const item = items.find(
      x => String(x?.product_id) === String(productId)
    );

    if (!item) return { status: 'unavailable' };

    if (item.in_stock === false) {
      return { status: 'out' };
    }

    if (item.available_stock != null) {
      const quantity = Number(item.available_stock);

      if (!Number.isFinite(quantity) || quantity < 0) {
        return { status: 'unavailable' };
      }

      if (quantity <= 0) return { status: 'out' };

      if (item.in_stock !== true) {
        return { status: 'unavailable' };
      }

      return { status: 'quantity', quantity };
    }

    if (item.in_stock === true) {
      return { status: 'available' };
    }

    return { status: 'unavailable' };

  } catch (error) {
    console.error('co evo stock check error', error?.code || '');
    return { status: 'unavailable' };
  }
}

export async function attachPackageStock(game) {
  if (!game || !Array.isArray(game.packages) || !game.packages.length) {
    return game;
  }

  if (!process.env.CO_API_KEY) return markEvoUnavailable(game);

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
      return markEvoUnavailable(game);
    }

    const items = await readCatalog();
    if (!items) return markEvoUnavailable(game);

    const byProduct = new Map(
      items
        .filter(item => item?.product_id)
        .map(item => [String(item.product_id), item])
    );

    const packages = game.packages.map(p => {
      const isEvo = EVO_PACKAGE_IDS.has(String(p.id));
      const unavailable = () => isEvo
        ? { ...p, stock: { status: 'unavailable' } }
        : p;

      const productId = byPackage.get(String(p.id));
      if (!productId) return unavailable();

      const item = byProduct.get(productId);
      if (!item) return unavailable();

      if (item.in_stock === false) {
        return { ...p, stock: { status: 'out' } };
      }

      if (item.in_stock !== true) return unavailable();

      if (item.available_stock == null) {
        return { ...p, stock: { status: 'available' } };
      }

      const quantity = Number(item.available_stock);

      if (!Number.isFinite(quantity) || quantity < 0) {
        return unavailable();
      }

      if (quantity <= 0) {
        return { ...p, stock: { status: 'out' } };
      }

      return {
        ...p,
        stock: { status: 'quantity', quantity }
      };
    });

    return { ...game, packages };
  } catch (error) {
    console.error('co package stock mapping error', error?.code || '');
    return markEvoUnavailable(game);
  }
}
