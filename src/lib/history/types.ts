export interface RoomVisit {
  id: string;
  roomId: string;
  towerId: string;
  userId: string;
  name: string;
  photoURL: string;
  joinedAt: number;
  lastSeenAt: number;
  leftAt: number | null;
}

export interface RoomPlay {
  id: string;
  roomId: string;
  tableId: string;
  game: string;
  phase: 'playing' | 'finished';
  hostName: string;
  players: { userId: string; name: string }[];
  startedAt: number;
  updatedAt: number;
  endedAt: number | null;
}

export interface GatheringPerson {
  userId: string;
  name: string;
  photoURL: string;
  arrivedAt: number;
  leftAt: number;
  minutes: number;
  late: boolean;
  early: boolean;
  stillHere: boolean;
}

export interface Gathering {
  id: string;
  dayKey: string;
  dayLabel: string;
  start: number;
  end: number;
  ongoing: boolean;
  crew: boolean;
  people: GatheringPerson[];
  games: { name: string; startedAt: number }[];
  lines: string[];
}
