import { MUSIC_STATE_COLLECTION, MUSIC_STATE_DOC } from './types';

export function musicStateDocPath(roomId: string) {
  return { roomId, collection: MUSIC_STATE_COLLECTION, doc: MUSIC_STATE_DOC };
}
