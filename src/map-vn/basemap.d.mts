import type { Map, StyleSpecification } from 'maplibre-gl';

export const release: string;
export function vietnamStyle(data: unknown): StyleSpecification;
export function watchBasemap(map: Map, ready: () => void, unavailable: () => void): () => void;
