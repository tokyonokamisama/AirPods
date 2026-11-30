/**
 * Headphone model catalog.
 *
 * IMPORTANT – honesty rules for identification:
 *  - `hardware`/`name` text matches are evidence, but `name` is user-renameable ("小白的耳机").
 *  - Apple Bluetooth product IDs (0x20xx) and Apple model numbers (A####) come from public
 *    community reverse-engineering and Apple's "Identify your AirPods" support pages. Codes
 *    marked `verified: false` are less certain and never yield more than "low" confidence.
 *  - If nothing matches we say "未知设备". We never guess a generation from a bare "AirPods" name.
 */

export type DeviceForm = 'stem' | 'stem-pro' | 'over-ear' | 'on-ear' | 'in-ear' | 'buds-case' | 'wired' | 'generic';

export interface ModelInfo {
  id: string;
  name: string;
  brand: 'Apple' | 'Beats' | 'Sony' | 'Bose' | 'Redmi' | 'Xiaomi' | 'Other';
  family: 'airpods' | 'airpods-pro' | 'airpods-max' | 'earpods' | 'beats' | 'sony' | 'bose' | 'bluetooth' | 'wired' | 'unknown';
  form: DeviceForm;
  /** Bluetooth product IDs (hex, lowercase, no 0x). */
  pids?: string[];
  /** Apple model numbers. */
  modelNumbers?: string[];
  verified: boolean;
  /** Default illustration color. */
  color: string;
  /** Stage spotlight colour for third-party colourways (otherwise the chart colour is used). */
  glow?: string;
  /** Official product photo (public/products/), when one exists for this model's look. */
  photo?: string;
}

