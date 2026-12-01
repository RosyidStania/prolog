import { NextResponse, type NextRequest } from "next/server";
import { getSessionUser, SESSION_COOKIE_NAME } from "@/lib/auth";

export async function GET(request: NextRequest) {
  const cookieToken = request.cookies.get(SESSION_COOKIE_NAME)?.value ?? "";
  const user = await getSessionUser(cookieToken);

  if (!user) {
    return NextResponse.json(
      { error: "Sesi tidak valid atau telah berakhir." },
      { status: 401 }
    );
  }

  return NextResponse.json({ user }, { status: 200 });
}
