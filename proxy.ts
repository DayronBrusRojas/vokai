import { NextResponse, type NextRequest } from "next/server";
import {
  secure,
  sessionName,
  sessionOwner,
  trustedWrite,
} from "./src/modules/access/server";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (
    path.startsWith("/_next/static/") ||
    path === "/api/health" ||
    path === "/login" ||
    path === "/favicon.ico"
  )
    return NextResponse.next();
  const headers = { "Cache-Control": "private, no-store" };
  if (!["GET", "HEAD"].includes(request.method) && !trustedWrite(request))
    return NextResponse.json(
      { error: "Solicitud externa rechazada." },
      { status: 403, headers },
    );
  if (path === "/api/session") return NextResponse.next();
  const owner = await sessionOwner(request.cookies.get(sessionName)?.value);
  if (!owner) {
    if (path.startsWith("/api/"))
      return NextResponse.json(
        { error: "Inicia sesión para continuar." },
        { status: 401, headers },
      );
    const host = request.headers.get("host");
    if (!host || !/^[a-z0-9.-]+(:[0-9]+)?$/i.test(host))
      return new NextResponse(null, { status: 400 });
    const url = new URL("/login", (secure ? "https://" : "http://") + host);
    return NextResponse.redirect(url, { status: 303, headers });
  }
  const response = NextResponse.next();
  response.headers.set("Cache-Control", headers["Cache-Control"]);
  return response;
}
