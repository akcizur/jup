import React, { useMemo, useState } from 'react';
import { ROOT_MOTION_DECISIONS } from '../core/catalog';
import { generateUnityPackageFiles } from '../core/unityPackage';
import type { MovementConfig } from '../core/types';

interface PackageViewProps {
  config: MovementConfig;
  onUpdateConfig: (patch: Partial<MovementConfig>) => void;
  onDownloadZip: () => void;
  downloading: boolean;
}

export const PackageView: React.FC<PackageViewProps> = ({
  config,
  onUpdateConfig,
  onDownloadZip,
  downloading,
}) => {
  const files = useMemo(() => generateUnityPackageFiles(config), [config]);
  const [selectedPath, setSelectedPath] = useState<string>(files[0].path);
  const [copied, setCopied] = useState(false);

  const selectedFile = files.find((f) => f.path === selectedPath) ?? files[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-5 font-mono text-[#f2f2ef]">
      <div className="flex flex-col justify-between gap-3 border-b border-[#f2f2ef] pb-3 md:flex-row md:items-end">
        <div>
          <h2 className="text-base font-bold tracking-wider text-white">
            [balíček.zip] UNITY EXPORT &amp; C# SKRIPTY
          </h2>
          <p className="mt-0.5 max-w-[66ch] text-xs text-[#9a9a94]">
            Změny parametrů ihned upraví chování postavy i vygenerované C# skripty, Editor wizard a{' '}
            <span className="text-[#f59e0b]">package.json</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={onDownloadZip}
          disabled={downloading}
          className="keycap-red px-4 py-2 text-xs whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {downloading ? 'BALÍM ZIP...' : 'STÁHNOUT .ZIP'}
        </button>
      </div>

      {/* Live Inspector / Package configuration */}
      <section className="nc-box border-[#f2f2ef] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-[#5c5c57] pb-2">
          <h3 className="text-sm font-bold tracking-wider text-white">KONFIGURACE MANIFESTU</h3>
          <div className="flex border border-[#5c5c57]">
            <button
              type="button"
              onClick={() => onUpdateConfig({ applyRootMotion: true })}
              className={`px-3 py-1 text-xs font-bold whitespace-nowrap ${
                config.applyRootMotion ? 'nc-selected' : 'crt-btn border-0'
              }`}
            >
              Root Motion
            </button>
            <button
              type="button"
              onClick={() => onUpdateConfig({ applyRootMotion: false })}
              className={`px-3 py-1 text-xs font-bold whitespace-nowrap border-l border-[#5c5c57] ${
                !config.applyRootMotion ? 'nc-selected' : 'crt-btn border-y-0 border-r-0'
              }`}
            >
              In-Place
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#9a9a94]">Název balíčku (UPM)</span>
            <input
              type="text"
              value={config.packageName}
              onChange={(e) => onUpdateConfig({ packageName: e.target.value })}
              className="border border-[#f2f2ef] bg-black px-2.5 py-1.5 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#9a9a94]">Autor</span>
            <input
              type="text"
              value={config.authorName}
              onChange={(e) => onUpdateConfig({ authorName: e.target.value })}
              className="border border-[#f2f2ef] bg-black px-2.5 py-1.5 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#9a9a94]">Verze</span>
            <input
              type="text"
              value={config.packageVersion}
              onChange={(e) => onUpdateConfig({ packageVersion: e.target.value })}
              className="border border-[#f2f2ef] bg-black px-2.5 py-1.5 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#9a9a94]">Unity verze</span>
            <select
              value={config.unityVersion}
              onChange={(e) => onUpdateConfig({ unityVersion: e.target.value })}
              className="border border-[#f2f2ef] bg-black px-2.5 py-1.5 text-xs text-white focus:border-[#f59e0b] focus:outline-none"
            >
              <option value="2021.3">2021.3 LTS</option>
              <option value="2022.3">2022.3 LTS</option>
              <option value="6000.0">Unity 6 (6000.0)</option>
            </select>
          </label>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-dashed border-[#5c5c57] pt-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            ['walkSpeed', 0.8, 4.0, 0.1, 'm/s'],
            ['runSpeed', 3.0, 8.5, 0.1, 'm/s'],
            ['crouchSpeed', 0.5, 2.5, 0.1, 'm/s'],
            ['jumpHeight', 0.5, 2.6, 0.05, 'm'],
            ['gravity', -32, -9.8, 0.5, 'm/s²'],
          ].map(([key, min, max, step, unit]) => {
            const k = key as keyof MovementConfig;
            const val = config[k] as number;
            return (
              <label key={key as string} className="flex flex-col gap-1.5 text-xs">
                <span className="flex justify-between">
                  <span className="text-[#9a9a94]">{key as string}</span>
                  <span className="tabular-nums text-white">
                    {val.toFixed(1)} {unit as string}
                  </span>
                </span>
                <input
                  type="range"
                  min={min as number}
                  max={max as number}
                  step={step as number}
                  value={val}
                  onChange={(e) => onUpdateConfig({ [k]: parseFloat(e.target.value) })}
                  className="studio-slider"
                />
              </label>
            );
          })}
        </div>
      </section>

      {/* File explorer + Code preview (exact Norton Commander split pane!) */}
      <section className="grid grid-cols-1 overflow-hidden border border-[#f2f2ef] bg-black lg:grid-cols-12">
        <aside className="border-b border-[#f2f2ef] p-3 lg:col-span-4 lg:border-r lg:border-b-0">
          <div className="mb-2 border-b border-dashed border-[#5c5c57] px-1 pb-1 text-xs font-bold text-white">
            &gt;ADRESÁŘ&lt; {config.packageName}\
          </div>
          <div className="flex flex-col gap-0.5">
            {files.map((file) => {
              const active = file.path === selectedFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`flex items-center gap-1.5 px-2 py-1 text-left text-[11px] ${
                    active ? 'nc-selected' : 'text-[#f2f2ef] hover:bg-[#f59e0b]/25'
                  }`}
                >
                  <span className="truncate">{active ? `[${file.path}]` : ` ${file.path}`}</span>
                </button>
              );
            })}
          </div>
        </aside>

        <div className="flex flex-col lg:col-span-8">
          <div className="flex items-center justify-between gap-4 border-b border-[#f2f2ef] bg-black px-3.5 py-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-bold text-white">{selectedFile.path}</div>
              <div className="truncate text-[11px] text-[#9a9a94]">{selectedFile.description}</div>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="keycap px-2.5 py-1 text-[11px] whitespace-nowrap shrink-0"
            >
              {copied ? 'OK' : 'KOPÍROVAT'}
            </button>
          </div>
          <pre className="hud-scroll max-h-[380px] overflow-auto bg-black p-3.5 text-[11px] leading-relaxed text-[#f2f2ef]">
            <code>{selectedFile.content}</code>
          </pre>
        </div>
      </section>

      {/* Root Motion vs In-Place Decision Table */}
      <section className="nc-box border-[#f2f2ef] p-4">
        <h3 className="text-sm font-bold tracking-wider text-white">ROOT MOTION VS. IN-PLACE</h3>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#f2f2ef] text-[11px] font-bold text-[#9a9a94]">
                <th className="py-2 pr-4">SITUACE</th>
                <th className="py-2 pr-4">DOPORUČENÍ</th>
                <th className="py-2">POZNÁMKA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-dashed divide-[#5c5c57] text-[11px]">
              {ROOT_MOTION_DECISIONS.map((row) => (
                <tr key={row.situation}>
                  <td className="py-2 pr-4 font-bold text-white">{row.situation}</td>
                  <td className="py-2 pr-4 text-[#f59e0b]">{row.recommendation}</td>
                  <td className="py-2 text-[#9a9a94]">{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
