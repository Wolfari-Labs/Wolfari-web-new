import { describe, expect, it } from 'vitest';
import { dressStyle, splitPalette } from './dress-style';

describe('dressStyle', () => {
  it('reads the look from the label and description, in Vietnamese or English', () => {
    expect(dressStyle('Áo dài phố cổ', 'Ảnh đêm hoa đăng')).toBe('aodai');
    expect(dressStyle('Gọn nhẹ ngày mưa', null)).toBe('rain');
    // "mùa" (season) is not "mưa" (rain).
    expect(dressStyle('Đồ mùa hè', 'đi dạo phố')).toBe('city');
    expect(dressStyle('Đồ bơi và áo khoác mỏng', 'Sáng tắm biển Mỹ Khê')).toBe('beach');
    expect(dressStyle('Trekking Hà Giang', 'giày leo núi')).toBe('hike');
    expect(dressStyle('Đà Lạt se lạnh', 'áo khoác, khăn')).toBe('cold');
    expect(dressStyle('Gala dinner', null)).toBe('formal');
    expect(dressStyle('Viếng chùa Thiên Mụ', 'quần dài, kín đáo')).toBe('temple');
    expect(dressStyle('Thoải mái', '')).toBe('city');
  });
});

describe('splitPalette', () => {
  it('turns the colour sentence into swatches and keeps the rest of the text', () => {
    const result = splitPalette(
      'Tông màu: xanh navy, xám, xanh rêu. Tháng 12 miền Trung hay mưa: đồ nhanh khô.',
    );
    expect(result.colors.map((color) => color.id)).toEqual(['navy', 'grey', 'moss']);
    expect(result.text).toBe('Tháng 12 miền Trung hay mưa: đồ nhanh khô.');
    expect(splitPalette('Tông màu: vàng, trắng và be.').colors.map((c) => c.id)).toEqual([
      'yellow',
      'white',
      'beige',
    ]);
    expect(splitPalette('Colours: yellow, white and beige.').colors.map((c) => c.id)).toEqual([
      'yellow',
      'white',
      'beige',
    ]);
  });

  it('leaves descriptions without known colours untouched', () => {
    expect(splitPalette('Tông màu: tuỳ ý. Mang dép.')).toEqual({
      colors: [],
      text: 'Tông màu: tuỳ ý. Mang dép.',
    });
    expect(splitPalette(null)).toEqual({ colors: [], text: '' });
  });
});