export const MODELS: ModelInfo[] = [
  { id: 'airpods-1', name: 'AirPods（第一代）', brand: 'Apple', family: 'airpods', form: 'stem', pids: ['2002'], modelNumbers: ['A1523', 'A1722'], verified: true, color: '#f2f2f4', photo: 'airpods-2' },
  { id: 'airpods-2', name: 'AirPods（第二代）', brand: 'Apple', family: 'airpods', form: 'stem', pids: ['200f'], modelNumbers: ['A2031', 'A2032'], verified: true, color: '#f2f2f4', photo: 'airpods-2' },
  { id: 'airpods-3', name: 'AirPods（第三代）', brand: 'Apple', family: 'airpods', form: 'stem', pids: ['2013'], modelNumbers: ['A2564', 'A2565'], verified: true, color: '#f2f2f4', photo: 'airpods-3' },
  { id: 'airpods-4', name: 'AirPods 4', brand: 'Apple', family: 'airpods', form: 'stem', pids: ['2019'], modelNumbers: ['A3050', 'A3053', 'A3054'], verified: false, color: '#f2f2f4', photo: 'airpods-4' },
  { id: 'airpods-4-anc', name: 'AirPods 4（主动降噪款）', brand: 'Apple', family: 'airpods', form: 'stem', pids: ['201b'], modelNumbers: ['A3055', 'A3056', 'A3057'], verified: false, color: '#f2f2f4', photo: 'airpods-4' },
  { id: 'airpods-5', name: 'AirPods 5', brand: 'Apple', family: 'airpods', form: 'stem', verified: false, color: '#f2f2f4', photo: 'airpods-5' },
  { id: 'airpods-pro-1', name: 'AirPods Pro（第一代）', brand: 'Apple', family: 'airpods-pro', form: 'stem-pro', pids: ['200e'], modelNumbers: ['A2083', 'A2084'], verified: true, color: '#f2f2f4', photo: 'airpods-pro-2' },
  { id: 'airpods-pro-2', name: 'AirPods Pro（第二代）', brand: 'Apple', family: 'airpods-pro', form: 'stem-pro', pids: ['2014'], modelNumbers: ['A2698', 'A2699', 'A2931'], verified: true, color: '#f2f2f4', photo: 'airpods-pro-2' },
  { id: 'airpods-pro-2-usbc', name: 'AirPods Pro（第二代，USB‑C）', brand: 'Apple', family: 'airpods-pro', form: 'stem-pro', pids: ['2024'], modelNumbers: ['A3047', 'A3048', 'A3049'], verified: true, color: '#f2f2f4', photo: 'airpods-pro-2' },
  { id: 'airpods-pro-3', name: 'AirPods Pro 3', brand: 'Apple', family: 'airpods-pro', form: 'stem-pro', pids: ['2027'], verified: false, color: '#f2f2f4', photo: 'airpods-pro-3' },
  { id: 'airpods-max', name: 'AirPods Max', brand: 'Apple', family: 'airpods-max', form: 'over-ear', pids: ['200a'], modelNumbers: ['A2096'], verified: true, color: '#c9c4bd' },
  { id: 'airpods-max-usbc', name: 'AirPods Max（USB‑C）', brand: 'Apple', family: 'airpods-max', form: 'over-ear', pids: ['201f'], modelNumbers: ['A3184'], verified: false, color: '#c9c4bd' },
  { id: 'airpods-max-2', name: 'AirPods Max 2', brand: 'Apple', family: 'airpods-max', form: 'over-ear', verified: false, color: '#c9c4bd' },
  { id: 'earpods', name: 'EarPods', brand: 'Apple', family: 'earpods', form: 'wired', verified: true, color: '#f5f5f7' },
  { id: 'beats-powerbeats3', name: 'Powerbeats3', brand: 'Beats', family: 'beats', form: 'in-ear', pids: ['2003'], verified: true, color: '#2b2b2e' },
  { id: 'beats-x', name: 'BeatsX', brand: 'Beats', family: 'beats', form: 'in-ear', pids: ['2005'], verified: true, color: '#2b2b2e' },
  { id: 'beats-solo3', name: 'Beats Solo3', brand: 'Beats', family: 'beats', form: 'on-ear', pids: ['2006'], verified: true, color: '#c2272d' },
  { id: 'beats-studio3', name: 'Beats Studio3', brand: 'Beats', family: 'beats', form: 'over-ear', pids: ['2009'], verified: true, color: '#2b2b2e' },
  { id: 'beats-powerbeats-pro', name: 'Powerbeats Pro', brand: 'Beats', family: 'beats', form: 'in-ear', pids: ['200b'], verified: true, color: '#2b2b2e' },
  { id: 'beats-solo-pro', name: 'Beats Solo Pro', brand: 'Beats', family: 'beats', form: 'on-ear', pids: ['200c'], verified: true, color: '#2b2b2e' },
  { id: 'beats-powerbeats4', name: 'Powerbeats', brand: 'Beats', family: 'beats', form: 'in-ear', pids: ['200d'], verified: true, color: '#2b2b2e' },
  { id: 'beats-flex', name: 'Beats Flex', brand: 'Beats', family: 'beats', form: 'in-ear', pids: ['2010'], verified: true, color: '#2b2b2e' },
  { id: 'beats-studio-buds', name: 'Beats Studio Buds', brand: 'Beats', family: 'beats', form: 'in-ear', pids: ['2011'], verified: true, color: '#c2272d' },
  { id: 'beats-fit-pro', name: 'Beats Fit Pro', brand: 'Beats', family: 'beats', form: 'in-ear', pids: ['2012'], verified: true, color: '#2b2b2e' },
  { id: 'beats-studio-buds-plus', name: 'Beats Studio Buds +', brand: 'Beats', family: 'beats', form: 'in-ear', pids: ['2016'], verified: false, color: '#d8d2c8' },
  { id: 'beats-studio-pro', name: 'Beats Studio Pro', brand: 'Beats', family: 'beats', form: 'over-ear', pids: ['2017'], verified: false, color: '#2b2b2e' },
  { id: 'beats-generic', name: 'Beats 耳机', brand: 'Beats', family: 'beats', form: 'generic', verified: true, color: '#c2272d' },
  { id: 'sony-generic', name: 'Sony 耳机', brand: 'Sony', family: 'sony', form: 'generic', verified: true, color: '#3a3a3c' },
  { id: 'bose-generic', name: 'Bose 耳机', brand: 'Bose', family: 'bose', form: 'generic', verified: true, color: '#3a3a3c' },
  { id: 'redmi-airdots-3-pro', name: 'Redmi AirDots 3 Pro', brand: 'Redmi', family: 'bluetooth', form: 'buds-case', verified: false, color: '#ece7de' },
  // Themed edition (red case, clover emblem). Official product photo from Xiaomi's product page.
  { id: 'redmi-airdots-3-pro-genshin', name: 'Redmi AirDots 3 Pro 原神版', brand: 'Redmi', family: 'bluetooth', form: 'buds-case', verified: false, color: '#d8473a', glow: '#e2583f', photo: 'redmi-airdots-3-pro-genshin' },
  { id: 'xiaomi-generic', name: '小米 / Redmi 耳机', brand: 'Xiaomi', family: 'bluetooth', form: 'buds-case', verified: true, color: '#ece7de' },
  { id: 'bluetooth-generic', name: '其他蓝牙耳机', brand: 'Other', family: 'bluetooth', form: 'generic', verified: true, color: '#8e8e93' },
  { id: 'wired-generic', name: '其他有线耳机', brand: 'Other', family: 'wired', form: 'wired', verified: true, color: '#8e8e93' },
  { id: 'unknown', name: '未知设备', brand: 'Other', family: 'unknown', form: 'generic', verified: true, color: '#8e8e93' },
];

