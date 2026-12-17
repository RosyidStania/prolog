import { NextResponse, type NextRequest } from "next/server";
import { isDemoLinkedAccount } from "@/lib/auth/demo";
import { DRIVE_METADATA_SCOPE, getValidGoogleAccessToken } from "@/lib/oauth/google";
import {
  handleProviderResourceError,
  resolveProviderResourceContext,
  UpstreamUnauthorizedError,
} from "@/lib/oauth/route-helpers";

type Entry = {
  id: string;
  summary?: string;
  primary?: boolean;
  accessRole?: string;
  name?: string;
};

async function listSources(kind: "calendar" | "folder", token: string) {
  const calendar = kind === "calendar";
  const url = new URL(calendar
    ? "https://www.googleapis.com/calendar/v3/users/me/calendarList"
    : "https://www.googleapis.com/drive/v3/files");
  if (calendar) {
    url.searchParams.set("minAccessRole", "reader");
    url.searchParams.set("maxResults", "250");
    url.searchParams.set("fields", "nextPageToken,items(id,summary,primary,accessRole)");
  } else {
    url.searchParams.set("q", "trashed = false and mimeType = 'application/vnd.google-apps.folder'");
    url.searchParams.set("fields", "nextPageToken,files(id,name)");
    url.searchParams.set("pageSize", "1000");
  }

  const entries: Entry[] = [];
  const seen = new Set<string>();
  for (let page = 0; page < 10; page++) {
    const response = await fetch(url.toString(), {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      redirect: "error",
    });
    if (response.status === 401) throw new UpstreamUnauthorizedError("Taut ulang akun Google.");
    if (!response.ok) throw new Error("Gagal memuat sumber Google.");
    const data = await response.json();
    for (const item of (calendar ? data.items : data.files) ?? []) {
      if (!item?.id) continue;
      entries.push(calendar
        ? { id: item.id, summary: item.summary || item.id, primary: !!item.primary, accessRole: item.accessRole }
        : { id: item.id, name: item.name || item.id });
    }
    if (!data.nextPageToken) return entries;
    if (seen.has(data.nextPageToken)) break;
    seen.add(data.nextPageToken);
    url.searchParams.set("pageToken", data.nextPageToken);
  }
  throw new Error("Daftar sumber Google belum lengkap.");
}

export async function GET(request: NextRequest) {
  const ctx = await resolveProviderResourceContext(request, {
    provider: "google",
    providerLabel: "Google",
    getValidAccessToken: getValidGoogleAccessToken,
  });
  if ("errorResponse" in ctx) return ctx.errorResponse;

  if (
    ctx.account.providerUserId &&
    isDemoLinkedAccount(ctx.account.providerUserId)
  ) {
    return NextResponse.json(
      {
        folderAccess: false,
        calendars: [
          {
            id: "primary",
            summary: "Kalender Utama (Demo)",
            primary: true,
            accessRole: "owner",
          },
          {
            id: "team-sync@prolog.demo",
            summary: "Sprint & Mentoring (Demo)",
            primary: false,
            accessRole: "reader",
          },
        ],
        folders: [],
        calendarError: null,
        folderError: null,
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const folderAccess = ctx.account.scopes.includes(DRIVE_METADATA_SCOPE);
  const [calendars, folders] = await Promise.allSettled([
    listSources("calendar", ctx.accessToken),
    folderAccess ? listSources("folder", ctx.accessToken) : Promise.resolve([]),
  ]);
  for (const result of [calendars, folders]) {
    if (result.status === "rejected" && result.reason instanceof UpstreamUnauthorizedError) {
      return handleProviderResourceError(result.reason, {
        db: ctx.db, accountId: ctx.account.id, providerLabel: "Google",
      });
    }
  }

  return NextResponse.json({
    folderAccess,
    calendars: calendars.status === "fulfilled" ? calendars.value : [],
    folders: folders.status === "fulfilled" ? folders.value : [],
    calendarError: calendars.status === "rejected" ? "Daftar kalender gagal dimuat. Coba lagi atau masukkan ID kalender." : null,
    folderError: folders.status === "rejected" ? "Daftar folder gagal dimuat. Coba lagi atau masukkan ID folder." : null,
  }, { headers: { "Cache-Control": "no-store" } });
}
