/**
 * Original vector illustrations of headphone FORMS (not product photos, no logos).
 * When the model is uncertain we draw the generic form for the family instead of a
 * specific product — never a wrong model.
 */
import { motion } from 'motion/react';
import { useId, useState, type CSSProperties, forwardRef } from 'react';
import { MAX_COLORS, MODEL_BY_ID, productPhoto, type DeviceForm } from '../engine/catalog';

export function productPhotoUrl(name: string): string {
  return `${import.meta.env.BASE_URL}products/${name}.webp`;
}

/** URL of the official product photo for a device, or null when the illustration is used. */
export function photoUrlFor(modelId: string, confidence?: string, maxColor?: string): string | null {
  const p = productPhoto(modelId, confidence, maxColor);
  return p ? productPhotoUrl(p) : null;
}

interface ArtProps {
  modelId: string;
  /** Shell colour for over-ear (AirPods Max colour id) */
  maxColor?: string;
  /** Tint for generic/in-ear forms. */
  tint?: string;
  size?: number | string;
  float?: boolean;
  className?: string;
  style?: CSSProperties;
  confidence?: string;
}

function sid(id: string) {
  return id.replace(/[^a-zA-Z0-9]/g, '');
}

export function formFor(modelId: string, confidence?: string): DeviceForm {
  const m = MODEL_BY_ID[modelId] ?? MODEL_BY_ID.unknown;
  if (confidence === 'unknown') return 'generic';
  return m.form;
}

