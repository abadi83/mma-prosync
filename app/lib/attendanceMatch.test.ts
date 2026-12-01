import { describe, expect, it } from 'vitest';
import { chooseAttendanceMatch } from './attendanceMatch';

describe('chooseAttendanceMatch', () => {
  it('mengembalikan ID kandidat terdekat', () => {
    expect(chooseAttendanceMatch([{ id: 'a', distance: 0.48 }, { id: 'b', distance: 0.31 }])?.id).toBe('b');
  });
  it('menolak dua ID dengan jarak berdekatan', () => {
    expect(chooseAttendanceMatch([{ id: 'a', distance: 0.31 }, { id: 'b', distance: 0.33 }])).toBeUndefined();
  });
  it('tidak menganggap sampel dari ID yang sama sebagai kandidat saingan', () => {
    expect(chooseAttendanceMatch([{ id: 'a', distance: 0.31 }, { id: 'a', distance: 0.33 }])?.id).toBe('a');
  });
  it('menolak jarak di luar ambang dan nilai tidak valid', () => {
    expect(chooseAttendanceMatch([{ id: 'a', distance: 0.51 }, { id: 'b', distance: NaN }])).toBeUndefined();
  });
});
