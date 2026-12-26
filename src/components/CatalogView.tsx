import React, { useMemo, useState } from 'react';
import { ANIMATION_CLIPS } from '../core/catalog';
import type { AnimationCategory } from '../core/types';

interface CatalogViewProps {
  activeClipId: string | null;
  onPlayIn3D: (clipId: string) => void;
}

const CATEGORIES: Array<'Vše' | AnimationCategory> = [
  'Vše',
  'Lokomoce',
  'Terén',
  'Interakce',
  'Souboj',
];

export const CatalogView: React.FC<CatalogViewProps> = ({ activeClipId, onPlayIn3D }) => {
  const [filter, setFilter] = useState<'Vše' | AnimationCategory>('Vše');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ANIMATION_CLIPS.filter((clip) => {
      if (filter !== 'Vše' && clip.category !== filter) return false;
      if (!q) return true;
      return (
        clip.name.toLowerCase().includes(q) ||
        clip.czechLabel.toLowerCase().includes(q) ||
        clip.description.toLowerCase().includes(q)
      );
    });
  }, [filter, query]);

  return (
    <div className="space-y-4 font-mono text-[#f2f2ef]">
      <div className="flex flex-col justify-between gap-3 border-b border-[#f2f2ef] pb-3 md:flex-row md:items-end">
        <div>
          <h2 className="text-base font-bold tracking-wider text-white">
            [animace.lib] KNIHOVNA HUMANOIDNÍCH ANIMACÍ
          </h2>
          <p className="mt-0.5 max-w-[65ch] text-xs text-[#9a9a94]">
            {ANIMATION_CLIPS.length} klipů ve 4 kategoriích. Rig: Humanoid, Bake Into Pose pro
            root-motion a Loop Time pro cyklické pohyby.
          </p>
        </div>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="hledat klip..."
          aria-label="Hledat klip animace"
          className="w-full border border-[#f2f2ef] bg-black px-3 py-1.5 text-xs text-white placeholder:text-[#5c5c57] focus:border-[#f59e0b] focus:outline-none md:w-64"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center border border-[#5c5c57]">
          {CATEGORIES.map((cat, idx) => (
            <button
              key={cat}
              type="button"
              onClick={() => setFilter(cat)}
              className={`px-3 py-1.5 text-xs font-bold whitespace-nowrap ${
                idx > 0 ? 'border-l border-[#5c5c57]' : ''
              } ${filter === cat ? 'nc-selected' : 'crt-btn border-y-0 border-r-0'}`}
            >
              {filter === cat ? `[${cat}]` : cat}
            </button>
          ))}
        </div>
        <span className="text-xs tabular-nums text-[#9a9a94]">
          {filtered.length} / {ANIMATION_CLIPS.length} KLIPŮ
        </span>
      </div>

      {filtered.length === 0 ? (
        <div className="nc-box border-[#f2f2ef] p-10 text-center">
          <p className="text-xs font-bold text-white">Žádný klip neodpovídá filtru.</p>
          <button
            type="button"
            onClick={() => {
              setFilter('Vše');
              setQuery('');
            }}
            className="keycap mt-3 px-3 py-1.5 text-xs"
          >
            Zobrazit vše
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((clip) => {
            const isCurrent = activeClipId === clip.id;
            return (
              <article
                key={clip.id}
                className={`flex flex-col justify-between border p-3.5 transition-colors ${
                  isCurrent
                    ? 'border-[#f59e0b] bg-black'
                    : 'border-[#5c5c57] bg-black/85 hover:border-[#f2f2ef]'
                }`}
              >
                <div>
                  <div className="text-[10px] text-[#9a9a94]">
                    <span className="text-[#f59e0b]">--{clip.category.toUpperCase()}--&gt;</span>
                    <span aria-hidden="true" className="mx-1.5 text-[#5c5c57]">|</span>
                    <span className="tabular-nums">{clip.duration.toFixed(2)}s</span>
                    <span aria-hidden="true" className="mx-1.5 text-[#5c5c57]">|</span>
                    <span>{clip.loopTime ? 'LOOP' : 'ONCE'}</span>
                  </div>
                  <h3 className={`mt-1.5 text-sm font-bold ${isCurrent ? 'nc-selected inline-block px-1' : 'text-white'}`}>
                    {isCurrent ? `[${clip.name}]` : clip.name}
                  </h3>
                  <p className="mt-0.5 text-xs font-semibold text-[#f2f2ef]">{clip.czechLabel}</p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[#9a9a94]">
                    {clip.description}
                  </p>
                </div>

                <div className="mt-3 flex items-center justify-between gap-3 border-t border-dashed border-[#5c5c57] pt-2.5">
                  <div className="text-[10px] text-[#9a9a94]">
                    <span>HUMANOID</span>
                    <span aria-hidden="true" className="mx-1.5 text-[#5c5c57]">|</span>
                    <span>BAKE:{clip.bakeIntoPosePosition ? 'ON' : 'OFF'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPlayIn3D(clip.id)}
                    className="keycap-red px-2.5 py-1 text-[10px] whitespace-nowrap shrink-0"
                  >
                    SPUSTIT
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
