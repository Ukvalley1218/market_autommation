import { useAuth } from '@/stores/auth';

const BASE = '/api/v1';
/** Kept in memory only, so a script injected later cannot read it from storage. */
let accessToken = null;
let refreshing = null;

export class ApiError extends Error {
  constructor(status, { code, message, details } = {}) {
    super(message ?? 'Something went wrong. Please try again.');
    this.status = status;
    this.code = code;
    this.details = details ?? [];
  }
}

async function send(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(BASE + path, {
      method, credentials: 'same-origin', body: body && JSON.stringify(body),
      headers: {
        'x-requested-with': 'growth-valley',
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
      },
    });
  } catch {
    throw new ApiError(0, { code: 'OFFLINE', message: 'Cannot reach the server. Check your connection and try again.' });
  }
  const payload = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(res.status, payload?.error ?? { code: 'UNAVAILABLE', message: 'The server is not responding. Try again in a moment.' });
  return payload;
}

/** Many requests can find the token expired at once; they share one refresh. */
function refresh() {
  refreshing ??= send('/auth/refresh', { method: 'POST' })
    .then(({ data }) => { accessToken = data.accessToken; })
    .finally(() => { refreshing = null; });
  return refreshing;
}

function endSession() {
  accessToken = null;
  useAuth.setState((s) => (s.status === 'authenticated' ? { status: 'expired', user: null } : s));
}

/** Resolves to { data, meta }. */
export async function request(path, options) {
  try {
    return await send(path, options);
  } catch (err) {
    if (err.status !== 401 || err.code === 'INVALID_CREDENTIALS') throw err;
    try {
      await refresh();
    } catch (refreshError) {
      if (refreshError.status === 401) endSession();
      throw refreshError;
    }
    return send(path, options);
  }
}

export const currentToken = () => accessToken;

/** Saves a file the API produces, such as a report export. */
export async function download(path) {
  await request('/auth/me');
  const res = await fetch(BASE + path, { headers: { authorization: `Bearer ${accessToken}` } });
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => null))?.error);
  const name = res.headers.get('content-disposition')?.match(/filename="?([^";]+)/)?.[1] ?? 'download';
  const url = URL.createObjectURL(await res.blob());
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Sends one file: asks for a signed address, uploads with progress, then confirms. */
export async function uploadFile(file, details, onProgress = () => {}) {
  const { data: link } = await request('/attachments/upload-url', { method: 'POST', body: { name: file.name, size: file.size, ...details } });
  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(link.method, link.url);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, { message: `${file.name} could not be uploaded.` })));
    xhr.onerror = () => reject(new ApiError(0, { message: `The connection was lost while sending ${file.name}.` }));
    xhr.send(file);
  });
  return (await request(`/attachments/${link.id}/complete`, { method: 'POST', body: {} })).data;
}

const loadUser = async () => {
  const { data } = await request('/auth/me');
  useAuth.setState({ status: 'authenticated', user: data });
};

/** Restores the session from the refresh cookie when the page opens. */
export async function restoreSession() {
  useAuth.setState({ status: 'loading', user: null });
  try {
    await refresh();
    await loadUser();
  } catch (err) {
    accessToken = null;
    useAuth.setState({ status: err.status === 401 || err.status === 403 ? 'anonymous' : 'offline', user: null });
  }
}

export async function signIn(credentials) {
  const { data } = await send('/auth/login', { method: 'POST', body: credentials });
  accessToken = data.accessToken;
  await loadUser();
}

export async function signOut() {
  await send('/auth/logout', { method: 'POST' });
  accessToken = null;
  useAuth.setState({ status: 'anonymous', user: null });
}
