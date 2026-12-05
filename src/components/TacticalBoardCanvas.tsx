import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  LocateFixed,
  Maximize2,
  Move,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type {
  BoardEra,
  BoardSize,
  BoardView,
  CellState,
  Coord,
  DeploymentEffect,
  Language,
  PendingDrop,
  Player,
  TerritoryPolygon,
} from '../types/game';
import { getTranslations } from '../i18n/translations';
import {
  clampCamera,
  computeBoardLayout,
  DEFAULT_TILT,
  getDefaultZoom,
  getMaxZoom,
  pixelToGrid,
  renderTacticalBoard,
  unprojectPoint,
  type BoardCamera,
  type TiltConfig,
} from '../canvas/drawBoard';
import { isValidPlacement } from '../engine/rules';

interface TacticalBoardCanvasProps {
  size: BoardSize;
  view: BoardView;
  era: BoardEra;
  lang?: Language;
  tilt?: TiltConfig;
  onChangeTilt?: (next: TiltConfig) => void;
  grid: CellState[][];
  territories: TerritoryPolygon[];
  activePlayer: Player;
  lastMove: Coord | null;
  effects: DeploymentEffect[];
  pendingDrops?: PendingDrop[];
  stormRing?: number;
  stormWarning?: boolean;
  canInteract: boolean;
  onDeploy: (coord: Coord) => void;
}

interface PointerTrack {
  id: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  isOrbit: boolean;
}

export const CAMERA_PRESETS: { id: 'iso' | 'low' | 'high'; label: string; tilt: TiltConfig; title: string }[] = [
  { id: 'low', label: 'Low', tilt: DEFAULT_TILT, title: 'Low Tabletop Angle (50° / 0°)' },
  { id: 'iso', label: 'Iso', tilt: { pitchDeg: 36, yawDeg: 18 }, title: 'Isometric Command View (36° / +18°)' },
  { id: 'high', label: 'High', tilt: { pitchDeg: 22, yawDeg: 8 }, title: 'High Tactical Overview (22° / +8°)' },
];

