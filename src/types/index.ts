import { Timestamp } from 'firebase/firestore';

export interface Tower {
  id: string;
  uniqueId: string; // Örn: MUDO#1234 (Arama ve davet için)
  name: string;
  shortName: string; // 1-3 characters for logo
  description?: string;
  ownerId: string;
  ownerName: string;
  createdAt: Timestamp;
  roomCount: number;
  memberCount?: number;
  isPublic: boolean;
  tags: string[];
  bannerColor?: string; // Eski tek renk; primaryColor yoksa onun yerine kullanılır
  primaryColor?: string;
  secondaryColor?: string;
}

export interface UserProfile {
  uid: string;
  uniqueId: string; // Örn: ali#5566
  displayName: string;
  nickname?: string;
  email: string;
  photoURL?: string;
  createdAt: Timestamp;
  lastSeen: Timestamp;
  status: UserStatus;
  currentRoom?: string;
  settings: UserSettings;
  isPremium?: boolean;
  updatedAt?: Timestamp;
}

export interface Room {
  id: string;
  towerId: string; // Parent tower reference
  name: string;
  description?: string;
  createdBy: string;
  createdByName: string;
  createdAt: Timestamp;
  maxParticipants: number;
  isPublic: boolean; // Heritage or individual
  isQuickRoom: boolean;
  mapTheme?: string;
  activeParticipants: number;
  tags: string[];
  expiresAt?: Timestamp;
}

export interface RoomFormData {
  name: string;
  description?: string;
  maxParticipants: number;
  isPublic: boolean;
  tags: string[];
}

export interface RoomMessage {
  id: string;
  roomId: string;
  senderId: string;
  senderName: string;
  senderPhoto?: string;
  senderEmail?: string;
  content: string;
  createdAt: Timestamp;
  type: 'text' | 'system';
  attachments?: MessageAttachment[];
}

export interface Conversation {
  id: string;
  participants: string[];
  participantNames: Record<string, string>;
  participantPhotos: Record<string, string>;
  lastMessage?: string;
  lastMessageAt?: Timestamp;
  createdAt: Timestamp;
}

export type MessageAttachmentKind = 'image' | 'video' | 'audio' | 'pdf' | 'file';

export interface MessageAttachment {
  url: string;
  path: string;
  name: string;
  size: number;
  mime: string;
  kind: MessageAttachmentKind;
}

export interface PrivateMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt: Timestamp;
  read: boolean;
  attachments?: MessageAttachment[];
}

export type UserStatus = 'online' | 'idle' | 'dnd' | 'offline' | 'away' | 'spy';

export interface SteamGamePresence {
  isPlaying: boolean;
  gameName?: string;
  gameId?: string;
  gameHeaderUrl?: string;
  gameLogoUrl?: string;
  gameIconUrl?: string;
  serverIp?: string;
  personaName?: string;
  profileUrl?: string;
  steamId64?: string;
  richPresenceText?: string;
  score?: string;
  stateMessage?: string;
  lastUpdated?: number;
  recentGames?: { appId: string; name: string; hoursTwoWeeks?: string; hoursTotal?: string }[];
}

export interface UserSettings {
  noiseSuppression: boolean;
  theme: 'dark' | 'light' | 'system';
  inputDevice?: string;
  outputDevice?: string;
  inputVolume: number;
  outputVolume: number;
  pushToTalk: boolean;
  pushToTalkKey?: string;
  preferredInputId?: string;
  preferredOutputId?: string;
  participantVolumes?: Record<string, number>;
  /** Odadaki herkesin sesine uygulanan ortak çarpan. 100 kişisel seviyeleri olduğu gibi bırakır. */
  roomGain?: number;
  steamId?: string;
  showSteamPresence?: boolean;
  steamPresence?: SteamGamePresence;
  /** Evli / bekar modu (bkz. lib/game-look). */
  gameLook?: { married: boolean; at: number };
}


export interface GuestUser {
  id: string;
  nickname: string;
  isGuest: true;
}

export interface InnerGarden {
  id: string;
  towerId: string;
  name: string;
  description?: string;
  createdBy: string;
  createdByName: string;
  createdAt: Timestamp;
}

export type TowerRole = 'general' | 'founder' | 'commander' | 'officer' | 'cadet' | 'sefil' | 'harbis';

export interface TowerMember {
  id: string; // towerId_userId formatında
  towerId: string;
  userId: string;
  displayName: string;
  photoURL?: string;
  role: TowerRole;
  originalRole: TowerRole; // Ceza bitince dönülecek rol
  joinedAt: Timestamp;
  punishmentEnd?: Timestamp | null; // Null ise süresiz ceza
}

export interface GardenMessage {
  id: string;
  gardenId: string;
  senderId: string;
  senderName: string;
  senderPhoto?: string;
  senderEmail?: string;
  senderRole?: TowerRole;
  content: string;
  createdAt: Timestamp;
  type: 'text' | 'system';
}

export interface RoomPresence {
  id: string; // towerId_roomId_userId
  towerId: string;
  roomId: string;
  userId: string;
  name: string;
  photoURL?: string;
  isMuted: boolean;
  isSpeaking: boolean;
  lastSeen: Timestamp;
}

export interface AmnestyRequest {
  id: string; // amnesty_${towerId}_${userId}
  towerId: string;
  towerName?: string;
  roomId?: string;
  roomName?: string;
  userId: string;
  userName: string;
  userEmail?: string;
  userRole: TowerRole; // 'harbis' | 'sefil' | 'kicked'
  reason?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: Timestamp;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: Timestamp;
}

export interface RoomKickRecord {
  id: string; // ${roomId}_${userId}
  roomId: string;
  roomName: string;
  towerId: string;
  towerName: string;
  userId: string;
  userName: string;
  kickedBy: string;
  kickedByName: string;
  kickedAt: Timestamp;
}

