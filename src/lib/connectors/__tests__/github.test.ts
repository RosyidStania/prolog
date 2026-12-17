import { describe, expect, it, vi } from "vitest";
import {
  fetchGitHubActivities,
  parseGitHubNextLink,
  truncateCommitMessage,
} from "@/lib/connectors/github";
import { ConnectorRateLimitError } from "@/lib/connectors/types";
import { GitHubRelinkRequiredError } from "@/lib/oauth/github";

describe("GitHub Metadata Connector (TC-S1-11, TC-S2-01..TC-S2-03)", () => {
  it("TC-S2-01: truncates 250-char commit messages to <= 140 chars and strips files[].patch / diffs", async () => {
    const longMessage = `${"A".repeat(250)}\n\nDetailed multi-line body with secret code`;
    expect(truncateCommitMessage(longMessage).length).toBeLessThanOrEqual(140);

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              sha: "abc123def456",
              html_url: "https://github.com/octo/prolog/commit/abc123def456",
              commit: {
                message: longMessage,
                author: { date: "2026-12-01T10:00:00Z" },
              },
              author: { login: "octo" },
              files: [
                {
                  filename: "src/secret.ts",
                  patch: "@@ -1,3 +1,5 @@\n+const secretKey = 'DO_NOT_STORE';",
                },
              ],
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );

    const result = await fetchGitHubActivities({
      accessToken: "gho_testToken123",
      allowedRepos: ["octo/prolog"],
      accountLogin: "octo",
      fetchImpl: fetchMock,
    });

    expect(result.activities).toHaveLength(1);
    const [commit] = result.activities;
    expect(commit.source).toBe("github");
    expect(commit.category).toBe("coding");
    expect(commit.title.length).toBeLessThanOrEqual(140);
    expect(commit.externalId).toBe("commit:octo/prolog:abc123def456");

    const serialized = JSON.stringify(commit);
    expect(serialized).not.toContain("DO_NOT_STORE");
    expect(serialized).not.toContain("patch");
    expect(serialized).not.toContain("Detailed multi-line body");
  });

  it("TC-S1-11: queries only repos in allowedRepos and makes zero calls when allowlist is empty", async () => {
    const emptyFetch = vi.fn<typeof fetch>();
    const emptyResult = await fetchGitHubActivities({
      accessToken: "gho_testToken123",
      allowedRepos: [],
      accountLogin: "octo",
      fetchImpl: emptyFetch,
    });
    expect(emptyResult.activities).toHaveLength(0);
    expect(emptyFetch).not.toHaveBeenCalled();

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockImplementation(
        async () =>
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
      );

    await fetchGitHubActivities({
      accessToken: "gho_testToken123",
      allowedRepos: ["octo/allowed-only"],
      accountLogin: "octo",
      fetchImpl: fetchMock,
    });

    const calledUrls = fetchMock.mock.calls.map(([url]) => String(url));
    expect(calledUrls.length).toBe(2);
    expect(calledUrls.every((u) => u.includes("/repos/octo/allowed-only/"))).toBe(
      true
    );
  });

  it("TC-S2-02: classifies PR vs Issue via pull_request key and follows Link header pagination", async () => {
    expect(
      parseGitHubNextLink(
        '<https://api.github.com/repos/octo/app/issues?page=2>; rel="next", <https://api.github.com/repos/octo/app/issues?page=5>; rel="last"'
      )
    ).toBe("https://api.github.com/repos/octo/app/issues?page=2");
    expect(
      parseGitHubNextLink(
        '<https://evil.example.com/steal?page=2>; rel="next"'
      )
    ).toBeNull();

    const fetchMock = vi
      .fn<typeof fetch>()
      // Commits page 1 (empty)
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      )
      // Issues page 1 (1 PR + Link next)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              number: 42,
              title: "feat: implement OAuth callback",
              state: "closed",
              html_url: "https://github.com/octo/app/pull/42",
              created_at: "2026-12-01T09:00:00Z",
              updated_at: "2026-12-01T11:00:00Z",
              body: "Long PR body should not be persisted",
              pull_request: {
                url: "https://api.github.com/repos/octo/app/pulls/42",
                merged_at: "2026-12-01T10:55:00Z",
              },
            },
          ]),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
              link: '<https://api.github.com/repos/octo/app/issues?state=all&per_page=100&page=2>; rel="next"',
            },
          }
        )
      )
      // Issues page 2 (1 Issue, no Link next)
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              number: 43,
              title: "bug: fix calendar all-day parsing",
              state: "open",
              html_url: "https://github.com/octo/app/issues/43",
              created_at: "2026-12-01T12:00:00Z",
              updated_at: "2026-12-01T12:30:00Z",
              body: "Issue body omitted",
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const result = await fetchGitHubActivities({
      accessToken: "gho_testToken123",
      allowedRepos: ["octo/app"],
      accountLogin: "octo",
      fetchImpl: fetchMock,
    });

    expect(result.activities).toHaveLength(2);
    const pr = result.activities.find((a) => a.externalId === "pr:octo/app#42");
    const issue = result.activities.find(
      (a) => a.externalId === "issue:octo/app#43"
    );

    expect(pr).toBeDefined();
    expect(pr?.metadata?.kind).toBe("pr");
    expect(pr?.metadata?.merged).toBe(true);
    expect(JSON.stringify(pr)).not.toContain("Long PR body");

    expect(issue).toBeDefined();
    expect(issue?.metadata?.kind).toBe("issue");
    expect(JSON.stringify(issue)).not.toContain("Issue body omitted");
  });

  it("TC-S2-03: backs off on HTTP 403/429 rate-limit headers and redacts tokens on exhaustion", async () => {
    const nowMs = Date.UTC(2026, 11, 2, 10, 0, 0);
    const resetEpochSec = Math.floor((nowMs + 3_000) / 1000);
    const sleeps: number[] = [];
    const sleepMock = vi.fn(async (ms: number) => {
      sleeps.push(ms);
    });

    // 403 rate limit -> sleep -> succeeds on retry
    const retryFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response("API rate limit exceeded", {
          status: 403,
          headers: {
            "x-ratelimit-remaining": "0",
            "x-ratelimit-reset": String(resetEpochSec),
          },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );

    const okResult = await fetchGitHubActivities({
      accessToken: "gho_rateLimitSecret999",
      allowedRepos: ["octo/app"],
      accountLogin: "octo",
      fetchImpl: retryFetch,
      sleepImpl: sleepMock,
      nowMs: () => nowMs,
    });
    expect(okResult.activities).toHaveLength(0);
    expect(sleeps).toHaveLength(1);
    expect(sleeps[0]).toBeGreaterThanOrEqual(3_000);

    // Exhausted 429 throws ConnectorRateLimitError with redacted message
    const exhaustedFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("Too many requests for gho_rateLimitSecret999", {
        status: 429,
        headers: { "retry-after": "2" },
      })
    );

    let thrown: unknown;
    try {
      await fetchGitHubActivities({
        accessToken: "gho_rateLimitSecret999",
        allowedRepos: ["octo/app"],
        accountLogin: "octo",
        fetchImpl: exhaustedFetch,
        sleepImpl: vi.fn(async () => {}),
        maxRateLimitRetries: 1,
      });
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(ConnectorRateLimitError);
    expect((thrown as Error).message).not.toContain("gho_rateLimitSecret999");

    // 409 empty repo on /commits does not crash sync
    const emptyRepoFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Git Repository is empty." }), {
          status: 409,
          headers: { "content-type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
    const emptyRepoResult = await fetchGitHubActivities({
      accessToken: "gho_testToken123",
      allowedRepos: ["octo/brand-new-empty"],
      accountLogin: "octo",
      fetchImpl: emptyRepoFetch,
    });
    expect(emptyRepoResult.activities).toHaveLength(0);

    // 403 secondary rate limit without usable wait headers waits >= 60s before retrying
    const secondarySleeps: number[] = [];
    const secondaryFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response("You have exceeded a secondary rate limit", {
          status: 403,
          headers: { "x-ratelimit-remaining": "4500" },
        })
      )
      .mockImplementation(
        async () =>
          new Response(JSON.stringify([]), {
            status: 200,
            headers: { "content-type": "application/json" },
          })
      );
    await fetchGitHubActivities({
      accessToken: "gho_testToken123",
      allowedRepos: ["octo/app"],
      accountLogin: "octo",
      fetchImpl: secondaryFetch,
      sleepImpl: async (ms) => {
        secondarySleeps.push(ms);
      },
      nowMs: () => nowMs,
    });
    expect(secondarySleeps).toEqual([60_000]);
  });

  it("filters commits and issues by the linked account (author/creator params and login)", async () => {
    const seen: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      seen.push(url);
      const body = url.includes("/commits")
        ? [
            { sha: "mine", commit: { message: "m", author: { date: "2026-12-01T10:00:00Z" } }, author: { login: "Octo" } },
            { sha: "teammate", commit: { message: "t", author: { date: "2026-12-01T11:00:00Z" } }, author: { login: "teammate" } },
          ]
        : [
            { number: 1, title: "mine", state: "open", updated_at: "2026-12-01T10:00:00Z", user: { login: "octo" } },
            { number: 2, title: "theirs", state: "open", updated_at: "2026-12-01T10:00:00Z", user: { login: "teammate" } },
          ];
      return new Response(JSON.stringify(body), { status: 200 });
    });

    const result = await fetchGitHubActivities({
      accessToken: "gho_testToken123",
      allowedRepos: ["octo/shared"],
      accountLogin: "octo",
      fetchImpl: fetchMock,
    });

    expect(new URL(seen[0]).searchParams.get("author")).toBe("octo");
    expect(new URL(seen[1]).searchParams.get("creator")).toBe("octo");
    expect(result.activities.map((a) => a.externalId).sort()).toEqual([
      "commit:octo/shared:mine",
      "issue:octo/shared#1",
    ]);
  });

  it("follows Link pagination past 10 pages without dropping data", async () => {
    const TOTAL_PAGES = 12;
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (!url.pathname.endsWith("/commits")) {
        return new Response("[]", { status: 200 });
      }
      const page = Number(url.searchParams.get("page") ?? "1");
      const headers: Record<string, string> = {};
      if (page < TOTAL_PAGES) {
        headers.link = `<https://api.github.com/repositories/1/commits?page=${page + 1}>; rel="next"`;
      }
      return new Response(
        JSON.stringify([
          { sha: `sha${page}`, commit: { message: "c", author: { date: "2026-12-01T10:00:00Z" } }, author: { login: "octo" } },
        ]),
        { status: 200, headers }
      );
    });

    const result = await fetchGitHubActivities({
      accessToken: "gho_testToken123",
      allowedRepos: ["octo/big"],
      accountLogin: "octo",
      fetchImpl: fetchMock,
    });

    expect(result.activities).toHaveLength(TOTAL_PAGES);
    expect(result.activities.every((a) => a.metadata.unit_key === "octo/big")).toBe(true);
  });

  it("omits since query param for full-history backfill and enforces maxPagesPerRepo cap", async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      requestedUrls.push(url.toString());
      if (!url.pathname.endsWith("/commits")) {
        return new Response("[]", { status: 200 });
      }
      const page = Number(url.searchParams.get("page") ?? "1");
      return new Response(
        JSON.stringify([
          {
            sha: `sha-cap-${page}`,
            commit: { message: `Commit ${page}`, author: { date: "2026-10-01T10:00:00Z" } },
            author: { login: "octo" },
          },
        ]),
        {
          status: 200,
          headers: {
            link: `<https://api.github.com/repositories/1/commits?page=${page + 1}>; rel="next"`,
          },
        }
      );
    });

    const result = await fetchGitHubActivities({
      accessToken: "gho_testToken123",
      allowedRepos: ["octo/history"],
      accountLogin: "octo",
      since: null,
      maxPagesPerRepo: 2,
      fetchImpl: fetchMock,
    });

    const firstCommitUrl = new URL(requestedUrls[0]);
    expect(firstCommitUrl.searchParams.has("since")).toBe(false);
    expect(result.activities).toHaveLength(2);
  });

  it("extracts GitHub deployments fallback when includeDeploymentsFallback=true without fetching patch/diff", async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      requestedUrls.push(url.toString());

      if (url.pathname === "/repos/octo/prolog/deployments") {
        return new Response(
          JSON.stringify([
            {
              id: 701,
              environment: "production",
              ref: "main",
              created_at: "2026-12-01T10:00:00Z",
              updated_at: "2026-12-01T10:03:00Z",
              description: "Deploy main",
            },
            {
              id: 702,
              environment: "preview",
              ref: "feat/v2",
              created_at: "2026-12-01T11:00:00Z",
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.pathname === "/repos/octo/prolog/deployments/701/statuses") {
        return new Response(
          JSON.stringify([
            {
              id: 9001,
              state: "success",
              environment_url: "https://prolog.vercel.app",
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }

      if (url.pathname === "/repos/octo/prolog/deployments/702/statuses") {
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }

      return new Response("[]", {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const result = await fetchGitHubActivities({
      accessToken: "gho_testToken123",
      allowedRepos: ["octo/prolog"],
      accountLogin: "octo",
      includeDeploymentsFallback: true,
      fetchImpl: fetchMock,
    });

    expect(
      requestedUrls.some((u) =>
        u.includes("/repos/octo/prolog/deployments?per_page=20")
      )
    ).toBe(true);
    expect(
      requestedUrls.some((u) =>
        u.includes("/repos/octo/prolog/deployments/701/statuses?per_page=1")
      )
    ).toBe(true);
    expect(
      requestedUrls.some((u) =>
        u.includes("/repos/octo/prolog/deployments/702/statuses?per_page=1")
      )
    ).toBe(true);

    expect(result.activities).toHaveLength(2);
    const prod = result.activities.find(
      (a) => a.externalId === "deploy:octo/prolog:701"
    );
    expect(prod).toBeDefined();
    expect(prod?.source).toBe("github");
    expect(prod?.category).toBe("deployment");
    expect(prod?.externalUrl).toBe("https://prolog.vercel.app");
    expect(prod?.metadata).toEqual({
      kind: "deployment",
      repo: "octo/prolog",
      unit_key: "octo/prolog",
      ref_id: "701",
      html_url: "https://prolog.vercel.app",
      account_label: "@octo",
      environment: "production",
      state: "success",
    });

    const preview = result.activities.find(
      (a) => a.externalId === "deploy:octo/prolog:702"
    );
    expect(preview).toBeDefined();
    expect(preview?.category).toBe("deployment");
    expect(preview?.externalUrl).toBeNull();
    expect(preview?.metadata).toEqual({
      kind: "deployment",
      repo: "octo/prolog",
      unit_key: "octo/prolog",
      ref_id: "702",
      html_url: null,
      account_label: "@octo",
      environment: "preview",
      state: "pending",
    });

    expect(JSON.stringify(result.activities)).not.toContain("patch");

    // 401 on deployments throws GitHubRelinkRequiredError
    const unauthFetch = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/deployments")) {
        return new Response("Bad credentials", { status: 401 });
      }
      return new Response("[]", { status: 200 });
    });
    await expect(
      fetchGitHubActivities({
        accessToken: "gho_expired",
        allowedRepos: ["octo/prolog"],
        accountLogin: "octo",
        includeDeploymentsFallback: true,
        fetchImpl: unauthFetch,
      })
    ).rejects.toBeInstanceOf(GitHubRelinkRequiredError);

    // 429 on deployments throws ConnectorRateLimitError
    const rateLimitedFetch = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/deployments")) {
        return new Response("Rate limit", {
          status: 429,
          headers: { "retry-after": "4" },
        });
      }
      return new Response("[]", { status: 200 });
    });
    await expect(
      fetchGitHubActivities({
        accessToken: "gho_rl",
        allowedRepos: ["octo/prolog"],
        accountLogin: "octo",
        includeDeploymentsFallback: true,
        fetchImpl: rateLimitedFetch,
        sleepImpl: async () => {},
        maxRateLimitRetries: 0,
      })
    ).rejects.toBeInstanceOf(ConnectorRateLimitError);
  });

  it("ignores optional 403/404 on /deployments fallback without aborting commits or PRs", async () => {
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = new URL(String(input));
      if (url.pathname === "/repos/octo/prolog/commits") {
        return new Response(
          JSON.stringify([
            {
              sha: "abc123456789",
              html_url: "https://github.com/octo/prolog/commit/abc123456789",
              commit: {
                message: "fix: keep commits intact when deployments endpoint 403",
                author: { date: "2026-12-01T10:00:00Z" },
              },
            },
          ]),
          { status: 200, headers: { "content-type": "application/json" } }
        );
      }
      if (url.pathname === "/repos/octo/prolog/deployments") {
        return new Response(
          JSON.stringify({ message: "Resource not accessible by integration" }),
          { status: 403, headers: { "content-type": "application/json" } }
        );
      }
      return new Response("[]", {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });

    const result = await fetchGitHubActivities({
      accessToken: "github_pat_fine_grained",
      allowedRepos: ["octo/prolog"],
      accountLogin: "octo",
      includeDeploymentsFallback: true,
      fetchImpl: fetchMock,
      sleepImpl: async () => {},
    });

    expect(result.activities).toHaveLength(1);
    expect(result.activities[0]?.externalId).toBe(
      "commit:octo/prolog:abc123456789"
    );
  });
});
