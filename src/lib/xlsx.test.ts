import { describe, expect, it } from 'vitest';
import { workbook } from './xlsx';

const read = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('Excel writer', () => {
  it('writes text as text and numbers as numbers', () => {
    const file = read(
      workbook([
        {
          name: 'Lịch trình',
          widths: [10, 10],
          header: ['Tên', 'Số'],
          rows: [
            ['=1+1', 2.5],
            ['A & B <"x">\u0000', null],
          ],
        },
      ]),
    );
    expect(file.startsWith('PK\u0003\u0004')).toBe(true);
    expect(file).toContain('<t xml:space="preserve">=1+1</t>');
    expect(file).not.toContain('<f>');
    expect(file).toContain('<v>2.5</v>');
    expect(file).toContain('A &amp; B &lt;&quot;x&quot;&gt;</t>');
    expect(file).toContain('<sheet name="Lịch trình" sheetId="1" r:id="rId1"/>');
  });

  it('gives every sheet a name Excel accepts', () => {
    const sheet = { widths: [1], header: ['a'], rows: [] };
    const file = read(
      workbook([
        { ...sheet, name: 'A/B:C' },
        { ...sheet, name: 'a b c' },
        { ...sheet, name: 'x'.repeat(40) },
      ]),
    );
    const names = [...file.matchAll(/<sheet name="([^"]+)"/g)].map((match) => match[1]);
    expect(names).toEqual(['A B C', 'a b c 2', 'x'.repeat(31)]);
  });
});
