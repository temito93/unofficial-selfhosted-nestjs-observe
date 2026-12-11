import { FrontendOriginBadge } from '@/components/data/badges';
import { SqlBlock } from '@/components/data/code-block';
import { CopyButton } from '@/components/data/copy';
import { RecordList } from '@/components/data/key-value';
import { CodeFrameList } from '@/components/trace/code-frames';
import { Button } from '@/components/ui/button';
import type { TraceDetailDto } from '@/lib/api/generated/api';
import { formatDuration } from '@/lib/format';
import { paths } from '@/lib/paths';
import { useProjectRef } from '@/lib/scope-hooks';
import { cn } from '@/lib/utils';
import {
  ActivityIcon,
  AlertCircleIcon,
  AlertTriangleIcon,
  BoxIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  DatabaseIcon,
  ExternalLinkIcon,
  GlobeIcon,
  LayersIcon,
  Maximize2Icon,
  MinusIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  RotateCcwIcon,
  SquareTerminalIcon,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from 'react';
import {
  buildTraceJourney,
  scopeTraceToFocus,
  type JourneyNodeIcon,
  type JourneySubstep,
  type JourneyTone,
} from './trace-journey-model';

const STEP_PILL =
  'border-border/90 bg-secondary/90 text-foreground dark:border-zinc-700/90 dark:bg-zinc-800/95 dark:text-zinc-100';

const TONE_DOT: Record<JourneyTone, string> = {
  primary: 'bg-zinc-400',
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  error: 'bg-[#ea2845]',
  muted: 'bg-muted-foreground',
};

const TONE_TEXT: Record<JourneyTone, string> = {
  primary: 'text-zinc-700 dark:text-zinc-200',
  success: 'text-emerald-600 dark:text-emerald-400',
  warning: 'text-amber-600 dark:text-amber-400',
  error: 'text-[#f25a72]',
  muted: 'text-muted-foreground',
};

const TONE_BADGE: Record<JourneyTone, string> = {
  primary:
    'border-zinc-400/40 bg-zinc-400/12 text-zinc-700 dark:border-zinc-400/35 dark:bg-zinc-400/10 dark:text-zinc-200',
  success:
    'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
  warning:
    'border-amber-500/40 bg-amber-500/12 text-amber-700 dark:text-amber-300',
  error: 'border-[#ea2845]/50 bg-[#ea2845]/14 text-[#f25a72]',
  muted: 'border-border bg-muted/40 text-muted-foreground',
};

const TONE_BAR: Record<JourneyTone, string> = {
  primary: 'bg-zinc-400',
  success: 'bg-emerald-500/80',
  warning: 'bg-amber-500',
  error: 'bg-[#ea2845]',
  muted: 'bg-muted-foreground',
};

const TONE_NODE_BASE: Record<JourneyTone, string> = {
  primary:
    'border-border/85 bg-card/90 hover:border-foreground/40 hover:bg-card',
  success:
    'border-border/80 bg-card/90 hover:border-foreground/35 hover:bg-card',
  warning:
    'border-amber-500/45 bg-amber-500/[0.045] hover:border-amber-400/75 hover:bg-amber-500/[0.08]',
  error:
    'border-[#ea2845]/55 bg-[#ea2845]/[0.075] hover:border-[#ea2845]/85 hover:bg-[#ea2845]/[0.11]',
  muted: 'border-border/85 bg-card/85 hover:border-foreground/40',
};

const TONE_BORDER_SELECTED: Record<JourneyTone, string> = {
  primary:
    'border-foreground/60 bg-card shadow-[0_0_24px_-8px_rgba(255,255,255,0.2)]',
  success:
    'border-emerald-400/75 bg-card shadow-[0_0_24px_-8px_rgba(16,185,129,0.38)]',
  warning:
    'border-amber-400 bg-amber-500/[0.08] shadow-[0_0_24px_-6px_rgba(245,158,11,0.42)]',
  error:
    'border-[#ea2845] bg-[#ea2845]/[0.12] shadow-[0_0_28px_-4px_rgba(234,40,69,0.6)]',
  muted: 'border-muted-foreground/60 shadow-[0_0_16px_-6px_rgba(0,0,0,0.4)]',
};

function formatSubstepRightLabel(sub: JourneySubstep): string {
  const dur = sub.durationMs !== null ? formatDuration(sub.durationMs) : null;
  if (dur && sub.badge && sub.badge !== dur) {
    return `${dur} · ${sub.badge}`;
  }
  return dur ?? sub.badge;
}

function getOffsetInStage(
  el: HTMLElement,
  stage: HTMLElement,
): { left: number; top: number; width: number; height: number } {
  let left = 0;
  let top = 0;
  let cur: HTMLElement | null = el;
  while (cur && cur !== stage) {
    left += cur.offsetLeft;
    top += cur.offsetTop;
    cur = cur.offsetParent as HTMLElement | null;
  }
  return {
    left,
    top,
    width: el.offsetWidth,
    height: el.offsetHeight,
  };
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  color: string,
  alpha: number,
  lineWidth = 1.6,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(-6.5, -4);
  ctx.lineTo(0, 0);
  ctx.lineTo(-6.5, 4);
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = alpha;
  ctx.stroke();
  ctx.restore();
}

function drawPortDot(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  alpha: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, 2.4, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  ctx.fill();
  ctx.restore();
}

function SubstepKindIcon({
  kind,
  className,
}: {
  kind: JourneySubstep['kind'];
  className?: string;
}) {
  const cls = cn('size-3 shrink-0', className);
  switch (kind) {
    case 'PG SQL':
      return <DatabaseIcon className={cls} />;
    case 'HTTP OUT':
      return <ExternalLinkIcon className={cls} />;
    case 'ERROR':
      return <AlertCircleIcon className={cls} />;
    case 'WARN':
      return <AlertTriangleIcon className={cls} />;
    case 'LOG':
      return <SquareTerminalIcon className={cls} />;
    default:
      return <ActivityIcon className={cls} />;
  }
}

function NodeIcon({ icon }: { icon: JourneyNodeIcon }) {
  const cls = 'size-4 shrink-0 opacity-85';
  switch (icon) {
    case 'browser':
      return <GlobeIcon className={cls} />;
    case 'db':
      return <DatabaseIcon className={cls} />;
    case 'external':
      return <ExternalLinkIcon className={cls} />;
    case 'job':
      return <LayersIcon className={cls} />;
    case 'log':
      return <SquareTerminalIcon className={cls} />;
    default:
      return <BoxIcon className={cls} />;
  }
}

function canvasStrokeForTone(
  tone: JourneyTone,
  isLight: boolean,
  emphasized: boolean,
): string {
  switch (tone) {
    case 'error':
      return '#ea2845';
    case 'warning':
      return isLight ? '#d97706' : '#f59e0b';
    case 'success':
      if (emphasized) return isLight ? '#059669' : '#34d399';
      return isLight ? '#52525b' : '#a1a1aa';
    case 'primary':
      return isLight ? '#3f3f46' : '#e4e4e7';
    default:
      return isLight ? '#71717a' : '#71717a';
  }
}

function cubicPoint(
  p0: { x: number; y: number },
  p1: { x: number; y: number },
  p2: { x: number; y: number },
  p3: { x: number; y: number },
  t: number,
) {
  const mt = 1 - t;
  return {
    x:
      mt * mt * mt * p0.x +
      3 * mt * mt * t * p1.x +
      3 * mt * t * t * p2.x +
      t * t * t * p3.x,
    y:
      mt * mt * mt * p0.y +
      3 * mt * mt * t * p1.y +
      3 * mt * t * t * p2.y +
      t * t * t * p3.y,
  };
}

/**
 * Interactive end-to-end Request & Response Journey view:
 * - Zero-overlap CSS Grid topology with DOM-measured animated edges
 * - Root-cause / latency diagnosis banner
 * - Per-node chronological call tree with SQL & NestJS Observe code frames
 */
export function TraceJourney({
  trace,
  applicationNames,
  focusLogId,
  focusExecutionId,
  scopeMode: controlledScopeMode,
  onScopeModeChange,
}: {
  trace: TraceDetailDto;
  applicationNames?: ReadonlyMap<string, string>;
  focusLogId?: string;
  focusExecutionId?: string;
  scopeMode?: 'focused' | 'full';
  onScopeModeChange?: (mode: 'focused' | 'full') => void;
}) {
  const project = useProjectRef();
  const scopeKey = `${trace.traceId}:${focusExecutionId ?? ''}:${focusLogId ?? ''}`;
  const [prevScopeKey, setPrevScopeKey] = useState(scopeKey);
  const [internalScopeMode, setInternalScopeMode] = useState<
    'focused' | 'full'
  >('focused');
  if (scopeKey !== prevScopeKey) {
    setPrevScopeKey(scopeKey);
    if (controlledScopeMode === undefined) {
      setInternalScopeMode('focused');
    }
  }
  const effectiveScopeMode = controlledScopeMode ?? internalScopeMode;
  const handleScopeModeChange = (next: 'focused' | 'full') => {
    onScopeModeChange?.(next);
    if (controlledScopeMode === undefined) {
      setInternalScopeMode(next);
    }
  };

  const scoped = useMemo(
    () => scopeTraceToFocus(trace, { focusExecutionId, focusLogId }),
    [trace, focusExecutionId, focusLogId],
  );
  const activeTrace =
    scoped.hasSiblings && effectiveScopeMode === 'focused'
      ? scoped.trace
      : trace;

  const uniqueBrowserOrigins = useMemo(() => {
    const seen = new Set<string>();
    return (activeTrace.browserRequests ?? []).filter((origin) => {
      const k = `${origin.browserApplicationId}:${origin.route}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  }, [activeTrace.browserRequests]);

  const journey = useMemo(
    () =>
      buildTraceJourney(activeTrace, {
        applicationNames,
        focusLogId,
        focusExecutionId,
      }),
    [activeTrace, applicationNames, focusLogId, focusExecutionId],
  );

  const [prevJourney, setPrevJourney] = useState(journey);
  const [selectedNodeIdx, setSelectedNodeIdx] = useState(
    journey.initialNodeIdx,
  );
  const [selectedSubIdx, setSelectedSubIdx] = useState(journey.initialSubIdx);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [progress, setProgress] = useState(1);

  if (journey !== prevJourney) {
    setPrevJourney(journey);
    setSelectedNodeIdx(journey.initialNodeIdx);
    setSelectedSubIdx(journey.initialSubIdx);
    setPlaying(false);
    setProgress(1);
  }
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const progressRef = useRef(progress);
  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);
  const didDragRef = useRef(false);
  const dragStateRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);

  const fitToView = useCallback(() => {
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    if (!viewport || !stage) return;
    const vw = viewport.clientWidth;
    const vh = viewport.clientHeight;
    const sw = stage.offsetWidth;
    const sh = stage.offsetHeight;
    if (!vw || !vh || !sw || !sh) return;
    const pad = 28;
    const nextZoom = Math.min(
      1,
      Math.max(0.5, Math.min((vw - pad * 2) / sw, (vh - pad * 2) / sh)),
    );
    const roundedZoom = Math.round(nextZoom * 100) / 100;
    setZoom(roundedZoom);
    setPan({
      x: Math.round((vw - sw * roundedZoom) / 2),
      y: Math.round((vh - sh * roundedZoom) / 2),
    });
  }, []);

  // Fit graph into viewport when trace or deep-link target changes
  useEffect(() => {
    const id = requestAnimationFrame(fitToView);
    return () => cancelAnimationFrame(id);
  }, [journey, fitToView]);

  // Refit on viewport resize if idle
  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => {
      if (!dragStateRef.current) fitToView();
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [fitToView]);

  // Window pointer tracking so hold-and-drag panning stays silky even near edges
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragStateRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.moved && Math.hypot(dx, dy) > 4) {
        drag.moved = true;
        didDragRef.current = true;
        setIsDragging(true);
      }
      if (drag.moved) {
        setPan({ x: drag.originX + dx, y: drag.originY + dy });
      }
    };
    const onPointerUp = () => {
      if (!dragStateRef.current) return;
      dragStateRef.current = null;
      setIsDragging(false);
      if (didDragRef.current) {
        setTimeout(() => {
          didDragRef.current = false;
        }, 40);
      }
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const handleViewportPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-hud="true"]')) return;
    didDragRef.current = false;
    dragStateRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: pan.x,
      originY: pan.y,
      moved: false,
    };
  };

  const handleViewportWheel = (e: ReactWheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setZoom((z) =>
      Math.min(1.6, Math.max(0.45, Math.round(z * factor * 100) / 100)),
    );
  };

  const safeNodeIdx = Math.min(
    Math.max(0, selectedNodeIdx),
    Math.max(0, journey.nodes.length - 1),
  );
  const selectedNode = journey.nodes[safeNodeIdx];
  const safeSubIdx = selectedNode
    ? Math.min(
        Math.max(0, selectedSubIdx),
        Math.max(0, selectedNode.substeps.length - 1),
      )
    : 0;
  const selectedSub = selectedNode?.substeps[safeSubIdx] ?? null;
  const focusNodeId = hoveredNodeId ?? selectedNode?.id ?? null;

  const connectedNodeIds = useMemo(() => {
    if (!hoveredNodeId) return null;
    const set = new Set<string>([hoveredNodeId]);
    for (const edge of journey.edges) {
      if (edge.fromId === hoveredNodeId || edge.toId === hoveredNodeId) {
        set.add(edge.fromId);
        set.add(edge.toId);
      }
    }
    return set;
  }, [hoveredNodeId, journey.edges]);

  // Replay animation loop
  useEffect(() => {
    if (!playing) return;
    let rafId = 0;
    let last = performance.now();
    const playSeconds = Math.min(9, Math.max(3.5, journey.totalMs / 180));

    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setProgress((prev) => {
        const next = prev + (dt * speed) / playSeconds;
        if (next >= 1) {
          setPlaying(false);
          return 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [playing, speed, journey.totalMs]);

  // Draw DOM-measured Bezier connectors, sleek arrows, hover focus & ambient flow comets
  useEffect(() => {
    let rafId = 0;
    let cancelled = false;
    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const renderFrame = (now: number) => {
      if (cancelled) return;
      const stage = stageRef.current;
      const canvas = canvasRef.current;
      if (stage && canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = window.devicePixelRatio || 1;
          const w = Math.max(200, stage.scrollWidth || stage.clientWidth);
          const h = Math.max(120, stage.scrollHeight || stage.clientHeight);
          if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
            canvas.width = w * dpr;
            canvas.height = h * dpr;
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, w, h);

          const isLight = document.documentElement.classList.contains('light');
          const borderFallback = isLight ? '#d4d4d8' : '#3f3f46';
          const currentMs = progressRef.current * journey.totalMs;

          const ports = new Map<
            string,
            {
              left: { x: number; y: number };
              right: { x: number; y: number };
              bottom: { x: number; y: number };
              center: { x: number; y: number };
              w: number;
              h: number;
            }
          >();
          for (const node of journey.nodes) {
            const el = cardRefs.current.get(node.id);
            if (!el) continue;
            const r = getOffsetInStage(el, stage);
            ports.set(node.id, {
              left: { x: r.left, y: r.top + r.height / 2 },
              right: { x: r.left + r.width, y: r.top + r.height / 2 },
              bottom: { x: r.left + r.width / 2, y: r.top + r.height },
              center: { x: r.left + r.width / 2, y: r.top + r.height / 2 },
              w: r.width,
              h: r.height,
            });
          }

          for (let ei = 0; ei < journey.edges.length; ei++) {
            const edge = journey.edges[ei];
            if (edge.isReturn && journey.nodes.length > 5) continue;
            const a = ports.get(edge.fromId);
            const b = ports.get(edge.toId);
            if (!a || !b) continue;

            let p0: { x: number; y: number };
            let p1: { x: number; y: number };
            let p2: { x: number; y: number };
            let p3: { x: number; y: number };

            if (edge.isReturn) {
              p0 = a.bottom;
              p3 = b.bottom;
              const yArc = h - 12;
              p1 = { x: p0.x, y: yArc };
              p2 = { x: p3.x, y: yArc };
            } else {
              p0 = a.right;
              p3 = { x: b.left.x - 3, y: b.left.y };
              const dx = Math.max(28, Math.abs(p3.x - p0.x) * 0.52);
              p1 = { x: p0.x + dx, y: p0.y };
              p2 = { x: p3.x - dx, y: p3.y };
            }

            const isConnected =
              focusNodeId !== null &&
              (edge.fromId === focusNodeId || edge.toId === focusNodeId);
            const isDimmed = hoveredNodeId !== null && !isConnected;
            const col = canvasStrokeForTone(edge.tone, isLight, isConnected);
            const active = currentMs >= edge.startMs;
            const inFlight = active && currentMs <= edge.endMs && playing;

            // Soft glow for connected or error edges
            if (active && (isConnected || edge.tone === 'error' || inFlight)) {
              ctx.save();
              if (edge.isReturn) ctx.setLineDash([5, 5]);
              ctx.beginPath();
              ctx.moveTo(p0.x, p0.y);
              ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
              ctx.strokeStyle = col;
              ctx.shadowColor = col;
              ctx.shadowBlur = inFlight ? 14 : 10;
              ctx.globalAlpha = inFlight
                ? 0.42
                : isDimmed
                  ? 0.08
                  : isConnected
                    ? 0.28
                    : 0.18;
              ctx.lineWidth = inFlight ? 4.5 : 3.5;
              ctx.stroke();
              ctx.restore();
            }

            // Main sleek Bezier curve
            ctx.save();
            if (edge.isReturn) ctx.setLineDash([5, 5]);
            ctx.beginPath();
            ctx.moveTo(p0.x, p0.y);
            ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
            ctx.strokeStyle = active ? col : borderFallback;
            ctx.globalAlpha = !active
              ? 0.14
              : inFlight
                ? 0.95
                : isConnected
                  ? 0.9
                  : isDimmed
                    ? edge.tone === 'error'
                      ? 0.32
                      : 0.14
                    : edge.tone === 'error'
                      ? 0.72
                      : 0.42;
            ctx.lineWidth = inFlight ? 2.4 : isConnected ? 2 : 1.35;
            ctx.stroke();
            ctx.restore();

            // Port anchor dot + sleek open-chevron arrowhead
            if (!edge.isReturn && active) {
              const dotAlpha = isConnected
                ? 0.9
                : isDimmed
                  ? 0.15
                  : edge.tone === 'error'
                    ? 0.75
                    : 0.38;
              drawPortDot(ctx, p0.x, p0.y, col, dotAlpha);
              const angle = Math.atan2(p3.y - p2.y, p3.x - p2.x);
              drawArrowHead(
                ctx,
                p3.x,
                p3.y,
                angle,
                col,
                isConnected ? 0.95 : isDimmed ? 0.18 : 0.65,
                isConnected ? 1.8 : 1.4,
              );
            }

            // Timed comet during explicit Replay
            if (inFlight && edge.endMs > edge.startMs) {
              const t =
                (currentMs - edge.startMs) / (edge.endMs - edge.startMs);
              for (let k = 5; k >= 0; k--) {
                const tt = Math.max(0, t - k * 0.032);
                const pt = cubicPoint(p0, p1, p2, p3, tt);
                ctx.save();
                ctx.beginPath();
                ctx.arc(
                  pt.x,
                  pt.y,
                  k === 0 ? 5 : 3.8 - k * 0.55,
                  0,
                  Math.PI * 2,
                );
                ctx.fillStyle = col;
                ctx.shadowColor = col;
                ctx.shadowBlur = k === 0 ? 12 : 4;
                ctx.globalAlpha = k === 0 ? 1 : 0.45 - k * 0.075;
                ctx.fill();
                ctx.restore();
              }
            } else if (
              !reducedMotion &&
              !edge.isReturn &&
              active &&
              (isConnected || edge.tone === 'error')
            ) {
              // Subtle ambient pulse traveling along connected/error beams
              const t = ((now + ei * 310) % 1900) / 1900;
              for (let k = 2; k >= 0; k--) {
                const tt = Math.max(0, t - k * 0.035);
                const pt = cubicPoint(p0, p1, p2, p3, tt);
                ctx.save();
                ctx.beginPath();
                ctx.arc(
                  pt.x,
                  pt.y,
                  k === 0 ? 3 : 2.1 - k * 0.45,
                  0,
                  Math.PI * 2,
                );
                ctx.fillStyle = col;
                ctx.shadowColor = col;
                ctx.shadowBlur = k === 0 ? 8 : 2;
                ctx.globalAlpha = k === 0 ? 0.92 : 0.35 - k * 0.12;
                ctx.fill();
                ctx.restore();
              }
            }
          }

          // Pulsing crimson outline on failing nodes when playback has reached them
          if (!reducedMotion) {
            for (const node of journey.nodes) {
              if (!node.failed || currentMs < node.exitMs) continue;
              const p = ports.get(node.id);
              if (!p) continue;
              const pulse = (now / 1400) % 1;
              ctx.save();
              ctx.beginPath();
              ctx.roundRect(
                p.center.x - p.w / 2 - pulse * 9,
                p.center.y - p.h / 2 - pulse * 6,
                p.w + pulse * 18,
                p.h + pulse * 12,
                14,
              );
              ctx.strokeStyle = '#ea2845';
              ctx.globalAlpha = Math.max(0, (1 - pulse) * 0.55);
              ctx.lineWidth = 1.75;
              ctx.stroke();
              ctx.restore();
            }
          }
        }
      }
      if (
        !reducedMotion &&
        (playing || focusNodeId !== null || journey.nodes.some((n) => n.failed))
      ) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    const onResize = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(renderFrame);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('themechange', onResize);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('themechange', onResize);
    };
  }, [journey, playing, progress, focusNodeId, hoveredNodeId]);

  if (journey.nodes.length === 0) {
    return (
      <p className="py-6 text-center text-sm text-muted-foreground">
        No execution hops or logs recorded for this trace.
      </p>
    );
  }

  const currentMs = Math.round(progress * journey.rawTotalMs);

  const selectNode = (idx: number, subIdx = 0) => {
    setPlaying(false);
    setProgress(1);
    setSelectedNodeIdx(idx);
    setSelectedSubIdx(subIdx);
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      {/* Playback Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border bg-background/40 px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedNodeIdx(0);
              setSelectedSubIdx(0);
              setProgress(0);
              setPlaying(true);
            }}
            className="relative inline-flex items-center gap-2 overflow-hidden rounded-full border border-[#ea2845]/50 bg-gradient-to-r from-[#ea2845]/20 to-[#9f1239]/15 px-3.5 py-1.5 font-mono text-xs font-semibold text-foreground transition-opacity hover:opacity-95"
          >
            <span
              className="pointer-events-none absolute inset-y-0 left-0 bg-[#ea2845]/30 transition-[width] duration-75"
              style={{ width: `${Math.round(progress * 100)}%` }}
            />
            <RotateCcwIcon className="relative z-10 size-3.5 text-[#f25a72]" />
            <span className="relative z-10">
              REPLAY · {formatDuration(journey.rawTotalMs)}
            </span>
          </button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (!playing && progress >= 1) setProgress(0);
              setPlaying((p) => !p);
            }}
            className="font-mono text-xs"
          >
            {playing ? (
              <>
                <PauseIcon className="size-3.5" /> PAUSE
              </>
            ) : (
              <>
                <PlayIcon className="size-3.5" /> PLAY
              </>
            )}
          </Button>

          <select
            aria-label="Replay speed"
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value) || 1)}
            className="h-8 rounded-md border bg-background px-2 font-mono text-xs text-foreground"
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1.0x</option>
            <option value={2}>2.0x</option>
          </select>

          {scoped.hasSiblings ? (
            <div
              role="group"
              aria-label="Journey scope"
              className="inline-flex rounded-full border bg-background p-0.5 font-mono text-xs"
            >
              <button
                type="button"
                onClick={() => handleScopeModeChange('focused')}
                className={cn(
                  'rounded-full px-2.5 py-1 font-semibold transition-colors',
                  effectiveScopeMode === 'focused'
                    ? 'bg-[#ea2845] text-white'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                This request
              </button>
              <button
                type="button"
                onClick={() => handleScopeModeChange('full')}
                className={cn(
                  'rounded-full px-2.5 py-1 font-semibold transition-colors',
                  effectiveScopeMode === 'full'
                    ? 'bg-secondary text-foreground'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                Full trace ({scoped.totalExecutions})
              </button>
            </div>
          ) : null}
        </div>

        <div className="flex min-w-[200px] flex-1 items-center gap-2 sm:max-w-sm">
          <span className="w-16 shrink-0 font-mono text-xs tabular-nums text-foreground">
            {formatDuration(currentMs)}
          </span>
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(progress * 1000)}
            onChange={(e) => {
              setPlaying(false);
              setProgress(Number(e.target.value) / 1000);
            }}
            className="w-full cursor-pointer accent-[#ea2845]"
          />
          <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-muted-foreground">
            {formatDuration(journey.rawTotalMs)}
          </span>
        </div>
      </div>

      {/* Diagnosis Banner */}
      <div
        className={cn(
          'flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs',
          journey.diagnosis.tone === 'error'
            ? 'border-[#ea2845]/40 bg-[#ea2845]/[0.06]'
            : journey.diagnosis.tone === 'warning'
              ? 'border-amber-500/40 bg-amber-500/[0.06]'
              : 'border-emerald-500/35 bg-emerald-500/[0.05]',
        )}
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span
            className={cn(
              'shrink-0 rounded-md border px-2 py-0.5 font-mono font-semibold',
              TONE_BADGE[journey.diagnosis.tone],
            )}
          >
            {journey.diagnosis.badge}
          </span>
          {uniqueBrowserOrigins.slice(0, 2).map((origin) => (
            <FrontendOriginBadge
              key={origin.spanId}
              appName={origin.browserApplicationName}
              route={origin.route}
              to={
                project
                  ? paths.browserApp(project, origin.browserApplicationId)
                  : undefined
              }
            />
          ))}
          <span className="font-mono text-foreground">
            {journey.diagnosis.summary}
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            selectNode(
              journey.diagnosis.jumpNodeIdx,
              journey.diagnosis.jumpSubIdx,
            )
          }
          className="h-7 text-xs"
        >
          {journey.diagnosis.jumpLabel}
        </Button>
      </div>

      {/* Side-by-Side Split Cockpit: Interactive Pan/Zoom Canvas (Left) + Execution Sequence & Inspector (Right) */}
      <div className="grid min-w-0 grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)]">
        {/* Left Column: Textual Step Flow + Interactive Pan/Zoom Topology Canvas */}
        <div className="flex min-w-0 flex-col gap-3">
          {/* Outer Textual Step-by-Step Sequence */}
          <div className="rounded-xl border bg-background/45 px-3.5 py-2.5">
            <div className="mb-2 flex items-center justify-between gap-2 font-mono text-[11px] tracking-wider text-muted-foreground uppercase">
              <span>Step-by-step Journey Flow</span>
              <span>
                {journey.nodes.length}{' '}
                {journey.nodes.length === 1 ? 'step' : 'steps'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {journey.nodes.map((node, idx) => {
                const isSelected = idx === safeNodeIdx;
                return (
                  <div
                    key={node.id}
                    className="inline-flex items-center gap-1.5"
                  >
                    {idx > 0 ? (
                      <span
                        className="font-mono text-xs text-muted-foreground"
                        aria-hidden
                      >
                        →
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => selectNode(idx, 0)}
                      onMouseEnter={() => setHoveredNodeId(node.id)}
                      onMouseLeave={() => setHoveredNodeId(null)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 font-mono text-xs transition-all',
                        isSelected
                          ? 'border-foreground/55 bg-secondary text-foreground shadow-xs'
                          : 'border-border/80 bg-card/70 hover:border-foreground/40',
                      )}
                    >
                      <span
                        className={cn(
                          'size-1.5 shrink-0 rounded-full',
                          TONE_DOT[node.tone],
                        )}
                        aria-hidden
                      />
                      <span
                        className={cn(
                          'rounded border px-1 py-0.5 text-[10px] font-semibold leading-none',
                          STEP_PILL,
                        )}
                      >
                        Step {idx + 1}
                      </span>
                      <span className="max-w-[140px] truncate font-medium text-foreground">
                        {node.label}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Interactive Pan & Zoom Canvas (No Scrollbars) */}
          <div className="overflow-hidden rounded-2xl border bg-background/70 dark:bg-[#09090c]">
            <div
              ref={viewportRef}
              onPointerDown={handleViewportPointerDown}
              onWheel={handleViewportWheel}
              onClickCapture={(e) => {
                if (didDragRef.current) {
                  e.preventDefault();
                  e.stopPropagation();
                }
              }}
              style={{
                background:
                  'radial-gradient(62% 72% at 74% 38%, rgba(234, 40, 69, 0.11), transparent 72%), radial-gradient(48% 60% at 16% 58%, rgba(255, 255, 255, 0.03), transparent 70%)',
              }}
              className={cn(
                'relative h-[500px] w-full overflow-hidden select-none touch-none',
                isDragging ? 'cursor-grabbing' : 'cursor-grab',
              )}
            >
              {/* Subtle Observe dot grid */}
              <div
                className="pointer-events-none absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    'radial-gradient(currentColor 1px, transparent 1px)',
                  backgroundSize: '20px 20px',
                }}
              />

              {/* Transformable Stage (Pan + Zoom) */}
              <div
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: '0 0',
                }}
                className="absolute top-0 left-0 will-change-transform"
              >
                <div
                  ref={stageRef}
                  className="relative min-w-max px-8 pt-6 pb-14"
                >
                  <canvas
                    ref={canvasRef}
                    className="pointer-events-none absolute inset-0 z-[1] h-full w-full"
                  />
                  <div
                    className="relative z-[2] grid items-center gap-x-12 gap-y-5"
                    style={{
                      gridTemplateColumns: `repeat(${journey.columnCount}, minmax(194px, 222px))`,
                      gridTemplateRows: `repeat(${journey.rowCount}, minmax(94px, auto))`,
                    }}
                  >
                    {journey.nodes.map((node, idx) => {
                      const isSelected = idx === safeNodeIdx;
                      const reached =
                        progress * journey.totalMs >= node.startOffsetMs;
                      const isNeighbor =
                        !connectedNodeIds || connectedNodeIds.has(node.id);
                      return (
                        <button
                          key={node.id}
                          ref={(el) => {
                            if (el) cardRefs.current.set(node.id, el);
                            else cardRefs.current.delete(node.id);
                          }}
                          type="button"
                          onClick={() => selectNode(idx, 0)}
                          onMouseEnter={() => setHoveredNodeId(node.id)}
                          onMouseLeave={() => setHoveredNodeId(null)}
                          style={{
                            gridColumn: node.col,
                            gridRow: node.row,
                          }}
                          className={cn(
                            'group relative w-full rounded-xl border p-3 text-left transition-all duration-150 hover:-translate-y-0.5',
                            isSelected
                              ? TONE_BORDER_SELECTED[node.tone]
                              : TONE_NODE_BASE[node.tone],
                            (!reached && !isSelected) ||
                              (!isNeighbor && !node.failed)
                              ? 'opacity-45'
                              : null,
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <span
                                className={cn(
                                  'rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none',
                                  STEP_PILL,
                                )}
                              >
                                Step {idx + 1}
                              </span>
                              <NodeIcon icon={node.icon} />
                            </div>
                            <span
                              className={cn(
                                'rounded border px-1.5 py-0.5 font-mono text-xs font-semibold leading-none',
                                TONE_BADGE[node.tone],
                              )}
                            >
                              {node.statusLabel}
                            </span>
                          </div>
                          <div className="mt-2 truncate font-mono text-xs font-semibold text-foreground">
                            {node.label}
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2 font-mono text-xs text-muted-foreground">
                            <span className="truncate">{node.subtitle}</span>
                            <span
                              className={cn(
                                'shrink-0 font-semibold tabular-nums',
                                TONE_TEXT[node.tone],
                              )}
                            >
                              {formatDuration(node.durationMs)}
                            </span>
                          </div>
                          <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted/40">
                            <div
                              className={cn(
                                'h-full rounded-full',
                                TONE_BAR[node.tone],
                              )}
                              style={{
                                width: `${Math.max(3, node.sharePct)}%`,
                              }}
                            />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Bottom-left drag hint */}
              <div
                data-hud="true"
                className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-full border border-border/70 bg-card/85 px-2.5 py-1 font-mono text-[10px] text-muted-foreground backdrop-blur-xs"
              >
                Hold &amp; drag to move · Ctrl+Scroll to zoom
              </div>

              {/* Bottom-right Zoom & Fit HUD */}
              <div
                data-hud="true"
                className="absolute right-3 bottom-3 z-10 inline-flex items-center gap-0.5 rounded-full border border-border/80 bg-card/90 p-1 font-mono text-[11px] shadow-md backdrop-blur-xs"
              >
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() =>
                    setZoom((z) =>
                      Math.max(0.45, Math.round((z - 0.15) * 100) / 100),
                    )
                  }
                  className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <MinusIcon className="size-3" />
                </button>
                <span className="min-w-10 text-center text-foreground tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() =>
                    setZoom((z) =>
                      Math.min(1.6, Math.round((z + 0.15) * 100) / 100),
                    )
                  }
                  className="inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <PlusIcon className="size-3" />
                </button>
                <button
                  type="button"
                  aria-label="Fit graph to view"
                  onClick={fitToView}
                  className="ml-0.5 inline-flex h-6 items-center gap-1 rounded-full border border-border/70 px-2 text-[10px] font-medium text-muted-foreground hover:bg-secondary hover:text-foreground"
                >
                  <Maximize2Icon className="size-2.5" />
                  Fit
                </button>
              </div>
            </div>

            {/* Step Navigation Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-card-header/60 px-3.5 py-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-zinc-400" />
                  Browser
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-emerald-500" />
                  200 / OK
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-amber-500" />
                  Slow (≥ 1s)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-2 rounded-full bg-[#ea2845]" />
                  Error
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safeNodeIdx === 0}
                  onClick={() => selectNode(Math.max(0, safeNodeIdx - 1), 0)}
                  className="h-7 px-2 text-xs"
                >
                  <ChevronLeftIcon className="size-3.5" /> Prev
                </Button>
                <span className="px-1.5 font-mono text-xs text-muted-foreground">
                  Step {safeNodeIdx + 1} / {journey.nodes.length}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={safeNodeIdx >= journey.nodes.length - 1}
                  onClick={() =>
                    selectNode(
                      Math.min(journey.nodes.length - 1, safeNodeIdx + 1),
                      0,
                    )
                  }
                  className="h-7 px-2 text-xs"
                >
                  Next <ChevronRightIcon className="size-3.5" />
                </Button>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Sticky Scrollable Inside Execution Sequence + Deep Inspector */}
        {selectedNode ? (
          <div className="min-w-0 overflow-hidden rounded-xl border bg-background/50 xl:sticky xl:top-4 xl:flex xl:max-h-[calc(100vh-7rem)] xl:flex-col">
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-card-header/70 px-4 py-2.5">
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span
                  className={cn(
                    'rounded border px-2 py-0.5 font-mono text-xs font-semibold',
                    STEP_PILL,
                  )}
                >
                  STEP {safeNodeIdx + 1}
                </span>
                <span className="truncate font-mono text-sm font-semibold text-foreground">
                  {selectedNode.label}
                </span>
                <span className="font-mono text-xs text-muted-foreground">
                  {selectedNode.kindLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 font-mono text-xs">
                <span className="rounded border bg-card px-2 py-0.5 text-muted-foreground">
                  From: {selectedNode.fromLabel}
                </span>
                <span className="rounded border bg-card px-2 py-0.5 font-semibold text-foreground">
                  {formatDuration(selectedNode.durationMs)}
                </span>
                <span
                  className={cn(
                    'rounded border px-2 py-0.5 font-semibold',
                    TONE_BADGE[selectedNode.tone],
                  )}
                >
                  {selectedNode.statusLabel}
                </span>
              </div>
            </div>

            <div className="min-h-0 min-w-0 flex-1 divide-y overflow-x-hidden overflow-y-auto">
              {/* Inside Execution Sequential Timeline */}
              <div className="flex min-w-0 flex-col gap-2.5 p-3.5">
                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-mono tracking-wider uppercase">
                    Inside Execution Sequence
                  </span>
                  <span className="shrink-0 font-mono tabular-nums">
                    {selectedNode.substeps.length}{' '}
                    {selectedNode.substeps.length === 1 ? 'step' : 'steps'}
                  </span>
                </div>

                {selectedNode.substeps.length === 0 ? (
                  <p className="rounded-lg border border-dashed px-3 py-5 text-center text-xs text-muted-foreground">
                    No child spans or logs were captured inside this hop.
                  </p>
                ) : (
                  <div className="relative flex max-h-[320px] min-w-0 flex-col gap-2 overflow-y-auto pr-1">
                    {selectedNode.substeps.map((sub, sIdx) => {
                      const isSubSel = sIdx === safeSubIdx;
                      const isErr = sub.tone === 'error';
                      const isWarn = sub.tone === 'warning';
                      const isLast = sIdx === selectedNode.substeps.length - 1;
                      const rightLabel = formatSubstepRightLabel(sub);
                      const nodeDur = Math.max(1, selectedNode.durationMs);
                      const relOffset = Math.max(
                        0,
                        sub.startOffsetMs - selectedNode.startOffsetMs,
                      );
                      const leftPct = Math.min(
                        92,
                        Math.round((relOffset / nodeDur) * 100),
                      );
                      const widthPct = Math.min(
                        100 - leftPct,
                        Math.max(4, sub.barPct),
                      );
                      return (
                        <div
                          key={sub.id}
                          style={{
                            paddingLeft: `${Math.min(sub.depth, 3) * 10}px`,
                          }}
                          className="flex min-w-0 items-stretch gap-2.5"
                        >
                          {/* Vertical timeline rail & circular step badge */}
                          <div className="relative flex flex-col items-center pt-2.5">
                            <span
                              className={cn(
                                'relative z-[1] inline-flex size-5.5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] font-semibold tabular-nums transition-all',
                                isErr
                                  ? 'border-[#ea2845]/75 bg-[#ea2845]/20 text-[#f25a72] shadow-[0_0_10px_-2px_rgba(234,40,69,0.55)]'
                                  : isWarn
                                    ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                                    : isSubSel
                                      ? 'border-foreground/70 bg-foreground text-background shadow-[0_0_12px_-3px_rgba(255,255,255,0.45)]'
                                      : 'border-border/90 bg-card text-muted-foreground',
                              )}
                            >
                              {sIdx + 1}
                            </span>
                            {!isLast ? (
                              <span
                                aria-hidden
                                className="mt-1.5 w-px flex-1 bg-gradient-to-b from-border/90 to-border/25"
                              />
                            ) : null}
                          </div>

                          {/* Elevated tactile step card */}
                          <button
                            type="button"
                            onClick={() => setSelectedSubIdx(sIdx)}
                            className={cn(
                              'group flex min-w-0 flex-1 flex-col gap-2 rounded-xl border px-3 py-2.5 text-left transition-all',
                              isSubSel
                                ? isErr
                                  ? 'border-[#ea2845] bg-[#ea2845]/[0.12] shadow-[0_0_20px_-6px_rgba(234,40,69,0.55)]'
                                  : 'border-foreground/35 bg-card shadow-[0_8px_20px_-12px_rgba(0,0,0,0.75)]'
                                : isErr
                                  ? 'border-[#ea2845]/45 bg-[#ea2845]/[0.07] hover:border-[#ea2845]/75 hover:bg-[#ea2845]/[0.1]'
                                  : isWarn
                                    ? 'border-amber-500/35 bg-amber-500/[0.045] hover:border-amber-400/60'
                                    : 'border-border/70 bg-card/65 hover:border-foreground/25 hover:bg-card',
                            )}
                          >
                            {/* Top row: Icon + Kind + Offset | Right-aligned Duration/Status */}
                            <div className="flex min-w-0 items-center justify-between gap-2">
                              <div className="flex min-w-0 items-center gap-1.5">
                                <span
                                  className={cn(
                                    'inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold leading-none',
                                    isErr || isWarn
                                      ? TONE_BADGE[sub.tone]
                                      : 'border-border/80 bg-secondary/75 text-foreground/80',
                                  )}
                                >
                                  <SubstepKindIcon kind={sub.kind} />
                                  <span>{sub.kind}</span>
                                </span>
                                <span className="shrink-0 font-mono text-[11px] text-muted-foreground tabular-nums">
                                  +{formatDuration(sub.startOffsetMs)}
                                </span>
                                {sub.isFocused ? (
                                  <span className="shrink-0 rounded-md border border-[#ea2845]/60 bg-[#ea2845]/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#f25a72] leading-none">
                                    Selected log
                                  </span>
                                ) : null}
                              </div>
                              <span
                                className={cn(
                                  'shrink-0 font-mono text-[11px] font-semibold tabular-nums',
                                  isErr
                                    ? 'text-[#f25a72]'
                                    : isWarn
                                      ? 'text-amber-400'
                                      : sub.kind === 'HTTP OUT' ||
                                          sub.kind === 'PG SQL'
                                        ? 'text-emerald-400'
                                        : 'text-muted-foreground',
                                )}
                              >
                                {rightLabel}
                              </span>
                            </div>

                            {/* Middle row: Title */}
                            <div
                              className={cn(
                                'truncate font-mono text-xs font-medium',
                                isErr ? 'text-[#f25a72]' : 'text-foreground',
                              )}
                            >
                              {sub.title}
                            </div>

                            {/* Bottom row: Mini offset+duration waterfall track + source file */}
                            <div className="flex min-w-0 items-center gap-2">
                              <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-muted/40">
                                <div
                                  className={cn(
                                    'absolute top-0 bottom-0 rounded-full transition-all',
                                    isErr
                                      ? 'bg-[#ea2845]'
                                      : isWarn
                                        ? 'bg-amber-500'
                                        : sub.kind === 'HTTP OUT' ||
                                            sub.kind === 'PG SQL'
                                          ? 'bg-emerald-500/80'
                                          : 'bg-zinc-400/70',
                                  )}
                                  style={{
                                    left: `${leftPct}%`,
                                    width: `${widthPct}%`,
                                  }}
                                />
                              </div>
                              {sub.sourceBasename ? (
                                <span className="max-w-[145px] shrink-0 truncate font-mono text-[10px] text-muted-foreground">
                                  {sub.sourceBasename}
                                </span>
                              ) : null}
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Deep Action Inspector */}
              <div className="flex min-w-0 flex-col gap-3 p-3.5">
                {selectedSub ? (
                  <>
                    <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
                          Step {safeSubIdx + 1} of{' '}
                          {selectedNode.substeps.length} · {selectedSub.kind} ·
                          +{formatDuration(selectedSub.startOffsetMs)}
                        </div>
                        <h4 className="mt-0.5 truncate font-mono text-sm font-semibold text-foreground">
                          {selectedSub.title}
                        </h4>
                      </div>
                      <span
                        className={cn(
                          'shrink-0 rounded-md border px-2 py-0.5 font-mono text-xs font-semibold',
                          TONE_BADGE[selectedSub.tone],
                        )}
                      >
                        {selectedSub.badge}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                      <div className="min-w-0 rounded-xl border bg-card/70 p-2.5">
                        <div className="text-muted-foreground">
                          Target / Operation
                        </div>
                        <div className="mt-0.5 font-mono break-all text-foreground">
                          {selectedSub.target}
                        </div>
                      </div>
                      <div className="min-w-0 rounded-xl border bg-card/70 p-2.5">
                        <div className="text-muted-foreground">
                          Outcome / Result
                        </div>
                        <div className="mt-0.5 font-mono break-all text-foreground">
                          {selectedSub.outcome}
                        </div>
                      </div>
                    </div>

                    {selectedSub.sourceLocation ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border bg-card/70 px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <span className="text-muted-foreground">
                            Source:{' '}
                          </span>
                          <span className="font-mono break-all text-foreground">
                            {selectedSub.sourceLocation}
                          </span>
                        </div>
                        <CopyButton
                          value={selectedSub.sourceLocation}
                          label="Copy source path"
                        />
                      </div>
                    ) : null}

                    {selectedSub.log ? (
                      <div className="flex items-center justify-between gap-2 rounded-xl border bg-card/70 px-3 py-2 font-mono text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className={cn(
                              'shrink-0 rounded border px-1.5 py-0.5 font-semibold',
                              TONE_BADGE[selectedSub.tone],
                            )}
                          >
                            {(selectedSub.log.level ?? 'log').toUpperCase()}
                          </span>
                          <span className="break-words text-foreground">
                            {selectedSub.log.text}
                          </span>
                        </div>
                        <span className="shrink-0 text-muted-foreground">
                          +{formatDuration(selectedSub.log.offsetMs)}
                        </span>
                      </div>
                    ) : null}

                    {selectedSub.sql ? (
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
                            SQL statement · parameters stripped by agent
                          </span>
                          <CopyButton
                            value={selectedSub.sql}
                            label="Copy SQL statement"
                          />
                        </div>
                        <SqlBlock value={selectedSub.sql} />
                      </div>
                    ) : null}

                    {selectedSub.codeFrames &&
                    selectedSub.codeFrames.length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        <span className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
                          Source Code
                        </span>
                        <CodeFrameList
                          frames={selectedSub.codeFrames}
                          topMarker={
                            selectedSub.codeFrameTopMarker ?? 'Logged at'
                          }
                          tone={selectedSub.codeFrameTone ?? 'error'}
                        />
                      </div>
                    ) : null}

                    {selectedSub.tags &&
                    Object.keys(selectedSub.tags).length > 0 ? (
                      <div className="flex flex-col gap-1.5">
                        <span className="font-mono text-xs tracking-wider text-muted-foreground uppercase">
                          Attributes & Tags
                        </span>
                        <div className="rounded-xl border bg-card/70 px-3.5 py-1.5">
                          <RecordList record={selectedSub.tags} />
                        </div>
                      </div>
                    ) : null}
                  </>
                ) : (
                  <p className="py-6 text-center text-xs text-muted-foreground">
                    Select an execution step above to inspect its details.
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