export const MODEL_BY_ID: Record<string, ModelInfo> = Object.fromEntries(MODELS.map((m) => [m.id, m]));

/**
 * AirPods Max shell colours. The first five have official Apple product photos
 * (public/products/airpods-max-<id>.webp, from apple.com/airpods/compare); the remaining
 * first-generation colours have no current official photo and fall back to the illustration.
 */
export const MAX_COLORS = [
  { id: 'midnight', name: '午夜色', shell: '#3b4150', cushion: '#2b303b', accent: '#252933', photo: true , glow: '#7186c4' },
  { id: 'starlight', name: '星光色', shell: '#e3dccf', cushion: '#f3eee4', accent: '#cbc2b1', photo: true , glow: '#e9d8b4' },
  { id: 'blue', name: '蓝色', shell: '#7f9bbd', cushion: '#bccce0', accent: '#6681a3', photo: true , glow: '#7aa7e0' },
  { id: 'purple', name: '紫色', shell: '#b8a7c9', cushion: '#ddd2e8', accent: '#9e8bb1', photo: true , glow: '#b39ae6' },
  { id: 'orange', name: '橙色', shell: '#e8a77f', cushion: '#f3cfb6', accent: '#d08d63', photo: true , glow: '#f2a06c' },
  { id: 'space-gray', name: '深空灰', shell: '#5b5d61', cushion: '#3a3b3e', accent: '#2c2d30', photo: false , glow: '#8d93a0' },
  { id: 'silver', name: '银色', shell: '#d9d7d2', cushion: '#f1efe9', accent: '#bdbbb5', photo: false , glow: '#d9dbe0' },
  { id: 'sky-blue', name: '天蓝色', shell: '#a9bfcd', cushion: '#d9e6ea', accent: '#8aa3b2', photo: false , glow: '#93c4e2' },
  { id: 'pink', name: '粉色', shell: '#e8c4bd', cushion: '#f2d9d3', accent: '#d2a59c', photo: false , glow: '#f2b2a6' },
  { id: 'green', name: '绿色', shell: '#a7b5a0', cushion: '#d8e3cf', accent: '#8b9b84', photo: false , glow: '#a6c996' },
];

export type Confidence = 'high' | 'medium' | 'low' | 'unknown' | 'user';

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  high: '高可信度',
  medium: '中等可信度',
  low: '低可信度',
  unknown: '无法识别',
  user: '用户指定',
};

export interface Identification {
  modelId: string;
  confidence: Confidence;
  /** Human-readable evidence list, shown in the transparency center. */
  evidence: string[];
}

interface DeviceFieldsLike {
  name?: string;
  manufacturer?: string;
  model?: string;
  hardware?: string;
  missing: boolean;
}

function normalizePid(model: string): string | null {
  const m = model.trim().toLowerCase();
  const hex = /^0x([0-9a-f]{4})$/.exec(m);
  if (hex) return hex[1];
  if (/^20[0-9a-f]{2}$/.test(m)) return m;
  if (/^\d{4,5}$/.test(m)) {
    const n = Number(m);
    if (n >= 0x2000 && n <= 0x20ff) return n.toString(16);
  }
  return null;
}