export const DeviceArt = forwardRef<SVGSVGElement, ArtProps>(function DeviceArt({ modelId, maxColor, tint, size = 220, float, className, style, confidence }, ref) {
  const id = sid(useId());
  const form = formFor(modelId, confidence);
  const model = MODEL_BY_ID[modelId] ?? MODEL_BY_ID.unknown;
  const photo = photoUrlFor(modelId, confidence, maxColor);
  // If the bundled photo is missing (e.g. public/products/ removed), fall back to the illustration.
  const [failed, setFailed] = useState<string | null>(null);
  if (photo && failed !== photo) {
    const img = (
      <img
        src={photo}
        alt={`${model.name}`}
        width={typeof size === 'number' ? size : undefined}
        height={typeof size === 'number' ? size : undefined}
        draggable={false}
        decoding="async"
        onError={() => setFailed(photo)}
        className={className}
        style={{ width: size, height: size, objectFit: 'contain', filter: 'drop-shadow(0 18px 28px rgba(0,0,0,0.28))', ...style }}
      />
    );
    if (!float) return img;
    return (
      <motion.div className="inline-block" animate={{ y: [0, -8, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}>
        {img}
      </motion.div>
    );
  }
  const svg = (
    <svg ref={ref} xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width={size} height={size} className={className} style={style} role="img" aria-label={`${model.name} 示意图`}>
      {form === 'over-ear' && <OverEar id={id} colorId={maxColor} tint={model.family === 'airpods-max' ? undefined : tint ?? model.color} />}
      {form === 'on-ear' && <OnEar id={id} tint={tint ?? model.color} />}
      {form === 'stem' && <Stem id={id} pro={false} />}
      {form === 'stem-pro' && <Stem id={id} pro />}
      {form === 'in-ear' && <InEar id={id} tint={tint ?? model.color} />}
      {form === 'buds-case' && <BudsCase id={id} tint={tint ?? model.color} />}
      {form === 'wired' && <Wired id={id} />}
      {form === 'generic' && <Generic id={id} tint={tint ?? '#8e8e93'} unknown={modelId === 'unknown' || confidence === 'unknown'} />}
    </svg>
  );
  if (!float) return svg;
  return (
    <motion.div className="inline-block" animate={{ y: [0, -8, 0] }} transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}>
      {svg}
    </motion.div>
  );
});

function Shadow({ id, y = 214, w = 80 }: { id: string; y?: number; w?: number }) {
  return (
    <>
      <defs>
        <radialGradient id={`${id}sh`}>
          <stop offset="0" stopColor="#000" stopOpacity="0.32" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="120" cy={y} rx={w} ry="9" fill={`url(#${id}sh)`} />
    </>
  );
}

function shade(hex: string, amt: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  const f = (c: number) => Math.max(0, Math.min(255, Math.round(c + amt * 255)));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => f(c).toString(16).padStart(2, '0')).join('')}`;
}

function OverEar({ id, colorId, tint }: { id: string; colorId?: string; tint?: string }) {
  const c = MAX_COLORS.find((m) => m.id === colorId) ?? (tint ? { shell: tint, cushion: shade(tint, 0.18), accent: shade(tint, -0.12) } : MAX_COLORS[1]);
  return (
    <g>
      <defs>
        <linearGradient id={`${id}cup`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shade(c.shell, 0.14)} />
          <stop offset="0.55" stopColor={c.shell} />
          <stop offset="1" stopColor={shade(c.shell, -0.16)} />
        </linearGradient>
        <linearGradient id={`${id}band`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shade(c.cushion, 0.06)} />
          <stop offset="1" stopColor={shade(c.cushion, -0.1)} />
        </linearGradient>
        <linearGradient id={`${id}steel`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#9a9a9f" />
          <stop offset="0.5" stopColor="#e9e9ee" />
          <stop offset="1" stopColor="#8d8d92" />
        </linearGradient>
        <pattern id={`${id}mesh`} width="5" height="5" patternUnits="userSpaceOnUse">
          <rect width="5" height="5" fill={c.cushion} />
          <circle cx="2.5" cy="2.5" r="1" fill={shade(c.cushion, -0.12)} />
        </pattern>
      </defs>
      <Shadow id={id} y={218} w={96} />
      {/* steel frame */}
      <path d="M50 122 C 48 40, 192 40, 190 122" fill="none" stroke={`url(#${id}steel)`} strokeWidth="7" strokeLinecap="round" />
      {/* mesh canopy */}
      <path d="M62 108 C 66 54, 174 54, 178 108" fill="none" stroke={`url(#${id}mesh)`} strokeWidth="20" strokeLinecap="round" />
      <path d="M62 108 C 66 54, 174 54, 178 108" fill="none" stroke={shade(c.cushion, -0.2)} strokeOpacity="0.25" strokeWidth="20" strokeLinecap="round" strokeDasharray="0" />
      {/* telescoping arms */}
      <rect x="44" y="112" width="12" height="30" rx="5" fill={`url(#${id}steel)`} />
      <rect x="184" y="112" width="12" height="30" rx="5" fill={`url(#${id}steel)`} />
      {/* cushions */}
      <rect x="54" y="134" width="22" height="82" rx="11" fill={`url(#${id}mesh)`} />
      <rect x="164" y="134" width="22" height="82" rx="11" fill={`url(#${id}mesh)`} />
      {/* cups */}
      <rect x="16" y="130" width="54" height="90" rx="24" fill={`url(#${id}cup)`} />
      <rect x="170" y="130" width="54" height="90" rx="24" fill={`url(#${id}cup)`} />
      <rect x="22" y="136" width="20" height="76" rx="10" fill="#fff" opacity="0.16" />
      <rect x="176" y="136" width="20" height="76" rx="10" fill="#fff" opacity="0.16" />
      {/* crown + button */}
      <rect x="203" y="118" width="12" height="15" rx="4" fill={shade(c.shell, -0.08)} />
      <rect x="182" y="124" width="14" height="6" rx="3" fill={shade(c.shell, -0.12)} />
    </g>
  );
}

