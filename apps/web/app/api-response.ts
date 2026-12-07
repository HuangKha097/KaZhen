export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  requestId?: string;
  retryAfterSeconds?: number;
}

export async function requestApiResponse(
  endpoint: string,
  token: string | null,
  options: RequestInit = {},
  allowAnonymous: boolean = false
): Promise<Response> {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL;
  if (!base) {
    throw {
      statusCode: 500,
      code: "API_UNAVAILABLE",
      message: "API service is unavailable",
    } as ApiError;
  }

  if (!token && !allowAnonymous) {
    throw {
      statusCode: 401,
      code: "SESSION_EXPIRED",
      message: "Session expired. Please sign in again.",
    } as ApiError;
  }

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  if (options.body && typeof options.body === "string" && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(`${base}${endpoint}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  if (!response.ok) {
    const json = await response.json().catch(() => null);
    const error: ApiError = {
      statusCode: response.status,
      code: json?.code || json?.error?.code || "UNKNOWN_ERROR",
      message: json?.message || json?.error?.message || "An unexpected error occurred",
      requestId: json?.requestId,
      retryAfterSeconds: Number(response.headers.get("Retry-After")) || undefined,
    };
    throw error;
  }

  return response;
}

export async function requestApiData<T>(getToken: () => Promise<string | null>, endpoint: string, options?: RequestInit): Promise<T> {
  const signal = options?.signal ?? AbortSignal.timeout(15_000);
  const response = await requestApiResponse(endpoint, await getToken(), { ...options, signal });
  if (response.status === 204) return undefined as T;
  return (await response.json()).data as T;
}
