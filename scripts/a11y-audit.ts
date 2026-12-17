import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { chromium } from "playwright";
import { loadLocalEnvIfPresent } from "../src/db/connection";
import { seedTwoWeekDemoScenario } from "../src/db/seed";
import { SESSION_COOKIE_NAME } from "../src/lib/auth";
import { createSessionToken } from "../src/lib/session-token";

const PORT = 3105;
const BASE_URL = `http://127.0.0.1:${PORT}`;

const VIEWPORTS = [
  { name: "mobile", width: 390, height: 844 },
  { name: "desktop", width: 1280, height: 800 },
] as const;

const THEMES = ["light", "dark"] as const;

const AUTH_ROUTES = [
  "/onboarding",
  "/drafts/today",
  "/summary/weekly",
  "/reports",
  "/settings/internship",
] as const;

const PUBLIC_ROUTES = ["/login", "/dev/tokens"] as const;

async function waitForHealth(url: string, timeoutMs = 30_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Server at ${url} did not become ready within ${timeoutMs}ms`);
}

function resolveChromeExecutable(): string | undefined {
  const systemChrome = "/usr/bin/google-chrome-stable";
  if (fs.existsSync(systemChrome)) {
    return systemChrome;
  }
  return undefined;
}

async function main() {
  loadLocalEnvIfPresent();

  if (!process.env.AUTH_SECRET) {
    process.env.AUTH_SECRET = "a11y-audit-secret-".padEnd(64, "0");
  }

  const seeded = await seedTwoWeekDemoScenario();
  const sessionToken = createSessionToken(seeded.userId);

  let serverProc: ChildProcess | null = null;
  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;

  try {
    const nextBin = path.resolve(process.cwd(), "node_modules/.bin/next");
    serverProc = spawn(nextBin, ["start", "-H", "127.0.0.1", "-p", String(PORT)], {
      env: { ...process.env },
      stdio: "pipe",
    });

    await waitForHealth(BASE_URL);

    const executablePath = resolveChromeExecutable();
    browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
    });

    const criticalOrSerious: Array<{
      route: string;
      viewport: string;
      theme: string;
      id: string;
      impact: string;
      help: string;
      targets: string[];
    }> = [];

    const layoutOrTargetIssues: string[] = [];

    for (const theme of THEMES) {
      for (const vp of VIEWPORTS) {
        const context = await browser.newContext({
          viewport: { width: vp.width, height: vp.height },
          colorScheme: theme,
        });

        await context.addInitScript((selectedTheme: string) => {
          window.localStorage.setItem("prolog-theme", selectedTheme);
          document.documentElement.dataset.theme = selectedTheme;
        }, theme);

        // First scan public routes without session cookie (so /login stays on /login)
        for (const route of PUBLIC_ROUTES) {
          const page = await context.newPage();
          await page.goto(`${BASE_URL}${route}`, { waitUntil: "load" });
          await page.waitForTimeout(450);

          const axe = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();

          for (const v of axe.violations) {
            if (v.impact === "critical" || v.impact === "serious") {
              criticalOrSerious.push({
                route,
                viewport: vp.name,
                theme,
                id: v.id,
                impact: v.impact,
                help: v.help,
                targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
              });
            }
          }
          await page.close();
        }

        // Now attach authenticated session cookie and audit all 5 core app screens
        await context.addCookies([
          {
            name: SESSION_COOKIE_NAME,
            value: sessionToken,
            domain: "127.0.0.1",
            path: "/",
            httpOnly: true,
            sameSite: "Lax",
          },
        ]);

        for (const route of AUTH_ROUTES) {
          const page = await context.newPage();
          await page.goto(`${BASE_URL}${route}`, { waitUntil: "load" });
          await page.waitForTimeout(450);

          if (new URL(page.url()).pathname !== route) {
            throw new Error(`Unexpected redirect from ${route} to ${page.url()}`);
          }
          if (route === "/summary/weekly") {
            const targets = await page.locator('[aria-labelledby="activity-heatmap-heading"] a')
              .evaluateAll(links => links.map(link => link.getBoundingClientRect().toJSON()));
            if (!targets.length || targets.some(t => t.width < 24 || t.height < 24)) {
              layoutOrTargetIssues.push(`Heatmap targets missing or below 24px (${vp.name}, ${theme})`);
            }
          }

          // Check horizontal overflow
          const overflowInfo = await page.evaluate(() => {
            const docW = document.documentElement.scrollWidth;
            const winW = window.innerWidth;
            if (docW <= winW + 2) return null;
            const offenders: string[] = [];
            for (const el of document.querySelectorAll("*")) {
              const r = el.getBoundingClientRect();
              if (r.right > winW + 2 && r.width > 0) {
                offenders.push(
                  `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 60)} (right=${Math.round(r.right)}, w=${Math.round(r.width)})`
                );
                if (offenders.length >= 6) break;
              }
            }
            return { docW, winW, offenders };
          });
          if (overflowInfo) {
            layoutOrTargetIssues.push(
              `Horizontal overflow on ${route} (${vp.name}, ${theme}): docW=${overflowInfo.docW}, winW=${overflowInfo.winW}, offenders=${JSON.stringify(overflowInfo.offenders)}`
            );
          }

          const axe = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
            .analyze();

          console.log(
            `[axe] ${route} | ${vp.name} | ${theme} -> ${axe.violations.length} violation(s)`
          );

          for (const v of axe.violations) {
            console.log(
              `  - [${v.impact ?? "unknown"}] ${v.id}: ${v.help} (${v.nodes.length} node)`
            );
            if (v.impact === "critical" || v.impact === "serious") {
              criticalOrSerious.push({
                route,
                viewport: vp.name,
                theme,
                id: v.id,
                impact: v.impact,
                help: v.help,
                targets: v.nodes.slice(0, 3).map((n) => n.target.join(" ")),
              });
            }
          }

          await page.close();
        }

        await context.close();
      }
    }

    if (criticalOrSerious.length > 0 || layoutOrTargetIssues.length > 0) {
      console.error("\n[axe] CRITICAL/SERIOUS VIOLATIONS OR OVERFLOW FOUND:");
      console.error(JSON.stringify({ criticalOrSerious, layoutOrTargetIssues }, null, 2));
      process.exitCode = 1;
    } else {
      console.log(
        "\n[axe] PASS: 0 critical/serious violations and 0 horizontal overflows across all 5 core screens + login/tokens (Light & Dark, Mobile & Desktop)."
      );
    }
  } finally {
    await browser?.close().catch(() => undefined);
    if (serverProc) {
      serverProc.kill("SIGTERM");
    }
  }
}

main()
  .then(() => {
    process.exit(process.exitCode ?? 0);
  })
  .catch((err) => {
    console.error("[axe] Audit failed:", err);
    process.exit(1);
  });