export const TacticalBoardCanvas: React.FC<TacticalBoardCanvasProps> = ({
  size,
  view,
  era,
  lang = 'en',
  tilt: controlledTilt,
  onChangeTilt,
  grid,
  territories,
  activePlayer,
  lastMove,
  effects,
  pendingDrops = [],
  stormRing = 0,
  stormWarning = false,
  canInteract,
  onDeploy,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dimensions, setDimensions] = useState<{ width: number; height: number }>({
    width: 560,
    height: 560,
  });
  const [hoverCoord, setHoverCoord] = useState<Coord | null>(null);
  const [camera, setCamera] = useState<BoardCamera>(() => ({
    zoom: getDefaultZoom(size),
    panX: 0,
    panY: 0,
  }));
  const [internalTilt, setInternalTilt] = useState<TiltConfig>(DEFAULT_TILT);
  const tilt = controlledTilt ?? internalTilt;
  const setTilt = useCallback(
    (nextOrUpdater: TiltConfig | ((prev: TiltConfig) => TiltConfig)) => {
      const resolved =
        typeof nextOrUpdater === 'function' ? nextOrUpdater(tilt) : nextOrUpdater;
      if (onChangeTilt) onChangeTilt(resolved);
      else setInternalTilt(resolved);
    },
    [onChangeTilt, tilt]
  );
  const animatedTiltRef = useRef<TiltConfig>(tilt);
  const [isDragging, setIsDragging] = useState(false);
  const [isOrbiting, setIsOrbiting] = useState(false);

  // Pointer & pinch tracking refs
  const pointersRef = useRef<Map<number, PointerTrack>>(new Map());
  const movedBeyondTapRef = useRef(false);
  const pinchStartDistRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(1);

  const t = getTranslations(lang);
  const stateRef = useRef({
    size,
    view,
    era,
    lang,
    tilt,
    grid,
    territories,
    activePlayer,
    lastMove,
    effects,
    pendingDrops,
    stormRing,
    stormWarning,
    canInteract,
    hoverCoord,
    dimensions,
    camera,
  });

  stateRef.current = {
    size,
    view,
    era,
    lang,
    tilt,
    grid,
    territories,
    activePlayer,
    lastMove,
    effects,
    pendingDrops,
    stormRing,
    stormWarning,
    canInteract,
    hoverCoord,
    dimensions,
    camera,
  };

  // Reset camera when board size changes
  useEffect(() => {
    setCamera({
      zoom: getDefaultZoom(size),
      panX: 0,
      panY: 0,
    });
    setHoverCoord(null);
  }, [size]);

  // Observe container dimensions and maintain square battlefield aspect without layout loops
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      const isMobile = rect.width < 768;
      // Reserve space below canvas on mobile for the Zoom bar only (Camera/Era/Audio moved into Settings drawer)
      const horizPad = rect.width < 640 ? 6 : 16;
      const vertReserve = isMobile ? 54 : 16;
      const availW = Math.max(220, Math.floor(rect.width) - horizPad);
      const availH = Math.max(220, Math.floor(rect.height) - vertReserve);
      const nextWidth = Math.min(availW, Math.floor(availH * 1.65));
      const nextHeight = availH;
      setDimensions((prev) =>
        prev.width === nextWidth && prev.height === nextHeight
          ? prev
          : { width: nextWidth, height: nextHeight }
      );
      setCamera((prev) => clampCamera(nextWidth, nextHeight, stateRef.current.size, prev));
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Crisp devicePixelRatio scaling whenever dimensions change
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.round(dimensions.width * dpr);
    canvas.height = Math.round(dimensions.height * dpr);
    canvas.style.width = `${dimensions.width}px`;
    canvas.style.height = `${dimensions.height}px`;
  }, [dimensions]);

  // Continuous requestAnimationFrame render loop
  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const cur = stateRef.current;
          // Smoothly interpolate 3D tilt angle toward selected preset/target
          const anim = animatedTiltRef.current;
          const lerpFactor = 0.18;
          if (
            Math.abs(cur.tilt.pitchDeg - anim.pitchDeg) > 0.05 ||
            Math.abs(cur.tilt.yawDeg - anim.yawDeg) > 0.05
          ) {
            animatedTiltRef.current = {
              pitchDeg: anim.pitchDeg + (cur.tilt.pitchDeg - anim.pitchDeg) * lerpFactor,
              yawDeg: anim.yawDeg + (cur.tilt.yawDeg - anim.yawDeg) * lerpFactor,
            };
          } else {
            animatedTiltRef.current = cur.tilt;
          }

          const dpr = Math.min(window.devicePixelRatio || 1, 3);
          ctx.save();
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          renderTacticalBoard({
            ctx,
            width: cur.dimensions.width,
            height: cur.dimensions.height,
            size: cur.size,
            grid: cur.grid,
            territories: cur.territories,
            activePlayer: cur.activePlayer,
            hoverCoord: cur.hoverCoord,
            lastMove: cur.lastMove,
            effects: cur.effects,
            pendingDrops: cur.pendingDrops,
            stormRing: cur.stormRing,
            stormWarning: cur.stormWarning,
            canInteract: cur.canInteract,
            camera: cur.camera,
            view: cur.view,
            era: cur.era,
            lang: cur.lang,
            tilt: animatedTiltRef.current,
            now: Date.now(),
          });
          ctx.restore();
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  const zoomAtPoint = useCallback(
    (targetZoom: number, focalX: number, focalY: number) => {
      const { width, height } = stateRef.current.dimensions;
      const curSize = stateRef.current.size;
      const maxZoom = getMaxZoom(curSize);
      const nextZoom = Math.max(1, Math.min(maxZoom, targetZoom));

      setCamera((prev) => {
        const wx = (focalX - width / 2 - prev.panX) / prev.zoom;
        const wy = (focalY - height / 2 - prev.panY) / prev.zoom;
        const nextPanX = focalX - width / 2 - wx * nextZoom;
        const nextPanY = focalY - height / 2 - wy * nextZoom;
        return clampCamera(width, height, curSize, {
          zoom: nextZoom,
          panX: nextPanX,
          panY: nextPanY,
        });
      });
    },
    []
  );

  const panBy = useCallback((dx: number, dy: number) => {
    const { width, height } = stateRef.current.dimensions;
    const curSize = stateRef.current.size;
    setCamera((prev) =>
      clampCamera(width, height, curSize, {
        ...prev,
        panX: prev.panX + dx,
        panY: prev.panY + dy,
      })
    );
  }, []);

  // Native non-passive wheel listener for smooth zoom & trackpad horizontal pan
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;

      // Trackpad two-finger horizontal swipe pans left/right when zoomed in
      if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY) && stateRef.current.camera.zoom > 1.01) {
        panBy(-e.deltaX, -e.deltaY);
        return;
      }

      const zoomIntensity = e.ctrlKey ? 0.012 : 0.0024;
      const factor = Math.exp(-e.deltaY * zoomIntensity);
      const flatFocal = unprojectPoint(
        mx,
        my,
        stateRef.current.dimensions.width,
        stateRef.current.dimensions.height,
        stateRef.current.view,
        animatedTiltRef.current
      );
      zoomAtPoint(stateRef.current.camera.zoom * factor, flatFocal.x, flatFocal.y);
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [panBy, zoomAtPoint]);

  // Keyboard panning (Arrow keys / WASD) & zoom (+/- / 0)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const stepPx = 48;
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
        if (stateRef.current.camera.zoom > 1.01) {
          e.preventDefault();
          panBy(stepPx, 0);
        }
      } else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
        if (stateRef.current.camera.zoom > 1.01) {
          e.preventDefault();
          panBy(-stepPx, 0);
        }
      } else if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') {
        if (stateRef.current.camera.zoom > 1.01) {
          e.preventDefault();
          panBy(0, stepPx);
        }
      } else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') {
        if (stateRef.current.camera.zoom > 1.01) {
          e.preventDefault();
          panBy(0, -stepPx);
        }
      } else if (e.key === '=' || e.key === '+') {
        const { width, height } = stateRef.current.dimensions;
        zoomAtPoint(stateRef.current.camera.zoom * 1.25, width / 2, height / 2);
      } else if (e.key === '-' || e.key === '_') {
        const { width, height } = stateRef.current.dimensions;
        zoomAtPoint(stateRef.current.camera.zoom / 1.25, width / 2, height / 2);
      } else if (e.key === '0') {
        setCamera({ zoom: 1, panX: 0, panY: 0 });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [panBy, zoomAtPoint]);

  const resolvePointerCoord = (clientX: number, clientY: number): Coord | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const flat = unprojectPoint(
      sx,
      sy,
      dimensions.width,
      dimensions.height,
      stateRef.current.view,
      animatedTiltRef.current
    );
    const layout = computeBoardLayout(
      dimensions.width,
      dimensions.height,
      size,
      stateRef.current.camera
    );
    return pixelToGrid(flat.x, flat.y, size, layout);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const isOrbitGesture =
      stateRef.current.view === '3d' &&
      e.pointerType === 'mouse' &&
      (e.button === 2 || (e.button === 0 && e.shiftKey));

    if (!isOrbitGesture && e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);

    pointersRef.current.set(e.pointerId, {
      id: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      isOrbit: isOrbitGesture,
    });

    if (isOrbitGesture) {
      movedBeyondTapRef.current = true;
      setIsOrbiting(true);
      setHoverCoord(null);
      return;
    }

    if (pointersRef.current.size === 1) {
      movedBeyondTapRef.current = false;
    } else if (pointersRef.current.size === 2) {
      movedBeyondTapRef.current = true;
      const pts = Array.from(pointersRef.current.values());
      pinchStartDistRef.current = Math.hypot(pts[1].lastX - pts[0].lastX, pts[1].lastY - pts[0].lastY);
      pinchStartZoomRef.current = stateRef.current.camera.zoom;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const tracked = pointersRef.current.get(e.pointerId);

    if (tracked?.isOrbit) {
      const dx = e.clientX - tracked.lastX;
      const dy = e.clientY - tracked.lastY;
      tracked.lastX = e.clientX;
      tracked.lastY = e.clientY;
      setTilt((prev) => {
        const next: TiltConfig = {
          yawDeg: Math.max(-42, Math.min(42, Math.round((prev.yawDeg + dx * 0.25) * 10) / 10)),
          pitchDeg: Math.max(14, Math.min(56, Math.round((prev.pitchDeg + dy * 0.22) * 10) / 10)),
        };
        animatedTiltRef.current = next;
        return next;
      });
      return;
    }

    if (pointersRef.current.size === 2 && tracked) {
      tracked.lastX = e.clientX;
      tracked.lastY = e.clientY;
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].lastX - pts[0].lastX, pts[1].lastY - pts[0].lastY);
      if (pinchStartDistRef.current && pinchStartDistRef.current > 10) {
        const canvas = canvasRef.current;
        if (canvas) {
          const rect = canvas.getBoundingClientRect();
          const midX = (pts[0].lastX + pts[1].lastX) / 2 - rect.left;
          const midY = (pts[0].lastY + pts[1].lastY) / 2 - rect.top;
          zoomAtPoint(pinchStartZoomRef.current * (dist / pinchStartDistRef.current), midX, midY);
        }
      }
      return;
    }

    if (tracked) {
      const totalMove = Math.hypot(e.clientX - tracked.startX, e.clientY - tracked.startY);
      const dx = e.clientX - tracked.lastX;
      const dy = e.clientY - tracked.lastY;
      tracked.lastX = e.clientX;
      tracked.lastY = e.clientY;

      const tapThreshold = e.pointerType === 'touch' ? 10 : 6;
      if (totalMove > tapThreshold) {
        movedBeyondTapRef.current = true;
        if (stateRef.current.camera.zoom > 1.01) {
          setIsDragging(true);
          setHoverCoord(null);
          const panScaleY = stateRef.current.view === '3d' ? 1.25 : 1;
          panBy(dx, dy * panScaleY);
          return;
        }
      }
    }

    if (e.pointerType === 'touch' || !canInteract || movedBeyondTapRef.current) {
      if (hoverCoord !== null) setHoverCoord(null);
      return;
    }

    const coord = resolvePointerCoord(e.clientX, e.clientY);
    setHoverCoord((prev) => {
      if (prev?.r === coord?.r && prev?.c === coord?.c) return prev;
      return coord;
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasMultiOrDrag = movedBeyondTapRef.current || pointersRef.current.size > 1;
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchStartDistRef.current = null;
    }
    if (pointersRef.current.size === 0) {
      setIsDragging(false);
      setIsOrbiting(false);
    }

    if (wasMultiOrDrag || !canInteract) return;

    const coord = resolvePointerCoord(e.clientX, e.clientY);
    if (!coord) {
      setHoverCoord(null);
      return;
    }
    if (isValidPlacement(grid[coord.r][coord.c])) {
      onDeploy(coord);
      setHoverCoord(null);
    }
  };

  const handlePointerCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    setHoverCoord(null);
    if (pointersRef.current.size === 0) {
      setIsDragging(false);
      setIsOrbiting(false);
      pinchStartDistRef.current = null;
    }
  };

  const handlePointerLeave = () => {
    setHoverCoord(null);
  };

  const maxZoom = getMaxZoom(size);
  const isZoomedIn = camera.zoom > 1.03;
  const isHoverValid =
    canInteract &&
    !isDragging &&
    hoverCoord !== null &&
    hoverCoord.r >= 0 &&
    hoverCoord.r < size &&
    hoverCoord.c >= 0 &&
    hoverCoord.c < size &&
    isValidPlacement(grid[hoverCoord.r][hoverCoord.c]);

  const handleCenterOnBoardOrLastMove = () => {
    if (lastMove && camera.zoom > 1.03) {
      const { width, height } = dimensions;
      const layout = computeBoardLayout(width, height, size, camera);
      const midCoord = (size - 1) / 2;
      const targetPanX = (midCoord - lastMove.c) * layout.step;
      const targetPanY = (midCoord - lastMove.r) * layout.step;
      setCamera((prev) =>
        clampCamera(width, height, size, {
          ...prev,
          panX: targetPanX,
          panY: targetPanY,
        })
      );
    } else {
      setCamera((prev) => ({ ...prev, panX: 0, panY: 0 }));
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden select-none"
    >
      <div className="relative flex flex-col items-center gap-1.5">
        {/* 3D Camera Angle Preset Bar: shown on md+ desktop corners; mobile controls live cleanly in Settings */}
        {view === '3d' && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="z-10 hidden items-center gap-1 rounded-2xl border-2 border-slate-950/90 bg-slate-900/90 p-1 shadow-[inset_0_1px_0_rgba(148,163,184,0.22),0_3px_0_#020617] backdrop-blur-md md:absolute md:top-3 md:left-3 md:flex"
            role="group"
            aria-label="3D Camera Angle"
          >
            <span
              className="flex items-center gap-1 px-1.5 font-mono text-[10px] font-black tracking-wider text-amber-300 uppercase md:px-2"
              title="Right-click drag or Shift+Drag on the board to orbit freely"
            >
              <Compass className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t.camLabel}</span>
            </span>
            {CAMERA_PRESETS.map((preset) => {
              const isSelected =
                Math.abs(tilt.pitchDeg - preset.tilt.pitchDeg) < 0.5 &&
                Math.abs(tilt.yawDeg - preset.tilt.yawDeg) < 0.5;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setTilt(preset.tilt)}
                  title={preset.title}
                  className={`rounded-xl px-2.5 py-1 font-mono text-[10px] font-black uppercase transition ${
                    isSelected
                      ? 'border border-slate-950 bg-gradient-to-b from-amber-300 to-orange-500 text-slate-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.55),0_2px_0_#78350f]'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {t.camPresets[preset.id]}
                </button>
              );
            })}
            {!CAMERA_PRESETS.some(
              (p) =>
                Math.abs(tilt.pitchDeg - p.tilt.pitchDeg) < 0.5 &&
                Math.abs(tilt.yawDeg - p.tilt.yawDeg) < 0.5
            ) && (
              <button
                type="button"
                onClick={() => setTilt(DEFAULT_TILT)}
                className="flex items-center gap-1 rounded-xl bg-slate-800 px-2 py-1 font-mono text-[10px] font-bold text-sky-300 transition hover:bg-slate-700"
                title="Reset camera to Low 3D default"
              >
                <RotateCcw className="h-3 w-3" />
                <span>{t.resetCam}</span>
              </button>
            )}
            <span className="hidden border-l border-slate-700/80 pl-2 pr-1.5 font-mono text-[10px] text-slate-400 md:inline">
              {t.rightDragOrbit}
            </span>
          </div>
        )}

        <div className="relative rounded-2xl border border-slate-800/90 bg-slate-950 p-1 shadow-[0_0_50px_rgba(14,165,233,0.08)] sm:p-1.5">
          {/* Corner HUD accent markers */}
          <span className="pointer-events-none absolute top-0 left-0 h-3 w-3 rounded-tl-xl border-t-2 border-l-2 border-cyan-400/60" />
          <span className="pointer-events-none absolute top-0 right-0 h-3 w-3 rounded-tr-xl border-t-2 border-r-2 border-cyan-400/60" />
          <span className="pointer-events-none absolute bottom-0 left-0 h-3 w-3 rounded-bl-xl border-b-2 border-l-2 border-cyan-400/60" />
          <span className="pointer-events-none absolute bottom-0 right-0 h-3 w-3 rounded-br-xl border-b-2 border-r-2 border-cyan-400/60" />

          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerCancel}
            onPointerLeave={handlePointerLeave}
            onContextMenu={(e) => {
              if (view === '3d') e.preventDefault();
            }}
            className={`block touch-none rounded-xl ${
              isOrbiting || isDragging
                ? 'cursor-grabbing'
                : isHoverValid
                  ? 'cursor-crosshair'
                  : isZoomedIn
                    ? 'cursor-grab'
                    : canInteract
                      ? 'cursor-default'
                      : 'cursor-wait'
            }`}
            aria-label="Dot Soldiers Tactical Battlefield"
          />

          {/* Subtle drag hint pill when zoomed in (desktop only so canvas stays clean on phones) */}
          {isZoomedIn && (
            <div className="pointer-events-none absolute top-6 right-3 hidden items-center gap-1 rounded-lg border border-slate-800/80 bg-slate-950/75 px-2 py-1 font-mono text-[10px] text-slate-400 backdrop-blur-sm md:flex">
              <Move className="h-3 w-3 text-cyan-400" />
              <span>{t.dragToPan}</span>
            </div>
          )}
        </div>

        {/* Camera Zoom & Pan HUD Bar: cleanly below canvas on phones, overlaid bottom-right on md+ */}
        {maxZoom > 1.01 && (
          <div
            onPointerDown={(e) => e.stopPropagation()}
            className="z-10 flex flex-wrap items-center justify-center gap-1 rounded-2xl border-2 border-slate-950/90 bg-slate-900/90 p-1 shadow-[inset_0_1px_0_rgba(148,163,184,0.22),0_3px_0_#020617] backdrop-blur-md md:absolute md:right-3 md:bottom-3"
          >
            {isZoomedIn && (
              <>
                <button
                  type="button"
                  onClick={() => panBy(dimensions.width * 0.22, 0)}
                  className="hidden rounded-xl p-1.5 text-slate-200 transition hover:bg-slate-800 hover:text-white sm:inline-flex"
                  title="Pan Left (← / Drag)"
                  aria-label="Pan Left"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => panBy(-dimensions.width * 0.22, 0)}
                  className="hidden rounded-xl p-1.5 text-slate-200 transition hover:bg-slate-800 hover:text-white sm:inline-flex"
                  title="Pan Right (→ / Drag)"
                  aria-label="Pan Right"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleCenterOnBoardOrLastMove}
                  className="rounded-xl p-1.5 text-slate-200 transition hover:bg-slate-800 hover:text-sky-300"
                  title={lastMove ? 'Center on last move' : 'Center board'}
                  aria-label="Center view"
                >
                  <LocateFixed className="h-3.5 w-3.5" />
                </button>
                <span className="mx-0.5 h-4 w-px bg-slate-700/80" />
              </>
            )}

            <button
              type="button"
              onClick={() => setCamera({ zoom: 1, panX: 0, panY: 0 })}
              disabled={camera.zoom <= 1.02}
              className="flex items-center gap-1 rounded-xl px-2 py-1 font-mono text-[10px] font-black text-slate-200 uppercase transition hover:bg-slate-800 hover:text-white disabled:opacity-40"
              title="Zoom out to full board (0)"
            >
              <Maximize2 className="h-3 w-3" />
              <span>{t.fullZoom}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                zoomAtPoint(camera.zoom / 1.3, dimensions.width / 2, dimensions.height / 2)
              }
              disabled={camera.zoom <= 1.01}
              className="rounded-xl p-1.5 text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:opacity-40"
              title={t.zoomOutTitle}
              aria-label={t.zoomOutTitle}
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>

            <span className="min-w-[34px] text-center font-mono text-[11px] font-black text-sky-300 md:min-w-[38px]">
              {camera.zoom.toFixed(1)}×
            </span>

            <button
              type="button"
              onClick={() =>
                zoomAtPoint(camera.zoom * 1.3, dimensions.width / 2, dimensions.height / 2)
              }
              disabled={camera.zoom >= maxZoom - 0.01}
              className="rounded-xl p-1.5 text-slate-200 transition hover:bg-slate-800 hover:text-white disabled:opacity-40"
              title={t.zoomInTitle}
              aria-label={t.zoomInTitle}
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() =>
                zoomAtPoint(maxZoom, dimensions.width / 2, dimensions.height / 2)
              }
              disabled={camera.zoom >= maxZoom - 0.02}
              className="rounded-xl border border-slate-950 bg-gradient-to-b from-sky-400 to-blue-600 px-2.5 py-1 font-mono text-[10px] font-black text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.45),0_2px_0_#1e3a8a] transition hover:brightness-110 disabled:opacity-40"
              title={t.zoomMaxTitle}
            >
              9×9
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
