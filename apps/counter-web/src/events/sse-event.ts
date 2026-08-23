export type EventEnvelope = {
  sequence: string;
  eventId: string;
  type: 'ROOM_STATE_CHANGED' | 'SESSION_UPDATED' | 'SHIFT_UPDATED' | 'INVENTORY_UPDATED';
};

export function acceptEvent(seen: Set<string>, eventId: string, maxEntries = 500) {
  if (seen.has(eventId)) return false;
  seen.add(eventId);
  if (seen.size > maxEntries) seen.delete(seen.values().next().value ?? '');
  return true;
}
