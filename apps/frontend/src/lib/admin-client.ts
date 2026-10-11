const API_URL = process.env.NEXT_PUBLIC_API_URL;

function handleUnauthorized() {
  localStorage.removeItem('banika_token');
  localStorage.removeItem('banika_user');
  window.location.href = '/login';
}

export async function adminFetch<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  const token = localStorage.getItem('banika_token');

  const res = await fetch(`${API_URL}/api${path}`, {
    method: options.method ?? 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });

  if (res.status === 401) {
    handleUnauthorized();
    throw new Error('Session expired. Please log in again.');
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message || 'Something went wrong.');
  }

  if (res.status === 204) return undefined as T;
  return res.json();
}

export async function uploadMedia(file: File): Promise<{ url: string }> {
  const token = localStorage.getItem('banika_token');
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_URL}/api/media/upload`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  if (res.status === 401) {
    handleUnauthorized();
    throw new Error('Session expired. Please log in again.');
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message || 'Upload failed.');
  }

  return res.json();
}

export async function uploadPrivateFile(
  file: File,
): Promise<{ fileName: string; originalName: string; size: number }> {
  const token = localStorage.getItem('banika_token');
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_URL}/api/media/upload-private`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    body: formData,
  });

  if (res.status === 401) {
    handleUnauthorized();
    throw new Error('Session expired. Please log in again.');
  }

  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message || 'Upload failed.');
  }

  return res.json();
}