function OnEar({ id, tint }: { id: string; tint: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${id}oc`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shade(tint, 0.16)} />
          <stop offset="1" stopColor={shade(tint, -0.18)} />
        </linearGradient>
      </defs>
      <Shadow id={id} y={214} w={84} />
      <path d="M48 140 C 40 36, 200 36, 192 140" fill="none" stroke={`url(#${id}oc)`} strokeWidth="14" strokeLinecap="round" />
      <path d="M58 132 C 54 58, 186 58, 182 132" fill="none" stroke={shade(tint, -0.3)} strokeOpacity="0.35" strokeWidth="6" strokeLinecap="round" />
      <circle cx="54" cy="160" r="40" fill={`url(#${id}oc)`} />
      <circle cx="186" cy="160" r="40" fill={`url(#${id}oc)`} />
      <circle cx="54" cy="160" r="26" fill={shade(tint, -0.08)} />
      <circle cx="186" cy="160" r="26" fill={shade(tint, -0.08)} />
      <circle cx="44" cy="148" r="10" fill="#fff" opacity="0.16" />
      <circle cx="176" cy="148" r="10" fill="#fff" opacity="0.16" />
    </g>
  );
}

function Bud({ id, x, y, flip, pro }: { id: string; x: number; y: number; flip?: boolean; pro: boolean }) {
  const s = flip ? -1 : 1;
  return (
    <g transform={`translate(${x} ${y}) scale(${s} 1) rotate(${-14})`}>
      {/* stem */}
      <rect x="-9" y="10" width="18" height={pro ? 70 : 98} rx="9" fill={`url(#${id}w)`} />
      <rect x="-6" y={pro ? 72 : 100} width="12" height="6" rx="3" fill="#c9c9cf" />
      {/* head */}
      <ellipse cx="6" cy="0" rx={pro ? 34 : 30} ry={pro ? 30 : 27} fill={`url(#${id}w)`} />
      {pro && <ellipse cx="30" cy="2" rx="13" ry="17" fill="#ececf0" stroke="#d6d6dc" strokeWidth="1.5" />}
      {pro && <ellipse cx="34" cy="2" rx="6" ry="9" fill="#cfcfd5" />}
      {!pro && <ellipse cx="22" cy="-4" rx="9" ry="6" fill="#2b2b2f" opacity="0.85" />}
      <ellipse cx="-8" cy="-10" rx="12" ry="7" fill="#fff" opacity="0.9" />
      <ellipse cx="-2" cy="16" rx="4" ry="2.5" fill="#3a3a3f" opacity="0.6" />
    </g>
  );
}

function Stem({ id, pro }: { id: string; pro: boolean }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.6" stopColor="#f1f1f4" />
          <stop offset="1" stopColor="#d4d4da" />
        </linearGradient>
      </defs>
      <Shadow id={id} y={214} w={78} />
      <Bud id={id} x={84} y={78} pro={pro} />
      <Bud id={id} x={156} y={92} flip pro={pro} />
    </g>
  );
}

function InEar({ id, tint }: { id: string; tint: string }) {
  const one = (x: number, y: number, r: number) => (
    <g transform={`translate(${x} ${y}) rotate(${r})`}>
      <ellipse cx="0" cy="0" rx="38" ry="30" fill={`url(#${id}ie)`} />
      <ellipse cx="30" cy="4" rx="14" ry="16" fill={shade(tint, -0.25)} />
      <ellipse cx="34" cy="4" rx="7" ry="9" fill={shade(tint, -0.4)} />
      <ellipse cx="-12" cy="-12" rx="14" ry="7" fill="#fff" opacity="0.22" />
      <circle cx="-6" cy="4" r="7" fill={shade(tint, 0.12)} />
    </g>
  );
  return (
    <g>
      <defs>
        <linearGradient id={`${id}ie`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shade(tint, 0.18)} />
          <stop offset="1" stopColor={shade(tint, -0.16)} />
        </linearGradient>
      </defs>
      <Shadow id={id} y={206} w={80} />
      {one(84, 112, -18)}
      {one(160, 128, 200)}
    </g>
  );
}

