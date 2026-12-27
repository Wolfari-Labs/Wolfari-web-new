/** Wall-clock times as minutes from midnight, "HH:mm" text and the colour of the sky at that hour. */
const DAY = 24 * 60;
const inDay = (minutes: number) => ((minutes % DAY) + DAY) % DAY;

export const minutesOf = (clock: string) =>
  Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

/** 545 → "09:05"; past midnight it reads as the next morning. */
export const clockOf = (minutes: number) => {
  const at = inDay(minutes);
  return `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
};

/** Minutes from one clock time to the next; the same time again is a whole day. */
export const minutesBetween = (start: string, end: string) =>
  inDay(minutesOf(end) - minutesOf(start)) || DAY;

/** Reads a typed time the way people write it: "9", "930", "9:30", "9h30"; null when it is not one. */
export function readClock(text: string): string | null {
  const value = text.trim();
  const match =
    /^(\d{1,2})(\d{2})$/.exec(value) ?? /^(\d{1,2})\s*(?:[:h.]\s*(\d{1,2})?)?$/i.exec(value);
  const hour = Number(match?.[1]);
  const minute = Number(match?.[2] ?? 0);
  return match && hour < 24 && minute < 60 ? clockOf(hour * 60 + minute) : null;
}

type Rgb = [red: number, green: number, blue: number];
/** The sky's colour at a few moments of the day (minutes from midnight), softened for text. */
const TONES: [minute: number, colour: Rgb][] = [
  [0, [190, 198, 230]],
  [270, [201, 205, 236]],
  [330, [222, 207, 232]],
  [375, [250, 215, 192]],
  [435, [253, 230, 200]],
  [540, [221, 239, 245]],
  [720, [196, 230, 244]],
  [900, [208, 235, 241]],
  [990, [250, 231, 192]],
  [1080, [248, 206, 176]],
  [1170, [217, 196, 226]],
  [1260, [197, 204, 235]],
  [1440, [190, 198, 230]],
];

export function skyTone(minute: number) {
  const at = inDay(minute);
  const index = Math.max(
    1,
    TONES.findIndex(([when]) => when >= at),
  );
  const [from, first] = TONES[index - 1] ?? [0, [190, 198, 230] as Rgb];
  const [to, second] = TONES[index] ?? [DAY, first];
  const share = to === from ? 0 : (at - from) / (to - from);
  const mix = (channel: 0 | 1 | 2) =>
    Math.round(first[channel] + (second[channel] - first[channel]) * share);
  return `rgb(${mix(0)} ${mix(1)} ${mix(2)})`;
}
