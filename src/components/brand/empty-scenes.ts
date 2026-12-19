/**
 * Empty-state scenes drawn from the logo (canvas: Màn hình trống). Four travel companions ring a
 * round window; the picture inside changes with the section. web-new and mobile-new carry the same
 * file. Each scene is a stack of layers in a 250 × 230 box; a layer with `motion` moves around its
 * `pivot`. {gap} is the colour behind the art, {sky} the window, {id} the clip circle's id.
 */
export const SCENE_WIDTH = 250;
export const SCENE_HEIGHT = 230;
export const SCENE_CLIP = { x: 112, y: 122, r: 64 };

export type SceneMotion =
  'coin' | 'flag' | 'hang' | 'head' | 'needle' | 'plane' | 'pulse' | 'seek' | 'spin' | 'twinkle';
export interface SceneLayer {
  svg: string;
  motion?: SceneMotion;
  pivot?: number[];
  delay?: number;
}

const FRAMES: Record<'ring' | 'seat' | 'apart' | 'plane', SceneLayer[]> = {
  ring: [
    {
      svg: '<path d="M46.2 98.1L45.2 92.1L45.3 86.2L46.1 80.3L47.5 74.4L49.6 68.7L52.4 63.1L55.7 57.8L59.6 52.8L64.0 48.2L69.0 44.1L74.3 40.5L80.0 37.4L86.0 35.0L92.3 33.2L98.7 32.0L105.2 31.6L111.7 31.8L118.1 32.8L124.4 34.4L130.4 36.6L136.0 39.5L141.3 42.9L146.2 46.9L150.5 51.3L154.3 56.0L157.5 61.1L160.0 66.6L161.5 72.5L161.5 72.5L157.8 69.1L153.9 65.9L149.8 63.1L145.5 60.5L141.0 58.3L136.4 56.4L131.6 54.8L126.7 53.6L121.8 52.7L116.8 52.2L111.8 52.0L106.8 52.2L101.8 52.7L96.8 53.7L92.0 54.9L87.2 56.5L82.6 58.5L78.1 60.7L73.8 63.3L69.7 66.2L65.8 69.4L62.2 72.8L58.8 76.5L55.7 80.4L52.8 84.6L50.3 88.9L48.1 93.4L46.2 98.1Z" fill="#3BA5E3"/>',
    },
    {
      svg: '<circle cx="95.0" cy="34.6" r="18.5" fill="#3BA5E3" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [95, 34.6],
    },
    {
      svg: '<path d="M75.9 182.0L71.3 181.7L66.8 180.7L62.4 179.3L58.1 177.5L54.0 175.3L49.9 172.8L46.0 169.9L42.4 166.7L38.9 163.2L35.7 159.4L32.8 155.4L30.1 151.1L27.8 146.6L25.8 141.9L24.2 137.0L22.9 132.0L22.0 126.9L21.5 121.8L21.4 116.6L21.7 111.4L22.4 106.2L23.7 101.1L26.1 96.4L29.7 92.3L34.3 88.8L39.7 86.1L45.9 84.3L53.3 83.9L53.3 83.9L51.2 87.3L49.3 90.8L47.6 94.5L46.2 98.2L44.9 102.0L43.9 105.9L43.1 109.8L42.5 113.8L42.1 117.8L42.0 121.8L42.1 125.8L42.4 129.8L43.0 133.8L43.8 137.7L44.8 141.6L46.0 145.4L47.5 149.2L49.2 152.8L51.0 156.4L53.1 159.8L55.4 163.1L57.8 166.3L60.4 169.4L63.2 172.2L66.2 174.9L69.3 177.5L72.6 179.8L75.9 182.0Z" fill="#6CB33F"/>',
    },
    {
      svg: '<circle cx="24.6" cy="105.0" r="18.5" fill="#6CB33F" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [24.6, 105],
      delay: 160,
    },
    {
      svg: '<path d="M160.6 172.4L163.5 179.8L164.6 186.0L164.6 191.4L163.3 195.7L161.0 198.6L157.9 200.6L154.7 202.2L151.3 203.7L147.9 205.0L144.5 206.0L141.0 206.8L137.4 207.4L133.8 207.7L130.3 207.9L126.7 207.8L123.1 207.5L119.6 206.9L116.2 206.2L112.8 205.3L109.5 204.1L106.4 202.8L103.3 201.2L100.3 199.5L97.5 197.6L94.8 195.5L92.3 193.2L90.0 190.7L88.1 187.8L88.1 187.8L90.7 188.7L93.4 189.5L96.1 190.2L98.8 190.7L101.6 191.2L104.3 191.6L107.1 191.8L109.9 192.0L112.7 192.0L115.5 191.9L118.3 191.7L121.1 191.4L123.8 191.0L126.6 190.5L129.3 189.8L132.0 189.1L134.6 188.2L137.2 187.3L139.8 186.2L142.4 185.1L144.9 183.8L147.3 182.4L149.7 181.0L152.0 179.4L154.3 177.8L156.5 176.1L158.6 174.3L160.6 172.4Z" fill="#F7B52C"/>',
    },
    {
      svg: '<circle cx="159.2" cy="197.5" r="18.5" fill="#F7B52C" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [159.2, 197.5],
      delay: 320,
    },
    {
      svg: '<path d="M164.8 76.1L170.3 76.7L175.1 78.3L179.7 80.4L184.0 83.0L187.9 86.1L191.5 89.6L194.7 93.5L197.4 97.7L199.6 102.2L201.2 107.0L202.3 111.8L202.8 116.8L202.9 121.8L202.5 126.7L201.6 131.6L200.3 136.4L198.7 141.1L196.6 145.6L194.1 149.8L191.3 153.8L188.2 157.6L184.8 161.0L181.2 164.0L177.3 166.8L173.2 169.1L169.0 171.0L164.6 172.5L159.7 173.2L159.7 173.2L162.5 170.5L165.1 167.7L167.5 164.7L169.7 161.6L171.8 158.4L173.7 155.0L175.4 151.6L177.0 148.1L178.3 144.5L179.4 140.8L180.4 137.1L181.1 133.3L181.6 129.5L181.9 125.7L182.0 121.8L181.9 118.0L181.6 114.2L181.0 110.4L180.3 106.6L179.3 102.9L178.2 99.2L176.8 95.6L175.3 92.1L173.6 88.7L171.6 85.4L169.5 82.1L167.3 79.0L164.8 76.1Z" fill="#2CCFD3"/>',
    },
    {
      svg: '<circle cx="200.8" cy="115.8" r="18.5" fill="#2CCFD3" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [200.8, 115.8],
      delay: 480,
    },
  ],
  seat: [
    {
      svg: '<path d="M46.2 98.1L45.2 92.1L45.3 86.2L46.1 80.3L47.5 74.4L49.6 68.7L52.4 63.1L55.7 57.8L59.6 52.8L64.0 48.2L69.0 44.1L74.3 40.5L80.0 37.4L86.0 35.0L92.3 33.2L98.7 32.0L105.2 31.6L111.7 31.8L118.1 32.8L124.4 34.4L130.4 36.6L136.0 39.5L141.3 42.9L146.2 46.9L150.5 51.3L154.3 56.0L157.5 61.1L160.0 66.6L161.5 72.5L161.5 72.5L157.8 69.1L153.9 65.9L149.8 63.1L145.5 60.5L141.0 58.3L136.4 56.4L131.6 54.8L126.7 53.6L121.8 52.7L116.8 52.2L111.8 52.0L106.8 52.2L101.8 52.7L96.8 53.7L92.0 54.9L87.2 56.5L82.6 58.5L78.1 60.7L73.8 63.3L69.7 66.2L65.8 69.4L62.2 72.8L58.8 76.5L55.7 80.4L52.8 84.6L50.3 88.9L48.1 93.4L46.2 98.1Z" fill="#3BA5E3"/>',
    },
    {
      svg: '<circle cx="95.0" cy="34.6" r="18.5" fill="#3BA5E3" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [95, 34.6],
    },
    {
      svg: '<path d="M75.9 182.0L71.3 181.7L66.8 180.7L62.4 179.3L58.1 177.5L54.0 175.3L49.9 172.8L46.0 169.9L42.4 166.7L38.9 163.2L35.7 159.4L32.8 155.4L30.1 151.1L27.8 146.6L25.8 141.9L24.2 137.0L22.9 132.0L22.0 126.9L21.5 121.8L21.4 116.6L21.7 111.4L22.4 106.2L23.7 101.1L26.1 96.4L29.7 92.3L34.3 88.8L39.7 86.1L45.9 84.3L53.3 83.9L53.3 83.9L51.2 87.3L49.3 90.8L47.6 94.5L46.2 98.2L44.9 102.0L43.9 105.9L43.1 109.8L42.5 113.8L42.1 117.8L42.0 121.8L42.1 125.8L42.4 129.8L43.0 133.8L43.8 137.7L44.8 141.6L46.0 145.4L47.5 149.2L49.2 152.8L51.0 156.4L53.1 159.8L55.4 163.1L57.8 166.3L60.4 169.4L63.2 172.2L66.2 174.9L69.3 177.5L72.6 179.8L75.9 182.0Z" fill="#6CB33F"/>',
    },
    {
      svg: '<circle cx="24.6" cy="105.0" r="18.5" fill="#6CB33F" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [24.6, 105],
      delay: 160,
    },
    {
      svg: '<path d="M160.6 172.4L163.5 179.8L164.6 186.0L164.6 191.4L163.3 195.7L161.0 198.6L157.9 200.6L154.7 202.2L151.3 203.7L147.9 205.0L144.5 206.0L141.0 206.8L137.4 207.4L133.8 207.7L130.3 207.9L126.7 207.8L123.1 207.5L119.6 206.9L116.2 206.2L112.8 205.3L109.5 204.1L106.4 202.8L103.3 201.2L100.3 199.5L97.5 197.6L94.8 195.5L92.3 193.2L90.0 190.7L88.1 187.8L88.1 187.8L90.7 188.7L93.4 189.5L96.1 190.2L98.8 190.7L101.6 191.2L104.3 191.6L107.1 191.8L109.9 192.0L112.7 192.0L115.5 191.9L118.3 191.7L121.1 191.4L123.8 191.0L126.6 190.5L129.3 189.8L132.0 189.1L134.6 188.2L137.2 187.3L139.8 186.2L142.4 185.1L144.9 183.8L147.3 182.4L149.7 181.0L152.0 179.4L154.3 177.8L156.5 176.1L158.6 174.3L160.6 172.4Z" fill="#F7B52C"/>',
    },
    {
      svg: '<circle cx="159.2" cy="197.5" r="18.5" fill="#F7B52C" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [159.2, 197.5],
      delay: 320,
    },
    {
      svg: '<path d="M164.8 76.1L170.3 76.7L175.1 78.3L179.7 80.4L184.0 83.0L187.9 86.1L191.5 89.6L194.7 93.5L197.4 97.7L199.6 102.2L201.2 107.0L202.3 111.8L202.8 116.8L202.9 121.8L202.5 126.7L201.6 131.6L200.3 136.4L198.7 141.1L196.6 145.6L194.1 149.8L191.3 153.8L188.2 157.6L184.8 161.0L181.2 164.0L177.3 166.8L173.2 169.1L169.0 171.0L164.6 172.5L159.7 173.2L159.7 173.2L162.5 170.5L165.1 167.7L167.5 164.7L169.7 161.6L171.8 158.4L173.7 155.0L175.4 151.6L177.0 148.1L178.3 144.5L179.4 140.8L180.4 137.1L181.1 133.3L181.6 129.5L181.9 125.7L182.0 121.8L181.9 118.0L181.6 114.2L181.0 110.4L180.3 106.6L179.3 102.9L178.2 99.2L176.8 95.6L175.3 92.1L173.6 88.7L171.6 85.4L169.5 82.1L167.3 79.0L164.8 76.1Z" fill="#2CCFD3" fill-opacity=".14" stroke="#1BA6A8" stroke-width="2.6" stroke-dasharray="5 4"/><circle cx="200.8" cy="115.8" r="17" fill="{gap}" stroke="#1BA6A8" stroke-width="2.6" stroke-dasharray="5 4"/>',
    },
    {
      svg: '<path d="M200.8 108.8v14M193.8 115.8h14" stroke="#1BA6A8" stroke-width="3.6" stroke-linecap="round"/>',
      motion: 'pulse',
      pivot: [200.8, 115.8],
    },
  ],
  apart: [
    {
      svg: '<path d="M44.3 88.2L43.3 82.3L43.4 76.4L44.2 70.5L45.6 64.6L47.7 58.9L50.5 53.3L53.8 48.0L57.7 43.0L62.1 38.4L67.0 34.3L72.4 30.7L78.1 27.6L84.1 25.2L90.4 23.4L96.8 22.2L103.3 21.8L109.8 22.0L116.2 22.9L122.5 24.6L128.5 26.8L134.1 29.7L139.4 33.1L144.3 37.1L148.6 41.4L152.4 46.2L155.6 51.3L158.1 56.7L159.6 62.7L159.6 62.7L155.9 59.3L152.0 56.1L147.9 53.3L143.6 50.7L139.1 48.5L134.4 46.6L129.7 45.0L124.8 43.7L119.9 42.9L114.9 42.3L109.9 42.2L104.9 42.4L99.9 42.9L94.9 43.8L90.1 45.1L85.3 46.7L80.7 48.7L76.2 50.9L71.9 53.5L67.8 56.4L63.9 59.6L60.3 63.0L56.9 66.7L53.8 70.6L50.9 74.8L48.4 79.1L46.2 83.6L44.3 88.2Z" fill="#3BA5E3"/>',
    },
    {
      svg: '<circle cx="93.1" cy="24.8" r="18.5" fill="#3BA5E3" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [93.1, 24.8],
    },
    {
      svg: '<path d="M66.1 180.1L61.5 179.8L57.0 178.8L52.6 177.4L48.3 175.6L44.1 173.4L40.1 170.9L36.2 168.0L32.6 164.8L29.1 161.3L25.9 157.5L23.0 153.5L20.3 149.2L18.0 144.7L16.0 140.0L14.4 135.1L13.1 130.1L12.2 125.0L11.7 119.9L11.6 114.7L11.9 109.5L12.6 104.3L13.9 99.2L16.3 94.5L19.9 90.4L24.5 86.9L29.9 84.2L36.1 82.4L43.5 82.0L43.5 82.0L41.4 85.4L39.5 88.9L37.8 92.6L36.3 96.3L35.1 100.1L34.1 104.0L33.2 107.9L32.7 111.9L32.3 115.9L32.2 119.9L32.3 123.9L32.6 127.9L33.2 131.9L34.0 135.8L35.0 139.7L36.2 143.5L37.7 147.3L39.3 150.9L41.2 154.5L43.3 157.9L45.6 161.2L48.0 164.4L50.6 167.4L53.4 170.3L56.4 173.0L59.5 175.6L62.8 177.9L66.1 180.1Z" fill="#6CB33F"/>',
    },
    {
      svg: '<circle cx="14.8" cy="103.1" r="18.5" fill="#6CB33F" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [14.8, 103.1],
      delay: 160,
    },
    {
      svg: '<path d="M165.9 180.8L168.8 188.3L169.9 194.5L169.9 199.9L168.6 204.1L166.3 207.1L163.2 209.0L160.0 210.7L156.6 212.2L153.2 213.4L149.8 214.5L146.3 215.3L142.7 215.9L139.1 216.2L135.6 216.4L132.0 216.3L128.4 216.0L124.9 215.4L121.5 214.7L118.1 213.7L114.8 212.6L111.7 211.2L108.6 209.7L105.6 208.0L102.8 206.1L100.1 204.0L97.6 201.7L95.3 199.2L93.4 196.3L93.4 196.3L96.0 197.2L98.7 198.0L101.4 198.6L104.1 199.2L106.9 199.7L109.6 200.1L112.4 200.3L115.2 200.4L118.0 200.5L120.8 200.4L123.6 200.2L126.3 199.9L129.1 199.5L131.9 199.0L134.6 198.3L137.3 197.6L139.9 196.7L142.5 195.8L145.1 194.7L147.7 193.5L150.2 192.3L152.6 190.9L155.0 189.5L157.3 187.9L159.6 186.3L161.8 184.5L163.9 182.7L165.9 180.8Z" fill="#F7B52C"/>',
    },
    {
      svg: '<circle cx="164.5" cy="206.0" r="18.5" fill="#F7B52C" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [164.5, 206],
      delay: 320,
    },
    {
      svg: '<path d="M174.8 75.4L180.2 76.0L185.1 77.6L189.6 79.7L193.9 82.3L197.9 85.4L201.5 88.9L204.7 92.8L207.4 97.0L209.6 101.5L211.2 106.3L212.3 111.1L212.8 116.1L212.8 121.1L212.4 126.0L211.6 130.9L210.3 135.7L208.6 140.4L206.6 144.9L204.1 149.1L201.3 153.1L198.2 156.9L194.8 160.3L191.2 163.3L187.3 166.1L183.2 168.4L179.0 170.3L174.5 171.8L169.7 172.5L169.7 172.5L172.5 169.8L175.0 167.0L177.5 164.0L179.7 160.9L181.8 157.7L183.7 154.3L185.4 150.9L186.9 147.4L188.3 143.8L189.4 140.1L190.3 136.4L191.1 132.6L191.6 128.8L191.9 125.0L192.0 121.1L191.9 117.3L191.5 113.5L191.0 109.7L190.3 105.9L189.3 102.2L188.2 98.5L186.8 94.9L185.3 91.4L183.5 88.0L181.6 84.7L179.5 81.4L177.2 78.3L174.8 75.4Z" fill="#2CCFD3"/>',
    },
    {
      svg: '<circle cx="210.8" cy="115.1" r="18.5" fill="#2CCFD3" stroke="{gap}" stroke-width="4"/>',
      motion: 'head',
      pivot: [210.8, 115.1],
      delay: 480,
    },
  ],
  plane: [
    {
      svg: '<g transform="translate(222 47) scale(0.92)"><path d="M-72 36Q-38 30 -20 12" fill="none" stroke="#F7B52C" stroke-width="5" stroke-linecap="round"/><g transform="rotate(-28) translate(-24 -24)"><path d="M39 22.3c2 0 3.6.8 3.6 1.7s-1.6 1.7-3.6 1.7H29.2l-7.6 10.6h-3.9l3.6-10.6h-6.6l-3 3.8H8.4l1.8-5.5-1.8-5.5h3.3l3 3.8h6.6l-3.6-10.6h3.9l7.6 10.6z" fill="#1BA6A8"/></g></g>',
      motion: 'plane',
      pivot: [199.1, 54.5],
    },
  ],
};

