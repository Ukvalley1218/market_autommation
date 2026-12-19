import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { io } from 'socket.io-client';
import { toast } from 'sonner';
import { currentToken, request } from '@/services/api';
import { useAuth } from '@/stores/auth';

/** Keeps open pages current. The server only says that something changed; pages read it again through the API. */
export function LiveUpdates() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const userId = useAuth((s) => (s.status === 'authenticated' ? s.user.id : null));
  useEffect(() => {
    if (!userId) return undefined;
    const socket = io({ path: '/api/socket', auth: (done) => done({ token: currentToken() }) });
    let timer;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => client.invalidateQueries(), 800); };
    socket.on('changed', refresh);
    socket.on('notification', (n) => {
      refresh();
      toast(n.title, { description: n.body, action: n.link && { label: 'Open', onClick: () => navigate(n.link) } });
    });
    // An expired token is renewed by any ordinary request, then the socket can connect again.
    socket.on('connect_error', (err) => { if (err.message === 'unauthorized') request('/auth/me').then(() => setTimeout(() => socket.connect(), 2000), () => {}); });
    return () => { clearTimeout(timer); socket.disconnect(); };
  }, [userId, client, navigate]);
  return null;
}
