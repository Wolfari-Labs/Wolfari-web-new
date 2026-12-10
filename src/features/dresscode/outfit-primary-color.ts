import type { OutfitColor, OutfitSuggestion } from './dresscode-types';

/**
 * Editorial colour defaults for library previews. These describe each style's visual character;
 * trip recommendations continue to use the independently ranked itinerary colour service.
 */
const libraryColors: Readonly<Record<string, OutfitColor>> = {
  casual_nang_dong: { name_vi: 'Xanh denim', hex: '#536E83' },
  nu_tinh_dao_pho: { name_vi: 'Hồng phấn', hex: '#DDA8B4' },
  vay_bay_bong: { name_vi: 'Kem', hex: '#E6D7BD' },
  streetwear_phom_rong: { name_vi: 'Xám đậm', hex: '#455361' },
  y2k_duong_pho: { name_vi: 'Hồng nổi bật', hex: '#D66A9F' },
  retro_70s: { name_vi: 'Nâu đất', hex: '#987251' },
  preppy_hoc_duong: { name_vi: 'Xanh navy', hex: '#314863' },
  sporty_nang_dong: { name_vi: 'Xanh thể thao', hex: '#426C9C' },
  phoi_lop_troi_mat: { name_vi: 'Xanh nhạt', hex: '#A7B9CF' },
  thanh_lich_thanh_thi: { name_vi: 'Kem', hex: '#E6D7BD' },
  nghi_duong_bien: { name_vi: 'Trắng ngà', hex: '#F4EBDD' },
  do_bo_di_bien: { name_vi: 'Xanh biển', hex: '#4F9DA6' },
  do_bo_nhiet_doi: { name_vi: 'Xanh nhiệt đới', hex: '#3E8A66' },
  outdoor_trekking: { name_vi: 'Xanh rêu', hex: '#5A725B' },
  ao_dai: { name_vi: 'Trắng ngà', hex: '#F4EBDD' },
  ao_ngu_than: { name_vi: 'Xanh trầm', hex: '#274C66' },
  ao_ba_ba: { name_vi: 'Nâu mộc', hex: '#79543D' },
  ao_tu_than: { name_vi: 'Nâu đất', hex: '#8E5B3F' },
  co_phuc_chau_au_ba_na: { name_vi: 'Đỏ rượu', hex: '#79384A' },
  ao_nhat_binh: { name_vi: 'Đỏ trầm', hex: '#8F3542' },
  ao_tac_tay_thung: { name_vi: 'Xanh ngọc trầm', hex: '#39756E' },
  trang_phuc_mong: { name_vi: 'Xanh chàm', hex: '#304660' },
  trang_phuc_dao_do: { name_vi: 'Đỏ thổ cẩm', hex: '#BA303A' },
  trang_phuc_lo_lo: { name_vi: 'Cam thổ cẩm', hex: '#C87638' },
  ao_com_vay_thai: { name_vi: 'Trắng ngà', hex: '#F4EBDD' },
  ao_cham_tay: { name_vi: 'Chàm đậm', hex: '#253449' },
  trang_phuc_e_de: { name_vi: 'Đỏ thổ cẩm', hex: '#A7383F' },
  trang_phuc_co_tu: { name_vi: 'Đỏ đất', hex: '#9F4C43' },
  trang_phuc_khmer_nam_bo: { name_vi: 'Vàng lụa', hex: '#CAA354' },
  trang_phuc_cham: { name_vi: 'Đỏ gạch', hex: '#AB5648' },
  boho_doi_cat: { name_vi: 'Be cát', hex: '#D4B68C' },
  old_money_co_dien: { name_vi: 'Be thanh lịch', hex: '#CABB9F' },
  sporty_chic: { name_vi: 'Xanh navy', hex: '#314863' },
  blokecore_ao_dau: { name_vi: 'Xanh áo đấu', hex: '#335B91' },
  tenniscore: { name_vi: 'Trắng ngà', hex: '#F4EBDD' },
  balletcore: { name_vi: 'Hồng ballet', hex: '#E3BCC5' },
  coquette_lang_man: { name_vi: 'Hồng phấn', hex: '#DDA8B4' },
  cottagecore_dong_que: { name_vi: 'Xanh lá nhạt', hex: '#A6B99B' },
  gorpcore_do_thi: { name_vi: 'Xanh olive', hex: '#6C7552' },
  workwear_utility: { name_vi: 'Nâu kaki', hex: '#9B825D' },
  western_cowboy: { name_vi: 'Nâu da', hex: '#8B6045' },
  rock_chic: { name_vi: 'Đen than', hex: '#303239' },
  kpop_stage: { name_vi: 'Tím nổi bật', hex: '#8A6BA5' },
  festival_chic: { name_vi: 'Cam đất', hex: '#C67D52' },
  pajama_party: { name_vi: 'Xanh pastel', hex: '#A8C9D2' },
  ao_nhom_du_lich: { name_vi: 'Trắng ngà', hex: '#F4EBDD' },
  suit_chic: { name_vi: 'Xám than', hex: '#4C5159' },
  anime_cosplay: { name_vi: 'Tím lavender', hex: '#AA94C4' },
  do_boi_nhom: { name_vi: 'Xanh biển', hex: '#3E8399' },
  polo_casual: { name_vi: 'Xanh navy', hex: '#314863' },
  so_mi_du_lich: { name_vi: 'Xanh sơ mi', hex: '#A7C2D6' },
  casual_khoac_ngoai: { name_vi: 'Be kaki', hex: '#BBA88B' },
  set_dong_bo_dao_pho: { name_vi: 'Kem', hex: '#E6D7BD' },
  college_casual: { name_vi: 'Xanh navy', hex: '#314863' },
  korean_casual: { name_vi: 'Xanh nhạt', hex: '#A7B9CF' },
  clean_fit: { name_vi: 'Trắng ngà', hex: '#F4EBDD' },
  denim_on_denim: { name_vi: 'Xanh denim', hex: '#536E83' },
  retro_tracksuit_90s: { name_vi: 'Xanh cổ vịt', hex: '#3B7775' },
  city_boy_casual: { name_vi: 'Be kaki', hex: '#BBA88B' },
  skater_casual: { name_vi: 'Xám đậm', hex: '#455361' },
  tropical_casual: { name_vi: 'Xanh nhiệt đới', hex: '#3E8A66' },
  'v13:nautical_casual': { name_vi: 'Xanh hải quân', hex: '#253A56' },
  rugby_casual: { name_vi: 'Đỏ rượu', hex: '#79384A' },
  safari_casual: { name_vi: 'Kaki cát', hex: '#B8A075' },
  motorsport_casual: { name_vi: 'Đỏ đua xe', hex: '#C74542' },
  'v13:normcore': { name_vi: 'Xám cơ bản', hex: '#8A8D8D' },
  techwear_urban: { name_vi: 'Đen than', hex: '#303239' },
  dark_academia: { name_vi: 'Nâu cà phê', hex: '#665044' },
  light_academia: { name_vi: 'Be ngà', hex: '#D8CBB2' },
  grunge_90s: { name_vi: 'Xám than', hex: '#4C5159' },
  soft_girl: { name_vi: 'Hồng pastel', hex: '#E1B1BF' },
  soft_boy: { name_vi: 'Xanh nhạt', hex: '#A7B9CF' },
  acubi_korean: { name_vi: 'Xám lạnh', hex: '#919AA3' },
  blokette: { name_vi: 'Hồng phấn', hex: '#DDA8B4' },
  kidcore: { name_vi: 'Vàng tươi', hex: '#E7BD4D' },
  j_streetwear: { name_vi: 'Xám đậm', hex: '#455361' },
  smart_casual_du_lich: { name_vi: 'Be thanh lịch', hex: '#CABB9F' },
  hiphop_2000s: { name_vi: 'Xanh denim đậm', hex: '#3D5676' },
};

export function outfitPrimaryColor(outfit: OutfitSuggestion): OutfitColor {
  const recommended = outfit.recommended_colors?.find(
    (color) => color.name_vi.trim() && /^#[0-9a-f]{6}$/i.test(color.hex),
  );
  if (recommended)
    return { name_vi: recommended.name_vi.trim(), hex: recommended.hex.toUpperCase() };

  const id =
    outfit.id === 'normcore' || outfit.id === 'nautical_casual' ? `v13:${outfit.id}` : outfit.id;
  return { ...(libraryColors[id] ?? { name_vi: 'Kem', hex: '#E6D7BD' }) };
}