const WINDOWS = {
  next: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M0 -56v13M-56 0h13M56 0h-13" stroke="#3BA5E3" stroke-width="5" stroke-linecap="round"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 18)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 -12) scale(.92)"><path d="M33 -36 13 9 -13 -12z" fill="#F28A21"/><path d="M33 -36 13 9 -33 33z" fill="#E8622A" opacity=".9"/><path d="M33 -36 -13 -12 -33 33z" fill="#F28A21"/><circle r="8.5" fill="#FFFFFF"/></g></g></g>',
      motion: 'needle',
      pivot: [112, 110],
    },
  ],
  done: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><circle cx="10" cy="-28" r="13" fill="#F7B52C"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 10)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(-62 18)"><path d="M31 -6v-38" stroke="#0B6763" stroke-width="4" stroke-linecap="round"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(-62 18)"><path d="M33 -44c9 -5 14 4 24 -1v19c-10 5 -15 -4 -24 1z" fill="#F28A21"/></g></g></g>',
      motion: 'flag',
      pivot: [83, 115.6],
    },
  ],
  trips: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path transform="translate(-30 -22) scale(1.05)" d="M-18 8a8 8 0 0 1 1-16 12 12 0 0 1 22-3A9.500 9.500 0 0 1 18 8z" fill="#FFFFFF"/><path transform="translate(12 -44) scale(0.7)" d="M-18 8a8 8 0 0 1 1-16 12 12 0 0 1 22-3A9.500 9.500 0 0 1 18 8z" fill="#FFFFFF"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 12)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
  ],
  day: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><circle cx="-22" cy="-28" r="13" fill="#F7B52C"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 10)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M-38 46C-18 22 6 46 26 22" fill="none" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 9"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(-40 46) scale(0.9)"><path d="M0 0C-9 -11 -13 -16 -13 -23a13 13 0 0 1 26 0c0 7 -4 12 -13 23z" fill="#F28A21"/><circle cy="-23" r="5" fill="#FFFFFF"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(28 20) scale(1.1)"><path d="M0 0C-9 -11 -13 -16 -13 -23a13 13 0 0 1 26 0c0 7 -4 12 -13 23z" fill="#E8622A"/><circle cy="-23" r="5" fill="#FFFFFF"/></g></g></g>',
      motion: 'pulse',
      pivot: [140, 122.2],
    },
  ],
  ideas: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 12)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><circle cx="0" cy="-20" r="18" fill="#F7B52C"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M0 -54v7M-29 -42l5 5M29 -42l-5 5M-38 -18h7M38 -18h-7" stroke="#F7B52C" stroke-width="5" stroke-linecap="round"/></g></g>',
      motion: 'pulse',
      pivot: [112, 86],
    },
  ],
  search: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 14)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M17 11l22 22" stroke="#0B6763" stroke-width="11" stroke-linecap="round"/><circle cx="-4" cy="-10" r="28" fill="#FFFFFF" stroke="#1BA6A8" stroke-width="7"/><path d="M-12 -16a8 8 0 1 1 11 8c-2.500 1 -3 2.500 -3 5" fill="none" stroke="#F28A21" stroke-width="5.500" stroke-linecap="round"/><circle cx="-4" cy="6" r="3.300" fill="#F28A21"/></g></g>',
      motion: 'seek',
      pivot: [115.5, 119.5],
    },
  ],
  packing: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 22)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M-14 -24v-9a6 6 0 0 1 6 -6h16a6 6 0 0 1 6 6v9" fill="none" stroke="#0B6763" stroke-width="6"/><rect x="-38" y="-25" width="76" height="58" rx="11" fill="#F28A21"/><path d="M-20 -25v58M20 -25v58" stroke="#FFD9A8" stroke-width="6"/><circle cx="0" cy="4" r="11" fill="#FFFFFF"/><path d="M5 -3 2 6 -5 11 -2 2z" fill="#E8622A"/><path d="M-27 33v5M27 33v5" stroke="#0B6763" stroke-width="7" stroke-linecap="round"/></g></g>',
    },
  ],
  shirt: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 30)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M-70 -38Q0 -22 70 -38" fill="none" stroke="#0B6763" stroke-width="3"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path transform="translate(-38 -33) scale(0.86)" d="M-8 0C-5 6 5 6 8 0l14 6 -5 14 -6 -2v24h-22v-24l-6 2 -5 -14z" fill="#3BA5E3"/></g></g>',
      motion: 'hang',
      pivot: [74, 89],
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path transform="translate(0 -30) scale(1)" d="M-8 0C-5 6 5 6 8 0l14 6 -5 14 -6 -2v24h-22v-24l-6 2 -5 -14z" fill="#F28A21"/></g></g>',
      motion: 'hang',
      pivot: [112, 92],
      delay: 220,
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path transform="translate(38 -33) scale(0.86)" d="M-8 0C-5 6 5 6 8 0l14 6 -5 14 -6 -2v24h-22v-24l-6 2 -5 -14z" fill="#6CB33F"/></g></g>',
      motion: 'hang',
      pivot: [150, 89],
      delay: 440,
    },
  ],
  tasks: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 34)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><rect x="-30" y="-42" width="60" height="74" rx="10" fill="#FFFFFF" stroke="#1BA6A8" stroke-width="5"/><rect x="-13" y="-50" width="26" height="14" rx="6" fill="#0B6763"/><rect x="-20" y="-25" width="11" height="11" rx="3.500" fill="#6CB33F"/><path d="M-2 -19.5h20" stroke="#C9D9DC" stroke-width="5" stroke-linecap="round"/><rect x="-20" y="-7" width="11" height="11" rx="3.500" fill="#F7B52C"/><path d="M-2 -1.5h20" stroke="#C9D9DC" stroke-width="5" stroke-linecap="round"/><rect x="-20" y="11" width="11" height="11" rx="3.500" fill="#3BA5E3"/><path d="M-2 16.5h20" stroke="#C9D9DC" stroke-width="5" stroke-linecap="round"/></g></g>',
    },
  ],
  fund: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 36)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><circle cx="-27" cy="-24" r="10" fill="#3BA5E3" stroke="#FFFFFF" stroke-width="3"/></g></g>',
      motion: 'coin',
      pivot: [85, 98],
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><circle cx="-9" cy="-38" r="10" fill="#6CB33F" stroke="#FFFFFF" stroke-width="3"/></g></g>',
      motion: 'coin',
      pivot: [103, 84],
      delay: 180,
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><circle cx="11" cy="-27" r="10" fill="#F7B52C" stroke="#FFFFFF" stroke-width="3"/></g></g>',
      motion: 'coin',
      pivot: [123, 95],
      delay: 360,
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><circle cx="28" cy="-40" r="10" fill="#2CCFD3" stroke="#FFFFFF" stroke-width="3"/></g></g>',
      motion: 'coin',
      pivot: [140, 82],
      delay: 540,
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><rect x="-40" y="-8" width="80" height="46" rx="12" fill="#0B6763"/><path d="M-40 6h80" stroke="#FFFFFF" stroke-width="3" opacity=".55"/><rect x="14" y="10" width="32" height="16" rx="8" fill="#F28A21" stroke="#FFFFFF" stroke-width="3"/><circle cx="24" cy="18" r="3" fill="#FFFFFF"/></g></g>',
    },
  ],
  price: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path transform="translate(-36 2) scale(0.8)" d="M-18 8a8 8 0 0 1 1-16 12 12 0 0 1 22-3A9.500 9.500 0 0 1 18 8z" fill="#FFFFFF"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 26)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M-46 -34 -22 -20 -4 -28 22 2" fill="none" stroke="#3BA5E3" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><circle cx="22" cy="2" r="9" fill="#6CB33F" stroke="#FFFFFF" stroke-width="4"/></g></g>',
      motion: 'pulse',
      pivot: [134, 124],
    },
  ],
  invite: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M0 -56v13M-56 0h13M56 0h-13" stroke="#3BA5E3" stroke-width="5" stroke-linecap="round"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 18)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 -12) scale(.92)"><path d="M33 -36 13 9 -13 -12z" fill="#F28A21"/><path d="M33 -36 13 9 -33 33z" fill="#E8622A" opacity=".9"/><path d="M33 -36 -13 -12 -33 33z" fill="#F28A21"/><circle r="8.5" fill="#FFFFFF"/></g></g></g>',
      motion: 'needle',
      pivot: [112, 110],
    },
  ],
  quiet: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><rect x="-72" y="-72" width="144" height="144" fill="#1C4560"/><path d="M14 -48a19 19 0 1 0 17 27A16 16 0 0 1 14 -48z" fill="#F7B52C"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g fill="#FFFFFF"><circle cx="-32" cy="-34" r="2.400"/><circle cx="-12" cy="-50" r="1.800"/><circle cx="44" cy="-20" r="2"/><circle cx="-46" cy="-12" r="1.800"/></g></g></g>',
      motion: 'twinkle',
      pivot: [111.1, 91],
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 14)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M-72 -72H72V90H-72z" fill="#12324A" opacity=".28"/></g></g>',
    },
  ],
  offline: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 26)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 -14)"><path d="M-34 -8a48 48 0 0 1 68 0M-21 6a30 30 0 0 1 42 0" fill="none" stroke="#9FB3BA" stroke-width="7" stroke-linecap="round"/><circle cy="21" r="6" fill="#9FB3BA"/><path d="M-26 -22 26 28" stroke="#E8622A" stroke-width="7" stroke-linecap="round"/></g></g></g>',
    },
  ],
  lost: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M0 -56v13M-56 0h13M56 0h-13" stroke="#3BA5E3" stroke-width="5" stroke-linecap="round"/><path d="M0 56v-13" stroke="#3BA5E3" stroke-width="5" stroke-linecap="round"/><path d="M-44 44C-60 12 -8 34 -22 2S 44 2 30 -38" fill="none" stroke="#9FB3BA" stroke-width="4" stroke-linecap="round" stroke-dasharray="1 9"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="scale(.8)"><path d="M33 -36 13 9 -13 -12z" fill="#F28A21"/><path d="M33 -36 13 9 -33 33z" fill="#E8622A" opacity=".9"/><path d="M33 -36 -13 -12 -33 33z" fill="#F28A21"/><circle r="8.5" fill="#FFFFFF"/></g></g></g>',
      motion: 'spin',
      pivot: [112, 122],
    },
  ],
  lock: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path d="M0 -56v13M-56 0h13M56 0h-13" stroke="#3BA5E3" stroke-width="5" stroke-linecap="round"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 24)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 2)"><path d="M-17 -8v-12a17 17 0 0 1 34 0v12" fill="none" stroke="#0B6763" stroke-width="8" stroke-linecap="round"/><rect x="-29" y="-10" width="58" height="44" rx="12" fill="#F28A21"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 2)"><circle cy="7" r="6.5" fill="#FFFFFF"/><rect x="-2.6" y="9" width="5.2" height="13" rx="2.6" fill="#FFFFFF"/></g></g></g>',
      motion: 'pulse',
      pivot: [112, 135.3],
    },
  ],
  mail: [
    { svg: '<g transform="translate(112 122)"><circle r="64" fill="{sky}"/></g>' },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><path transform="translate(-34 -40) scale(0.7)" d="M-18 8a8 8 0 0 1 1-16 12 12 0 0 1 22-3A9.500 9.500 0 0 1 18 8z" fill="#FFFFFF"/></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 26)"><rect x="-72" y="14" width="144" height="80" fill="#46BFE8"/><path d="M-2 15c1-11 4-16 9-16s8 5 9 16zM16 15c2-19 8-32 16-32 6 0 9 7 12 14 2-4 4-6 7-6 8 0 10 13 12 24z" fill="#1BA6A8"/><path d="M-72 18C-46 -4 -14 6 10 32L-20 90H-72z" fill="#93CF63"/><path d="M-72 38C-42 14 2 24 30 43 22 58 -4 60 -18 90H-72z" fill="#2E9E4F"/><path d="M30 43c20 9 -8 19 -34 30l-6 17h34c4 -20 30 -32 6 -47z" fill="#EAF8FC"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 -2)"><rect x="-40" y="-26" width="80" height="54" rx="11" fill="#2CCFD3"/><path d="M-40 -15a11 11 0 0 1 11 -11h58a11 11 0 0 1 11 11L0 10z" fill="#3BA5E3"/><path d="M-37 -19 0 8 37 -19" fill="none" stroke="#FFFFFF" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/></g></g></g>',
    },
    {
      svg: '<g transform="translate(112 122)"><g clip-path="url(#{id})"><g transform="translate(0 -2)"><circle cx="35" cy="-25" r="11" fill="#F28A21" stroke="#FFFFFF" stroke-width="3.500"/><path d="M30 -25l3.500 3.500 6.500 -7" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g></g></g>',
      motion: 'pulse',
      pivot: [147, 95],
    },
  ],
} satisfies Record<string, SceneLayer[]>;

export type SceneName = keyof typeof WINDOWS;

/** Every layer of a scene, back to front: the window, the four companions, then the plane. */
export function sceneLayers(name: SceneName): SceneLayer[] {
  const ring = name === 'invite' ? 'seat' : name === 'offline' ? 'apart' : 'ring';
  const grounded = name === 'offline' || name === 'lost' || name === 'quiet';
  return [...WINDOWS[name], ...FRAMES[ring], ...(grounded ? [] : FRAMES.plane)];
}
