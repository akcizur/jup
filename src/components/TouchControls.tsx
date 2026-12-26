import React, { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Hand, Shield, Swords } from 'lucide-react';
import {
  applyRadialDeadzone,
  triggerTouchHaptic,
  type TouchInputState,
} from '../core/inputSystem';

interface TouchControlsProps {
  touchInputRef: React.MutableRefObject<TouchInputState>;
  visible: boolean;
  buildMode: boolean;
  isCrouching: boolean;
  hasNearInteractable: boolean;
}

const STICK_MAX_RADIUS = 44;

export const TouchControls: React.FC<TouchControlsProps> = ({
  touchInputRef,
  visible,
  buildMode,
  isCrouching,
  hasNearInteractable,
}) => {
  const stickBaseRef = useRef<HTMLDivElement | null>(null);
  const stickThumbRef = useRef<HTMLDivElement | null>(null);
  const stickPointerIdRef = useRef<number | null>(null);
  const stickCenterRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [stickActive, setStickActive] = useState(false);
  const [sprinting, setSprinting] = useState(false);
  const [blocking, setBlocking] = useState(false);

  const resetStick = () => {
    stickPointerIdRef.current = null;
    touchInputRef.current.moveX = 0;
    touchInputRef.current.moveY = 0;
    touchInputRef.current.sprint = false;
    setStickActive(false);
    setSprinting(false);
    if (stickThumbRef.current) {
      stickThumbRef.current.style.transform = 'translate3d(0px, 0px, 0px)';
    }
  };

  useEffect(() => {
    if (!visible) {
      resetStick();
      touchInputRef.current.blockHeld = false;
      setBlocking(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, buildMode]);

  if (!visible) return null;

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const dx = clientX - stickCenterRef.current.x;
    const dy = clientY - stickCenterRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(STICK_MAX_RADIUS, dist);
    const nx = dist > 0.001 ? dx / dist : 0;
    const ny = dist > 0.001 ? dy / dist : 0;

    if (stickThumbRef.current) {
      stickThumbRef.current.style.transform = `translate3d(${(nx * clampedDist).toFixed(1)}px, ${(ny * clampedDist).toFixed(1)}px, 0px)`;
    }

    const res = applyRadialDeadzone(
      (nx * clampedDist) / STICK_MAX_RADIUS,
      (-ny * clampedDist) / STICK_MAX_RADIUS,
      0.14
    );
    touchInputRef.current.moveX = res.x;
    touchInputRef.current.moveY = res.y;
    const shouldSprint = res.magnitude >= 0.84;
    touchInputRef.current.sprint = shouldSprint;
    setSprinting((prev) => (prev === shouldSprint ? prev : shouldSprint));
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== null) return;
    e.stopPropagation();
    const rect = stickBaseRef.current?.getBoundingClientRect();
    if (!rect) return;
    stickPointerIdRef.current = e.pointerId;
    stickCenterRef.current = {
      x: rect.left + rect.width * 0.5,
      y: rect.top + rect.height * 0.5,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setStickActive(true);
    triggerTouchHaptic(8);
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    resetStick();
  };

  const fireEdge = (
    key: 'jumpPressed' | 'interactPressed' | 'attackPressed' | 'crouchToggle',
    e: React.PointerEvent<HTMLButtonElement>
  ) => {
    e.stopPropagation();
    e.preventDefault();
    touchInputRef.current[key] = true;
    triggerTouchHaptic(12);
  };

  const handleBlockDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    touchInputRef.current.blockHeld = true;
    setBlocking(true);
    triggerTouchHaptic(8);
  };

  const handleBlockUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    touchInputRef.current.blockHeld = false;
    setBlocking(false);
  };

  return (
    <div
      className="pointer-events-none fixed inset-0 z-25 select-none"
      data-testid="touch-controls"
      aria-label="Dotykové ovládání"
    >
      {/* Left Floating Analog Virtual Joystick */}
      <div
        className="pointer-events-auto absolute bottom-12 left-5 flex flex-col items-center gap-1.5 touch-none sm:bottom-14 sm:left-7"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div
          ref={stickBaseRef}
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          className={`hud-surface relative flex h-32 w-32 items-center justify-center rounded-full border-2 shadow-xl transition-colors ${
            sprinting
              ? 'border-[#f59e0b]'
              : stickActive
                ? 'border-white/55'
                : 'border-white/25'
          }`}
        >
          {/* Crosshair guide ticks */}
          <span className="pointer-events-none absolute top-2.5 h-2 w-0.5 rounded-full bg-white/25" />
          <span className="pointer-events-none absolute bottom-2.5 h-2 w-0.5 rounded-full bg-white/25" />
          <span className="pointer-events-none absolute left-2.5 h-0.5 w-2 rounded-full bg-white/25" />
          <span className="pointer-events-none absolute right-2.5 h-0.5 w-2 rounded-full bg-white/25" />

          {/* Analog Thumb */}
          <div
            ref={stickThumbRef}
            className={`pointer-events-none flex h-14 w-14 items-center justify-center rounded-full border-2 shadow-lg transition-colors ${
              sprinting
                ? 'border-white bg-[#f59e0b] text-black'
                : stickActive
                  ? 'border-[#fbbf24] bg-white/30 text-white'
                  : 'border-white/40 bg-white/15 text-white/80'
            }`}
          >
            <span className="font-mono text-[10px] font-bold tracking-wider uppercase">
              {sprinting ? 'Běh' : buildMode ? 'Posun' : 'Pohyb'}
            </span>
          </div>
        </div>
      </div>

      {/* Right Ergonomic Action Buttons (hidden in Build Mode so user taps canvas freely) */}
      {!buildMode && (
        <div
          className="pointer-events-auto absolute right-5 bottom-12 grid grid-cols-3 grid-rows-2 items-center gap-2.5 touch-none sm:right-7 sm:bottom-14"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          {/* Row 1: Crouch | Block | Interact */}
          <button
            type="button"
            onPointerDown={(e) => fireEdge('crouchToggle', e)}
            aria-label="Podřep"
            className={`hud-surface flex h-13 w-13 flex-col items-center justify-center rounded-full border text-white shadow-lg active:scale-95 ${
              isCrouching ? 'border-[#f59e0b] bg-[#f59e0b]/85 text-black' : 'border-white/25'
            }`}
          >
            <ArrowDown className="h-4 w-4" />
            <span className="font-mono text-[9px] font-semibold">Podřep</span>
          </button>

          <button
            type="button"
            onPointerDown={handleBlockDown}
            onPointerUp={handleBlockUp}
            onPointerCancel={handleBlockUp}
            aria-label="Kryt"
            className={`hud-surface flex h-13 w-13 flex-col items-center justify-center rounded-full border text-white shadow-lg active:scale-95 ${
              blocking ? 'border-[#38bdf8] bg-[#38bdf8]/80 text-black' : 'border-white/25'
            }`}
          >
            <Shield className="h-4 w-4" />
            <span className="font-mono text-[9px] font-semibold">Kryt</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => fireEdge('interactPressed', e)}
            aria-label="Interakce"
            className={`hud-surface flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 shadow-lg active:scale-95 ${
              hasNearInteractable
                ? 'border-white bg-[#f59e0b] text-black'
                : 'border-white/30 text-white'
            }`}
          >
            <Hand className="h-4 w-4" />
            <span className="font-mono text-[9px] font-bold">Použít</span>
          </button>

          {/* Row 2: spacer | Attack | Jump */}
          <div className="pointer-events-none" />

          <button
            type="button"
            onPointerDown={(e) => fireEdge('attackPressed', e)}
            aria-label="Úder"
            className="hud-surface flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 border-white/35 text-white shadow-lg active:scale-95 active:border-[#f59e0b] active:bg-[#f59e0b]/80 active:text-black"
          >
            <Swords className="h-4 w-4" />
            <span className="font-mono text-[9px] font-bold">Úder</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => fireEdge('jumpPressed', e)}
            aria-label="Skok"
            className="flex h-16 w-16 flex-col items-center justify-center rounded-full border-2 border-[#fbbf24] bg-[#f59e0b]/90 text-black shadow-xl active:scale-95 active:bg-[#fbbf24]"
          >
            <ArrowUp className="h-5 w-5 stroke-[2.5]" />
            <span className="font-mono text-[10px] font-extrabold">Skok</span>
          </button>
        </div>
      )}
    </div>
  );
};
