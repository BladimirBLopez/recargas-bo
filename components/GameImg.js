'use client';
import { useState } from 'react';

// Orden: foto de Cloudinary (game.image), /games/<slug>.jpg, /games/<slug>.svg, emoji.
export default function GameImg({ game, className = '' }) {
  const srcs = [...(game.image ? [game.image] : []), `/games/${game.slug}.svg`];
  const [i, setI] = useState(0);
  if (i >= srcs.length) {
    return <span className={`flex items-center justify-center ${className}`}>{game.emoji}</span>;
  }
  return <img ref={(el) => { if (el && el.complete && el.naturalWidth === 0) setI(i + 1); }} src={srcs[i]} alt={game.name} onError={() => setI(i + 1)} className={`object-cover ${className}`} />;
}
