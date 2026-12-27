import { foldText } from '@/features/trips/dashboard-model';
import type { Capabilities } from './price-watch-repository';

type Airport = Pick<NonNullable<Capabilities['airports']>[number], 'code' | 'city' | 'name'> & {
  terms: string[];
};
export type Airports = ReadonlyMap<string, Airport>;

// Search/display only. Older servers without an airport list still expect UTC for stop times.
const defaults: [code: string, city: string, name: string, ...aliases: string[]][] = [
  ['SGN', 'TP.HCM', 'Tân Sơn Nhất', 'Hồ Chí Minh', 'HCM', 'Sài Gòn', 'Ho Chi Minh City'],
  ['HAN', 'Hà Nội', 'Nội Bài'],
  ['DAD', 'Đà Nẵng', 'Đà Nẵng'],
  ['PQC', 'Phú Quốc', 'Phú Quốc'],
  ['CXR', 'Nha Trang', 'Cam Ranh', 'Khánh Hòa'],
  ['DLI', 'Đà Lạt', 'Liên Khương', 'Lâm Đồng'],
  ['HPH', 'Hải Phòng', 'Cát Bi'],
  ['HUI', 'Huế', 'Phú Bài'],
  ['UIH', 'Quy Nhơn', 'Phù Cát', 'Bình Định'],
  ['VCA', 'Cần Thơ', 'Cần Thơ'],
  ['VII', 'Vinh', 'Vinh', 'Nghệ An'],
  ['VDO', 'Vân Đồn', 'Vân Đồn', 'Quảng Ninh', 'Hạ Long'],
  ['VCS', 'Côn Đảo', 'Côn Đảo', 'Cỏ Ống'],
  ['BMV', 'Buôn Ma Thuột', 'Buôn Ma Thuột', 'Đắk Lắk'],
  ['VCL', 'Chu Lai', 'Chu Lai', 'Quảng Ngãi', 'Tam Kỳ'],
  ['VDH', 'Đồng Hới', 'Đồng Hới', 'Quảng Bình'],
  ['PXU', 'Pleiku', 'Pleiku', 'Gia Lai'],
  ['THD', 'Thanh Hóa', 'Thọ Xuân'],
  ['TBB', 'Tuy Hòa', 'Tuy Hòa', 'Phú Yên'],
  ['DIN', 'Điện Biên Phủ', 'Điện Biên'],
  ['CAH', 'Cà Mau', 'Cà Mau'],
  ['VKG', 'Rạch Giá', 'Rạch Giá'],
  ['SIN', 'Singapore', 'Changi'],
  ['BKK', 'Bangkok', 'Suvarnabhumi'],
  ['KUL', 'Kuala Lumpur', 'Kuala Lumpur', 'KLIA'],
  ['ICN', 'Seoul', 'Incheon'],
  ['HND', 'Tokyo', 'Haneda'],
  ['NRT', 'Tokyo', 'Narita'],
];

const searchable = (text: string) =>
  foldText(text)
    .replace(/^(?:san bay|thanh pho|tp)\s+/, '')
    .replace(/[\s.,-]+/g, '');

export function airportDirectory(supplied: Capabilities['airports'] = []): Airports {
  const airports = new Map<string, Airport>();
  function add(code: string, city: string, name: string, aliases: string[]) {
    const terms = [code, city, name, ...aliases].map(searchable).filter(Boolean);
    airports.set(code, {
      code,
      city,
      name,
      terms: [...terms, ...(airports.get(code)?.terms ?? [])],
    });
  }
  for (const [code, city, name, ...aliases] of defaults) add(code, city, name, aliases);
  for (const airport of supplied) add(airport.code, airport.city, airport.name, airport.aliases);
  return airports;
}

export const defaultAirports = airportDirectory();

export function airportLabel(airports: Airports, code: string) {
  const airport = airports.get(code);
  return airport ? `${airport.city} (${code})` : code;
}

/** Resolve full names only when unambiguous. A search fragment must never become a guessed code. */
export function searchAirports(airports: Airports, text: string) {
  const query = searchable(text);
  const exact: Airport[] = [];
  const partial: Airport[] = [];
  for (const airport of airports.values()) {
    if (query && airport.terms.includes(query)) exact.push(airport);
    else if (airport.terms.some((term) => term.includes(query))) partial.push(airport);
  }
  const matches = [...exact, ...partial];
  const code = text.trim().toUpperCase();
  const manual = /^[A-Z]{3}$/.test(code) && !airports.has(code) && !exact.length ? code : '';
  const unique = exact.length === 1 ? exact[0]?.code : undefined;
  const resolved = airports.get(code)?.code ?? unique ?? (matches.length ? '' : manual);
  return { matches, resolved, manual };
}
