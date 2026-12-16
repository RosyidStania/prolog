import { NextResponse, type NextRequest } from "next/server";
import { buildSessionCookieOptions, SESSION_COOKIE_NAME } from "@/lib/auth";
import { getRequestAuthUser } from "@/lib/auth/guard";

export async function GET(request: NextRequest) {
  const cookieToken = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const user = await getRequestAuthUser(request);

  if (!user) {
    const response = NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
    if (cookieToken) {
      response.cookies.set(SESSION_COOKIE_NAME, "", buildSessionCookieOptions(0, request));
    }
    return response;
  }

  return NextResponse.json({ user }, { status: 200 });
}
