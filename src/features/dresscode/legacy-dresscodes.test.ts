import { describe, expect, it } from 'vitest';
import { normalizeLegacyDresscodes } from './legacy-dresscodes';

describe('legacy Dresscode board rows', () => {
  it('reads the actual backend and mock Plan payloads without inferring typed rules', () => {
    const rows = normalizeLegacyDresscodes([
      {
        id: 'old-trip',
        label: 'Trang phục cả chuyến',
        description: 'Màu tím hoặc trắng.\nNên mặc áo nhóm.',
        scope_type: 'TRIP',
        plan_date: null,
        activity_id: null,
        source: 'DSS',
        reference_image_available: true,
        read_only: true,
        review_required: true,
      },
      {
        id: 'old-activity',
        trip_id: 'trip',
        label: 'Áo dài Đại Nội',
        description: null,
        public_description: 'Có thể thuê tại điểm đến.',
        scope_type: 'ACTIVITY',
        plan_date: null,
        activity_id: 'visit-2',
        source: 'MANUAL',
        plan_version: 7,
        reference_image_available: false,
      },
    ]);
    expect(rows).toEqual([
      {
        id: 'old-trip',
        title: 'Trang phục cả chuyến',
        description: 'Màu tím hoặc trắng.\nNên mặc áo nhóm.',
        public_description: null,
        scope_type: 'TRIP',
        plan_date: null,
        target_id: null,
        session: null,
        source: 'DSS',
        reference_image_available: true,
        read_only: true,
        review_required: true,
      },
      {
        id: 'old-activity',
        title: 'Áo dài Đại Nội',
        description: null,
        public_description: 'Có thể thuê tại điểm đến.',
        scope_type: 'ACTIVITY',
        plan_date: null,
        target_id: 'visit-2',
        session: null,
        source: 'MANUAL',
        reference_image_available: false,
        read_only: true,
        review_required: true,
      },
    ]);
    for (const row of rows) {
      expect(row).not.toHaveProperty('values');
      expect(row).not.toHaveProperty('origins');
    }
  });

  it('preserves raw content and distinct IDs even when scope and title match', () => {
    const description = '  Tím #6F4BA3 + trắng #FFFFFF\nKhông bắt buộc giống ảnh.  ';
    const first = Object.freeze({
      id: 'one',
      label: '  Áo nhóm  ',
      description,
      public_description: '',
      scope_type: 'DAY',
      plan_date: '2026-12-09',
    });
    const second = { ...first, id: 'two' };
    const rows = normalizeLegacyDresscodes([first, second, { ...first, label: 'Duplicate' }]);
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.id)).toEqual(['one', 'two']);
    for (const row of rows) {
      expect(row.title).toBe('  Áo nhóm  ');
      expect(row.description).toBe(description);
      expect(row.public_description).toBe('');
    }
    expect(first.description).toBe(description);
  });

  it('skips malformed and explicitly inactive entries while retaining valid records', () => {
    const valid = { id: 'valid', label: 'Áo nhóm', scope_type: 'TRIP' };
    const values = [
      null,
      undefined,
      [],
      'text',
      42,
      {},
      { ...valid, id: '' },
      { ...valid, label: ' ' },
      { ...valid, scope_type: 'UNKNOWN' },
      { ...valid, active: false },
      valid,
    ];
    expect(normalizeLegacyDresscodes(values)).toEqual([
      expect.objectContaining({ id: 'valid', title: 'Áo nhóm', read_only: true }),
    ]);
  });

  it('excludes superseded decision mirrors while keeping standalone and active saved dresscodes', () => {
    const saved = { label: 'Áo nhóm', scope_type: 'TRIP' };
    const values = [
      { ...saved, id: 'historical-mirror', reserves_scope: false },
      { ...saved, id: 'standalone' },
      { ...saved, id: 'active-mirror', reserves_scope: true },
    ];
    const before = structuredClone(values);
    expect(normalizeLegacyDresscodes(values).map((row) => row.id)).toEqual([
      'standalone',
      'active-mirror',
    ]);
    expect(values).toEqual(before);
  });

  it('keeps date, session and occurrence identity without guessing missing scope values', () => {
    const rows = normalizeLegacyDresscodes([
      {
        id: 'session',
        title: 'Đồ buổi sáng',
        scope_type: 'SESSION',
        plan_date: '2026-12-09',
        session: 'MORNING',
        source: 'UNVERIFIED',
        review_required: false,
      },
      {
        id: 'activity',
        label: 'Lần ghé chưa rõ giờ',
        scope_type: 'ACTIVITY',
        target_id: 'visit-2',
        plan_date: 'invalid',
        session: 'NIGHT',
        description: 12,
        reference_image_available: 'true',
      },
    ]);
    expect(rows[0]).toMatchObject({
      plan_date: '2026-12-09',
      session: 'MORNING',
      source: 'UNVERIFIED',
      review_required: false,
    });
    expect(rows[1]).toMatchObject({
      target_id: 'visit-2',
      plan_date: null,
      session: null,
      source: null,
      description: null,
      reference_image_available: false,
    });
  });
});
