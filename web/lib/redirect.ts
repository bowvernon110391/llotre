import { NextResponse } from "next/server";

/**
 * Redirect with a *relative* Location header (path + query only).
 * Behind a reverse proxy the standalone server's request origin can be its bind
 * address (e.g. http://0.0.0.0:3000), so never build absolute URLs from it.
 */
export function relativeRedirect(pathWithQuery: string, status: 303 | 307 = 307) {
  const path = pathWithQuery.startsWith("/") && !pathWithQuery.startsWith("//") ? pathWithQuery : "/";
  return new NextResponse(null, { status, headers: { Location: path } });
}
