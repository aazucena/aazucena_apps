// Unit tests never touch the network. Any fetch to a host that does not end in
// `.test` throws; tests that stub fetch themselves replace this guard and work as before.
const realFetch = globalThis.fetch;

globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    // a relative URL has no host and cannot be a test host
  }
  if (!host.endsWith(".test")) {
    throw new Error(`tests never touch the network: ${url}`);
  }
  return realFetch(input, init);
}) as typeof fetch;
