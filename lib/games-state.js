import { games } from '../data/games.js';
import { sql } from './db.js';
import { loadPackageSections } from './package-sections.js';

const thumbUrl = (u, w) => String(u).replace('/upload/', '/upload/f_auto,q_auto,w_' + w + '/');

// Estado de mantenimiento guardado en Neon (tabla game_settings).
export async function maintenanceMap(strict = false) {
  try {
    const rows = await sql()`SELECT slug, maintenance FROM game_settings`;
    return new Map(rows.map((r) => [r.slug, r.maintenance]));
  } catch (e) {
    console.error('games-state error', e?.code || '', e?.message || '');
    if (strict) throw e;
    return new Map();
  }
}

// Precio, costo y activo por paquete (tabla package_settings). Si falla, se usa data/games.js.
export async function packageMap() {
  try {
    let rows;
    try {
      rows = await sql()`SELECT package_id, price, cost, active, bonus, label FROM package_settings`;
    } catch (e0) {
      try {
        rows = await sql()`SELECT package_id, price, cost, active, bonus FROM package_settings`;
      } catch (e1) {
        rows = await sql()`SELECT package_id, price, cost, active FROM package_settings`;
      }
    }
    let qrs = new Map();
    try {
      const qr = await sql()`SELECT package_id, qr_url FROM package_settings`;
      qrs = new Map(qr.map((x) => [x.package_id, typeof x.qr_url === 'string' ? x.qr_url : '']));
    } catch (e) {}
    return new Map(
      rows.map((r) => [
        r.package_id,
        {
          price: r.price === null ? null : Number(r.price),
          cost: r.cost === null ? null : Number(r.cost),
          active: r.active !== false,
          bonus: typeof r.bonus === 'string' ? r.bonus : '',
          label: typeof r.label === 'string' ? r.label.trim() : '',
          qr_url: qrs.get(r.package_id) || '',
        },
      ])
    );
  } catch (e) {
    console.error('package-settings error', e?.code || '', e?.message || '');
    return new Map();
  }
}

// Servicios creados desde /admin/servicios (tabla custom_games).
export async function customGames() {
  try {
    const rows = await sql()`SELECT slug, name, kind, id_label, badge, popular, packages
      FROM custom_games ORDER BY created_at, slug`;
    return rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      kind: r.kind,
      popular: r.popular,
      badge: r.badge || undefined,
      emoji: '🎮',
      color: 'from-orange-500 to-red-600',
      idLabel: r.id_label,
      custom: true,
      packages: Array.isArray(r.packages) ? r.packages : [],
    }));
  } catch (e) {
    console.error('custom-games error', e?.code || '', e?.message || '');
    return [];
  }
}

// Fotos subidas a Cloudinary (tabla game_images).
export async function imageMap() {
  try {
    const rows = await sql()`SELECT slug, url FROM game_images`;
    return new Map(rows.map((r) => [r.slug, r.url]));
  } catch (e) {
    console.error('game-images error', e?.code || '', e?.message || '');
    return new Map();
  }
}

// Estilo y textos por juego (tabla game_details). Si falla, todo queda como antes.
export async function detailsMap() {
  try {
    const rows = await sql()`SELECT slug, icon, id_help, about, color_from, color_to FROM game_details`;
    const ok = (c) => /^#[0-9a-fA-F]{6}$/.test(String(c || ''));
    return new Map(
      rows.map((r) => {
        const d = {};
        if (r.icon) d.icon = r.icon;
        if (r.id_help) d.idHelp = r.id_help;
        if (r.about) d.about = r.about;
        if (ok(r.color_from) && ok(r.color_to)) {
          d.gradient = `linear-gradient(to bottom right, ${r.color_from}, ${r.color_to})`;
        }
        return [r.slug, d];
      })
    );
  } catch (e) {
    console.error('game-details error', e?.code || '', e?.message || '');
    return new Map();
  }
}

// Paquetes propios de los juegos base, creados desde el panel (tabla custom_packages).
export async function customPackageMap() {
  try {
    const rows = await sql()`SELECT id, game_slug, label, price FROM custom_packages ORDER BY game_slug, sort, created_at`;
    const m = new Map();
    for (const r of rows) {
      if (!m.has(r.game_slug)) m.set(r.game_slug, []);
      m.get(r.game_slug).push({ id: r.id, label: r.label, price: Number(r.price), custom: true });
    }
    return m;
  } catch (e) {
    console.error('custom-packages error', e?.code || '', e?.message || '');
    return new Map();
  }
}

