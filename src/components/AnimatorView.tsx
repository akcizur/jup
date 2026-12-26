import React, { useMemo, useRef, useState } from 'react';
import { computeBlendWeights } from '../core/locomotion';
import type { AnimatorStateId, HudSnapshot, MovementConfig } from '../core/types';
import { SegmentedBar } from './SegmentedBar';

interface AnimatorViewProps {
  hud: HudSnapshot;
  config: MovementConfig;
  onTriggerClip: (clipId: string) => void;
  onOpenSceneWithClip: (clipId: string) => void;
}

const BLEND_NODES: Array<{ key: keyof ReturnType<typeof computeBlendWeights>; label: string; x: number; y: number }> = [
  { key: 'idle', label: 'Idle', x: 0, y: 0 },
  { key: 'walkFwd', label: 'Walk F', x: 0, y: 0.4 },
  { key: 'walkBack', label: 'Walk B', x: 0, y: -0.4 },
  { key: 'walkLeft', label: 'Walk L', x: -0.4, y: 0 },
  { key: 'walkRight', label: 'Walk R', x: 0.4, y: 0 },
  { key: 'runFwd', label: 'Run F', x: 0, y: 1.0 },
  { key: 'runBack', label: 'Run B', x: 0, y: -1.0 },
  { key: 'runLeft', label: 'Run L', x: -1.0, y: 0 },
  { key: 'runRight', label: 'Run R', x: 1.0, y: 0 },
];

const GRAPH_STATES: Array<{ id: AnimatorStateId; title: string; subtitle: string; x: number; y: number }> = [
  { id: 'Jump', title: 'Jump', subtitle: 'trigger Jump', x: 105, y: 60 },
  { id: 'Fall', title: 'Fall', subtitle: 'IsGrounded = false', x: 105, y: 160 },
  { id: 'Land', title: 'Land', subtitle: 'IsGrounded = true', x: 105, y: 260 },
  { id: 'Locomotion', title: 'Locomotion', subtitle: '2D Blend Tree', x: 350, y: 160 },
  { id: 'CrouchBlend', title: 'Crouch Blend', subtitle: 'IsCrouching = true', x: 595, y: 60 },
  { id: 'Interact', title: 'Interact', subtitle: 'trigger Interact', x: 595, y: 160 },
  { id: 'Attack', title: 'Attack', subtitle: 'trigger Attack', x: 595, y: 260 },
];

