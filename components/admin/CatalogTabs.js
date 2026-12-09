'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MdSportsEsports, MdStorefront, MdImage, MdViewCarousel } from 'react-icons/md';

const GROUPS = [
  [
    ['/admin/juegos', 'Juegos y precios', MdSportsEsports],
    ['/admin/servicios', 'Servicios', MdStorefront],
  ],
  [
    ['/admin/banners', 'Banner de inicio', MdViewCarousel],
    ['/admin/detalle-banners', 'Banners de juegos', MdImage],
  ],
];

export default function CatalogTabs() {
  const path = usePathname() || '';
  const inPath = (h) => path === h || path.startsWith(h + '/');
  const tabs = GROUPS.find((g) => g.some(([h]) => inPath(h))) || GROUPS[0];

  return (
    <nav aria-label="Secciones" className="mb-5 grid grid-cols-2 gap-2">
      {tabs.map(([href, label, Icon]) => {
        const on = inPath(href);
        return (
          <Link
            key={href}
            href={href}
            aria-current={on ? 'page' : undefined}
            className={
              'flex min-w-0 items-center justify-center gap-2 rounded-xl border px-3 py-3 text-sm font-bold transition-all duration-200 active:scale-95 ' +
              (on
                ? 'border-cyan-300/70 bg-gradient-to-br from-[#00D9FF] to-[#007BFF] text-slate-950 shadow-lg shadow-cyan-500/20'
                : 'border-white/10 bg-[#10223B]/80 text-slate-300 hover:border-cyan-400/40 hover:bg-[#163554]')
            }
          >
            <Icon className="shrink-0 text-xl" />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
