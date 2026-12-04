import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

const REQUIRED_FILES = [
  ".env.example",
  ".github/workflows/ci.yml",
  ".github/workflows/keep-alive.yml",
  "drizzle/meta/_journal.json",
  "supabase/migrations/20261203000000_rls_and_auth_trigger.sql",
  "supabase/setup_pg_cron.sql",
  "docs/DEPLOY.md",
];

const REQUIRED_ENV_EXAMPLE_KEYS = [
  "NEXT_PUBLIC_APP_URL",
  "NEXT_PUBLIC_SUPABASE_URL",
  "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  "DATABASE_URL",
  "DIRECT_DATABASE_URL",
  "TOKEN_ENCRYPTION_KEY",
  "GITHUB_CLIENT_ID",
  "GITHUB_CLIENT_SECRET",
  "GOOGLE_CLIENT_ID",
  "GOOGLE_CLIENT_SECRET",
  "CRON_SECRET",
];

const FORBIDDEN_PUBLIC_SECRETS = [
  "NEXT_PUBLIC_DATABASE_URL",
  "NEXT_PUBLIC_DIRECT_DATABASE_URL",
  "NEXT_PUBLIC_TOKEN_ENCRYPTION_KEY",
  "NEXT_PUBLIC_AUTH_SECRET",
  "NEXT_PUBLIC_CRON_SECRET",
  "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY",
  "NEXT_PUBLIC_GITHUB_CLIENT_SECRET",
  "NEXT_PUBLIC_GOOGLE_CLIENT_SECRET",
];

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      results.push(...collectSourceFiles(full));
    } else if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function assertStaticDeploymentReadiness(): void {
  const missing = REQUIRED_FILES.filter(
    (rel) => !existsSync(path.join(ROOT, rel))
  );
  if (missing.length > 0) {
    throw new Error(`Missing required deployment files: ${missing.join(", ")}`);
  }

  const envExample = readFileSync(path.join(ROOT, ".env.example"), "utf8");
  const missingEnvKeys = REQUIRED_ENV_EXAMPLE_KEYS.filter(
    (key) => !new RegExp(`^#?\\s*${key}=`, "m").test(envExample)
  );
  if (missingEnvKeys.length > 0) {
    throw new Error(
      `.env.example is missing required keys: ${missingEnvKeys.join(", ")}`
    );
  }

  const sourceFiles = collectSourceFiles(path.join(ROOT, "src"));
  for (const file of sourceFiles) {
    const content = readFileSync(file, "utf8");
    for (const forbidden of FORBIDDEN_PUBLIC_SECRETS) {
      if (content.includes(forbidden)) {
        throw new Error(
          `Forbidden client-exposed secret identifier "${forbidden}" found in ${path.relative(ROOT, file)}`
        );
      }
    }
  }

  const keepAliveYml = readFileSync(
    path.join(ROOT, ".github/workflows/keep-alive.yml"),
    "utf8"
  );
  if (!keepAliveYml.includes("/api/health")) {
    throw new Error("keep-alive.yml must ping /api/health");
  }

  const pgCronSql = readFileSync(
    path.join(ROOT, "supabase/setup_pg_cron.sql"),
    "utf8"
  );
  if (
    !pgCronSql.includes("/api/cron/sync") ||
    !pgCronSql.includes("pg_cron") ||
    !pgCronSql.includes("pg_net")
  ) {
    throw new Error(
      "supabase/setup_pg_cron.sql must configure pg_cron + pg_net for /api/cron/sync"
    );
  }

  console.log("[deploy:check] Static preflight checks passed.");
}

async function verifyLiveProductionUrl(rawUrl: string): Promise<void> {
  const baseUrl = rawUrl.trim().replace(/\/+$/, "");
  if (!baseUrl.startsWith("https://") && !baseUrl.startsWith("http://")) {
    throw new Error(`Invalid target URL: ${rawUrl}`);
  }

  console.log(`[deploy:check] Running live checks against ${baseUrl}...`);

  const healthRes = await fetch(`${baseUrl}/api/health`, {
    headers: { "cache-control": "no-cache" },
  });
  if (!healthRes.ok) {
    throw new Error(`GET /api/health returned HTTP ${healthRes.status}`);
  }
  const healthJson = (await healthRes.json()) as {
    ok?: boolean;
    database?: string;
  };
  if (healthJson.ok !== true || healthJson.database !== "connected") {
    throw new Error(
      `GET /api/health unexpected payload: ${JSON.stringify(healthJson)}`
    );
  }
  console.log("[deploy:check] GET /api/health -> 200 OK (database connected)");

  const loginRes = await fetch(`${baseUrl}/login`);
  if (!loginRes.ok) {
    throw new Error(`GET /login returned HTTP ${loginRes.status}`);
  }
  console.log(`[deploy:check] GET /login -> HTTP ${loginRes.status}`);

  const draftsRes = await fetch(`${baseUrl}/drafts/today`, {
    redirect: "manual",
  });
  const draftsLoc = draftsRes.headers.get("location") ?? "";
  const redirectedToLogin =
    draftsRes.status >= 300 &&
    draftsRes.status < 400 &&
    draftsLoc.includes("/login");
  if (!redirectedToLogin && draftsRes.status !== 200) {
    throw new Error(
      `GET /drafts/today returned unexpected HTTP ${draftsRes.status} (location: ${draftsLoc})`
    );
  }
  console.log(
    `[deploy:check] GET /drafts/today (unauthenticated) -> HTTP ${draftsRes.status}${draftsLoc ? ` (${draftsLoc})` : ""}`
  );

  const cronRes = await fetch(`${baseUrl}/api/cron/sync`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ limit: 5 }),
  });
  if (cronRes.status !== 401) {
    throw new Error(
      `POST /api/cron/sync without Bearer secret should return 401, got ${cronRes.status}`
    );
  }
  console.log("[deploy:check] POST /api/cron/sync (unauth) -> HTTP 401");
}

async function main(): Promise<void> {
  assertStaticDeploymentReadiness();

  const urlArgIndex = process.argv.indexOf("--url");
  const targetUrl =
    (urlArgIndex >= 0 ? process.argv[urlArgIndex + 1] : undefined) ||
    process.env.DEPLOY_CHECK_URL;

  if (targetUrl) {
    await verifyLiveProductionUrl(targetUrl);
  } else {
    console.log(
      "[deploy:check] Tip: pass --url https://<your-domain>.vercel.app after deploying to run live HTTPS checks."
    );
  }
}

main().catch((err) => {
  console.error("[deploy:check] FAILED:", err);
  process.exit(1);
});