export const AnimatorView: React.FC<AnimatorViewProps> = ({
  hud,
  config,
  onTriggerClip,
  onOpenSceneWithClip,
}) => {
  const [padPos, setPadPos] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const padRef = useRef<SVGSVGElement | null>(null);

  const weights = useMemo(() => computeBlendWeights(padPos.x, padPos.y), [padPos]);
  const speed = Math.min(1, Math.hypot(padPos.x, padPos.y));

  const updateFromPointer = (clientX: number, clientY: number) => {
    const svg = padRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2.4 - 1.2;
    const ny = -(((clientY - rect.top) / rect.height) * 2.4 - 1.2);
    const clampedX = Math.max(-1, Math.min(1, nx));
    const clampedY = Math.max(-1, Math.min(1, ny));
    setPadPos({ x: clampedX, y: clampedY });
  };

  return (
    <div className="space-y-5 font-mono text-[#f2f2ef]">
      <div className="flex flex-col justify-between gap-3 border-b border-[#f2f2ef] pb-3 md:flex-row md:items-end">
        <div>
          <h2 className="text-base font-bold tracking-wider text-white">
            [animator.sys] CONTROLLER &amp; 2D BLEND TREE
          </h2>
          <p className="mt-0.5 max-w-[66ch] text-xs text-[#9a9a94]">
            Náhled <span className="text-[#f59e0b]">HumanoidLocomotion.controller</span>.
            Táhněte bodem pro váhy míchání nebo kliknutím na stav přejděte do hry.
          </p>
        </div>
        <div className="text-[11px] text-[#9a9a94] whitespace-nowrap">
          <span>Transition: {config.transitionDuration.toFixed(2)}s</span>
          <span aria-hidden="true" className="mx-2 text-[#5c5c57]">|</span>
          <span>HasExitTime: false</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left: Interactive 2D Freeform Directional Blend Tree */}
        <section className="nc-box border-[#f2f2ef] p-4 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between gap-4 border-b border-dashed border-[#5c5c57] pb-2">
            <div>
              <h3 className="text-sm font-bold tracking-wider text-white">2D BLEND TREE</h3>
              <p className="text-[11px] text-[#9a9a94]">X: Direction | Y: vpřed / vzad</p>
            </div>
            <button
              type="button"
              onClick={() => setPadPos({ x: 0, y: 0 })}
              className="keycap px-2.5 py-1 text-[11px] whitespace-nowrap"
            >
              0,0 RST
            </button>
          </div>

          <div className="relative mx-auto aspect-square w-full max-w-[330px] select-none touch-none">
            <svg
              ref={padRef}
              viewBox="-1.25 -1.25 2.5 2.5"
              className="h-full w-full cursor-crosshair border border-[#f2f2ef] bg-black"
              role="application"
              aria-label="2D Blend Tree ovladač"
              onPointerDown={(e) => {
                setDragging(true);
                try {
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                } catch {
                  // ignore if pointer is no longer capturable
                }
                updateFromPointer(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (dragging) updateFromPointer(e.clientX, e.clientY);
              }}
              onPointerUp={() => setDragging(false)}
              onPointerLeave={() => setDragging(false)}
            >
              <circle cx="0" cy="0" r="0.4" fill="none" stroke="#5c5c57" strokeWidth="0.012" strokeDasharray="0.04 0.04" />
              <circle cx="0" cy="0" r="1.0" fill="none" stroke="#f2f2ef" strokeWidth="0.012" />
              <line x1="-1.15" y1="0" x2="1.15" y2="0" stroke="#5c5c57" strokeWidth="0.01" />
              <line x1="0" y1="-1.15" x2="0" y2="1.15" stroke="#5c5c57" strokeWidth="0.01" />

              {BLEND_NODES.map((node) => {
                const w = weights[node.key];
                const svgX = node.x;
                const svgY = -node.y;
                const sz = 0.075 + w * 0.09;
                return (
                  <g key={node.key}>
                    {w > 0.02 && (
                      <line
                        x1={padPos.x}
                        y1={-padPos.y}
                        x2={svgX}
                        y2={svgY}
                        stroke="#f59e0b"
                        strokeOpacity={0.35 + w * 0.65}
                        strokeWidth={0.014}
                      />
                    )}
                    <rect
                      x={svgX - sz * 0.5}
                      y={svgY - sz * 0.5}
                      width={sz}
                      height={sz}
                      fill={w > 0.05 ? '#f59e0b' : '#000000'}
                      fillOpacity={0.35 + w * 0.65}
                      stroke={w > 0.05 ? '#ffb636' : '#f2f2ef'}
                      strokeWidth="0.013"
                    />
                    <text
                      x={svgX}
                      y={svgY + (node.y < -0.5 ? 0.17 : -0.11)}
                      textAnchor="middle"
                      fontSize="0.09"
                      fill={w > 0.05 ? '#ffffff' : '#9a9a94'}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {node.label}
                    </text>
                  </g>
                );
              })}

              <rect
                x={padPos.x - 0.055}
                y={-padPos.y - 0.055}
                width={0.11}
                height={0.11}
                fill="#ffffff"
                stroke="#000000"
                strokeWidth="0.02"
              />
            </svg>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
            {[
              ['Idle', 0, 0],
              ['Walk Fwd', 0, 0.4],
              ['Run Fwd', 0, 1.0],
              ['Walk L', -0.4, 0],
              ['Run R', 1.0, 0],
              ['Diag F/R', 0.7, 0.7],
              ['Walk Back', 0, -0.4],
            ].map(([label, x, y]) => (
              <button
                key={label as string}
                type="button"
                onClick={() => setPadPos({ x: x as number, y: y as number })}
                className="crt-btn px-2 py-1 text-[11px] whitespace-nowrap"
              >
                {label}
              </button>
            ))}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-x-4 gap-y-2 border-t border-dashed border-[#5c5c57] pt-3 text-[11px] tabular-nums sm:grid-cols-2">
            {BLEND_NODES.map((node) => {
              const pct = Math.round(weights[node.key] * 100);
              return (
                <div key={node.key} className="flex items-center justify-between gap-2">
                  <span className="text-[#9a9a94]">{node.label}</span>
                  <div className="flex items-center gap-1.5">
                    <SegmentedBar value={weights[node.key]} max={1} segments={8} tone="amber" heightClass="h-[10px]" />
                    <span className="w-8 text-right text-white">{pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: State Machine Graph + Live Parameters */}
        <section className="flex flex-col gap-5 lg:col-span-6">
          <div className="nc-box border-[#f2f2ef] p-4">
            <h3 className="text-sm font-bold tracking-wider text-white">STAVY A PŘECHODY</h3>
            <p className="mb-3 text-[11px] text-[#9a9a94]">
              Kliknutím na stav přejdete do 3D scény s vybranou akcí.
            </p>

            <svg viewBox="0 0 700 320" className="w-full border border-[#f2f2ef] bg-black">
              <defs>
                <marker id="sm-arrow-nc" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="#f2f2ef" />
                </marker>
              </defs>

              <g stroke="#f2f2ef" strokeWidth="1.3" fill="none" markerEnd="url(#sm-arrow-nc)">
                <path d="M 272 145 L 185 68" />
                <path d="M 105 89 L 105 129" />
                <path d="M 105 189 L 105 229" />
                <path d="M 183 252 L 270 175" />
                <path d="M 428 145 L 515 68" />
                <path d="M 428 160 L 515 160" />
                <path d="M 428 175 L 515 252" />
              </g>

              {GRAPH_STATES.map((st) => {
                const isActive = hud.activeState === st.id;
                const w = 156;
                const h = 58;
                const clipMap: Record<string, string> = {
                  Locomotion: 'walk_fwd',
                  CrouchBlend: 'crouch_walk',
                  Jump: 'jump_start',
                  Fall: 'fall_loop',
                  Land: 'jump_land',
                  Interact: 'open_door',
                  Attack: 'punch_r',
                };
                return (
                  <g
                    key={st.id}
                    transform={`translate(${st.x - w / 2}, ${st.y - h / 2})`}
                    className="cursor-pointer"
                    onClick={() => onOpenSceneWithClip(clipMap[st.id] ?? 'idle')}
                  >
                    <rect
                      width={w}
                      height={h}
                      rx={0}
                      fill={isActive ? '#f59e0b' : '#000000'}
                      stroke={isActive ? '#f59e0b' : '#f2f2ef'}
                      strokeWidth={isActive ? 2 : 1.2}
                    />
                    <text
                      x={10}
                      y={24}
                      fontSize="13"
                      fontWeight="700"
                      fill={isActive ? '#000000' : '#ffffff'}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {isActive ? `[${st.title}]` : st.title}
                    </text>
                    <text
                      x={10}
                      y={43}
                      fontSize="10"
                      fill={isActive ? '#000000' : '#9a9a94'}
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {st.subtitle}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          <div className="nc-box border-[#f2f2ef] p-4">
            <h3 className="text-sm font-bold tracking-wider text-white">PARAMETRY</h3>
            <div className="mt-2 divide-y divide-dashed divide-[#5c5c57] text-xs tabular-nums">
              {[
                ['float', 'Speed', speed.toFixed(2), '0-1 normalizovaná rychlost'],
                ['float', 'Direction', padPos.x.toFixed(2), '-1..1 boční složka'],
                ['bool', 'IsGrounded', String(hud.isGrounded), 'GroundDetector.SphereCast'],
                ['bool', 'IsCrouching', String(hud.isCrouching), 'toggle klávesou C'],
              ].map(([type, name, val, desc]) => (
                <div key={name} className="grid grid-cols-12 items-center gap-2 py-2">
                  <span className="col-span-2 text-[#9a9a94]">{type}</span>
                  <span className="col-span-4 font-bold text-white">{name}</span>
                  <span className="col-span-2 font-bold text-[#f59e0b]">{val}</span>
                  <span className="col-span-4 text-[11px] text-[#9a9a94]">{desc}</span>
                </div>
              ))}
            </div>

            <div className="mt-3 flex flex-wrap gap-2 border-t border-dashed border-[#5c5c57] pt-3">
              {[
                ['TRIG Jump', 'jump_start'],
                ['TRIG Interact', 'open_door'],
                ['TRIG Attack', 'punch_l'],
              ].map(([label, clipId]) => (
                <button
                  key={clipId}
                  type="button"
                  onClick={() => onTriggerClip(clipId)}
                  className="keycap-red px-3 py-1.5 text-[11px] whitespace-nowrap"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
