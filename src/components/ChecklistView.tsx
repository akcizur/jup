import React from 'react';
import { RELEASE_CHECKLIST } from '../core/catalog';
import { SegmentedBar } from './SegmentedBar';

interface ChecklistViewProps {
  checkedIds: Record<string, boolean>;
  onToggle: (id: string) => void;
  onReset: () => void;
}

export const ChecklistView: React.FC<ChecklistViewProps> = ({
  checkedIds,
  onToggle,
  onReset,
}) => {
  const total = RELEASE_CHECKLIST.length;
  const doneCount = RELEASE_CHECKLIST.filter((item) => checkedIds[item.id]).length;
  const pct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  const groups = Array.from(new Set(RELEASE_CHECKLIST.map((i) => i.group)));

  return (
    <div className="space-y-4 font-mono text-[#f2f2ef]">
      <div className="flex flex-col justify-between gap-3 border-b border-[#f2f2ef] pb-3 sm:flex-row sm:items-end">
        <div>
          <h2 className="text-base font-bold tracking-wider text-white">
            [checklist.txt] KONTROLNÍ SEZNAM PŘED VYDÁNÍM
          </h2>
          <p className="mt-0.5 max-w-[60ch] text-xs text-[#9a9a94]">
            Ověřte každý bod před zabalením Unity balíčku. Stav se automaticky ukládá.
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="keycap px-3 py-1.5 text-[11px] whitespace-nowrap shrink-0"
        >
          RST seznam
        </button>
      </div>

      <div className="nc-box border-[#f2f2ef] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-bold text-white">Postup:</span>
            <SegmentedBar value={doneCount} max={total} segments={20} tone="amber" heightClass="h-[13px]" />
          </div>
          <span className="font-bold tabular-nums text-white">
            {doneCount} / {total} ({pct}%)
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {groups.map((group) => (
          <section key={group} className="nc-box border-[#f2f2ef] p-4">
            <h3 className="mb-2 border-b border-dashed border-[#5c5c57] pb-1 text-xs font-bold tracking-wider text-white uppercase">
              +-- {group} --+
            </h3>
            <ul className="divide-y divide-dashed divide-[#5c5c57]">
              {RELEASE_CHECKLIST.filter((item) => item.group === group).map((item) => {
                const checked = Boolean(checkedIds[item.id]);
                return (
                  <li key={item.id}>
                    <label className="flex cursor-pointer items-start gap-2.5 py-2 text-xs">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggle(item.id)}
                        className="sr-only"
                      />
                      <span
                        className={`shrink-0 px-1 font-bold ${
                          checked ? 'bg-[#f59e0b] text-black' : 'border border-[#f2f2ef] text-[#f2f2ef]'
                        }`}
                      >
                        {checked ? 'X' : '\u00A0'}
                      </span>
                      <span className={checked ? 'text-[#9a9a94] line-through' : 'text-[#f2f2ef]'}>
                        {item.label}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
};
