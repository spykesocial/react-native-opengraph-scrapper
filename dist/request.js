import * as chardet from "chardet";
import { find as findCharset } from "./charset.js";
import { extractMetaTags } from "./extract.js";
function headersToObject(responseHeaders) {
  const headers = {};
  if (responseHeaders && typeof responseHeaders.forEach === "function") {
    responseHeaders.forEach((value, key) => {
      headers[key] = value;
    });
  }
  return headers;
}
function buildFetchOptions(options) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), options.timeout);
  return {
    headers: options.headers || {},
    signal: controller.signal,
    clearTimeout: () => clearTimeout(timeoutId)
  };
}
function createAbortPromise(signal) {
  let cleanup = () => void 0;
  const promise = new Promise((_, reject) => {
    const onAbort = () => {
      const error = new Error("Request timed out");
      error.name = "AbortError";
      reject(error);
    };
    if (signal.aborted) {
      onAbort();
    } else {
      signal.addEventListener("abort", onAbort, { once: true });
    }
    cleanup = () => signal.removeEventListener("abort", onAbort);
  });
  return { promise, cleanup };
}
function normalizeCharset(charset) {
  return charset === "utf8" ? "utf-8" : charset;
}
async function readBodyAndCharset(response, responseHeaders, peekSize) {
  if (typeof response.arrayBuffer === "function" && typeof TextDecoder !== "undefined") {
    const bytes = new Uint8Array(await response.arrayBuffer());
    const preview = new TextDecoder("latin1").decode(bytes.slice(0, peekSize));
    const detectedCharset2 = findCharset(responseHeaders, preview, peekSize) || chardet.detect(bytes) || "utf8";
    try {
      return {
        body: new TextDecoder(normalizeCharset(String(detectedCharset2))).decode(bytes),
        charset: detectedCharset2
      };
    } catch {
      return {
        body: new TextDecoder("utf-8").decode(bytes),
        charset: detectedCharset2
      };
    }
  }
  const body = await response.text();
  const detectedCharset = findCharset(responseHeaders, body, peekSize) || (typeof TextEncoder !== "undefined" ? chardet.detect(new TextEncoder().encode(body)) : null) || "utf8";
  return { body, charset: detectedCharset };
}
const requestAndResultsFormatter = async (options) => {
  const requestUrl = options.url;
  const fetchOptions = buildFetchOptions(options);
  const abort = createAbortPromise(fetchOptions.signal);
  try {
    const response = await Promise.race([
      fetch(requestUrl, {
        headers: fetchOptions.headers,
        signal: fetchOptions.signal
      }),
      abort.promise
    ]);
    const responseHeaders = headersToObject(response.headers);
    const { body: formatBody, charset: detectedCharset } = await Promise.race([
      readBodyAndCharset(response, responseHeaders, options.peekSize),
      abort.promise
    ]);
    if (response && response.status && response.status.toString().substring(0, 1) === "4") {
      throw new Error(`Response code ${response.status}`);
    }
    if (response && response.status && response.status.toString().substring(0, 1) === "5") {
      throw new Error(`Response code ${response.status}`);
    }
    if (formatBody === void 0 || formatBody === "") {
      throw new Error("Page not found");
    }
    const ogObject = extractMetaTags(formatBody, options);
    if (!options.onlyGetOpenGraphInfo) {
      ogObject.charset = detectedCharset;
    }
    ogObject.requestUrl = options.url;
    ogObject.success = true;
    return { ogObject, response };
  } finally {
    fetchOptions.clearTimeout();
    abort.cleanup();
  }
};
export {
  requestAndResultsFormatter
};
//# sourceMappingURL=request.js.map