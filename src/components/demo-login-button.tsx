"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Loader2, Play } from "lucide-react";
import { cn } from "@/lib/utils";

interface DemoLoginButtonProps {
  label?: string;
  variant?: "primary" | "outline";
  className?: string;
}

export function DemoLoginButton({
  label = "Coba Akun Demo (Data 2 Minggu)",
  variant = "outline",
  className,
}: DemoLoginButtonProps) {
  const router = useRouter();
  const [phase, setPhase] = useState<"idle" | "loading" | "redirecting">("idle");
  const loading = phase !== "idle";

  async function handleDemoLogin() {
    if (loading) return;
    setPhase("loading");
    try {
      const res = await fetch("/api/auth/demo", {
        method: "POST",
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        redirectTo?: string;
        error?: string;
      };

      if (!res.ok || !data.ok) {
        toast.error(data.error ?? "Gagal membuka akun demo.");
        setPhase("idle");
        return;
      }

      setPhase("redirecting");
      toast.success("Masuk ke akun demo (skenario magang 2 minggu).");
      router.push(data.redirectTo ?? "/drafts/today");
      router.refresh();
    } catch {
      toast.error("Koneksi terganggu. Silakan coba kembali.");
      setPhase("idle");
    }
  }

  const loadingText =
    phase === "redirecting" ? "Membuka ruang kerja..." : "Menyiapkan akun demo...";

  return (
    <button
      type="button"
      disabled={loading}
      aria-busy={loading}
      onClick={handleDemoLogin}
      className={cn(
        "inline-flex min-h-[44px] items-center justify-center gap-2 rounded-[var(--radius-button)] px-5 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer",
        variant === "primary"
          ? "bg-primary text-primary-foreground hover:opacity-90"
          : "border border-border bg-background text-foreground hover:bg-muted",
        className
      )}
    >
      {loading ? (
        <Loader2 className="h-4 w-4 animate-spin shrink-0" aria-hidden="true" />
      ) : (
        <Play className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      )}
      <span>{loading ? loadingText : label}</span>
    </button>
  );
}
