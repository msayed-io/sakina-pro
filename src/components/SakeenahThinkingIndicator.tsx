import { useEffect, useRef } from "react";

/**
 * SakeenahThinkingIndicator — مؤشر انتظار سكينة AI.
 *
 * النقل حرفي من المرجع المرفق `thinking-indicator-final.html`:
 *   · الكرة المجسّمة على canvas عبر `frameBraid` (شبكة أشباح + ثلاث جدائل منسوجة).
 *   · الحجم 20px، والسرعة SPEED = 2.75.
 *   · كلمة «جارٍ التفكير» بتأثير اللمعان `dar-thinking-shimmer`.
 *   · دعم prefers-reduced-motion، وإيقاف الحركة عند الإزالة، و role="status" و RTL.
 *
 * لم يُغيَّر أي رقم أو منطق أو شكل. الألوان وحدها تُقرأ من ثيم سكينة الفعلي
 * (text = لون نص رسالة المساعد، bg = لون السطح خلف المؤشر)، وتُحدَّث فور تبديل الثيم.
 */

/* ================= Config ================= */
const ORB_SIZE = 20;
const SPEED = 2.75;

const ARIA_LABEL = "جارٍ التفكير";
const WORD = "جارٍ التفكير";

/* ================= Helpers ================= */
function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v));
}
function frac(x: number) {
  return x - Math.floor(x);
}
function smooth(e: number) {
  return e * e * (3 - 2 * e);
}
function hexToRgb(hex: string) {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
}

/** Evenly distributed point on a sphere (Fibonacci lattice) */
function fibDir(i: number, n: number): [number, number, number] {
  const golden = Math.PI * (3 - Math.sqrt(5));
  const y = 1 - (2 * (i + 0.5)) / n;
  const rad = Math.sqrt(1 - y * y);
  const a = i * golden;
  return [rad * Math.cos(a), y, rad * Math.sin(a)];
}

/** 3D rotation (yaw + tilt) projected to 2D, returns [x, y, depthZ] */
function makeProj(yaw: number, tilt: number, cx: number, cy: number) {
  const st = Math.sin(tilt);
  const ct = Math.cos(tilt);
  const sy = Math.sin(yaw);
  const cyw = Math.cos(yaw);
  return (x: number, y: number, z: number): [number, number, number] => {
    const x1 = x * cyw + z * sy;
    const z1 = -x * sy + z * cyw;
    return [cx + x1, cy - (y * ct - z1 * st), y * st + z1 * ct];
  };
}

/** Blend ink/paper by depth luminance, keeps alpha */
function inkColor(white: number, alpha: number, ink: string, paper: string) {
  const w = clamp(white, 0, 1);
  const blend = Math.round((1 - w) * 255) / 255;
  const f = hexToRgb(ink);
  const b = hexToRgb(paper);
  const c = f.map((v, i) => Math.round(b[i] + (v - b[i]) * blend));
  return "rgba(" + c.join(",") + "," + alpha + ")";
}

/* ================= Orb geometry ================= */
type Dot = {
  x: number;
  y: number;
  z: number;
  r: number;
  white: number;
  a: number;
  glow: boolean;
};

function frameBraid(size: number, t: number) {
  const cx = size / 2;
  const cy = size / 2;
  const R = (size / 2) * 0.76 * (1 + 0.018 * Math.sin(t * 0.9));
  const pt = makeProj(t * 0.4, 0.3 + 0.07 * Math.sin(t * 0.35), cx, cy);
  const rs = Math.pow(size / 300, 0.6);
  const ghostN = Math.round(clamp(size * 1.2, 20, 90));
  const strandN = Math.round(clamp(size * 1.5, 28, 120));
  const turns = 3;
  const dots: Dot[] = [];

  // Ghost lattice
  for (let i = 0; i < ghostN; i++) {
    const d = fibDir(i, ghostN);
    const p = pt(d[0] * R, d[1] * R, d[2] * R);
    const gDepth = (p[2] / R + 1) / 2;
    dots.push({
      x: p[0],
      y: p[1],
      z: p[2],
      r: 0.8 * rs * (0.8 + 0.5 * gDepth),
      white: 0.78,
      a: 0.09 + 0.26 * gDepth,
      glow: false,
    });
  }

  // Three woven strands
  for (let s = 0; s < 3; s++) {
    const phase = (s / 3) * 2 * Math.PI;
    for (let i = 0; i < strandN; i++) {
      const u = (frac(i / strandN + t * 0.045) * 2 - 1) * 0.97;
      const surf = Math.sqrt(Math.max(0, 1 - u * u));
      const fade = smooth(Math.min(1, (1 - Math.abs(u)) / 0.16));
      const a = u * Math.PI * turns + phase;
      const weave = 1 + 0.075 * Math.sin(u * Math.PI * turns * 2 + phase * 2 + t * 0.8);
      const rr = surf * R * weave;
      const q = pt(Math.cos(a) * rr, u * R * weave, Math.sin(a) * rr);
      const depth = (q[2] / R + 1) / 2;
      dots.push({
        x: q[0],
        y: q[1],
        z: q[2],
        r: (1.0 + 2.0 * depth) * rs * (0.55 + 0.45 * fade),
        white: 0.55 - 0.45 * depth,
        a: fade * (0.4 + 0.6 * depth),
        glow: depth > 0.55,
      });
    }
  }

  const visible = dots.filter((d) => d.a >= 0.02);
  visible.forEach((d) => {
    d.r = Math.max(0.28, d.r);
  });
  visible.sort((a, b) => a.z - b.z);
  return { dots: visible, cx, cy, R };
}

