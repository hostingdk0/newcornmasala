import { NextRequest, NextResponse } from "next/server";
import { ADMIN_COOKIE, CUSTOMER_COOKIE, VISITOR_COOKIE } from "@/lib/session";

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const response = NextResponse.next();

  if (!request.cookies.get(VISITOR_COOKIE)?.value) {
    response.cookies.set(VISITOR_COOKIE, crypto.randomUUID(), {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  const publicAccount =
    pathname === "/account/login" || pathname === "/account/recover";
  if (pathname.startsWith("/account") && !publicAccount) {
    if (!request.cookies.get(CUSTOMER_COOKIE)?.value) {
      const url = request.nextUrl.clone();
      url.pathname = "/account/login";
      url.searchParams.set("next", pathname);
      const redirect = NextResponse.redirect(url);
      response.cookies.getAll().forEach((cookie) => {
        redirect.cookies.set(cookie);
      });
      return redirect;
    }
  }

  const adminPublic =
    pathname === "/admin/login" ||
    pathname === "/admin/offline" ||
    pathname === "/admin/sw.js" ||
    pathname === "/admin/manifest.webmanifest" ||
    pathname.startsWith("/admin/icons/");
  if (pathname.startsWith("/admin") && !adminPublic) {
    if (!request.cookies.get(ADMIN_COOKIE)?.value) {
      const url = request.nextUrl.clone();
      url.pathname = "/admin/login";
      url.searchParams.set("next", pathname === "/admin/" ? "/admin" : pathname);
      const redirect = NextResponse.redirect(url);
      response.cookies.getAll().forEach((cookie) => {
        redirect.cookies.set(cookie);
      });
      return redirect;
    }
    if (pathname === "/admin/") {
      const url = request.nextUrl.clone();
      url.pathname = "/admin";
      const rewrite = NextResponse.rewrite(url);
      response.cookies.getAll().forEach((cookie) => {
        rewrite.cookies.set(cookie);
      });
      return rewrite;
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|api/media/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|mp4)$).*)",
  ],
};
