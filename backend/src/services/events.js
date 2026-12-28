import { EventEmitter } from 'node:events';
import { logger } from '../config/logger.js';

const bus = new EventEmitter();
const handlers = [];

/** Handlers run after the change is saved. One failing never affects the request or the others. */
export const onEvent = (handler) => handlers.push(handler);

/** `event` is { id, type, organization, project?, task?, actor?, automated?, ...details }. */
export function publish(...events) {
  for (const event of events.flat()) bus.emit('event', event);
}
let pending = new Set();
/** Work that goes on after the reply was sent. Tracked, so shutdown and serverless hosting can wait for it. */
export function inBackground(work, onError) {
  const run = Promise.resolve().then(work).catch(onError).finally(() => pending.delete(run));
  pending.add(run);
}
bus.on('event', (event) => {
  for (const handler of handlers) inBackground(() => handler(event), (err) => logger.error({ err, event: event.type }, 'Event handler failed'));
});
/** Waits for handlers to finish: used by tests and shutdown. */
export async function drainEvents() {
  while (pending.size) await Promise.all(pending);
}
