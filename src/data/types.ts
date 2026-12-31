export type DayType = 'weekday' | 'sat' | 'sun';
export const DAY_TYPES: DayType[] = ['weekday', 'sat', 'sun'];

export interface Route { id: string; name: string }
export interface Stop { id: string; code: string; name: string; lat: number; lon: number }
/** A sequence of stops; `offsets` are seconds after the trip starts. */
export interface Pattern { route: number; headsign: string; dir: number; stops: number[]; offsets: number[] }
/** [trip_id, pattern index, start time in seconds after service-day midnight] */
export type Trip = [string, number, number];

export interface Timetable {
  built: string;
  routes: Route[];
  stops: Stop[];
  patterns: Pattern[];
  days: Partial<Record<DayType, Trip[]>>;
  /** yyyymmdd -> day type, for dates the feed names (holidays differ from their weekday) */
  dates: Record<string, DayType>;
}