const NAME_RULES: { re: RegExp; modelId: string; specific: boolean }[] = [
  { re: /airpods\s*max\s*2/i, modelId: 'airpods-max-2', specific: true },
  { re: /airpods\s*max/i, modelId: 'airpods-max', specific: false },
  { re: /airpods\s*pro\s*3/i, modelId: 'airpods-pro-3', specific: true },
  { re: /airpods\s*pro/i, modelId: 'airpods-pro-2', specific: false },
  { re: /airpods\s*4.*(anc|降噪|noise)/i, modelId: 'airpods-4-anc', specific: true },
  { re: /airpods\s*4/i, modelId: 'airpods-4', specific: true },
  { re: /airpods\s*5/i, modelId: 'airpods-5', specific: true },
  { re: /airpods/i, modelId: 'airpods-2', specific: false },
  { re: /earpods/i, modelId: 'earpods', specific: true },
  { re: /powerbeats\s*pro/i, modelId: 'beats-powerbeats-pro', specific: true },
  { re: /studio\s*buds\s*(\+|plus)/i, modelId: 'beats-studio-buds-plus', specific: true },
  { re: /studio\s*buds/i, modelId: 'beats-studio-buds', specific: true },
  { re: /fit\s*pro/i, modelId: 'beats-fit-pro', specific: true },
  { re: /beats\s*flex/i, modelId: 'beats-flex', specific: true },
  { re: /solo\s*pro/i, modelId: 'beats-solo-pro', specific: true },
  { re: /solo\s*3/i, modelId: 'beats-solo3', specific: true },
  { re: /studio\s*3/i, modelId: 'beats-studio3', specific: true },
  { re: /studio\s*pro/i, modelId: 'beats-studio-pro', specific: true },
  { re: /beats\s*x\b/i, modelId: 'beats-x', specific: true },
  { re: /beats|powerbeats/i, modelId: 'beats-generic', specific: false },
  { re: /(airdots|redmi\s*buds)\s*3\s*pro.*(原神|genshin|可莉|klee)|(原神|genshin|可莉|klee).*(airdots|redmi\s*buds)\s*3\s*pro/i, modelId: 'redmi-airdots-3-pro-genshin', specific: true },
  { re: /(airdots|redmi\s*buds)\s*3\s*pro/i, modelId: 'redmi-airdots-3-pro', specific: true },
  { re: /(redmi|xiaomi|airdots|小米)/i, modelId: 'xiaomi-generic', specific: false },
  { re: /\b(sony|wh-?1000|wf-?1000|wf-|wh-|linkbuds)/i, modelId: 'sony-generic', specific: false },
  { re: /\b(bose|quietcomfort|qc\s?\d+|soundsport)/i, modelId: 'bose-generic', specific: false },
  { re: /(wired|有线|lightning|usb-?c\s*headphones|3\.5)/i, modelId: 'wired-generic', specific: false },
];

/**
 * Identify a model from the fields of an HKDevice string.
 * Generic-family name hits (e.g. "AirPods Pro" without generation) map to the family's
 * representative illustration but are labelled as family-only with low confidence.
 */