/** True-wireless earbuds sitting in an open pebble-shaped charging case (original drawing, no logos). */
function BudsCase({ id, tint }: { id: string; tint: string }) {
  const inner = shade(tint, -0.42);
  const bud = (x: number, flip: 1 | -1) => (
    <g transform={`translate(${x} 117) scale(${flip} 1)`}>
      <ellipse cx="0" cy="0" rx="18" ry="16" fill={`url(#${id}bd)`} />
      <ellipse cx="10" cy="-2" rx="7" ry="6" fill={shade(tint, -0.1)} />
      <ellipse cx="-6" cy="-8" rx="7" ry="3.2" fill="#fff" opacity="0.4" />
    </g>
  );
  return (
    <g>
      <defs>
        <linearGradient id={`${id}bb`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shade(tint, 0.2)} />
          <stop offset="1" stopColor={shade(tint, -0.18)} />
        </linearGradient>
        <linearGradient id={`${id}bl`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={shade(tint, 0.08)} />
          <stop offset="1" stopColor={shade(tint, -0.22)} />
        </linearGradient>
        <linearGradient id={`${id}bd`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shade(tint, 0.3)} />
          <stop offset="1" stopColor={shade(tint, -0.06)} />
        </linearGradient>
        <clipPath id={`${id}bc`}>
          <rect x="0" y="0" width="240" height="124" />
        </clipPath>
      </defs>
      <Shadow id={id} y={214} w={92} />
      {/* open lid, behind */}
      <path d="M60 120 C 60 72, 88 48, 120 48 C 152 48, 180 72, 180 120 Z" fill={`url(#${id}bl)`} />
      <path d="M72 120 C 72 82, 95 62, 120 62 C 145 62, 168 82, 168 120 Z" fill={inner} opacity="0.5" />
      {/* body */}
      <path d="M62 118 H178 Q188 118 188 128 V150 C 188 186 160 204 120 204 C 80 204 52 186 52 150 V128 Q52 118 62 118 Z" fill={`url(#${id}bb)`} />
      <ellipse cx="120" cy="124" rx="60" ry="9" fill={inner} />
      <g clipPath={`url(#${id}bc)`}>
        {bud(97, 1)}
        {bud(143, -1)}
      </g>
      <path d="M58 131 H182" stroke="#fff" strokeOpacity="0.22" strokeWidth="1.5" />
      <ellipse cx="92" cy="156" rx="28" ry="9" fill="#fff" opacity="0.16" />
      <circle cx="120" cy="176" r="2.6" fill="#fff" opacity="0.85" />
    </g>
  );
}

function Wired({ id }: { id: string }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${id}wd`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#d6d6dc" />
        </linearGradient>
      </defs>
      <Shadow id={id} y={222} w={60} />
      <path d="M78 92 C 84 140, 110 150, 120 168 M162 92 C 156 140, 130 150, 120 168 M120 168 L120 214" fill="none" stroke="#e5e5ea" strokeWidth="3.2" strokeLinecap="round" />
      <rect x="114" y="176" width="12" height="26" rx="6" fill={`url(#${id}wd)`} />
      <rect x="112" y="210" width="16" height="12" rx="3" fill="#cfcfd5" />
      <ellipse cx="72" cy="66" rx="26" ry="24" fill={`url(#${id}wd)`} />
      <ellipse cx="168" cy="66" rx="26" ry="24" fill={`url(#${id}wd)`} />
      <rect x="70" y="80" width="12" height="20" rx="6" fill={`url(#${id}wd)`} />
      <rect x="158" y="80" width="12" height="20" rx="6" fill={`url(#${id}wd)`} />
      <ellipse cx="84" cy="62" rx="7" ry="5" fill="#9a9aa0" />
      <ellipse cx="156" cy="62" rx="7" ry="5" fill="#9a9aa0" />
    </g>
  );
}

function Generic({ id, tint, unknown }: { id: string; tint: string; unknown: boolean }) {
  return (
    <g>
      <defs>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={shade(tint, 0.2)} />
          <stop offset="1" stopColor={shade(tint, -0.15)} />
        </linearGradient>
      </defs>
      <Shadow id={id} y={212} w={80} />
      <path d="M50 150 V122 a70 70 0 0 1 140 0 V150" fill="none" stroke={`url(#${id}g)`} strokeWidth="12" strokeLinecap="round" />
      <rect x="34" y="132" width="46" height="70" rx="20" fill={`url(#${id}g)`} />
      <rect x="160" y="132" width="46" height="70" rx="20" fill={`url(#${id}g)`} />
      <rect x="42" y="140" width="14" height="52" rx="7" fill="#fff" opacity="0.2" />
      <rect x="168" y="140" width="14" height="52" rx="7" fill="#fff" opacity="0.2" />
      {unknown && <text x="120" y="120" textAnchor="middle" fontSize="28" fontWeight="600" fill={shade(tint, -0.1)} opacity="0.5" fontFamily="-apple-system, sans-serif">
        ?
      </text>}
    </g>
  );
}
