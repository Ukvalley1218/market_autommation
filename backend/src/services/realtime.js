import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { onEvent } from './events.js';

let io = null;

/** Attaches Socket.IO. Messages only say what changed; browsers then read it through the API, which checks access. */
export function startRealtime(server, { verify, projectsFor }) {
  io = new Server(server, { path: '/api/socket', cors: { origin: env.WEB_ORIGIN, credentials: true }, serveClient: false });
  io.use(async (socket, next) => {
    try {
      const identity = await verify(socket.handshake.auth?.token);
      socket.data = identity;
      next();
    } catch { next(new Error('unauthorized')); }
  });
  io.on('connection', async (socket) => {
    socket.join(`user:${socket.data.user._id}`);
    try { for (const id of await projectsFor(socket.data)) socket.join(`project:${id}`); } catch (err) { logger.error({ err }, 'Could not join project rooms'); }
  });
  // Access changes and sign-outs take effect within a minute, even on an open connection.
  const timer = setInterval(async () => {
    for (const socket of io.sockets.sockets.values()) if (!(await socket.data.isLive())) socket.disconnect(true);
  }, 60_000);
  io.on('close', () => clearInterval(timer));
  return () => { clearInterval(timer); io.disconnectSockets(true); };
}

export const pushToUsers = (users, name, payload) => { if (io) for (const id of users) io.to(`user:${id}`).emit(name, payload); };
export const dropUser = (id) => io?.in(`user:${id}`).disconnectSockets(true);

onEvent((event) => { if (io && event.project) io.to(`project:${event.project}`).emit('changed', { type: event.type, project: String(event.project), task: event.task && String(event.task) }); });
