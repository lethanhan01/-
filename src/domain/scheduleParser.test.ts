import { describe, expect, it } from 'vitest';
import {
  blocksToBusyMap,
  busyMapToBlocks,
  createEmptyBusyMap,
  parseCsvSchedule,
  parseIcsSchedule,
  simulateImageOcrSchedule,
} from './scheduleParser';
import type { BusyBlockInput, BusyScheduleMap } from './types';

function makeRange(startMinute: number, endMinute: number): number[] {
  return Array.from({ length: endMinute - startMinute }, (_, idx) => startMinute + idx);
}

describe('scheduleParser', () => {
  it('parses CSV timetable into weekly busy minutes', () => {
    const csv = ['Thu,Start,End,Mon hoc', 'T2,07:30,11:00,CTDL', 'T5,13:00,16:00,CSDL'].join('\n');
    const parsed = parseCsvSchedule(csv);

    expect(parsed.source).toBe('csv');
    expect(parsed.subjects).toHaveLength(2);
    expect(parsed.busyMap.mon[0]).toBe(450);
    expect(parsed.busyMap.mon.at(-1)).toBe(659);
    expect(parsed.busyMap.thu[0]).toBe(780);
    expect(parsed.busyMap.thu.at(-1)).toBe(959);
  });

  it('parses ICS VEVENT entries into weekly busy minutes', () => {
    const ics = [
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'SUMMARY:Lap trinh Web',
      'DTSTART:20261116T130000',
      'DTEND:20261116T160000',
      'RRULE:FREQ=WEEKLY;BYDAY=WE',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n');

    const parsed = parseIcsSchedule(ics);
    expect(parsed.source).toBe('ics');
    expect(parsed.subjects).toHaveLength(1);
    expect(parsed.busyMap.wed[0]).toBe(780);
    expect(parsed.busyMap.wed.at(-1)).toBe(959);
  });

  it('produces simulated OCR schedule with busy slots across weekdays', () => {
    const parsed = simulateImageOcrSchedule('tkb-hust.png');
    expect(parsed.source).toBe('ocr-simulated');
    expect(parsed.subjects).toHaveLength(5);
    expect(parsed.busyMap.mon.length).toBe(240);
    expect(parsed.busyMap.sat).toEqual([]);
    expect(parsed.busyMap.sun).toEqual([]);
  });

  describe('busyMapToBlocks and blocksToBusyMap lossless round-trip', () => {
    it('merges contiguous minutes into blocks, handles multiple ranges per day, and skips empty days', () => {
      const busyMap: BusyScheduleMap = {
        ...createEmptyBusyMap(),
        mon: [...makeRange(450, 660), ...makeRange(810, 960)],
        wed: makeRange(0, 60),
        fri: makeRange(1380, 1440),
      };

      const blocks = busyMapToBlocks(busyMap);
      expect(blocks).toEqual<BusyBlockInput[]>([
        { weekday: 'mon', startMinute: 450, endMinute: 660 },
        { weekday: 'mon', startMinute: 810, endMinute: 960 },
        { weekday: 'wed', startMinute: 0, endMinute: 60 },
        { weekday: 'fri', startMinute: 1380, endMinute: 1440 },
      ]);

      const restored = blocksToBusyMap(blocks);
      expect(restored).toEqual(busyMap);
    });

    it('handles completely empty busy maps losslessly', () => {
      const empty = createEmptyBusyMap();
      const blocks = busyMapToBlocks(empty);
      expect(blocks).toEqual([]);
      expect(blocksToBusyMap(blocks)).toEqual(empty);
    });

    it('normalizes overlapping and adjacent blocks during round-trip', () => {
      const inputBlocks: BusyBlockInput[] = [
        { weekday: 'tue', startMinute: 600, endMinute: 720 },
        { weekday: 'tue', startMinute: 480, endMinute: 600 },
        { weekday: 'tue', startMinute: 660, endMinute: 780 },
        { weekday: 'sun', startMinute: 900, endMinute: 1020 },
      ];

      const busyMap = blocksToBusyMap(inputBlocks);
      expect(busyMap.tue).toEqual(makeRange(480, 780));
      expect(busyMap.sun).toEqual(makeRange(900, 1020));

      const merged = busyMapToBlocks(busyMap);
      expect(merged).toEqual<BusyBlockInput[]>([
        { weekday: 'tue', startMinute: 480, endMinute: 780 },
        { weekday: 'sun', startMinute: 900, endMinute: 1020 },
      ]);
    });
  });
});
