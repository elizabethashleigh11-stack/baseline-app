import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { User } from "@supabase/supabase-js";

const protectionEnabled =
  process.env.SITE_PASSWORD_PROTECTION_ENABLED === "true";
const accessUsername = process.env.SITE_ACCESS_USERNAME;
const accessPassword = process.env.SITE_ACCESS_PASSWORD;

function timingSafeEqual(a: string, b: string) {
  const aBytes = new TextEncoder().encode(a);
  const bBytes = new TextEncoder().encode(b);
  const maxLength = Math.max(aBytes.length, bBytes.length);

  const paddedA = new Uint8Array(maxLength);
  const paddedB = new Uint8Array(maxLength);
  paddedA.set(aBytes);
  paddedB.set(bBytes);

  let mismatch = aBytes.length ^ bBytes.length;
  for (let index = 0; index < maxLength; index += 1) {
    mismatch |= paddedA[index] ^ paddedB[index];
  }

  return mismatch === 0;
}

function unauthorized() {
  return new NextResponse("Authentication required.", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Restricted Area", charset="UTF-8"',
    },
  });
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  let response = NextResponse.next({ request });
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let supabase: ReturnType<typeof createServerClient> | null = null;
  let user: User | null = null;
  const authHeaders: Record<string, string> = {};

  if (supabaseUrl && supabaseAnonKey) {
    supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet, headers) {
          cookiesToSet.forEach(({ name, value }) => {
            request.cookies.set(name, value);
          });

          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => {
            response.cookies.set(name, value, options);
          });
          Object.entries(headers).forEach(([name, value]) => {
            authHeaders[name] = value;
            response.headers.set(name, value);
          });
        },
      },
    });

    ({ data: { user } } = await supabase.auth.getUser());
  }

  function withAuthCookies(target: NextResponse) {
    response.cookies.getAll().forEach((cookie) => target.cookies.set(cookie));
    Object.entries(authHeaders).forEach(([name, value]) => {
      target.headers.set(name, value);
    });
    return target;
  }

  // --- Court portal access guard ---
  if (pathname === "/court-portal" || pathname.startsWith("/court-portal/")) {
    if (pathname !== "/court-portal/login") {
      if (!supabase || !user) {
        return withAuthCookies(
          NextResponse.redirect(new URL("/court-portal/login", request.url))
        );
      }

      const { count } = await supabase
        .from("professional_access")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user.id)
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`);

      if (!count || count === 0) {
        return withAuthCookies(
          NextResponse.redirect(new URL("/court-portal/login", request.url))
        );
      }
    }

    // If no site-wide protection is enabled, let the request through now.
    if (!protectionEnabled) return response;
  }

  // --- Site-wide Basic-Auth protection (optional) ---
  if (!protectionEnabled) {
    return response;
  }

  if (!accessUsername || !accessPassword) {
    return new Response("Password protection is misconfigured.", {
      status: 500,
    });
  }

  const authHeader = request.headers.get("authorization");
  if (!authHeader?.startsWith("Basic ")) {
    return withAuthCookies(unauthorized());
  }

  const credentials = authHeader.slice("Basic ".length).trim();

  try {
    const decodedCredentials = atob(credentials);
    const separator = decodedCredentials.indexOf(":");

    if (separator < 0) {
      return withAuthCookies(unauthorized());
    }

    const username = decodedCredentials.slice(0, separator);
    const password = decodedCredentials.slice(separator + 1);

    const usernameMatches = timingSafeEqual(username, accessUsername);
    const passwordMatches = timingSafeEqual(password, accessPassword);

    if (!(usernameMatches && passwordMatches)) {
      return withAuthCookies(unauthorized());
    }
  } catch {
    return withAuthCookies(unauthorized());
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml).*)",
  ],
};

