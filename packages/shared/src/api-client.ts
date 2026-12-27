import type { ApiResponse } from '@jobos/types';

export interface ApiClientOptions {
  baseUrl: string;
  getToken: () => Promise<string | null>;
}

const REQUEST_TIMEOUT_MS = 15_000;
/** AI endpoints wait on a language model (with retries), which routinely takes longer than 15s. */
const AI_REQUEST_TIMEOUT_MS = 120_000;
const UPLOAD_TIMEOUT_MS = 60_000;

function timeoutForPath(path: string): number {
  if (path === '/ai/provider') return REQUEST_TIMEOUT_MS;
  return path.startsWith('/ai/') || path === '/email/generate'
    ? AI_REQUEST_TIMEOUT_MS
    : REQUEST_TIMEOUT_MS;
}

async function readErrorMessage(response: Response): Promise<string> {
  const error = (await response.json().catch(() => null)) as {
    message?: string | string[];
  } | null;
  const message = error?.message;
  if (Array.isArray(message)) return message.join(', ');
  return message || response.statusText || `API error: ${response.status}`;
}

export class ApiClient {
  constructor(private options: ApiClientOptions) {}

  private async fetchWithTimeout(
    url: string,
    init: RequestInit = {},
    timeoutMs = REQUEST_TIMEOUT_MS,
  ): Promise<Response> {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      return await fetch(url, { ...init, signal: controller.signal });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw new Error(`Request timed out after ${timeoutMs / 1000} seconds`);
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const token = await this.options.getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(init.headers as Record<string, string>),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await this.fetchWithTimeout(
      `${this.options.baseUrl}/api/v1${path}`,
      {
        ...init,
        headers,
      },
      timeoutForPath(path),
    );

    if (!response.ok) throw new Error(await readErrorMessage(response));

    const json = (await response.json()) as ApiResponse<T>;
    return json.data;
  }

  get<T>(path: string): Promise<T> {
    return this.request<T>(path);
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'PATCH',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  put<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>(path, {
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  delete<T>(path: string): Promise<T> {
    return this.request<T>(path, { method: 'DELETE' });
  }

  async upload<T>(path: string, file: File): Promise<T> {
    const token = await this.options.getToken();
    const formData = new FormData();
    formData.append('file', file);

    const headers: Record<string, string> = {};
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await this.fetchWithTimeout(
      `${this.options.baseUrl}/api/v1${path}`,
      {
        method: 'POST',
        headers,
        body: formData,
      },
      UPLOAD_TIMEOUT_MS,
    );

    if (!response.ok) throw new Error(await readErrorMessage(response));

    const json = (await response.json()) as ApiResponse<T>;
    return json.data;
  }

  async download(path: string, fileName: string): Promise<void> {
    const token = await this.options.getToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const response = await this.fetchWithTimeout(`${this.options.baseUrl}/api/v1${path}`, {
      headers,
    });
    if (!response.ok) throw new Error(await readErrorMessage(response));

    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }
}
