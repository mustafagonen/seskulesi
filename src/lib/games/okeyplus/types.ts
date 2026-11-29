import type { Kule101Action, Kule101State, Meld, OpenMode, SeatPlayer } from '../kule101/types';

/** Okey Plus ve 101Kule aynı kural motorunu paylaşır. */
export type OkeyPlusState = Kule101State;
export type OkeyPlusAction = Kule101Action;
export type { Meld, OpenMode, SeatPlayer };
