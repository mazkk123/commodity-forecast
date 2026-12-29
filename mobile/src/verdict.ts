import type { Forecast } from './api';

/** Same bar as the backend's calls.CALL: a chance must reach this to be worth acting on. */
export const NEED = 0.7;

export const verdict = (up: number): 'Buy' | 'Sell' | 'Wait' => (up >= NEED ? 'Buy' : up <= 1 - NEED ? 'Sell' : 'Wait');

/** The horizon whose chance is furthest from 50%, as the backend picks it. */
export const strongest = (f: Forecast[]) => f.reduce((a, b) => (Math.abs(b.chance_up - 0.5) > Math.abs(a.chance_up - 0.5) ? b : a));
