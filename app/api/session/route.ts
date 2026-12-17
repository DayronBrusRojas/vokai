import { NextResponse, type NextRequest } from "next/server";
import {
  cookieOptions,
  lifetime,
  revoke,
  sessionName,
  signIn,
  trustedWrite,
} from "../../../src/modules/access/server";

function redirect(location: string) {
  return new NextResponse(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}

export async function POST(request: NextRequest) {
  if (!trustedWrite(request)) return new Response(null, { status: 403 });
  const length = Number(request.headers.get("content-length"));
  if (
    !length ||
    length > 4096 ||
    request.headers.get("content-type")?.split(";")[0] !==
      "application/x-www-form-urlencoded"
  )
    return new Response(null, { status: 400 });
  const fields = await request.formData();
  if (fields.get("action") === "logout") {
    const token = request.cookies.get(sessionName)?.value;
    if (token) await revoke(token);
    const response = redirect("/login");
    response.cookies.set(sessionName, "", { ...cookieOptions, maxAge: 0 });
    response.headers.set("Clear-Site-Data", '"cache"');
    return response;
  }
  const token = await signIn({
    email: fields.get("email"),
    password: fields.get("password"),
  });
  if (!token) return redirect("/login?error=acceso");
  if (token === "limited") return redirect("/login?error=espera");
  const response = redirect("/aprender");
  response.cookies.set(sessionName, token, {
    ...cookieOptions,
    maxAge: lifetime,
  });
  return response;
}
