import { computePanBounds, clampToBounds } from './gestureMath';

export interface SpringBackConfig {
  /** Read the current live transform values (tx, ty, scale) */
  getTransform: () => { tx: number; ty: number; scale: number };
  /** Write transform directly to the img DOM element each frame */
  applyTransform: (t: { tx: number; ty: number; scale: number }) => void;
  /** Provide the image fitted size and container size (for bounds calculation) */
  getFittedSize: () => { width: number; height: number };
  getContainerSize: () => { width: number; height: number };
  /** Called when the animation completes with the final snapped values */
  onComplete: (final: { tx: number; ty: number; scale: number }) => void;
  /** Spring stiffness (0–1). Higher = faster snap. Default 0.25 */
  stiffness?: number;
  /** Stop when both axes are within this threshold (px). Default 0.5 */
  threshold?: number;
}

export interface SpringBackController {
  start(): void;
  cancel(): void;
  readonly isRunning: boolean;
}

const TARGET_FPS = 60;
const FRAME_DURATION_MS = 1000 / TARGET_FPS;

/**
 * Create a rAF-based spring-back animation controller.
 *
 * NOT a React hook — this is a plain factory function. The caller is responsible
 * for wiring the `applyTransform` callback to directly mutate the DOM element's
 * style (bypassing React state to avoid per-frame re-renders).
 */
export function createSpringBack(config: SpringBackConfig): SpringBackController {
  const stiffness = config.stiffness ?? 0.25;
  const threshold = config.threshold ?? 0.5;

  let rafId: number | null = null;
  let running = false;
  let lastTime = 0;

  function animate(timestamp: number) {
    if (!running) return;

    // Calculate delta time for frame-rate-independent animation
    if (lastTime === 0) lastTime = timestamp;
    const dt = Math.min(timestamp - lastTime, 50); // cap at 50ms to avoid jumps
    lastTime = timestamp;

    // Normalize stiffness by frame rate
    const frames = dt / FRAME_DURATION_MS;
    const factor = 1 - Math.pow(1 - stiffness, frames);

    const { tx, ty, scale } = config.getTransform();
    const fittedSize = config.getFittedSize();
    const containerSize = config.getContainerSize();

    const bounds = computePanBounds(
      fittedSize.width,
      fittedSize.height,
      scale,
      containerSize.width,
      containerSize.height,
    );

    // Compute ideal target (clamped to valid bounds)
    const target = clampToBounds(tx, ty, bounds);

    // Interpolate toward target
    const newTx = tx + (target.tx - tx) * factor;
    const newTy = ty + (target.ty - ty) * factor;

    // Check if close enough to stop
    if (Math.abs(newTx - target.tx) < threshold && Math.abs(newTy - target.ty) < threshold) {
      config.applyTransform({ tx: target.tx, ty: target.ty, scale });
      running = false;
      rafId = null;
      config.onComplete({ tx: target.tx, ty: target.ty, scale });
      return;
    }

    config.applyTransform({ tx: newTx, ty: newTy, scale });
    rafId = requestAnimationFrame(animate);
  }

  function start() {
    // If already running, let it continue
    if (running) return;
    running = true;
    lastTime = 0;
    rafId = requestAnimationFrame(animate);
  }

  function cancel() {
    running = false;
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
  }

  const controller: SpringBackController = {
    start,
    cancel,
    get isRunning() {
      return running;
    },
  };

  return controller;
}
