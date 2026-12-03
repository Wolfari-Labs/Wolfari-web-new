/**
 * Built-in outfit ideas for the dress code form: typical Vietnamese weather by region and month,
 * plus presets for common kinds of places. No weather provider and no network call; picking an
 * idea only fills the form, and the editor saves it as an ordinary dress code. Ported from the
 * previous web app (`dress-suggestions.ts`, kept identical to mobile); the wording lives in the
 * `planTools.ideas` translations.
 */
import type { TFunction } from 'i18next';

export type DressWeather = 'hot' | 'rainy' | 'cool' | 'cold';
export type DressRegion = 'north' | 'central' | 'south' | 'highland';

/** A clothing colour: the swatch shows the garment colour itself, so it is data, not theme. */
export interface DressColor {
  id: ColorId;
  hex: string;
}
export type ColorId =
  | 'white'
  | 'beige'
  | 'sky'
  | 'sea'
  | 'navy'
  | 'grey'
  | 'brown'
  | 'moss'
  | 'wine'
  | 'cream'
  | 'yellow'
  | 'purple'
  | 'orange'
  | 'red'
  | 'black'
  | 'pastel'
  | 'denim';
export type IdeaId =
  | DressWeather
  | 'beach'
  | 'sacred'
  | 'oldTown'
  | 'hue'
  | 'mountain'
  | 'highland'
  | 'dinner'
  | 'boat'
  | 'city';

export interface DressIdea {
  id: IdeaId;
  colors: DressColor[];
}

export const DRESS_WEATHERS: DressWeather[] = ['hot', 'rainy', 'cool', 'cold'];

export const COLOR_HEX: Record<ColorId, string> = {
  white: '#FFFFFF',
  beige: '#E8DCC4',
  sky: '#BFE3F5',
  sea: '#2E86C1',
  navy: '#1F3A5F',
  grey: '#8A8F98',
  brown: '#8B5E3C',
  moss: '#6B7F4E',
  wine: '#7B1E2B',
  cream: '#F5ECD7',
  yellow: '#F2C230',
  purple: '#6F4BA3',
  orange: '#F28C28',
  red: '#D7263D',
  black: '#1C1C1E',
  pastel: '#F7C6D0',
  denim: '#4F6D8F',
};
const palette = (...ids: ColorId[]): DressColor[] => ids.map((id) => ({ id, hex: COLOR_HEX[id] }));

const WEATHER_IDEAS: Record<DressWeather, DressIdea> = {
  hot: { id: 'hot', colors: palette('white', 'beige', 'sky') },
  rainy: { id: 'rainy', colors: palette('navy', 'grey', 'moss') },
  cool: { id: 'cool', colors: palette('beige', 'brown', 'moss') },
  cold: { id: 'cold', colors: palette('wine', 'brown', 'cream') },
};

/** Keywords are matched as whole words without diacritics, so "Hội An" and "hoi an" both hit. */
const PLACE_IDEAS: (DressIdea & { keywords: string[] })[] = [
  {
    id: 'beach',
    colors: palette('white', 'sea', 'beige'),
    keywords: [
      'bien',
      'beach',
      'cu lao',
      'bai tam',
      'my khe',
      'nha trang',
      'phu quoc',
      'quy nhon',
      'vung tau',
      'con dao',
      'ly son',
      'mui ne',
      'da nang',
    ],
  },
  {
    id: 'sacred',
    colors: palette('white', 'beige', 'brown'),
    keywords: [
      'chua',
      'den tho',
      'dinh lang',
      'nha tho',
      'lang tam',
      'thanh dia',
      'linh ung',
      'pagoda',
      'temple',
      'church',
      'tam linh',
    ],
  },
  {
    id: 'oldTown',
    colors: palette('yellow', 'white', 'beige'),
    keywords: ['pho co', 'hoi an', 'old town', 'old quarter'],
  },
  {
    id: 'hue',
    colors: palette('purple', 'white', 'yellow'),
    keywords: ['hue', 'dai noi', 'co do', 'kinh thanh'],
  },
  {
    id: 'mountain',
    colors: palette('orange', 'red', 'yellow'),
    keywords: [
      'nui',
      'trekking',
      'leo nui',
      'deo',
      'thac',
      'rung',
      'hang dong',
      'ba na',
      'fansipan',
      'son tra',
      'cam trai',
    ],
  },
  {
    id: 'highland',
    colors: palette('beige', 'brown', 'wine'),
    keywords: ['da lat', 'sa pa', 'sapa', 'moc chau', 'tam dao', 'mang den', 'ha giang'],
  },
  {
    id: 'dinner',
    colors: palette('black', 'white', 'beige'),
    keywords: [
      'an toi',
      'tiec',
      'nha hang',
      'rooftop',
      'gala',
      'fine dining',
      'dinner',
      'bar',
      'tong ket',
    ],
  },
  {
    id: 'boat',
    colors: palette('white', 'navy', 'red'),
    keywords: ['thuyen', 'du thuyen', 'song han', 'vinh', 'kayak', 'cano', 'ha long', 'cruise'],
  },
  {
    id: 'city',
    colors: palette('pastel', 'denim', 'white'),
    keywords: [
      'thanh pho',
      'dao pho',
      'cafe',
      'ca phe',
      'cho dem',
      'bao tang',
      'tham quan',
      'pho di bo',
      'an sang',
      'city',
    ],
  },
];

