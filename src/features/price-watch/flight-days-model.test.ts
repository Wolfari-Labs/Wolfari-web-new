import { describe, expect, it } from 'vitest';
import { flightDays, nearTrip } from './flight-days-model';

const trip = { first: '2027-01-15', last: '2027-01-18' };

describe('flight day strip', () => {
  it('shows the trip with two weeks on each side, never before today', () => {
    const days = flightDays('2026-12-01', trip, '');
    expect([days[0], days.at(-1)]).toEqual(['2027-01-01', '2027-02-01']);
    expect(flightDays('2027-01-10', trip, '')[0]).toBe('2027-01-10');
  });

  it('shows the coming month once the trip is over', () => {
    const days = flightDays('2027-03-01', trip, '');
    expect(days).toHaveLength(31);
    expect(days[0]).toBe('2027-03-01');
  });

  it('moves to a chosen day outside the row', () => {
    const days = flightDays('2026-12-01', trip, '2027-04-20');
    expect([days[0], days.at(-1)]).toEqual(['2027-04-06', '2027-05-04']);
    // A day that has passed cannot be shown, so the row stays at the trip.
    expect(flightDays('2026-12-01', trip, '2026-10-01')).toContain('2027-01-15');
  });

  it('keeps the row short for a very long trip', () => {
    const long = { first: '2027-01-15', last: '2027-12-18' };
    expect(flightDays('2026-12-01', long, '')).toHaveLength(120);
    expect(flightDays('2026-12-01', long, long.last)).toContain(long.last);
  });

  it('says where a day falls against the trip', () => {
    expect(nearTrip('2027-01-15', trip)).toEqual({ kind: 'first' });
    expect(nearTrip('2027-01-18', trip)).toEqual({ kind: 'last' });
    expect(nearTrip('2027-01-13', trip)).toEqual({ kind: 'before', count: 2 });
    expect(nearTrip('2027-01-19', trip)).toEqual({ kind: 'after', count: 1 });
    expect(nearTrip('2027-01-16', trip)).toEqual({ kind: 'during', day: 2, total: 4 });
  });
});
