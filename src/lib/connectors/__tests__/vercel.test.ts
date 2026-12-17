import { describe, expect, it, vi } from "vitest";
import { ConnectorRateLimitError } from "@/lib/connectors/types";
import {
  ALLOWED_VERCEL_SETUP_EVENT_TYPES,
  computeVercelDeploymentDurationMinutes,
  fetchVercelActivities,
} from "@/lib/connectors/vercel";
import { TokenNeedsRelinkError } from "@/lib/oauth/token-manager";

describe("Vercel Metadata Connector (FR-17, AC-8.3)", () => {
  it("computes deployment duration clamped to [5, 60] when readyAtMs is valid and falls back to 15m estimated otherwise", () => {
    const createdAt = 1_700_000_000_000;

    expect(
      computeVercelDeploymentDurationMinutes(createdAt, createdAt + 120_000)
    ).toEqual({ durationMinutes: 5, isEstimated: false });

    expect(
      computeVercelDeploymentDurationMinutes(createdAt, createdAt + 22 * 60_000)
    ).toEqual({ durationMinutes: 22, isEstimated: false });

    expect(
      computeVercelDeploymentDurationMinutes(createdAt, createdAt + 95 * 60_000)
    ).toEqual({ durationMinutes: 60, isEstimated: false });

    expect(computeVercelDeploymentDurationMinutes(createdAt, null)).toEqual({
      durationMinutes: 15,
      isEstimated: true,
    });

    expect(
      computeVercelDeploymentDurationMinutes(createdAt, createdAt - 1_000)
    ).toEqual({ durationMinutes: 15, isEstimated: true });
  });

  it("AC-8.3: fetches deployments + safe setup events, clamps 2m READY deploy to 5m, filters projects, and discards env var secrets", async () => {
    expect(ALLOWED_VERCEL_SETUP_EVENT_TYPES.has("env-variable-update")).toBe(
      true
    );
    expect(ALLOWED_VERCEL_SETUP_EVENT_TYPES.has("project-created")).toBe(true);
    expect(ALLOWED_VERCEL_SETUP_EVENT_TYPES.has("domain-add")).toBe(true);

    const createdAtMs = Date.parse("2026-12-16T08:00:00.000Z");
    const readyAtMs = createdAtMs + 120_000;
    const sinceMs = createdAtMs - 60_000;

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            deployments: [
              {
                uid: "dpl_ready_1",
                name: "prolog-web",
                projectId: "prj_1",
                url: "prolog-web-abc.vercel.app",
                inspectorUrl: "https://vercel.com/budi/prolog-web/dpl_ready_1",
                target: "production",
                state: "READY",
                createdAt: createdAtMs,
                ready: readyAtMs,
              },
              {
                uid: "dpl_building_2",
                name: "prolog-web",
                projectId: "prj_1",
                url: "prolog-web-def.vercel.app",
                target: "preview",
                state: "BUILDING",
                createdAt: createdAtMs + 300_000,
                ready: null,
              },
              {
                uid: "dpl_other_proj",
                name: "unrelated-app",
                projectId: "prj_other",
                url: "unrelated.vercel.app",
                target: "production",
                state: "READY",
                createdAt: createdAtMs,
                ready: createdAtMs + 600_000,
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            events: [
              {
                id: "evt_env_1",
                type: "env-variable-update",
                createdAt: createdAtMs + 60_000,
                projectId: "prj_1",
                text: "Updated API_URL=sk_live_SUPER_SECRET",
                payload: {
                  projectId: "prj_1",
                  projectName: "prolog-web",
                  key: "API_URL",
                  value: "sk_live_SUPER_SECRET",
                  envValue: "sk_live_NESTED_SECRET",
                  secret: "top_secret_token",
                  env: { PRIVATE_KEY: "do_not_leak" },
                  target: ["production", "preview"],
                },
              },
              {
                id: "evt_domain_1",
                type: "domain-add",
                createdAt: createdAtMs + 90_000,
                payload: {
                  projectId: "prj_1",
                  projectName: "prolog-web",
                  domain: "magang.prolog.id",
                },
              },
              {
                id: "evt_other_project",
                type: "project-created",
                createdAt: createdAtMs + 100_000,
                projectId: "prj_other",
                payload: {
                  projectId: "prj_other",
                  name: "unrelated-app",
                },
              },
              {
                id: "evt_ignored_type",
                type: "login",
                createdAt: createdAtMs + 110_000,
                projectId: "prj_1",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const result = await fetchVercelActivities({
      accessToken: "vcp_testAccessToken123",
      sourceConfig: {
        selected_vercel_project_ids: ["prj_1"],
        team_id: "team_abc",
        include_setup_events: true,
      },
      accountLabel: "budi-vercel",
      sinceMs,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [deployCallUrl, deployInit] = fetchMock.mock.calls[0];
    const [eventsCallUrl, eventsInit] = fetchMock.mock.calls[1];

    const deployUrl = new URL(String(deployCallUrl));
    expect(deployUrl.origin + deployUrl.pathname).toBe(
      "https://api.vercel.com/v6/deployments"
    );
    expect(deployUrl.searchParams.get("since")).toBe(String(sinceMs));
    expect(deployUrl.searchParams.get("limit")).toBe("50");
    expect(deployUrl.searchParams.get("teamId")).toBe("team_abc");
    expect(deployInit?.cache).toBe("no-store");
    expect(deployInit?.redirect).toBe("error");

    const eventsUrl = new URL(String(eventsCallUrl));
    expect(eventsUrl.origin + eventsUrl.pathname).toBe(
      "https://api.vercel.com/v3/events"
    );
    expect(eventsUrl.searchParams.get("since")).toBe(String(sinceMs));
    expect(eventsUrl.searchParams.get("limit")).toBe("100");
    expect(eventsUrl.searchParams.get("teamId")).toBe("team_abc");
    expect(eventsInit?.cache).toBe("no-store");
    expect(eventsInit?.redirect).toBe("error");

    expect(result.activities).toHaveLength(4);
    expect(result.nextCursor).not.toBeNull();
    expect(Number.isFinite(Date.parse(result.nextCursor ?? ""))).toBe(true);

    const readyDeploy = result.activities.find(
      (a) => a.externalId === "vercel:deploy:dpl_ready_1"
    );
    expect(readyDeploy).toBeDefined();
    expect(readyDeploy?.source).toBe("vercel");
    expect(readyDeploy?.category).toBe("deployment");
    expect(readyDeploy?.durationMinutes).toBe(5);
    expect(readyDeploy?.metadata).toMatchObject({
      kind: "deployment",
      project_id: "prj_1",
      project_name: "prolog-web",
      unit_key: "vercel:prj_1",
      target: "production",
      state: "READY",
      account_label: "budi-vercel",
      is_duration_estimated: false,
    });

    const buildingDeploy = result.activities.find(
      (a) => a.externalId === "vercel:deploy:dpl_building_2"
    );
    expect(buildingDeploy?.durationMinutes).toBe(15);
    expect(buildingDeploy?.metadata.is_duration_estimated).toBe(true);

    const envEvent = result.activities.find(
      (a) => a.externalId === "vercel:event:evt_env_1"
    );
    expect(envEvent).toBeDefined();
    expect(envEvent?.source).toBe("vercel");
    expect(envEvent?.category).toBe("deployment");
    expect(envEvent?.title).toContain("API_URL");
    expect(envEvent?.metadata).toMatchObject({
      kind: "setup_event",
      project_id: "prj_1",
      project_name: "prolog-web",
      unit_key: "vercel:prj_1",
      event_type: "env-variable-update",
      account_label: "budi-vercel",
      is_duration_estimated: true,
    });

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("sk_live_SUPER_SECRET");
    expect(serialized).not.toContain("sk_live_NESTED_SECRET");
    expect(serialized).not.toContain("top_secret_token");
    expect(serialized).not.toContain("do_not_leak");
    expect(serialized).not.toContain("prj_other");
    expect(serialized).not.toContain("evt_ignored_type");
  });

  it("skips /v3/events when include_setup_events is false", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ deployments: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );

    const result = await fetchVercelActivities({
      accessToken: "vcp_testAccessToken123",
      sourceConfig: {
        selected_vercel_project_ids: [],
        team_id: null,
        include_setup_events: false,
      },
      accountLabel: "budi-vercel",
      sinceMs: 1_700_000_000_000,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const reqUrl = new URL(String(fetchMock.mock.calls[0]?.[0]));
    expect(reqUrl.pathname).toBe("/v6/deployments");
    expect(reqUrl.searchParams.has("teamId")).toBe(false);
    expect(result.activities).toHaveLength(0);
  });

  it("strips credentialed URLs and includes all projects when selected_vercel_project_ids is empty", async () => {
    const createdAtMs = Date.parse("2026-12-16T09:00:00.000Z");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            deployments: [
              {
                id: "dpl_any",
                name: "alpha",
                projectId: "prj_alpha",
                url: "https://user:secretpass@alpha.vercel.app",
                target: "preview",
                state: "READY",
                created: createdAtMs,
                readyAt: createdAtMs + 15 * 60_000,
              },
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            events: [
              {
                id: "evt_env_add",
                type: "env-variable-add",
                createdAt: createdAtMs + 30_000,
                payload: {
                  projectIds: ["prj_alpha"],
                  envName: "PUBLIC_SITE_NAME",
                  value: "super_secret_do_not_capture",
                },
              },
            ],
          }),
          { status: 200 }
        )
      );

    const res = await fetchVercelActivities({
      accessToken: "vcp_token",
      sourceConfig: null,
      accountLabel: "budi-vercel",
      sinceMs: createdAtMs - 10_000,
      fetchImpl: fetchMock,
    });

    expect(res.activities).toHaveLength(2);
    expect(res.activities[0]?.externalUrl).toBeNull();
    expect(res.activities[0]?.durationMinutes).toBe(15);
    expect(res.activities[0]?.metadata.is_duration_estimated).toBe(false);
    expect(res.activities[1]?.metadata.unit_key).toBe("vercel:prj_alpha");
    expect(JSON.stringify(res)).not.toContain("secretpass");
    expect(JSON.stringify(res)).not.toContain("super_secret_do_not_capture");
  });

  it("throws TokenNeedsRelinkError on 401/403 and ConnectorRateLimitError on 429 with Retry-After", async () => {
    const fetch401 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: {
            code: "unauthorized",
            message: "Invalid token vcp_leakedToken999",
          },
        }),
        { status: 401 }
      )
    );

    let err401: unknown = null;
    try {
      await fetchVercelActivities({
        accessToken: "vcp_leakedToken999",
        sourceConfig: null,
        accountLabel: "budi-vercel",
        fetchImpl: fetch401,
      });
    } catch (err) {
      err401 = err;
    }
    expect(err401).toBeInstanceOf(TokenNeedsRelinkError);
    expect((err401 as TokenNeedsRelinkError).provider).toBe("vercel");
    expect((err401 as Error).message).not.toContain("vcp_leakedToken999");

    const fetch403 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          error: { code: "forbidden", message: "Not authorized" },
        }),
        { status: 403 }
      )
    );
    await expect(
      fetchVercelActivities({
        accessToken: "vcp_badScope",
        sourceConfig: null,
        accountLabel: "budi-vercel",
        fetchImpl: fetch403,
      })
    ).rejects.toBeInstanceOf(TokenNeedsRelinkError);

    const fetch429 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({ error: { message: "Too Many Requests" } }),
        {
          status: 429,
          headers: { "retry-after": "14" },
        }
      )
    );
    let err429: unknown = null;
    try {
      await fetchVercelActivities({
        accessToken: "vcp_ok",
        sourceConfig: null,
        accountLabel: "budi-vercel",
        fetchImpl: fetch429,
      });
    } catch (err) {
      err429 = err;
    }
    expect(err429).toBeInstanceOf(ConnectorRateLimitError);
    expect((err429 as ConnectorRateLimitError).status).toBe(429);
    expect((err429 as ConnectorRateLimitError).retryAfterMs).toBe(14_000);
  });

  it("ignores /v3/events 'deployment' entries so /v6/deployments is never double-counted", async () => {
    const createdAtMs = Date.parse("2026-12-16T10:00:00.000Z");
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            deployments: [
              {
                uid: "dpl_exact_1",
                name: "prolog-web",
                projectId: "prj_1",
                target: "production",
                state: "READY",
                createdAt: createdAtMs,
                ready: createdAtMs + 8 * 60_000,
              },
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            events: [
              {
                id: "evt_deploy_dup",
                type: "deployment",
                createdAt: createdAtMs + 5_000,
                projectId: "prj_1",
                payload: { projectId: "prj_1", target: "production" },
              },
              {
                id: "evt_domain_kept",
                type: "domain-add",
                createdAt: createdAtMs + 60_000,
                projectId: "prj_1",
                payload: { projectId: "prj_1", domain: "prolog.app" },
              },
            ],
          }),
          { status: 200 }
        )
      );

    const res = await fetchVercelActivities({
      accessToken: "vcp_token",
      sourceConfig: null,
      accountLabel: "budi-vercel",
      sinceMs: createdAtMs - 60_000,
      fetchImpl: fetchMock,
    });

    expect(res.activities.map((a) => a.externalId)).toEqual([
      "vercel:deploy:dpl_exact_1",
      "vercel:event:evt_domain_kept",
    ]);
  });
});
