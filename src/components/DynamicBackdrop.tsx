import { useEffect, useRef } from 'react';

export type BackdropTheme =
  | 'hero'
  | 'planning'
  | 'route'
  | 'expenses'
  | 'analytics'
  | 'settlement'
  | 'footer';

interface ThemePalette {
  top: [number, number, number];
  mid: [number, number, number];
  bottom: [number, number, number];
  orbA: [number, number, number];
  orbB: [number, number, number];
  orbC: [number, number, number];
  routeOpacity: number;
}

const PALETTES: Record<BackdropTheme, ThemePalette> = {
  hero: {
    top: [6, 13, 31],
    mid: [17, 26, 56],
    bottom: [11, 17, 36],
    orbA: [249, 115, 22], // warm orange dusk
    orbB: [56, 189, 248], // horizon cyan
    orbC: [245, 158, 11], // amber flare
    routeOpacity: 0.16,
  },
  planning: {
    top: [9, 16, 40],
    mid: [23, 28, 68],
    bottom: [12, 18, 42],
    orbA: [99, 102, 241], // indigo
    orbB: [59, 130, 246], // blue
    orbC: [168, 85, 247], // purple
    routeOpacity: 0.18,
  },
  route: {
    top: [6, 19, 34],
    mid: [11, 34, 56],
    bottom: [7, 20, 36],
    orbA: [14, 165, 233], // sky
    orbB: [249, 115, 22], // waypoint orange
    orbC: [20, 184, 166], // teal contour
    routeOpacity: 0.28,
  },
  expenses: {
    top: [5, 22, 26],
    mid: [9, 41, 44],
    bottom: [7, 24, 29],
    orbA: [16, 185, 129], // emerald
    orbB: [245, 158, 11], // warm neutral gold
    orbC: [20, 184, 166], // deep teal
    routeOpacity: 0.15,
  },
  analytics: {
    top: [11, 14, 38],
    mid: [27, 22, 66],
    bottom: [9, 20, 44],
    orbA: [139, 92, 246], // violet
    orbB: [6, 182, 212], // cyan
    orbC: [59, 130, 246], // cobalt
    routeOpacity: 0.2,
  },
  settlement: {
    top: [8, 14, 32],
    mid: [28, 22, 40],
    bottom: [9, 14, 28],
    orbA: [234, 88, 12], // amber-orange
    orbB: [16, 185, 129], // settled emerald
    orbC: [245, 158, 11], // gold
    routeOpacity: 0.18,
  },
  footer: {
    top: [5, 8, 18],
    mid: [10, 15, 30],
    bottom: [4, 7, 15],
    orbA: [234, 88, 12],
    orbB: [56, 189, 248],
    orbC: [99, 102, 241],
    routeOpacity: 0.1,
  },
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  from: [number, number, number],
  to: [number, number, number],
  t: number
): [number, number, number] {
  return [
    Math.round(lerp(from[0], to[0], t)),
    Math.round(lerp(from[1], to[1], t)),
    Math.round(lerp(from[2], to[2], t)),
  ];
}

