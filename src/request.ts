import * as chardet from 'chardet';
import { find as findCharset } from './charset.js';
import { extractMetaTags } from './extract.js';
import type { InternalScraperResult, OpenGraphScraperOptions, ScraperResponse } from './types.js';

function headersToObject(responseHeaders: Headers) {
  const headers: Record<string, string> = {};
  if (responseHeaders && typeof responseHeaders.forEach === 'function') {
    responseHeaders.forEach((value, key) => {
      headers[key] = value;
    });
  }
  return headers;
}

function buildFetchOptions(options: { timeout: number; headers: Record<string, string> }) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeout);

  return {
    headers: options.headers || {},
    signal: controller.signal,
    clearTimeout: () => clearTimeout(timeoutId),
  };
}

function createAbortPromise(signal: AbortSignal) {
  let cleanup: () => void = () => undefined;
  const promise = new Promise<never>((_, reject) => {
    const onAbort = () => {
      const error = new Error('Request timed out');
      error.name = 'AbortError';
      reject(error);
    };
    if (signal.aborted) {
      onAbort();
    } else {
      signal.addEventListener('abort', onAbort, { once: true });
    }
    cleanup = () => signal.removeEventListener('abort', onAbort);
  });

  return { promise, cleanup };
}

function normalizeCharset(charset: string) {
  return charset === 'utf8' ? 'utf-8' : charset;
}

async function readBodyAndCharset(response: Response, responseHeaders: Record<string, string>, peekSize: number) {
  if (typeof response.arrayBuffer === 'function' && typeof TextDecoder !== 'undefined') {
    const bytes = new Uint8Array(await response.arrayBuffer());
    const preview = new TextDecoder('latin1').decode(bytes.slice(0, peekSize));
    const detectedCharset = findCharset(responseHeaders, preview, peekSize)
      || chardet.detect(bytes)
      || 'utf8';

    try {
      return {
        body: new TextDecoder(normalizeCharset(String(detectedCharset))).decode(bytes),
        charset: detectedCharset,
      };
    } catch {
      return {
        body: new TextDecoder('utf-8').decode(bytes),
        charset: detectedCharset,
      };
    }
  }

  const body = await response.text();
  const detectedCharset = findCharset(responseHeaders, body, peekSize)
    || (typeof TextEncoder !== 'undefined' ? chardet.detect(new TextEncoder().encode(body)) : null)
    || 'utf8';

  return { body, charset: detectedCharset };
}

export const requestAndResultsFormatter = async (
  options: OpenGraphScraperOptions & {
    url: string;
    timeout: number;
    headers: Record<string, string>;
    peekSize: number;
  },
): Promise<InternalScraperResult> => {
  const requestUrl = options.url;
  const fetchOptions = buildFetchOptions(options);
  const abort = createAbortPromise(fetchOptions.signal);

  try {
    const response = await Promise.race([
      fetch(requestUrl, {
        headers: fetchOptions.headers,
        signal: fetchOptions.signal,
      }),
      abort.promise,
    ]);
    const responseHeaders = headersToObject(response.headers);
    const { body: formatBody, charset: detectedCharset } = await Promise.race([
      readBodyAndCharset(response, responseHeaders, options.peekSize),
      abort.promise,
    ]);

    if (response && response.status && response.status.toString().substring(0, 1) === '4') {
      throw new Error(`Response code ${response.status}`);
    }
    if (response && response.status && response.status.toString().substring(0, 1) === '5') {
      throw new Error(`Response code ${response.status}`);
    }
    if (formatBody === undefined || formatBody === '') {
      throw new Error('Page not found');
    }

    const ogObject = extractMetaTags(formatBody, options);

    if (!options.onlyGetOpenGraphInfo) {
      ogObject.charset = detectedCharset;
    }
    ogObject.requestUrl = options.url;
    ogObject.success = true;

    return { ogObject, response: response as ScraperResponse };
  } finally {
    fetchOptions.clearTimeout();
    abort.cleanup();
  }
};
