import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/auth/"];

/**
 * Refreshes the Supabase session cookie and gates routes using JWT claims
 * (app_status / app_role from the custom access token hook). Pages re-check
 * against the DB, and RLS is the real security boundary.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Must run before any redirect so refreshed cookies are written.
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims as { app_status?: string; app_role?: string } | undefined;

  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p));

  const redirectTo = (path: string) => {
    const url = request.nextUrl.clone();
    url.pathname = path;
    url.search = "";
    const res = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => res.cookies.set(c));
    return res;
  };

  if (!claims) {
    if (isPublic) return response;
    // remember where they were going (e.g. a /join/<token> share link)
    const res = redirectTo("/login");
    if (pathname !== "/") {
      const url = new URL(res.headers.get("location")!);
      url.searchParams.set("next", pathname + request.nextUrl.search);
      res.headers.set("location", url.toString());
    }
    return res;
  }

  const approved = claims.app_status === "approved";
  if (pathname === "/login") return redirectTo(approved ? "/boards" : "/pending");
  // /join is allowed for pending users: the link queues them for the board until approval.
  if (!approved && !isPublic && pathname !== "/pending" && !pathname.startsWith("/join/")) return redirectTo("/pending");
  // No "approved -> leave /pending" redirect here: a revoked user still carries an
  // approved JWT until it expires; /pending checks the DB and moves on itself.
  if (pathname.startsWith("/admin") && claims.app_role !== "admin") return redirectTo("/boards");

  return response;
}

export const config = {
  // /api is excluded: route handlers do their own auth, and the proxy would buffer upload bodies.
  // app icons (icon.svg, apple-icon) must load on the login page too, so skip auth for them
  matcher: ["/((?!api/|_next/static|_next/image|favicon.ico|apple-icon|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
