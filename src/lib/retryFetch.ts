export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  onRetry?: (attempt: number, error: unknown) => void;
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", onAbort, { once: true });
  });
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
    signal,
    onRetry,
  } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    signal?.addEventListener("abort", onExternalAbort, { once: true });

    try {
      const response = await fetch(input, {
        ...init,
        signal: controller.signal,
      });
      clearTimeout(timer);
      signal?.removeEventListener("abort", onExternalAbort);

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
      signal?.removeEventListener("abort", onExternalAbort);
      if (signal?.aborted) {
        throw new DOMException("Aborted", "AbortError");
      }
      lastError = err;
    }

    if (attempt < maxRetries) {
      onRetry?.(attempt + 1, lastError);
      await sleep(computeBackoff(attempt, baseDelayMs), signal);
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
    signal,
    onRetry,
  } = options;

  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    try {
      await new Promise<void>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("PUT", url, true);
        xhr.timeout = timeoutMs;
        xhr.setRequestHeader("Content-Type", contentType);

        const onAbort = () => {
          xhr.abort();
          reject(new DOMException("Aborted", "AbortError"));
        };
        if (signal) {
          if (signal.aborted) {
            onAbort();
            return;
          }
          signal.addEventListener("abort", onAbort, { once: true });
        }

        const cleanup = () => {
          signal?.removeEventListener("abort", onAbort);
        };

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
          cleanup();
          if (xhr.status >= 200 && xhr.status < 300) {
            onProgress?.(100);
            resolve();
          } else {
            const err = new Error(`Upload failed with status ${xhr.status}`);
            if (
              xhr.status >= 400 &&
              xhr.status < 500 &&
              xhr.status !== 408 &&
              xhr.status !== 429
            ) {
              (err as Error & { nonRetryable?: boolean }).nonRetryable = true;
            }
            reject(err);
          }
        };

        xhr.onerror = () => {
          cleanup();
          reject(new Error("Network error during upload"));
        };
        xhr.ontimeout = () => {
          cleanup();
          reject(new Error("Upload timed out"));
        };
        xhr.send(file);
      });
      return;
    } catch (err) {
      if (signal?.aborted || (err as { name?: string })?.name === "AbortError") {
        throw new DOMException("Aborted", "AbortError");
      }
      if ((err as { nonRetryable?: boolean })?.nonRetryable) {
        throw err;
      }
      lastError = err;
      if (attempt < maxRetries) {
        onRetry?.(attempt + 1, err);
        await sleep(computeBackoff(attempt, baseDelayMs), signal);
      }
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("Upload failed after retries");
}
