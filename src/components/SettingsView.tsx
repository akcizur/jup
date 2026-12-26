import React from 'react';
import { DEFAULT_TRANSITION_CONFIG, type MotionBlurQuality } from '../core/cameraTransition';
import {
  getGamepadProfileLabel,
  getInputGlyphs,
  type GamepadProfile,
  type InputDevice,
} from '../core/inputSystem';
import {
  DEFAULT_CAMERA_SETTINGS,
  DEFAULT_CONFIG,
  type MovementConfig,
  type StudioCameraSettings,
} from '../core/types';

interface SettingsViewProps {
  config: MovementConfig;
  onUpdateConfig: (patch: Partial<MovementConfig>) => void;
  cameraSettings: StudioCameraSettings;
  onUpdateCameraSettings: (patch: Partial<StudioCameraSettings>) => void;
  blurTier: MotionBlurQuality;
  inputDevice: InputDevice;
  gamepadProfile: GamepadProfile;
  gamepadConnected: boolean;
  gamepadName: string | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  config,
  onUpdateConfig,
  cameraSettings,
  onUpdateCameraSettings,
  blurTier,
  inputDevice,
  gamepadProfile,
  gamepadConnected,
  gamepadName,
}) => {
  const handleResetAll = () => {
    onUpdateConfig({
      applyRootMotion: DEFAULT_CONFIG.applyRootMotion,
      walkSpeed: DEFAULT_CONFIG.walkSpeed,
      runSpeed: DEFAULT_CONFIG.runSpeed,
      crouchSpeed: DEFAULT_CONFIG.crouchSpeed,
      jumpHeight: DEFAULT_CONFIG.jumpHeight,
      rotationSpeed: DEFAULT_CONFIG.rotationSpeed,
      gravity: DEFAULT_CONFIG.gravity,
    });
    onUpdateCameraSettings({
      ...DEFAULT_CAMERA_SETTINGS,
      transition: { ...DEFAULT_TRANSITION_CONFIG },
    });
  };

  return (
    <div className="flex flex-col gap-4 font-mono text-[#f2f2ef]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#f2f2ef] pb-3">
        <div>
          <h2 className="text-base font-bold tracking-wider text-white">
            [nastavení.cfg] SIMULACE A KAMERA
          </h2>
          <p className="mt-0.5 text-xs text-[#9a9a94]">
            Parametry se mění zde v hlavním menu. Během hry je prostředí pevně uzamčené.
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetAll}
          className="keycap px-3 py-1.5 text-[11px] whitespace-nowrap"
        >
          RST výchozí
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Movement & Physics */}
        <section className="nc-box border-[#f2f2ef] p-4">
          <div className="mb-3 border-b border-dashed border-[#5c5c57] pb-1.5 text-xs font-bold tracking-wider text-white uppercase">
            +-- pohyb.sys --+
          </div>

          <div className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] text-[#9a9a94]">Režim pohybu</span>
              <div className="flex border border-[#5c5c57]">
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ applyRootMotion: true })}
                  className={`flex-1 py-1.5 text-xs font-bold ${
                    config.applyRootMotion ? 'nc-selected' : 'crt-btn border-0'
                  }`}
                >
                  {config.applyRootMotion ? '[Root Motion]' : 'Root Motion'}
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateConfig({ applyRootMotion: false })}
                  className={`flex-1 py-1.5 text-xs font-bold border-l border-[#5c5c57] ${
                    !config.applyRootMotion ? 'nc-selected' : 'crt-btn border-y-0 border-r-0'
                  }`}
                >
                  {!config.applyRootMotion ? '[In-Place]' : 'In-Place'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="flex justify-between text-xs">
                  <span className="text-[#9a9a94]">walkSpeed</span>
                  <span className="tabular-nums text-white">{config.walkSpeed.toFixed(1)} m/s</span>
                </span>
                <input
                  type="range"
                  min={0.8}
                  max={4.0}
                  step={0.1}
                  value={config.walkSpeed}
                  onChange={(e) => onUpdateConfig({ walkSpeed: parseFloat(e.target.value) })}
                  className="studio-slider"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="flex justify-between text-xs">
                  <span className="text-[#9a9a94]">runSpeed</span>
                  <span className="tabular-nums text-white">{config.runSpeed.toFixed(1)} m/s</span>
                </span>
                <input
                  type="range"
                  min={3.0}
                  max={8.5}
                  step={0.1}
                  value={config.runSpeed}
                  onChange={(e) => onUpdateConfig({ runSpeed: parseFloat(e.target.value) })}
                  className="studio-slider"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="flex justify-between text-xs">
                  <span className="text-[#9a9a94]">crouchSpeed</span>
                  <span className="tabular-nums text-white">{config.crouchSpeed.toFixed(1)} m/s</span>
                </span>
                <input
                  type="range"
                  min={0.6}
                  max={2.5}
                  step={0.1}
                  value={config.crouchSpeed}
                  onChange={(e) => onUpdateConfig({ crouchSpeed: parseFloat(e.target.value) })}
                  className="studio-slider"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="flex justify-between text-xs">
                  <span className="text-[#9a9a94]">jumpHeight</span>
                  <span className="tabular-nums text-white">{config.jumpHeight.toFixed(2)} m</span>
                </span>
                <input
                  type="range"
                  min={0.5}
                  max={2.6}
                  step={0.05}
                  value={config.jumpHeight}
                  onChange={(e) => onUpdateConfig({ jumpHeight: parseFloat(e.target.value) })}
                  className="studio-slider"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="flex justify-between text-xs">
                  <span className="text-[#9a9a94]">rotationSpeed</span>
                  <span className="tabular-nums text-white">{config.rotationSpeed.toFixed(1)}</span>
                </span>
                <input
                  type="range"
                  min={4}
                  max={24}
                  step={0.5}
                  value={config.rotationSpeed}
                  onChange={(e) => onUpdateConfig({ rotationSpeed: parseFloat(e.target.value) })}
                  className="studio-slider"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="flex justify-between text-xs">
                  <span className="text-[#9a9a94]">gravity</span>
                  <span className="tabular-nums text-white">{config.gravity.toFixed(1)} m/s²</span>
                </span>
                <input
                  type="range"
                  min={-35}
                  max={-8}
                  step={0.5}
                  value={config.gravity}
                  onChange={(e) => onUpdateConfig({ gravity: parseFloat(e.target.value) })}
                  className="studio-slider"
                />
              </label>
            </div>
          </div>
        </section>

        {/* Isometric Camera & Slerp */}
        <section className="nc-box border-[#f2f2ef] p-4">
          <div className="mb-3 border-b border-dashed border-[#5c5c57] pb-1.5 text-xs font-bold tracking-wider text-white uppercase">
            +-- kamera.sys --+
          </div>

          <div className="flex flex-col gap-3.5">
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] text-[#9a9a94]">Sklon projekce</span>
              <div className="flex border border-[#5c5c57]">
                {(['true', 'fake'] as const).map((mode, idx) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => onUpdateCameraSettings({ isoProjection: mode })}
                    className={`flex-1 py-1.5 text-xs font-bold ${idx > 0 ? 'border-l border-[#5c5c57]' : ''} ${
                      cameraSettings.isoProjection === mode
                        ? 'nc-selected'
                        : 'crt-btn border-y-0 border-r-0'
                    }`}
                  >
                    {cameraSettings.isoProjection === mode
                      ? `[${mode === 'true' ? '35.3° True Iso' : '30° Fake Iso'}]`
                      : mode === 'true'
                        ? '35.3° True Iso'
                        : '30° Fake Iso'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] text-[#9a9a94]">Rychlost simulace animací</span>
              <div className="flex border border-[#5c5c57]">
                {[0.25, 0.5, 1.0].map((s, idx) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onUpdateCameraSettings({ timeScale: s })}
                    className={`flex-1 py-1.5 text-xs font-bold ${idx > 0 ? 'border-l border-[#5c5c57]' : ''} ${
                      cameraSettings.timeScale === s
                        ? 'nc-selected'
                        : 'crt-btn border-y-0 border-r-0'
                    }`}
                  >
                    {s}×
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1">
                <span className="flex justify-between text-xs">
                  <span className="text-[#9a9a94]">Slerp délka</span>
                  <span className="tabular-nums text-white">
                    {cameraSettings.transition.duration.toFixed(2)} s
                  </span>
                </span>
                <input
                  type="range"
                  min={0.05}
                  max={1.0}
                  step={0.05}
                  value={cameraSettings.transition.duration}
                  onChange={(e) =>
                    onUpdateCameraSettings({
                      transition: {
                        ...cameraSettings.transition,
                        duration: parseFloat(e.target.value),
                      },
                    })
                  }
                  className="studio-slider"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="flex justify-between text-xs">
                  <span className="text-[#9a9a94]">blurMax</span>
                  <span className="tabular-nums text-white">
                    {cameraSettings.transition.blurMax.toFixed(2)}
                  </span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={cameraSettings.transition.blurMax}
                  onChange={(e) =>
                    onUpdateCameraSettings({
                      transition: {
                        ...cameraSettings.transition,
                        blurMax: parseFloat(e.target.value),
                      },
                    })
                  }
                  className="studio-slider"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-dashed border-[#5c5c57] pt-3 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex cursor-pointer items-center gap-2 text-[#f2f2ef]">
                  <input
                    type="checkbox"
                    checked={cameraSettings.transition.blurEnabled}
                    onChange={(e) =>
                      onUpdateCameraSettings({
                        transition: {
                          ...cameraSettings.transition,
                          blurEnabled: e.target.checked,
                        },
                      })
                    }
                    className="crt-check h-4 w-4"
                  />
                  <span>Motion Blur</span>
                </label>

                <label className="inline-flex cursor-pointer items-center gap-2 text-[#f2f2ef]">
                  <input
                    type="checkbox"
                    checked={cameraSettings.showGizmos}
                    onChange={(e) => onUpdateCameraSettings({ showGizmos: e.target.checked })}
                    className="crt-check h-4 w-4"
                  />
                  <span>Zobrazit gizmo</span>
                </label>
              </div>

              <div className="flex items-center gap-2 tabular-nums">
                <span className="text-[#9a9a94]">BLUR:</span>
                <span
                  className={`border px-1.5 py-0.5 text-[11px] font-bold ${
                    blurTier === 'Full'
                      ? 'border-[#7ee787] text-[#7ee787]'
                      : blurTier === 'HalfRes'
                        ? 'border-[#f59e0b] text-[#f59e0b]'
                        : 'border-[#5c5c57] text-[#9a9a94]'
                  }`}
                >
                  [{blurTier}]
                </span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Auto-Detected Input Devices */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {(
          [
            {
              id: 'kbm' as const,
              tag: 'KBM',
              title: 'Klávesnice a myš',
              detail: getInputGlyphs('kbm', gamepadProfile).hintGameplay,
              status: inputDevice === 'kbm' ? 'AKTIVNÍ' : 'READY',
            },
            {
              id: 'gamepad' as const,
              tag: 'PAD',
              title: gamepadConnected ? `Gamepad (${getGamepadProfileLabel(gamepadProfile)})` : 'Gamepad',
              detail: getInputGlyphs('gamepad', gamepadProfile).hintGameplay,
              status: inputDevice === 'gamepad' ? 'AKTIVNÍ' : gamepadConnected ? 'PŘIPOJEN' : 'OFFLINE',
            },
            {
              id: 'touch' as const,
              tag: 'TCH',
              title: 'Dotyk (mobil / tablet)',
              detail: getInputGlyphs('touch', gamepadProfile).hintGameplay,
              status: inputDevice === 'touch' ? 'AKTIVNÍ' : 'READY',
            },
          ] as const
        ).map((item) => {
          const active = inputDevice === item.id;
          return (
            <div
              key={item.id}
              className={`border px-3.5 py-3 text-xs ${
                active
                  ? 'border-[#f59e0b] bg-black text-white'
                  : 'border-[#5c5c57] bg-black/80 text-[#9a9a94]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-white">
                  <span className="mr-1.5 text-[#f59e0b]">[{item.tag}]</span>
                  {item.title}
                </span>
                <span
                  className={`px-1.5 py-0.5 text-[10px] font-bold ${
                    active
                      ? 'nc-selected'
                      : item.id === 'gamepad' && gamepadConnected
                        ? 'border border-[#7ee787] text-[#7ee787]'
                        : 'border border-[#5c5c57] text-[#9a9a94]'
                  }`}
                >
                  {item.status}
                </span>
              </div>
              <p className="mt-1.5 leading-relaxed text-[11px]">{item.detail}</p>
              {item.id === 'gamepad' && gamepadName && (
                <p className="mt-1 truncate text-[10px] text-[#f59e0b]">{gamepadName}</p>
              )}
            </div>
          );
        })}
      </div>

      <div className="nc-box px-4 py-2 text-[11px] text-[#9a9a94]">
        Systém se automaticky přepne podle posledního aktivního zařízení (klávesa/myš, gamepad nebo dotyk).
      </div>
    </div>
  );
};