function rgbStr(c: [number, number, number], alpha?: number): string {
  if (alpha !== undefined) {
    return `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
  }
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

interface DynamicBackdropProps {
  activeTheme?: BackdropTheme;
}

/**
 * GPU-composited scroll-responsive atmospheric canvas.
 * Updates DOM CSS variables inside requestAnimationFrame so scrolling never triggers React re-renders.
 */
export function DynamicBackdrop({ activeTheme = 'hero' }: DynamicBackdropProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const orbARef = useRef<HTMLDivElement | null>(null);
  const orbBRef = useRef<HTMLDivElement | null>(null);
  const orbCRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const targetThemeRef = useRef<BackdropTheme>(activeTheme);

  useEffect(() => {
    targetThemeRef.current = activeTheme;
  }, [activeTheme]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let current: ThemePalette = {
      ...PALETTES[targetThemeRef.current],
    };
    let scrollProgress = 0;
    let targetScrollProgress = 0;
    let rafId = 0;
    let running = true;

    const computeScrollProgress = () => {
      const doc = document.documentElement;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      targetScrollProgress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    };

    // Observe [data-bg-theme] sections so scroll position drives theme transitions smoothly
    const visibilityScores = new Map<Element, number>();
    const pickVisibleTheme = () => {
      const sections = Array.from(document.querySelectorAll('[data-bg-theme]'));
      if (sections.length === 0) return;

      const viewportMid = window.innerHeight * 0.42;
      let bestTheme: BackdropTheme | null = null;
      let bestDistance = Infinity;

      for (const sec of sections) {
        const rect = sec.getBoundingClientRect();
        // Check if viewport midpoint falls inside or close to this section
        const center = rect.top + rect.height / 2;
        const dist =
          viewportMid >= rect.top && viewportMid <= rect.bottom
            ? 0
            : Math.min(Math.abs(rect.top - viewportMid), Math.abs(center - viewportMid));
        const themeAttr = sec.getAttribute('data-bg-theme') as BackdropTheme | null;
        if (themeAttr && PALETTES[themeAttr] && dist < bestDistance) {
          bestDistance = dist;
          bestTheme = themeAttr;
        }
      }

      if (bestTheme) {
        targetThemeRef.current = bestTheme;
      }
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          visibilityScores.set(entry.target, entry.intersectionRatio);
        }
        pickVisibleTheme();
      },
      { threshold: [0, 0.15, 0.35, 0.6, 0.85] }
    );

    const observeAllSections = () => {
      observer.disconnect();
      visibilityScores.clear();
      const sections = document.querySelectorAll('[data-bg-theme]');
      sections.forEach((sec) => observer.observe(sec));
      pickVisibleTheme();
    };

    observeAllSections();
    computeScrollProgress();

    const mutationObserver = new MutationObserver(() => {
      observeAllSections();
    });
    mutationObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['data-bg-theme'],
    });

    const onScroll = () => {
      computeScrollProgress();
      pickVisibleTheme();
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });

    const tick = () => {
      if (!running) return;
      const target = PALETTES[targetThemeRef.current] || PALETTES.hero;
      const ease = prefersReduced ? 1 : 0.065;

      current = {
        top: lerpRgb(current.top, target.top, ease),
        mid: lerpRgb(current.mid, target.mid, ease),
        bottom: lerpRgb(current.bottom, target.bottom, ease),
        orbA: lerpRgb(current.orbA, target.orbA, ease),
        orbB: lerpRgb(current.orbB, target.orbB, ease),
        orbC: lerpRgb(current.orbC, target.orbC, ease),
        routeOpacity: lerp(current.routeOpacity, target.routeOpacity, ease),
      };

      scrollProgress = prefersReduced
        ? targetScrollProgress
        : lerp(scrollProgress, targetScrollProgress, 0.09);

      el.style.background = `linear-gradient(155deg, ${rgbStr(current.top)} 0%, ${rgbStr(
        current.mid
      )} 52%, ${rgbStr(current.bottom)} 100%)`;

      const shiftX = prefersReduced ? 0 : Math.sin(scrollProgress * Math.PI * 1.4) * 55;
      const shiftY = prefersReduced ? 0 : -scrollProgress * 65;

      if (orbARef.current) {
        orbARef.current.style.background = `radial-gradient(circle at center, ${rgbStr(
          current.orbA,
          0.32
        )} 0%, ${rgbStr(current.orbA, 0.08)} 45%, transparent 72%)`;
        orbARef.current.style.transform = `translate3d(${shiftX.toFixed(1)}px, ${shiftY.toFixed(
          1
        )}px, 0)`;
      }

      if (orbBRef.current) {
        orbBRef.current.style.background = `radial-gradient(circle at center, ${rgbStr(
          current.orbB,
          0.26
        )} 0%, ${rgbStr(current.orbB, 0.06)} 48%, transparent 74%)`;
        orbBRef.current.style.transform = `translate3d(${(-shiftX * 0.85).toFixed(1)}px, ${(
          scrollProgress * 48
        ).toFixed(1)}px, 0)`;
      }

      if (orbCRef.current) {
        orbCRef.current.style.background = `radial-gradient(circle at center, ${rgbStr(
          current.orbC,
          0.22
        )} 0%, ${rgbStr(current.orbC, 0.04)} 48%, transparent 72%)`;
        orbCRef.current.style.transform = `translate3d(${(shiftX * 0.5).toFixed(1)}px, ${(
          -scrollProgress * 36
        ).toFixed(1)}px, 0)`;
      }

      if (gridRef.current) {
        gridRef.current.style.opacity = current.routeOpacity.toFixed(3);
        if (!prefersReduced) {
          gridRef.current.style.transform = `translate3d(0, ${(-scrollProgress * 38).toFixed(
            1
          )}px, 0)`;
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      running = false;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      observer.disconnect();
      mutationObserver.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      className="ts-backdrop-layer fixed inset-0 z-0 pointer-events-none overflow-hidden"
      style={{
        background: 'linear-gradient(155deg, rgb(6,13,31) 0%, rgb(17,26,56) 52%, rgb(11,17,36) 100%)',
      }}
    >
      {/* Ambient Parallax Radial Lighting Meshes */}
      <div
        ref={orbARef}
        className="ts-orb-animate absolute -top-44 -left-32 w-[680px] h-[680px] rounded-full blur-3xl"
      />
      <div
        ref={orbBRef}
        className="absolute top-[28%] -right-40 w-[720px] h-[720px] rounded-full blur-3xl"
      />
      <div
        ref={orbCRef}
        className="ts-orb-animate absolute -bottom-48 left-[22%] w-[640px] h-[640px] rounded-full blur-3xl"
        style={{ animationDelay: '-7s' }}
      />

      {/* Topographic Contours & Glowing Route Vector Network */}
      <div
        ref={gridRef}
        className="absolute inset-x-0 -top-20 h-[125vh] transition-opacity duration-500"
        style={{ opacity: 0.16 }}
      >
        <svg
          className="w-full h-full"
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          fill="none"
        >
          <defs>
            <pattern id="ts-coord-grid" width="72" height="72" patternUnits="userSpaceOnUse">
              <path
                d="M 72 0 L 0 0 0 72"
                stroke="rgba(148, 163, 184, 0.14)"
                strokeWidth="0.7"
              />
            </pattern>
            <linearGradient id="ts-route-glow" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#fb923c" stopOpacity="0.1" />
              <stop offset="50%" stopColor="#38bdf8" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0.2" />
            </linearGradient>
          </defs>

          <rect width="1440" height="900" fill="url(#ts-coord-grid)" />

          {/* Topographic Elevation Curves */}
          <path
            d="M-80 620 C 210 520, 420 710, 740 580 C 1030 460, 1240 610, 1520 490"
            stroke="rgba(148, 163, 184, 0.24)"
            strokeWidth="1.2"
          />
          <path
            d="M-60 680 C 250 580, 470 760, 790 640 C 1070 530, 1280 660, 1520 560"
            stroke="rgba(148, 163, 184, 0.16)"
            strokeWidth="1"
          />
          <path
            d="M-40 240 C 240 310, 520 140, 860 230 C 1130 300, 1300 180, 1500 220"
            stroke="rgba(56, 189, 248, 0.2)"
            strokeWidth="1"
          />

          {/* Glowing Multi-Stop Route Arc */}
          <path
            className="ts-route-flow"
            d="M 110 700 Q 380 490 640 520 T 1020 330 T 1340 190"
            stroke="url(#ts-route-glow)"
            strokeWidth="2"
            strokeLinecap="round"
          />

          {/* Waypoint Nodes */}
          {[
            { cx: 110, cy: 700, c: '#fb923c' },
            { cx: 430, cy: 525, c: '#38bdf8' },
            { cx: 640, cy: 520, c: '#fb923c' },
            { cx: 1020, cy: 330, c: '#34d399' },
            { cx: 1340, cy: 190, c: '#38bdf8' },
          ].map((pt, i) => (
            <g key={i}>
              <circle cx={pt.cx} cy={pt.cy} r="10" fill={pt.c} fillOpacity="0.16" />
              <circle cx={pt.cx} cy={pt.cy} r="3.5" fill={pt.c} fillOpacity="0.85" />
            </g>
          ))}
        </svg>
      </div>

      {/* Subtle Atmospheric Grain Overlay */}
      <div
        className="absolute inset-0 opacity-[0.035] mix-blend-overlay"
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")",
        }}
      />
    </div>
  );
}