// Catalogo completo: data/games.js (+ paquetes propios) + servicios de Neon.
export async function allGames() {
  const [custom, cp, gone] = await Promise.all([customGames(), customPackageMap(), deletedSlugs()]);
  const slugs = new Set(games.map((g) => g.slug));
  const base = games.map((g) => (cp.has(g.slug) ? { ...g, packages: [...(g.packages || []), ...cp.get(g.slug)] } : g));
  return [...base, ...custom.filter((g) => !slugs.has(g.slug))].filter((g) => !gone.has(g.slug));
}

// Juegos borrados desde el panel (tabla deleted_games). Si falla, no oculta nada.
export async function deletedSlugs() {
  try {
    const rows = await sql()`SELECT slug FROM deleted_games`;
    return new Set(rows.map((r) => r.slug));
  } catch (e) {
    console.error('deleted-games error', e?.code || '', e?.message || '');
    return new Set();
  }
}

export const noPackages = (g) => (g.packages || []).length === 0;

// admin=false: version publica (sin costo, sin paquetes pausados).
// admin=true: todo, con costo y precio base (solo para servidor y panel).
export function applyPackages(g, pm, admin = false) {
  const list = (g.packages || []).map((p) => {
    const o = pm.get(p.id);
    const price = o && o.price !== null ? o.price : p.price;
    const active = o ? o.active : true;
    const label = o && o.label ? o.label : p.label;
    if (admin) return { ...p, label, baseLabel: p.label, price, basePrice: p.price, cost: o ? o.cost : null, active, bonus: o ? o.bonus : '', qr_url: o ? o.qr_url || '' : '' };
    return { ...p, label, price, active, ...(o && o.bonus ? { bonus: o.bonus } : {}) };
  });
  return { ...g, packages: admin ? list : list.filter((p) => p.active).map(({ active, ...rest }) => rest) };
}

// Servicios ocultos (columna hidden de game_settings). Si falla, no oculta nada.
export async function hiddenMap() {
  try {
    const rows = await sql()`SELECT slug, hidden FROM game_settings`;
    return new Map(rows.map((r) => [r.slug, r.hidden === true]));
  } catch (e) {
    console.error('hidden error', e?.code || '', e?.message || '');
    return new Map();
  }
}

export async function getGames() {
  const [list0, m, pm, im, dm, hm, providerLinks] = await Promise.all([
    allGames(),
    maintenanceMap(),
    packageMap(),
    imageMap(),
    detailsMap(),
    hiddenMap(),
    sql()`SELECT package_id FROM co_products`,
  ]);
  const providerPackageIds = new Set(providerLinks.map((row) => String(row.package_id)));
  const { sections, assignments, sectionsUnavailable } =
    await loadPackageSections()
      .then(data => ({
        ...data,
        sectionsUnavailable: false
      }))
      .catch(e => {
        console.error('Error leyendo secciones', e?.code || '');
        return {
          sections: new Map(),
          assignments: new Map(),
          sectionsUnavailable: true
        };
      });
  const list = list0.filter((g) =>
    !hm.get(g.slug) && (g.packages || []).some((p) => providerPackageIds.has(String(p.id)))
  );
  return list.map((g) => {
    let x = applyPackages(g, pm, false);
    x = { ...x, packages: x.packages.filter((p) => providerPackageIds.has(String(p.id))) };
    if (sectionsUnavailable) {
      x = { ...x, packages: [] };
    }
    const links = assignments.get(g.slug) || new Map();
    x = {
      ...x,
      sections: (sections.get(g.slug) || []).map(s => ({
        id: s.id,
        name: s.name,
        sort: Number(s.sort),
        active: s.active
      })),
      packages: x.packages.map(p => ({
        ...p,
        sectionId: links.get(p.id) || null
      })).filter(p => {
        if (!p.sectionId) return true;
        return (sections.get(g.slug) || []).some(
          s => s.id === p.sectionId && s.active === true
        );
      })
    };
    if (dm.has(g.slug)) x = { ...x, ...dm.get(g.slug) };
    if (im.has(g.slug)) x = { ...x, image: thumbUrl(im.get(g.slug), 600) };
    if (noPackages(x)) return { ...x, maintenance: true };
    return m.has(g.slug) ? { ...x, maintenance: m.get(g.slug) } : x;
  });
}
