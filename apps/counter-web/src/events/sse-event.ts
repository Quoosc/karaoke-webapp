export type EventEnvelope = {
  sequence: string;
  eventId: string;
  type: 'ROOM_STATE_CHANGED' | 'SESSION_UPDATED' | 'SHIFT_UPDATED' | 'INVENTORY_UPDATED';
  occurredAt: string;
  data: unknown;
};

export function acceptEvent(seen: Set<string>, eventId: string, maxEntries = 500) {
  if (seen.has(eventId)) return false;
  seen.add(eventId);
  if (seen.size > maxEntries) seen.delete(seen.values().next().value ?? '');
  return true;
}

export function compareDecimalSequence(left: string, right: string) {
  const normalizedLeft = normalizeDecimalSequence(left);
  const normalizedRight = normalizeDecimalSequence(right);
  if (normalizedLeft.length !== normalizedRight.length)
    return normalizedLeft.length < normalizedRight.length ? -1 : 1;
  return normalizedLeft === normalizedRight ? 0 : normalizedLeft < normalizedRight ? -1 : 1;
}

export function consumeSseChunk(buffer: string, chunk: string) {
  let pending = buffer + chunk;
  const events: EventEnvelope[] = [];
  let separator = pending.match(/\r?\n\r?\n/);
  while (separator?.index !== undefined) {
    const frame = pending.slice(0, separator.index);
    pending = pending.slice(separator.index + separator[0].length);
    const event = parseSseFrame(frame);
    if (event) events.push(event);
    separator = pending.match(/\r?\n\r?\n/);
  }
  return { events, buffer: pending };
}

function parseSseFrame(frame: string) {
  const lines = frame.split(/\r?\n/);
  const id = lines
    .find((line) => line.startsWith('id:'))
    ?.slice(3)
    .trim();
  const data = lines
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).replace(/^ /, ''))
    .join('\n');
  if (!data) return null;
  try {
    const value = JSON.parse(data) as Partial<EventEnvelope>;
    if (
      !value.sequence ||
      !/^[1-9][0-9]*$/.test(value.sequence) ||
      id !== value.sequence ||
      !value.eventId ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        value.eventId,
      ) ||
      !value.type ||
      !value.occurredAt ||
      !('data' in value)
    )
      return null;
    return value as EventEnvelope;
  } catch {
    return null;
  }
}

function normalizeDecimalSequence(value: string) {
  if (!/^\d+$/.test(value)) return '0';
  return value.replace(/^0+(?=\d)/, '');
}