export function identifyDevice(d: DeviceFieldsLike): Identification {
  const evidence: string[] = [];
  if (d.missing) {
    return { modelId: 'unknown', confidence: 'unknown', evidence: ['记录中没有 device 字段'] };
  }

  let pidModel: ModelInfo | undefined;
  if (d.model) {
    const pid = normalizePid(d.model);
    const mn = d.model.trim().toUpperCase();
    pidModel = MODELS.find((m) => (pid && m.pids?.includes(pid)) || m.modelNumbers?.includes(mn));
    if (pidModel) {
      evidence.push(`型号字段 model=${d.model} 对应 ${pidModel.name}${pidModel.verified ? '' : '（代码映射未经充分验证）'}`);
    } else {
      evidence.push(`型号字段 model=${d.model}（不在已知映射表中）`);
    }
  }

  let nameModel: ModelInfo | undefined;
  let nameSpecific = false;
  let nameFrom = '';
  for (const field of ['hardware', 'name'] as const) {
    const v = d[field];
    if (!v) continue;
    const rule = NAME_RULES.find((r) => r.re.test(v));
    if (rule) {
      nameModel = MODEL_BY_ID[rule.modelId];
      nameSpecific = rule.specific;
      nameFrom = field;
      evidence.push(`${field === 'hardware' ? '硬件字段' : '设备名称'}包含「${v.replace(/[^\p{L}\p{N}\s+-]/gu, '').slice(0, 40)}」`);
      break;
    }
  }

  if (pidModel && nameModel) {
    if (pidModel.family === nameModel.family) {
      return { modelId: pidModel.id, confidence: pidModel.verified ? 'high' : 'medium', evidence: [...evidence, '型号代码与名称一致'] };
    }
    return {
      modelId: pidModel.id,
      confidence: pidModel.verified ? 'medium' : 'low',
      evidence: [...evidence, '型号代码与名称不一致，以型号代码为准（名称可能被用户修改）'],
    };
  }
  if (pidModel) return { modelId: pidModel.id, confidence: pidModel.verified ? 'medium' : 'low', evidence };

  if (nameModel) {
    if (!nameSpecific) {
      // Family only, e.g. "AirPods Pro" → we know the family, not the generation.
      const familyRep: Record<string, string> = {
        'airpods-max': 'airpods-max',
        'airpods-pro': 'airpods-pro-2',
        airpods: 'airpods-2',
      };
      const rep = familyRep[nameModel.family] ?? nameModel.id;
      return {
        modelId: rep,
        confidence: 'low',
        evidence: [...evidence, nameModel.family.startsWith('airpods') ? '仅能确定产品系列，无法确定具体代数' : '仅能确定品牌/类别'],
      };
    }
    return { modelId: nameModel.id, confidence: nameFrom === 'hardware' ? 'high' : 'medium', evidence };
  }

  if (d.manufacturer && /apple/i.test(d.manufacturer)) {
    evidence.push('制造商为 Apple，但无法确定型号');
    return { modelId: 'unknown', confidence: 'unknown', evidence };
  }
  if (d.name || d.manufacturer) {
    evidence.push('有设备名称但未匹配已知型号');
    return { modelId: 'bluetooth-generic', confidence: 'low', evidence };
  }
  return { modelId: 'unknown', confidence: 'unknown', evidence: [...evidence, '设备字段中没有可识别的信息'] };
}

/** "Family only" display name, used when confidence is low (so we don't claim a generation). */
export function honestModelName(modelId: string, confidence: Confidence): string {
  const m = MODEL_BY_ID[modelId] ?? MODEL_BY_ID.unknown;
  if (confidence === 'low' || confidence === 'unknown') {
    if (m.family === 'airpods') return 'AirPods（代数未知）';
    if (m.family === 'airpods-pro') return 'AirPods Pro（代数未知）';
    if (m.family === 'airpods-max') return 'AirPods Max';
  }
  return m.name;
}

/**
 * Official product photo for a device, or null when the illustration should be used.
 *
 * Rule: a photo is shown only when it depicts the right product. Unknown devices and
 * "AirPods（代数未知）" (generation can't be told; AirPods 2/3/4 look different) use the
 * illustration. For AirPods Pro / AirPods Max the family look is shared, so a family-level
 * identification may use the family photo. AirPods (1st gen) shares the 2nd-gen design and
 * AirPods Pro (1st gen) is shown with the closely matching AirPods Pro 2 photo.
 */
export function productPhoto(modelId: string, confidence: Confidence | string | undefined, maxColor?: string): string | null {
  const m = MODEL_BY_ID[modelId];
  if (!m || confidence === 'unknown') return null;
  const familyOnly = confidence === 'low';
  if (m.family === 'airpods-max') {
    const c = MAX_COLORS.find((x) => x.id === (maxColor ?? 'midnight'));
    return c?.photo ? `airpods-max-${c.id}` : null;
  }
  if (familyOnly && m.family === 'airpods') return null;
  return m.photo ?? null;
}
