import type { Coordinate } from './plan-repository';

/** A typed latitude or longitude, or null when it is not a number within ±`limit`. */
export function parseDegrees(value: string, limit: 90 | 180) {
  const trimmed = value.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return null;
  const degrees = Number(trimmed);
  return Number.isFinite(degrees) && Math.abs(degrees) <= limit ? degrees : null;
}

/** Degrees as the API stores them: at most six decimals, no trailing zeros. */
export function formatDegrees(value: number) {
  const fixed = value.toFixed(6).replace(/\.?0+$/, '');
  return fixed === '-0' ? '0' : fixed;
}

/** "16.0544, 108.2478" pasted into one field, as copied from most map apps. */
export function splitPair(value: string): [string, string] | null {
  const match = /^\s*(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)\s*$/.exec(value);
  return match?.[1] && match[2] ? [match[1], match[2]] : null;
}

/** The route service only answers for points inside Vietnam. */
export const inVietnam = ({ latitude, longitude }: Coordinate) =>
  latitude >= 8 && latitude <= 23.5 && longitude >= 102 && longitude <= 110;