/* ================= Orb canvas ================= */
function createThinkingOrb(ink: string, paper: string, size: number) {
  const canvas = document.createElement("canvas");
  canvas.className = "dar-thinking-orb";
  canvas.setAttribute("aria-hidden", "true");

  const ctx = canvas.getContext("2d");
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = Math.round(size * dpr);
  canvas.height = Math.round(size * dpr);

  const inkRGB = hexToRgb(ink).join(",");
  let raf = 0;
  let running = true;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function draw(seconds: number) {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    const f = frameBraid(size, seconds);

    // Soft sphere body
    const g = ctx.createRadialGradient(
      f.cx - f.R * 0.3,
      f.cy - f.R * 0.35,
      f.R * 0.05,
      f.cx,
      f.cy,
      f.R
    );
    g.addColorStop(0, "rgba(" + inkRGB + ",0.14)");
    g.addColorStop(1, "rgba(" + inkRGB + ",0.015)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(f.cx, f.cy, f.R, 0, Math.PI * 2);
    ctx.fill();

    // Hairline rim
    ctx.strokeStyle = "rgba(" + inkRGB + ",0.12)";
    ctx.lineWidth = Math.max(0.5, size / 160);
    ctx.stroke();

    // Dots (back to front)
    f.dots.forEach((d) => {
      if (d.glow) {
        ctx.fillStyle = inkColor(d.white, d.a * 0.14, ink, paper);
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = inkColor(d.white, d.a, ink, paper);
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  if (reduced) {
    draw(0.6);
    return { canvas, destroy: () => { running = false; } };
  }

  function loop(now: number) {
    if (!running) return;
    draw((now / 1000) * SPEED);
    raf = requestAnimationFrame(loop);
  }
  draw((performance.now() / 1000) * SPEED);
  raf = requestAnimationFrame(loop);

  return {
    canvas,
    destroy: () => {
      running = false;
      cancelAnimationFrame(raf);
    },
  };
}

/* ================= Theme ================= */
type ThinkingTheme = { text: string; bg: string };

const HEX6 = /^#[0-9a-fA-F]{6}$/;

/** يحوّل أي لون CSS إلى #RRGGBB (6 خانات) لأن inkColor تتوقّعها. */
function toHex6(color: string): string {
  const value = (color || "").trim();
  if (HEX6.test(value)) return value.toLowerCase();
  const short = /^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/.exec(value);
  if (short) return ("#" + short[1] + short[1] + short[2] + short[2] + short[3] + short[3]).toLowerCase();
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(value);
  if (m) {
    const c = [m[1], m[2], m[3]].map((n) => {
      const v = Math.round(parseFloat(n));
      return clamp(v, 0, 255).toString(16).padStart(2, "0");
    });
    return "#" + c.join("");
  }
  return "#ffffff"; // احتياط أخير فقط إن تعذّر تحليل اللون
}

function readVar(name: string, fallback: string): string {
  if (typeof window === "undefined") return fallback;
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

/** text = لون نص رسالة المساعد، bg = لون السطح خلف المؤشر، في الثيم الحالي. */
function readTheme(): ThinkingTheme {
  return {
    text: toHex6(readVar("--sk-label", "#2b1a10")),
    bg: toHex6(readVar("--sk-bg", "#ece7de")),
  };
}

/* ================= Indicator ================= */
export default function SakeenahThinkingIndicator({
  className = "",
}: {
  className?: string;
}) {
  const orbHostRef = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);

  // الكرة + الألوان (يُعاد البناء فور تبديل الثيم)
  useEffect(() => {
    const host = orbHostRef.current;
    if (!host) return;

    let destroyed = false;
    let destroyOrb: (() => void) | null = null;

    const build = () => {
      if (destroyed) return;
      if (destroyOrb) destroyOrb();
      host.replaceChildren();
      const theme = readTheme();
      const orb = createThinkingOrb(theme.text, theme.bg, ORB_SIZE);
      destroyOrb = orb.destroy;
      host.appendChild(orb.canvas);
      if (textRef.current) {
        textRef.current.style.setProperty("--dar-shimmer-base", "color-mix(in srgb, " + theme.text + " 50%, transparent)");
        textRef.current.style.setProperty("--dar-shimmer-highlight", theme.text);
      }
    };

    build();

    // الثيم يُبدَّل عبر data-theme على <html> — نراقبه فيتغيّر المؤشر فورًا.
    const observer = new MutationObserver(() => build());
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    return () => {
      destroyed = true;
      observer.disconnect();
      if (destroyOrb) destroyOrb();
      host.replaceChildren();
    };
  }, []);

  return (
    <span
      className={"dar-thinking-line " + className}
      dir="rtl"
      role="status"
      aria-label={ARIA_LABEL}
    >
      <span ref={orbHostRef} className="dar-thinking-orb-host" aria-hidden="true" />
      <span ref={textRef} className="dar-thinking-shimmer" data-text={WORD}>
        {WORD}
      </span>
    </span>
  );
}
