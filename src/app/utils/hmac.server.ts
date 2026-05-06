import crypto from "crypto";

/**
 * HMAC-SHA256 validation for Shopify webhooks.
 * Uses timing-safe comparison to prevent timing attacks.
 *
 * Performance: Caches the raw request body so it can be read once
 * and used for both HMAC validation and JSON parsing.
 */

// WeakMap to cache raw request bodies (avoids re-reading streams)
const bodyCache = new WeakMap<Request, string>();

/**
 * Reads and caches the raw request body.
 * Subsequent calls return the cached value (stream can only be read once).
 */
export async function getRawBody(request: Request): Promise<string> {
  const cached = bodyCache.get(request);
  if (cached !== undefined) {
    return cached;
  }

  const body = await request.text();
  bodyCache.set(request, body);
  return body;
}

/**
 * Validates the HMAC-SHA256 signature on a Shopify webhook request.
 * Returns true if the signature matches, false otherwise.
 *
 * @param request - The incoming webhook request
 * @param rawBody - The raw request body string
 * @returns true if HMAC is valid
 * @throws Response with 401 if HMAC header is missing or secret is not configured
 */
export function validateHmac(request: Request, rawBody: string): boolean {
  const hmacHeader = request.headers.get("X-Shopify-Hmac-SHA256");
  if (!hmacHeader) {
    throw new Response("Missing HMAC header", { status: 401 });
  }

  const secret = process.env.SHOPIFY_API_SECRET;
  if (!secret) {
    throw new Response("Server misconfiguration: missing API secret", {
      status: 500,
    });
  }

  const computedHmac = crypto
    .createHmac("sha256", secret)
    .update(rawBody, "utf-8")
    .digest("base64");

  // Timing-safe comparison to prevent timing attacks
  const hmacBuffer = Buffer.from(hmacHeader, "base64");
  const computedBuffer = Buffer.from(computedHmac, "base64");

  if (hmacBuffer.length !== computedBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(hmacBuffer, computedBuffer);
}

/**
 * Convenience: validate HMAC and parse JSON body in one call.
 * Throws 401 if HMAC is invalid.
 */
export async function validateAndParseWebhook<T = Record<string, unknown>>(
  request: Request
): Promise<{ body: T; shopDomain: string }> {
  const rawBody = await getRawBody(request);

  if (!validateHmac(request, rawBody)) {
    throw new Response("HMAC validation failed", { status: 401 });
  }

  const shopDomain = request.headers.get("X-Shopify-Shop-Domain");
  if (!shopDomain) {
    throw new Response("Missing X-Shopify-Shop-Domain header", {
      status: 400,
    });
  }

  const body = JSON.parse(rawBody) as T;
  return { body, shopDomain };
}
