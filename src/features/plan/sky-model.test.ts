import { describe, expect, it } from 'vitest';
import { skyTone } from '@/lib/clock';
import { activityArt, skyDecoration, skyLooks, skySweep } from './sky-model';

describe('the sky ribbon', () => {
  it('fades between the colours of the day and starts over at midnight', () => {
    expect(skyTone(720)).toBe('rgb(196 230 244)');
    expect(skyTone(0)).toBe(skyTone(1440));
    expect(skyTone(765)).not.toBe(skyTone(720));
  });

  it('is a quiet grey for an activity without a time', () => {
    expect(skySweep(null, 0)).toBe('#e8eceb');
    expect(skySweep(null, 0, 600)).toContain('#e8eceb 36%');
    expect(skyDecoration(null)).toBeNull();
  });

  it('continues from the activity above, or from the journey when there is one', () => {
    const list = [
      { id: 'a', start: 420, length: 60 },
      { id: 'b', start: 600, length: 60 },
      { id: 'c', start: 1200, length: 60 },
    ];
    const looks = skyLooks(list, (id) => id === 'c');
    expect(looks.get('b')?.sky.startsWith(`linear-gradient(${skyTone(480)}`)).toBe(true);
    expect(looks.get('b')?.journey).toBeNull();
    expect(looks.get('c')?.journey?.startsWith(`linear-gradient(${skyTone(660)}`)).toBe(true);
    expect(looks.get('c')?.sky.startsWith(`linear-gradient(${skyTone(1200)}`)).toBe(true);
    expect([...looks.values()].map((look) => look.decoration)).toEqual(['dawn', 'day', 'night']);
  });
});

describe('the picture of an activity', () => {
  it.each([
    ['FOOD', 'Biển Mỹ Khê', 'food'],
    ['OTHER', 'Ăn trưa hải sản bên biển', 'food'],
    ['OTHER', 'Cáp treo lên Bà Nà', 'cable'],
    ['OTHER', 'Thả hoa đăng sông Hoài', 'lantern'],
    ['SIGHTSEEING', 'Nhận phòng khách sạn', 'hotel'],
    ['ENTERTAINMENT', 'Xem kịch', 'ticket'],
    ['OTHER', 'Gặp nhau', 'pin'],
  ])('%s “%s” → %s', (activity_type, title, art) => {
    expect(activityArt({ activity_type, title })).toBe(art);
  });
});
