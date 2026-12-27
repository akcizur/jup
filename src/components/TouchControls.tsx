import React, { useEffect, useRef, useState } from 'react';
import {
  applyRadialDeadzone,
  createEmptyTouchInput,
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
    const resetAllTouchInputs = () => {
      resetStick();
      Object.assign(touchInputRef.current, createEmptyTouchInput());
      setBlocking(false);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) resetAllTouchInputs();
    };

    window.addEventListener('blur', resetAllTouchInputs);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (!visible) resetAllTouchInputs();

    return () => {
      window.removeEventListener('blur', resetAllTouchInputs);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, buildMode, touchInputRef]);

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
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore if pointer is no longer capturable
    }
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
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // ignore if pointer is no longer capturable
    }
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
      {/* Left Floating Retro Mechanical Pad */}
      <div
        className="pointer-events-auto absolute bottom-12 left-4 flex flex-col items-center gap-1 touch-none sm:bottom-14 sm:left-6"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div
          ref={stickBaseRef}
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          onLostPointerCapture={handleStickUp}
          className={`relative flex h-32 w-32 items-center justify-center border-2 bg-black/88 transition-colors ${
            sprinting
              ? 'border-[#e24a38]'
              : stickActive
                ? 'border-[#f59e0b]'
                : 'border-[#f2f2ef]'
          }`}
        >
          <span className="pointer-events-none absolute top-1 font-mono text-[10px] text-[#9a9a94]">↑</span>
          <span className="pointer-events-none absolute bottom-1 font-mono text-[10px] text-[#9a9a94]">↓</span>
          <span className="pointer-events-none absolute left-1.5 font-mono text-[10px] text-[#9a9a94]">←</span>
          <span className="pointer-events-none absolute right-1.5 font-mono text-[10px] text-[#9a9a94]">→</span>

          {/* Tactile Sculpted Keycap Thumb */}
          <div
            ref={stickThumbRef}
            className={`pointer-events-none flex h-14 w-14 flex-col items-center justify-center font-mono text-[10px] tracking-wider uppercase ${
              sprinting ? 'keycap-red' : stickActive ? 'keycap-amber' : 'keycap'
            }`}
          >
            <span className="leading-none">{sprinting ? 'RUN' : buildMode ? 'PAN' : '5'}</span>
            <span className="mt-0.5 text-[8px] opacity-80">{sprinting ? 'Běh' : buildMode ? 'Posun' : 'Pohyb'}</span>
          </div>
        </div>
      </div>

      {/* Right Retro Beige + Coral-Red Mechanical Numpad Cluster */}
      {!buildMode && (
        <div
          className="pointer-events-auto absolute right-4 bottom-12 grid grid-cols-3 gap-1 border-2 border-black bg-[#171715] p-1 touch-none sm:right-6 sm:bottom-14"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          <button
            type="button"
            onPointerDown={(e) => fireEdge('crouchToggle', e)}
            aria-label="Podřep"
            className={`flex h-14 w-14 flex-col items-start justify-between p-1.5 font-mono text-left ${
              isCrouching ? 'keycap-amber' : 'keycap'
            }`}
          >
            <span className="text-[11px] leading-none">C</span>
            <span className="text-[9px] leading-none tracking-tight">PODŘEP</span>
          </button>

          <button
            type="button"
            onPointerDown={handleBlockDown}
            onPointerUp={handleBlockUp}
            onPointerCancel={handleBlockUp}
            onLostPointerCapture={handleBlockUp}
            aria-label="Kryt"
            className={`flex h-14 w-14 flex-col items-start justify-between p-1.5 font-mono text-left ${
              blocking ? 'keycap-amber' : 'keycap'
            }`}
          >
            <span className="text-[11px] leading-none">K</span>
            <span className="text-[9px] leading-none tracking-tight">KRYT</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => fireEdge('interactPressed', e)}
            aria-label="Interakce"
            className={`flex h-14 w-14 flex-col items-start justify-between p-1.5 font-mono text-left ${
              hasNearInteractable ? 'keycap-red' : 'keycap'
            }`}
          >
            <span className="text-[11px] leading-none">E</span>
            <span className="text-[9px] leading-none tracking-tight">POUŽÍT</span>
          </button>

          <button
            type="button"
            onPointerDown={(e) => fireEdge('attackPressed', e)}
            aria-label="Úder"
            className="keycap col-span-1 flex h-16 w-14 flex-col items-start justify-between p-1.5 font-mono text-left"
          >
            <span className="text-[11px] leading-none">F</span>
            <span className="text-[9px] leading-none tracking-tight">ÚDER</span>
          </button>

          {/* Tall coral-red ENTER-style SKOK keycap */}
          <button
            type="button"
            onPointerDown={(e) => fireEdge('jumpPressed', e)}
            aria-label="Skok"
            className="keycap-red col-span-2 flex h-16 w-full flex-col items-center justify-center font-mono"
          >
            <span className="text-xs leading-none tracking-widest">SKOK</span>
            <span className="mt-1 text-[9px] leading-none opacity-85">SPACE / ENTER</span>
          </button>
        </div>
      )}
    </div>
  );
};
