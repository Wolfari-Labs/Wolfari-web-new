import { planToolsEn } from '@/locales/plan-tools.en';
import { planToolsVi } from '@/locales/plan-tools.vi';
import { COLOR_HEX, type ColorId } from './dress-ideas';

/**
 * The look a dress code is about, guessed from its words, so a card without its own photo still
 * gets a fitting illustration (public/media/dress/<style>-480|960.webp, credited in CREDITS.md).
 */
export type DressStyle =
  'aodai' | 'rain' | 'beach' | 'hike' | 'cold' | 'formal' | 'temple' | 'city';

/** First match wins, so the more specific looks come first. Vietnamese keeps its tone marks. */
const RULES: [DressStyle, RegExp][] = [
  ['aodai', /áo dài|ao dai/],
  ['rain', /mưa|rain|umbrella/],
  ['beach', /biển|bơi|tắm|beach|swim|sea/],
  ['hike', /leo núi|trek|hik|đèo|núi|phượt|mountain/],
  ['cold', /lạnh|rét|áo khoác|áo len|khăn quàng|cold|jacket|coat|sweater|layer/],
  ['formal', /tiệc|dạ hội|lịch sự|sang trọng|formal|dinner|party|gala/],
  ['temple', /chùa|đền|lăng|di tích|kín đáo|temple|pagoda|shrine|modest/],
];

export function dressStyle(label: string, description: string | null | undefined): DressStyle {
  const text = `${label} ${description ?? ''}`.toLocaleLowerCase('vi');
  return RULES.find(([, pattern]) => pattern.test(text))?.[0] ?? 'city';
}

export const dressPhoto = (style: DressStyle) => ({
  src: `/media/dress/${style}-960.webp`,
  srcSet: `/media/dress/${style}-480.webp 480w, /media/dress/${style}-960.webp 960w`,
});

const COLOR_IDS = Object.keys(COLOR_HEX) as ColorId[];
/** Colour names in both languages, longest first so "xanh navy" wins over "xanh". */
const NAMES: [string, ColorId][] = COLOR_IDS.flatMap((id): [string, ColorId][] => [
  [planToolsVi.ideas.colors[id].toLocaleLowerCase('vi'), id],
  [planToolsEn.ideas.colors[id].toLocaleLowerCase('en'), id],
]).sort((a, b) => b[0].length - a[0].length);

/** "Tông màu: vàng, trắng, be." / "Colours: yellow, white, beige." (the outfit ideas write these). */
const PALETTE = /(?:tông màu|colou?rs?)\s*:\s*([^.\n]+)\.?/iu;

export interface DressPalette {
  colors: { id: ColorId; name: string; hex: string }[];
  /** The description without the palette sentence. */
  text: string;
}

/** Pulls the colour list out of a description, so it can be shown as swatches instead of words. */
export function splitPalette(description: string | null | undefined): DressPalette {
  const source = description ?? '';
  const match = PALETTE.exec(source);
  if (!match?.[1]) return { colors: [], text: source.trim() };
  const colors = match[1]
    // `\b` does not see "à" as a letter, so "và" / "and" are matched by the spaces around them.
    .split(/,|\/|\s+và\s+|\s+and\s+/iu)
    .map((part) => part.trim().toLocaleLowerCase('vi'))
    .flatMap((part) => {
      const found = NAMES.find(([name]) => part === name || part.startsWith(`${name} `));
      return found ? [{ id: found[1], name: part, hex: COLOR_HEX[found[1]] }] : [];
    });
  // Keep the sentence when none of its words is a known colour, so nothing is lost.
  if (colors.length === 0) return { colors: [], text: source.trim() };
  return {
    colors,
    text: source
      .replace(match[0], '')
      .replace(/\s{2,}/g, ' ')
      .trim(),
  };
}
