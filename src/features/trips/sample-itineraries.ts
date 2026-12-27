/** Curated map pins, independent of the provider's search ranking and temporary selection tokens.
 * Names stay in Vietnamese on the map. The day-by-day activities follow the chosen UI language. */
type VisitKind =
  | 'SIGHTSEEING'
  | 'SWIMMING'
  | 'WALKING'
  | 'FOOD'
  | 'HIKING'
  | 'TEMPLE'
  | 'OUTDOOR'
  | 'CULTURE'
  | 'OTHER';
type Visit = readonly [
  name: string,
  latitude: number,
  longitude: number,
  activityType: VisitKind,
  vi: string,
  en: string,
];

const templates = {
  hagiang: [
    [
      [
        'Cột mốc số 0 Hà Giang',
        22.827356,
        104.984337,
        'OTHER',
        'Khởi hành từ cột mốc số 0 Hà Giang',
        'Start at Ha Giang’s kilometre zero',
      ],
      [
        'Cổng trời Quản Bạ',
        23.049309,
        104.99292,
        'SIGHTSEEING',
        'Ngắm thung lũng từ Cổng trời Quản Bạ',
        'Look out over the valley from Quan Ba Heaven Gate',
      ],
    ],
    [
      [
        'Dinh thự họ Vương',
        23.2838,
        105.2683,
        'CULTURE',
        'Tham quan dinh thự họ Vương',
        'Explore the Vuong family mansion',
      ],
      [
        'Phố cổ Đồng Văn',
        23.28018,
        105.359589,
        'WALKING',
        'Dạo phố cổ Đồng Văn',
        'Walk through Dong Van Old Town',
      ],
    ],
    [
      [
        'Đèo Mã Pí Lèng',
        23.2386,
        105.4136,
        'SIGHTSEEING',
        'Dừng ngắm sông Nho Quế từ đèo Mã Pí Lèng',
        'Stop for views of the Nho Que River from Ma Pi Leng Pass',
      ],
    ],
    [
      [
        'Thị trấn Mèo Vạc',
        23.16345,
        105.408554,
        'FOOD',
        'Ăn sáng và khám phá thị trấn Mèo Vạc',
        'Have breakfast and explore Meo Vac town',
      ],
    ],
  ],
  northern: [
    [
      [
        'Hồ Hoàn Kiếm',
        21.0288,
        105.8525,
        'WALKING',
        'Đi bộ quanh hồ Hoàn Kiếm',
        'Walk around Hoan Kiem Lake',
      ],
      [
        'Phố cổ Hà Nội',
        21.0341,
        105.8501,
        'FOOD',
        'Khám phá ẩm thực phố cổ Hà Nội',
        'Try local dishes in Hanoi’s Old Quarter',
      ],
    ],
    [
      [
        'Tràng An',
        20.2546,
        105.8946,
        'OUTDOOR',
        'Đi thuyền qua các hang ở Tràng An',
        'Take a boat through the caves of Trang An',
      ],
    ],
    [
      [
        'Tam Cốc',
        20.2154,
        105.9375,
        'OUTDOOR',
        'Đi đò trên sông Ngô Đồng ở Tam Cốc',
        'Take a sampan along the Ngo Dong River at Tam Coc',
      ],
      [
        'Hang Múa',
        20.2297,
        105.9327,
        'HIKING',
        'Leo lên điểm ngắm cảnh Hang Múa',
        'Climb to the Mua Cave viewpoint',
      ],
    ],
  ],
  central: [
    [
      [
        'Bãi biển Mỹ Khê',
        16.075625,
        108.246878,
        'WALKING',
        'Đi dạo trên bãi biển Mỹ Khê',
        'Walk along My Khe Beach',
      ],
      [
        'Cầu Rồng',
        16.061168,
        108.227897,
        'SIGHTSEEING',
        'Ngắm Cầu Rồng khi lên đèn',
        'See Dragon Bridge light up',
      ],
    ],
    [
      [
        'Bà Nà Hills',
        15.995857,
        107.989071,
        'SIGHTSEEING',
        'Đi cáp treo lên Bà Nà Hills',
        'Ride the cable car up to Ba Na Hills',
      ],
    ],
    [
      [
        'Phố cổ Hội An',
        15.877129,
        108.328663,
        'WALKING',
        'Dạo phố cổ Hội An bên sông Hoài',
        'Walk through Hoi An Old Town by the Hoai River',
      ],
    ],
    [
      [
        'Đại Nội Huế',
        16.469833,
        107.577255,
        'CULTURE',
        'Tham quan Đại Nội Huế',
        'Explore Hue Imperial City',
      ],
    ],
    [
      [
        'Chùa Thiên Mụ',
        16.453142,
        107.544746,
        'TEMPLE',
        'Ghé chùa Thiên Mụ bên sông Hương',
        'Visit Thien Mu Pagoda on the Perfume River',
      ],
    ],
  ],
  halong: [
    [
      [
        'Nhà hát Lớn Hà Nội',
        21.024244,
        105.857651,
        'OTHER',
        'Gặp nhau tại Nhà hát Lớn Hà Nội',
        'Meet at Hanoi Opera House',
      ],
      [
        'Bãi Cháy',
        20.965832,
        107.034721,
        'SIGHTSEEING',
        'Ghé Bãi Cháy trước khi lên tàu',
        'Visit Bai Chay before boarding',
      ],
    ],
    [
      [
        'Vịnh Lan Hạ',
        20.762,
        107.089,
        'SIGHTSEEING',
        'Ngắm bình minh trên vịnh Lan Hạ',
        'Watch sunrise on Lan Ha Bay',
      ],
      [
        'Hang Sửng Sốt',
        20.844219,
        107.091072,
        'SIGHTSEEING',
        'Tham quan Hang Sửng Sốt',
        'Explore Sung Sot Cave',
      ],
    ],
  ],
  dalat: [
    [
      [
        'Hồ Xuân Hương',
        11.9416,
        108.4419,
        'WALKING',
        'Dạo bộ bên hồ Xuân Hương',
        'Stroll around Xuan Huong Lake',
      ],
      [
        'Chợ Đà Lạt',
        11.9429,
        108.4372,
        'FOOD',
        'Ăn tối ở chợ Đà Lạt',
        'Have dinner at Da Lat Market',
      ],
    ],
    [
      [
        'Đỉnh Langbiang',
        12.047222,
        108.439987,
        'SIGHTSEEING',
        'Ngắm cao nguyên từ đỉnh Langbiang',
        'Look over the highlands from Langbiang Peak',
      ],
    ],
    [
      [
        'Đồi chè Cầu Đất',
        11.884466,
        108.563324,
        'OUTDOOR',
        'Đón sáng ở đồi chè Cầu Đất',
        'Spend the morning at Cau Dat tea hills',
      ],
    ],
  ],
  phuquoc: [
    [
      [
        'Dinh Cậu',
        10.21723,
        103.957359,
        'SIGHTSEEING',
        'Ngắm hoàng hôn ở Dinh Cậu, Dương Đông',
        'Watch sunset at Dinh Cau in Duong Dong',
      ],
      [
        'Chợ đêm Dinh Cậu',
        10.216529,
        103.959007,
        'FOOD',
        'Thử món địa phương ở chợ đêm Dinh Cậu',
        'Taste local dishes at Dinh Cau night market',
      ],
    ],
    [
      [
        'Hòn Thơm',
        9.9536,
        104.0179,
        'SIGHTSEEING',
        'Đi cáp treo ra Hòn Thơm',
        'Take the cable car to Hon Thom Island',
      ],
    ],
    [['Bãi Sao', 10.0558, 104.0377, 'SWIMMING', 'Tắm biển ở Bãi Sao', 'Swim at Sao Beach']],
    [
      [
        'Làng chài Hàm Ninh',
        10.190104,
        104.052025,
        'CULTURE',
        'Ghé làng chài Hàm Ninh',
        'Visit Ham Ninh fishing village',
      ],
    ],
  ],
} satisfies Record<string, Visit[][]>;

export type SampleId = keyof typeof templates;
export const sampleIds = Object.keys(templates) as SampleId[];

export function sampleItinerary(id: string | null | undefined, language: string) {
  if (!id || !Object.hasOwn(templates, id)) return null;
  const sampleId = id as SampleId;
  const days = templates[sampleId].map((visits) =>
    visits.map(([name, latitude, longitude, activityType, vi, en]) => ({
      name,
      latitude,
      longitude,
      activityType,
      title: language.startsWith('en') ? en : vi,
    })),
  );
  return { id: sampleId, days, stops: days.flat().length };
}
export type SampleItinerary = NonNullable<ReturnType<typeof sampleItinerary>>;