const REGION_KEYWORDS: [DressRegion, string[]][] = [
  [
    'highland',
    ['da lat', 'sa pa', 'sapa', 'moc chau', 'tam dao', 'bao loc', 'mang den', 'ha giang'],
  ],
  ['north', ['ha noi', 'ha long', 'ninh binh', 'hai phong', 'cat ba', 'quang ninh', 'mai chau']],
  [
    'central',
    ['da nang', 'hoi an', 'hue', 'nha trang', 'quy nhon', 'phu yen', 'quang binh', 'ly son'],
  ],
  [
    'south',
    ['sai gon', 'ho chi minh', 'phu quoc', 'can tho', 'vung tau', 'con dao', 'mien tay', 'mui ne'],
  ],
];

/** Lower case, no diacritics, single spaces, padded so keywords match whole words only. */
export function plainText(value: string) {
  return ` ${value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/gi, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()} `;
}

const mentions = (haystack: string, keywords: string[]) =>
  keywords.some((keyword) => haystack.includes(` ${keyword} `));

/** The region named in the texts, else by latitude, else unknown. */
export function dressRegion(texts: string[], latitude?: number | null): DressRegion | null {
  const haystack = plainText(texts.join(' '));
  for (const [region, keywords] of REGION_KEYWORDS) if (mentions(haystack, keywords)) return region;
  if (typeof latitude !== 'number' || !Number.isFinite(latitude)) return null;
  return latitude >= 19.5 ? 'north' : latitude >= 11.5 ? 'central' : 'south';
}

/** Typical weather for a Vietnamese region in a calendar month (1–12). */
export function dressWeather(region: DressRegion | null, month: number): DressWeather {
  const during = (...months: number[]) => months.includes(month);
  if (region === 'north') return during(12, 1, 2) ? 'cold' : during(3, 4, 10, 11) ? 'cool' : 'hot';
  if (region === 'highland') return during(11, 12, 1, 2) ? 'cold' : 'cool';
  if (region === 'central') return during(9, 10, 11, 12) ? 'rainy' : during(1, 2) ? 'cool' : 'hot';
  if (region === 'south') return during(5, 6, 7, 8, 9, 10, 11) ? 'rainy' : 'hot';
  return 'hot';
}

/** The label and description an idea fills in: its name, then its colours and advice. */
export function ideaText(t: TFunction, idea: DressIdea) {
  return {
    label: t(`planTools.ideas.presets.${idea.id}.label`),
    description: `${t('planTools.ideas.palette', {
      colors: idea.colors.map((color) => t(`planTools.ideas.colors.${color.id}`)).join(', '),
    })} ${t(`planTools.ideas.presets.${idea.id}.advice`)}`,
  };
}

/** The weather idea first, then every place idea whose keywords appear in the texts. */
export function dressIdeas(weather: DressWeather, texts: string[]): DressIdea[] {
  const haystack = plainText(texts.join(' '));
  return [
    WEATHER_IDEAS[weather],
    ...PLACE_IDEAS.filter((idea) => mentions(haystack, idea.keywords)).map(({ id, colors }) => ({
      id,
      colors,
    })),
  ];
}
