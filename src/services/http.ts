import { API_BASE_URL, MAX_RETRIES } from "../config";

export const timeout = (ms: number) =>
  new Promise((_, reject) => setTimeout(() => reject(new Error("请求超时，请重试")), ms));

export const safeJson = async (res: Response) => {
  const text = await res.text();
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
};

export const requestJson = async <T>(
  path: string,
  options: RequestInit = {},
  retries = MAX_RETRIES
): Promise<T> => {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const response = (await Promise.race([
        fetch(`${API_BASE_URL}${path}`, {
          headers: {
            "Content-Type": "application/json",
            ...(options.headers || {}),
          },
          ...options,
        }),
        timeout(10000),
      ])) as Response;
      if (!response.ok) {
        const body = await safeJson(response);
        throw new Error((body as any)?.message || "请求失败，请稍后重试");
      }
      return (await response.json()) as T;
    } catch (error) {
      lastError = error;
      if (attempt === retries) break;
      await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
    }
  }
  throw lastError as Error;
};
