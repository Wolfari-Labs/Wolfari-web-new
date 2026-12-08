import type { discoverVi } from './discover.vi';

/** Trip ideas to start from (Discover, behind its flag), English. */
export const discoverEn: typeof discoverVi = {
  title: 'Discover',
  intro:
    'Not sure where to go? Pick an idea and Wolfari fills in the name and place of a new trip.',
  note: 'Best season, length and cost are guidance only and leave out getting there.',
  themesLabel: 'Kind of trip',
  themes: {
    all: 'All',
    sea: 'Sea & islands',
    mountains: 'Mountains & passes',
    heritage: 'Heritage',
    city: 'Cities',
  },
  seasonOnly: 'In season ({{month}})',
  inSeason: 'In season',
  listLabel: 'Trip ideas',
  days_one: '{{count}} day',
  days_other: '{{count}} days',
  cost: '~{{amount}} per person',
  season: 'Best: {{months}}',
  highlightsLabel: 'Worth a stop',
  plan: 'Plan a trip here',
  planLabel: 'Plan a trip to {{place}}',
  tripName: '{{place}}, {{days}} days',
  empty: 'No idea of this kind is in season. Try another kind or turn off the season filter.',
  items: {
    halong: {
      name: 'Ha Long Bay',
      blurb: 'Sleep on a cruise among thousands of limestone islands.',
      highlights: ['Sung Sot Cave', 'Kayaking at Luon Cave', 'Ti Top Island'],
    },
    hoian: {
      name: 'Hoi An',
      blurb: 'Lantern-lit old town, the Hoai River and food to remember.',
      highlights: [
        'Japanese Covered Bridge',
        'Floating lanterns on the Hoai',
        'Bay Mau coconut forest',
      ],
    },
    hagiang: {
      name: 'Ha Giang',
      blurb: 'The grandest passes of the north, best when the buckwheat blooms.',
      highlights: ['Ma Pi Leng Pass', 'Nho Que River', 'Lung Cu flag tower'],
    },
    dalat: {
      name: 'Da Lat',
      blurb: 'Morning mist, pine forests and coffee in the cool highlands.',
      highlights: ['Tuyen Lam Lake', 'Cau Dat tea hills', 'Da Lat night market'],
    },
    ninhbinh: {
      name: 'Ninh Binh',
      blurb: 'Boat rides through caves, karst peaks over rice fields.',
      highlights: ['Trang An', 'Mua Cave', 'Tam Coc – Bich Dong'],
    },
    phuquoc: {
      name: 'Phu Quoc',
      blurb: 'Clear water, sunsets and fresh seafood on the pearl island.',
      highlights: ['Sao Beach', 'Snorkelling off Hon Thom', 'Duong Dong night market'],
    },
    hue: {
      name: 'Hue',
      blurb: 'The old citadel, royal tombs and slow days by the Perfume River.',
      highlights: ['Imperial City', 'Khai Dinh Tomb', 'Thien Mu Pagoda'],
    },
    danang: {
      name: 'Da Nang',
      blurb: 'A fine beach right in town, and everything close by.',
      highlights: ['My Khe Beach', 'Son Tra Peninsula', 'Marble Mountains'],
    },
    caobang: {
      name: 'Cao Bang',
      blurb: 'Big waterfalls, caves and green valleys.',
      highlights: ['Ban Gioc Waterfall', 'Nguom Ngao Cave', 'Thang Hen Lake'],
    },
    hanoi: {
      name: 'Hanoi',
      blurb: 'Hanoi in autumn: the Old Quarter, Hoan Kiem Lake and street snacks.',
      highlights: ['Hoan Kiem Lake', 'Temple of Literature', 'Old Quarter by night'],
    },
    saigon: {
      name: 'Ho Chi Minh City',
      blurb: 'The city that never sleeps, sunny for walks in the dry season.',
      highlights: ['Ben Thanh Market', 'Nguyen Hue walking street', 'Cu Chi Tunnels'],
    },
  },
};
