const DISPATCHER_HEADER_PREFIX = "x-cloudflare-spaces-";
const SIGNED_IN_HEADER = `${DISPATCHER_HEADER_PREFIX}viewer-authenticated`;

/**
 * Native Tinker strips every `x-cloudflare-spaces-*` header a caller sends and
 * sets the dispatcher's signed-in viewer headers for a viewer it admits by a
 * viewer assertion, so those reach the app as on Cloudflare. Any other request
 * is a signed-out guest of the shadow's public share.
 */
export function tinkerViewerRequest(request: Request, shortcode: string | undefined): Request {
  if (request.headers.get(SIGNED_IN_HEADER) === "1") return request;
  const headers = new Headers();
  request.headers.forEach((value, name) => {
    if (!name.startsWith(DISPATCHER_HEADER_PREFIX)) headers.append(name, value);
  });
  if (shortcode) headers.set(`${DISPATCHER_HEADER_PREFIX}public-access`, shortcode);
  return new Request(request, { headers });
}
