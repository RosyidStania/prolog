import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { syncPublicUserFromSupabase } from "@/lib/auth/guard";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const registerSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(100),
  email: z.string().trim().email("Format email tidak valid.").max(255),
  password: z
    .string()
    .min(8, "Kata sandi minimal 8 karakter.")
    .max(128, "Kata sandi maksimal 128 karakter."),
});

export async function POST(request: NextRequest) {
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Body JSON tidak valid." },
      { status: 400 }
    );
  }

  const parsed = registerSchema.safeParse(rawBody);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Data tidak valid.";
    return NextResponse.json({ error: firstIssue }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase Auth belum dikonfigurasi di server." },
      { status: 503 }
    );
  }

  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email.trim().toLowerCase(),
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.name },
    },
  });

  if (error) {
    const status = /already registered|already exists/i.test(error.message)
      ? 409
      : 400;
    return NextResponse.json(
      {
        error:
          status === 409
            ? "Email sudah terdaftar. Silakan masuk dengan akun Anda."
            : error.message,
      },
      { status }
    );
  }

  if (!data.user) {
    return NextResponse.json(
      { error: "Pendaftaran gagal diproses." },
      { status: 400 }
    );
  }

  const syncedUser = await syncPublicUserFromSupabase(data.user);
  return NextResponse.json(
    {
      user: syncedUser ?? {
        id: data.user.id,
        name: parsed.data.name,
        email: parsed.data.email.trim().toLowerCase(),
        timezone: "Asia/Jakarta",
        draftGroupingMode: "aggregated",
      },
    },
    { status: 201 }
  );
}
