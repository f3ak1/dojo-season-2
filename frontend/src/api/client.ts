import { useStore } from '../store/useStore';

// API Client base utility for communication with FastAPI backend
export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const url = path.startsWith('/') ? path : `/api/${path}`;
  
  const headers: Record<string, string> = {};
  
  if (!(options?.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  
  const apiKey = useStore.getState().apiKey;
  if (apiKey) {
    headers['X-API-Key'] = apiKey;
  }
  
  const response = await fetch(url, {
    ...options,
    headers: {
      ...headers,
      ...options?.headers,
    },
  });

  if (!response.ok) {
    let errorData;
    try {
      errorData = await response.json();
    } catch {
      errorData = null;
    }

    if ((response.status === 401 || response.status === 403) && window.location.pathname !== '/login') {
      useStore.getState().setApiKey('');
      window.location.href = '/login';
    }

    throw new ApiError(
      response.status,
      errorData?.detail || response.statusText || 'API Request Failed',
      errorData
    );
  }

  // Handle empty responses (like 204 No Content)
  if (response.status === 204) {
    return null as T;
  }

  // Try checking if it's a blob/file response (for CSV/SQLite downloads)
  const contentType = response.headers.get('Content-Type');
  if (
    contentType &&
    (contentType.includes('application/octet-stream') ||
      contentType.includes('application/zip') ||
      contentType.includes('application/x-sqlite3') ||
      contentType.includes('text/csv'))
  ) {
    return response.blob() as unknown as T;
  }

  return response.json();
}

export const client = {
  get: <T>(path: string, options?: RequestInit) => request<T>(path, { ...options, method: 'GET' }),
  post: <T, D = unknown>(path: string, data?: D, options?: RequestInit) =>
    request<T>(path, {
      ...options,
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
    }),
  postForm: <T>(path: string, formData: FormData, options?: RequestInit) =>
    request<T>(path, {
      ...options,
      method: 'POST',
      body: formData,
    }),
  put: <T, D = unknown>(path: string, data?: D, options?: RequestInit) =>
    request<T>(path, {
      ...options,
      method: 'PUT',
      body: data ? JSON.stringify(data) : undefined,
    }),
  patch: <T, D = unknown>(path: string, data?: D, options?: RequestInit) =>
    request<T>(path, {
      ...options,
      method: 'PATCH',
      body: data ? JSON.stringify(data) : undefined,
    }),
  delete: <T>(path: string, options?: RequestInit) => request<T>(path, { ...options, method: 'DELETE' }),
};
