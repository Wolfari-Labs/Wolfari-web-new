import { describe, expect, it, vi } from 'vitest';
import { createMockPlanRepository } from '@/features/plan/plan-repository.mock';
import { activityDate, localTime } from '@/features/plan/itinerary-model';
import { copyTrip, tripLength } from './copy-trip';
import { planSheets, type SheetLabels } from './plan-xlsx';
import { addDays } from './trip-calendar-model';
import { createMockTripsRepository, MOCK_TRIPS } from './trips-repository.mock';

const source = MOCK_TRIPS[0]!;
const START = '2028-02-28';

async function setUp() {
  const trips = createMockTripsRepository();
  const plan = createMockPlanRepository();
  const original = await plan.get(source.id);
  const target = await trips.create({
    name: 'Bản sao',
    startDate: START,
    endDate: addDays(START, tripLength(source) - 1),
    timezone: source.timezone,
  });
  return { plan, original, target };
}

/** Everything a person reads in the plan, without ids. */
const shape = (plan: Awaited<ReturnType<ReturnType<typeof createMockPlanRepository>['get']>>) => {
  const places = new Map(plan.selected_locations.map((item) => [item.id, item.name]));
  const zone = source.timezone;
  return {
    places: plan.selected_locations.map((item) => item.name),
    activities: plan.activities.map((item) => [
      item.title,
      item.activity_type,
      item.starts_at && localTime(item.starts_at, zone),
      item.ends_at && localTime(item.ends_at, zone),
      item.selected_location_id && places.get(item.selected_location_id),
    ]),
    outfits: plan.dress_codes.map((item) => [item.scope_type, item.label, item.description]),
    packing: plan.packing_items.map((item) => [item.name, item.quantity, item.category]),
  };
};

describe('duplicating a trip', () => {
  it('copies the whole plan and moves every day by the same amount', async () => {
    const { plan, original, target } = await setUp();
    expect(original.activities.length).toBeGreaterThan(0);
    await copyTrip(plan, target, START, { trip: source, plan: original });
    const copy = await plan.get(target.id);
    expect(shape(copy)).toEqual(shape(original));
    const zone = source.timezone;
    const first = Date.parse(source.start_at.slice(0, 10));
    const offsets = (list: typeof original.activities, start: number) =>
      list.map((item) => {
        const day = activityDate(item, zone);
        return day && (Date.parse(day) - start) / 86_400_000;
      });
    const shift = offsets(copy.activities, 0).map(
      (day, i) => day !== null && Number(day) - Number(offsets(original.activities, 0)[i]),
    );
    expect(new Set(shift).size).toBe(1);
    expect(first).toBeGreaterThan(0);
    // Whom things were given to and what was done belong to the old trip.
    expect(copy.packing_items.every((item) => !item.assigned_member_id)).toBe(true);
    expect(copy.activities.every((item) => item.status === 'TODO')).toBe(true);
    // The original is only read.
    expect(await plan.get(source.id)).toEqual(original);
  });

  it('continues after a lost response at any step without duplicates', async () => {
    const { original } = await setUp();
    for (const step of [
      'createPin',
      'selectPlace',
      'reorderLocations',
      'createActivity',
      'createDressCode',
      'createPackingBatch',
    ] as const) {
      const { plan, target } = await setUp();
      const real = plan[step].bind(plan) as (...args: unknown[]) => Promise<unknown>;
      let calls = 0;
      const spy = vi.spyOn(plan, step).mockImplementation((async (...args: unknown[]) => {
        const result = await real(...args);
        if (++calls === 1) throw new Error('response lost');
        return result;
      }) as never);
      const from = { trip: source, plan: original };
      const attempt = copyTrip(plan, target, START, from);
      if (!original.dress_codes.length && step === 'createDressCode') await attempt;
      else if (step === 'createPin' && !calls) await attempt.catch(() => undefined);
      else await expect(attempt, step).rejects.toThrow('response lost');
      spy.mockRestore();
      await copyTrip(plan, target, START, from);
      const copy = shape(await plan.get(target.id));
      expect(copy, step).toEqual(shape(original));
    }
  });

  it('leaves what someone else added alone', async () => {
    const { plan, original, target } = await setUp();
    const pin = await plan.createPin(target.id, (await plan.get(target.id)).plan_version, {
      name: 'Quán quen',
      address: null,
      latitude: '16.1',
      longitude: '108.2',
    });
    await copyTrip(plan, target, START, { trip: source, plan: original });
    const copy = await plan.get(target.id);
    expect(copy.selected_locations.map((item) => item.id)).toContain(pin.id);
    expect(copy.selected_locations).toHaveLength(original.selected_locations.length + 1);
  });
});

describe('plan as sheets', () => {
  it('has a row for every item and no fund figures', async () => {
    const plan = await createMockPlanRepository().get(source.id);
    const labels: SheetLabels = {
      sheets: { itinerary: 'a', places: 'b', packing: 'c', outfits: 'd' },
      itinerary: Array(9).fill('x'),
      places: Array(4).fill('x'),
      packing: Array(8).fill('x'),
      outfits: Array(3).fill('x'),
      unscheduled: '-',
      done: 'done',
      todo: 'todo',
      wholeTrip: 'trip',
      date: (day) => day,
      type: (code) => code,
      member: (id) => id,
    };
    const sheets = planSheets(source, plan, labels);
    expect(sheets.map((sheet) => sheet.rows.length)).toEqual([
      plan.activities.length,
      plan.selected_locations.length,
      plan.packing_items.length,
      plan.dress_codes.length,
    ]);
    for (const sheet of sheets) {
      expect(sheet.widths).toHaveLength(sheet.header.length);
      for (const row of sheet.rows) expect(row).toHaveLength(sheet.header.length);
    }
  });
});
