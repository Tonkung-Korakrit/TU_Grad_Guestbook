export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  onRetry?: (attempt: number, error: unknown) => void;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function computeBackoff(attempt: number, baseDelayMs: number): number {
  const exponential = baseDelayMs * Math.pow(2, attempt);
  const jitter = Math.random() * 400;
  return Math.min(exponential + jitter, 15_000);
}

/**
 * Fetch wrapper with per-attempt timeout and exponential backoff retry
 * for unstable or congested mobile networks.
 */
export async function retryFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
  options: RetryOptions = {}
): Promise<Response> {
  const {
    maxRetries = 3,
    baseDelayMs = 1000,
    timeoutMs = 20_000,
    onRetry,
  } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(input, {
        ...init,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (
        response.ok ||
        (response.status >= 400 &&
          response.status < 500 &&
          response.status !== 429)
      ) {
        return response;
      }

      lastError = new Error(`HTTP ${response.status}`);
    } catch (err) {
      clearTimeout(timer);
      lastError = err;
    }

    if (attempt < maxRetries) {
      onRetry?.(attempt + 1, lastError);
      await sleep(computeBackoff(attempt, baseDelayMs));
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Network request failed after retries");
}

/**
 * Uploads a File/Blob to a presigned URL using XMLHttpRequest so we get
 * real upload progress events, timeout protection, and automatic retries.
 */
export async function uploadWithProgress(
  url: string,
  file: Blob,
  contentType: string,
  onProgress?: (percent: number) => void,
  options: RetryOptions = {}
): Promise<void> {
  const {
    maxRetries = 3,
    baseDelayMs = 1200,
    timeoutMs = 45_000,
    onRetry,
  } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", url, true);
        xhr.timeout = timeoutMs;
        xhr.setRequestHeader("Content-Type", contentType);

        xhr.upload.onprogress = (event) => {
          if (event.lengthComputable && onProgress) {
            const pct = Math.min(
              100,
              Math.round((event.loaded / event.total) * 100)
            );
            onProgress(pct);
          }
        };

        xhr.onload = () => {
          if (xhr.status >= 200 && xhr.status < 300) {
            onProgress?.(100);
            resolve();
          } else {
            reject(new Error(`Upload failed with status ${xhr.status}`));
          }
        };

        xhr.onerror = () => reject(new Error("Network error during upload"));
        xhr.ontimeout = () => reject(new Error("Upload timed out"));
        xhr.send(file);
      });
      return;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        onRetry?.(attempt + 1, err);
        await sleep(computeBackoff(attempt, baseDelayMs));
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Upload failed after retries");
}
