import { NextResponse, type NextRequest } from "next/server";
import { getRequestAuthUser } from "@/lib/auth/guard";
import { getUserSyncStatusPayload } from "@/lib/sync/status";

export async function GET(request: NextRequest) {
  const user = await getRequestAuthUser(request);
  if (!user) {
    return NextResponse.json(
      { error: "Autentikasi diperlukan." },
      { status: 401 }
    );
  }

  const status = await getUserSyncStatusPayload(user.id);
  return NextResponse.json(status, { status: 200 });
}
