export interface ApiError {
  statusCode: number;
  code: string;
  message: string;
  requestId?: string;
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
    };
    throw error;
  }

  return response;
}
