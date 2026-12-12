import type { CSSProperties } from 'react';
import type { OutfitReferenceImage, OutfitSuggestion } from './dresscode-types';

const ACADEMIA_IMAGE_URL =
  'https://img.whitevictoria.com/What-is-Light-Academia-A-Guide-to-Dressing-with-Style-and-Intellectual-Flair-1.jpg';
const ACADEMIA_REFERENCE: OutfitReferenceImage = {
  url: ACADEMIA_IMAGE_URL,
  source_url: ACADEMIA_IMAGE_URL,
  attribution: 'White Victoria',
  usage_status: 'REFERENCE_ONLY',
};
const ACADEMIA_STYLE_IDS = new Set(['dark_academia', 'light_academia']);
const ACADEMIA_NAMES = new Set(['dark academia', 'light academia', 'học đường cổ điển phương tây']);

const ACUBI_IMAGE_URL =
  'https://media.cnn.com/api/v1/images/stellar/prod/2024-09-03t041915z-1858828678-rc2qs9a3nsll-rtrmadp-3-southkorea-fashion.jpg?c=16x9&q=w_1383,c_fill';
const ACUBI_REFERENCE: OutfitReferenceImage = {
  url: ACUBI_IMAGE_URL,
  source_url: ACUBI_IMAGE_URL,
  attribution: 'CNN',
  usage_status: 'REFERENCE_ONLY',
};
const ACUBI_NAMES = new Set(['acubi korean', 'phối lớp cá tính kiểu hàn']);
const MIDDLE_THIRD_COVER_NAMES = new Set([
  'y2k đường phố',
  'đường phố đầu thập niên 2000',
  'cổ phục châu âu',
  'boho phóng khoáng',
  'du mục phóng khoáng',
  'coquette lãng mạn',
  'nữ tính lãng mạn',
  'western / cowboy',
  'cao bồi miền tây',
]);

const HIDDEN_LIBRARY_STYLE_IDS = new Set([
  'set_dong_bo_dao_pho',
  'denim_on_denim',
  'nautical_casual',
  'normcore',
  'techwear_urban',
  'grunge_90s',
  'blokette',
  'soft_boy',
  'gorpcore_do_thi',
  'blokecore_ao_dau',
  'suit_chic',
]);

/** Fill selected covers from the middle vertical third of their reference photos. */
export function outfitCoverStyle(name: string): CSSProperties | undefined {
  return MIDDLE_THIRD_COVER_NAMES.has(name.normalize('NFKC').trim().toLocaleLowerCase('vi'))
    ? {
        position: 'absolute',
        top: '-100%',
        left: 0,
        width: '100%',
        height: '300%',
        maxHeight: 'none',
        objectFit: 'cover',
        objectPosition: '50% 50%',
      }
    : undefined;
}

export function outfitReferenceImage(
  name: string,
  reference: OutfitReferenceImage | null | undefined,
): OutfitReferenceImage | null | undefined {
  const normalized = name.normalize('NFKC').trim().toLocaleLowerCase('vi');
  if (ACADEMIA_NAMES.has(normalized)) return { ...ACADEMIA_REFERENCE };
  if (ACUBI_NAMES.has(normalized)) return { ...ACUBI_REFERENCE };
  return reference;
}

export function visibleOutfitLibrary(outfits: readonly OutfitSuggestion[]): OutfitSuggestion[] {
  const visible = outfits.filter(
    (outfit) => !HIDDEN_LIBRARY_STYLE_IDS.has(outfit.id.replace(/^v13:/, '')),
  );
  // Keep a canonical preset identity so existing API validation and saved choices remain valid.
  const academia =
    visible.find((outfit) => outfit.id.replace(/^v13:/, '') === 'light_academia') ??
    visible.find((outfit) => outfit.id.replace(/^v13:/, '') === 'dark_academia');
  return visible
    .filter(
      (outfit) =>
        !ACADEMIA_STYLE_IDS.has(outfit.id.replace(/^v13:/, '')) || outfit.id === academia?.id,
    )
    .map((outfit) =>
      ACADEMIA_STYLE_IDS.has(outfit.id.replace(/^v13:/, ''))
        ? { ...outfit, reference_image: { ...ACADEMIA_REFERENCE } }
        : outfit.id.replace(/^v13:/, '') === 'acubi_korean'
          ? { ...outfit, reference_image: { ...ACUBI_REFERENCE } }
          : outfit,
    );
}
