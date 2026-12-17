import { describe, expect, it, vi } from "vitest";
import {
  fetchJiraActivities,
  MAX_JIRA_ISSUES_PER_CYCLE,
} from "@/lib/connectors/jira";
import { ConnectorRateLimitError } from "@/lib/connectors/types";
import { TokenNeedsRelinkError } from "@/lib/oauth/token-manager";

describe("Jira Cloud Connector (FR-19, AC-8.5)", () => {
  it("AC-8.5: runs two-step JQL search (without expand) + changelog + worklog, filters by currentUser & sinceIso, and strips description/comments", async () => {
    const nowMs = Date.parse("2026-12-17T10:00:00.000Z");
    const sinceIso = "2026-12-16T08:00:00.000Z";
    const longSummary =
      "Implementasi autentikasi OAuth 2.0 3LO Jira Cloud serta sinkronisasi metadata changelog dan worklog tanpa menyertakan deskripsi ataupun komentar rahasia";

    const fetchMock = vi
      .fn<typeof fetch>()
      // 1. GET /myself
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accountId: "acc-self",
            displayName: "Budi Mahasiswa",
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      // 2. POST /search/jql
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            issues: [
              {
                id: "10012",
                key: "PROJ-12",
                fields: {
                  summary: longSummary,
                  description: "SECRET_ISSUE_DESCRIPTION_DO_NOT_LEAK",
                  comment: {
                    comments: [{ body: "SECRET_ISSUE_COMMENT_DO_NOT_LEAK" }],
                  },
                  status: { name: "In Progress" },
                  issuetype: { name: "Task" },
                  project: { key: "PROJ", name: "Prolog Core" },
                  updated: "2026-12-16T10:15:00.000+0000",
                },
              },
              {
                id: "10099",
                key: "OTHER-99",
                fields: {
                  summary: "Tiket proyek lain",
                  status: { name: "Done" },
                  issuetype: { name: "Story" },
                  project: { key: "OTHER", name: "Other Project" },
                  updated: "2026-12-16T11:00:00.000+0000",
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      // 3. GET /issue/PROJ-12/changelog?maxResults=50
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            values: [
              {
                id: "chg-1",
                author: { accountId: "acc-self", displayName: "Budi" },
                created: "2026-12-16T09:15:00.000+0000",
                items: [
                  {
                    field: "priority",
                    fromString: "Medium",
                    toString: "High",
                  },
                  {
                    field: "status",
                    fromString: "To Do",
                    toString: "In Progress",
                  },
                ],
              },
              {
                id: "chg-other-user",
                author: { accountId: "acc-other", displayName: "Rekan Tim" },
                created: "2026-12-16T09:30:00.000+0000",
                items: [
                  {
                    field: "status",
                    fromString: "In Progress",
                    toString: "In Review",
                  },
                ],
              },
              {
                id: "chg-stale",
                author: { accountId: "acc-self", displayName: "Budi" },
                created: "2026-12-16T07:59:00.000+0000",
                items: [
                  {
                    field: "status",
                    fromString: "Backlog",
                    toString: "To Do",
                  },
                ],
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      )
      // 4. GET /issue/PROJ-12/worklog
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            worklogs: [
              {
                id: "wl-1",
                author: { accountId: "acc-self", displayName: "Budi" },
                started: "2026-12-16T09:30:00.000+0000",
                timeSpentSeconds: 2700,
                comment: {
                  type: "doc",
                  content: [
                    {
                      type: "paragraph",
                      content: [
                        {
                          type: "text",
                          text: "SECRET_WORKLOG_COMMENT_DO_NOT_LEAK",
                        },
                      ],
                    },
                  ],
                },
              },
              {
                id: "wl-other",
                author: { accountId: "acc-other", displayName: "Rekan Tim" },
                started: "2026-12-16T09:45:00.000+0000",
                timeSpentSeconds: 3600,
              },
              {
                id: "wl-stale",
                author: { accountId: "acc-self", displayName: "Budi" },
                started: "2026-12-16T07:00:00.000+0000",
                timeSpentSeconds: 1800,
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } }
        )
      );

    const result = await fetchJiraActivities({
      accessToken: "eyJhbGciOiJIUzI1NiJ9.eyJhIjoiMSJ9.jira_at_secret",
      sourceConfig: {
        selected_jira_cloud_ids: ["cloud-1"],
        selected_jira_project_keys: ["PROJ"],
        include_worklogs: true,
        accessible_resources: [
          {
            cloud_id: "cloud-1",
            name: "Acme Jira",
            url: "https://acme.atlassian.net",
          },
        ],
      },
      accountLabel: "budi-jira",
      sinceIso,
      nowMs,
      fetchImpl: fetchMock,
    });

    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Verify /myself
    const [myselfUrl, myselfInit] = fetchMock.mock.calls[0] ?? [];
    expect(String(myselfUrl)).toBe(
      "https://api.atlassian.com/ex/jira/cloud-1/rest/api/3/myself"
    );
    expect(myselfInit?.cache).toBe("no-store");
    expect(myselfInit?.redirect).toBe("error");

    // Verify POST /search/jql has NO expand parameter anywhere
    const [searchUrl, searchInit] = fetchMock.mock.calls[1] ?? [];
    expect(String(searchUrl)).toBe(
      "https://api.atlassian.com/ex/jira/cloud-1/rest/api/3/search/jql"
    );
    expect(String(searchUrl)).not.toContain("expand");
    expect(searchInit?.method).toBe("POST");
    expect(searchInit?.cache).toBe("no-store");
    expect(searchInit?.redirect).toBe("error");

    const searchBody = JSON.parse(String(searchInit?.body ?? "{}")) as Record<
      string,
      unknown
    >;
    expect(searchBody).not.toHaveProperty("expand");
    expect(searchBody.fields).toEqual([
      "summary",
      "status",
      "issuetype",
      "project",
      "updated",
    ]);
    expect(searchBody.maxResults).toBe(50);
    expect(String(searchBody.jql)).toContain('updated >= "2026-12-16 08:00"');
    expect(String(searchBody.jql)).toContain('project IN ("PROJ")');
    expect(String(searchBody.jql)).toContain(
      "(assignee = currentUser() OR status CHANGED BY currentUser())"
    );
    expect(String(searchBody.jql)).toContain("ORDER BY updated DESC");

    // Verify per-issue calls
    expect(String(fetchMock.mock.calls[2]?.[0])).toBe(
      "https://api.atlassian.com/ex/jira/cloud-1/rest/api/3/issue/PROJ-12/changelog?maxResults=50"
    );
    expect(String(fetchMock.mock.calls[3]?.[0])).toBe(
      "https://api.atlassian.com/ex/jira/cloud-1/rest/api/3/issue/PROJ-12/worklog"
    );

    expect(result.activities).toHaveLength(2);
    expect(result.removedExternalIds).toEqual([]);
    expect(result.nextCursor).toBe(new Date(nowMs).toISOString());

    const changelogAct = result.activities.find(
      (a) => a.externalId === "jira:cloud-1:chg:PROJ-12:chg-1:1"
    );
    expect(changelogAct).toBeDefined();
    expect(changelogAct?.source).toBe("jira");
    expect(changelogAct?.category).toBe("planning");
    expect(changelogAct?.durationMinutes).toBe(0);
    expect(changelogAct?.endedAt).toBeNull();
    expect(changelogAct?.externalUrl).toBe(
      "https://acme.atlassian.net/browse/PROJ-12"
    );
    expect(changelogAct?.title.length).toBeLessThanOrEqual(140);
    expect(changelogAct?.metadata).toEqual({
      kind: "changelog",
      cloud_id: "cloud-1",
      issue_key: "PROJ-12",
      project_key: "PROJ",
      unit_key: "jira:cloud-1:PROJ-12",
      field_changed: "status",
      from_value: "To Do",
      to_value: "In Progress",
      account_label: "budi-jira",
      is_duration_estimated: true,
    });

    const worklogAct = result.activities.find(
      (a) => a.externalId === "jira:cloud-1:wl:PROJ-12:wl-1"
    );
    expect(worklogAct).toBeDefined();
    expect(worklogAct?.source).toBe("jira");
    expect(worklogAct?.category).toBe("planning");
    expect(worklogAct?.durationMinutes).toBe(45);
    expect(worklogAct?.occurredAt.toISOString()).toBe("2026-12-16T09:30:00.000Z");
    expect(worklogAct?.endedAt?.toISOString()).toBe("2026-12-16T10:15:00.000Z");
    expect(worklogAct?.externalUrl).toBe(
      "https://acme.atlassian.net/browse/PROJ-12"
    );
    expect(worklogAct?.title.length).toBeLessThanOrEqual(140);
    expect(worklogAct?.metadata).toEqual({
      kind: "worklog",
      cloud_id: "cloud-1",
      issue_key: "PROJ-12",
      project_key: "PROJ",
      unit_key: "jira:cloud-1:PROJ-12",
      worklog_id: "wl-1",
      time_spent_seconds: 2700,
      account_label: "budi-jira",
      is_duration_estimated: false,
    });

    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("SECRET_ISSUE_DESCRIPTION_DO_NOT_LEAK");
    expect(serialized).not.toContain("SECRET_ISSUE_COMMENT_DO_NOT_LEAK");
    expect(serialized).not.toContain("SECRET_WORKLOG_COMMENT_DO_NOT_LEAK");
    expect(serialized).not.toContain("acc-other");
    expect(serialized).not.toContain("OTHER-99");
    expect(serialized).not.toContain("priority");
  });

  it("caps per-issue detailed fetches at MAX_JIRA_ISSUES_PER_CYCLE (20), skips worklogs when disabled, falls back to accessible_resources, and skips unsafe IDs", async () => {
    expect(MAX_JIRA_ISSUES_PER_CYCLE).toBe(20);
    const nowMs = Date.parse("2026-12-17T10:00:00.000Z");

    const thirtyIssues = [
      {
        id: "bad-traversal",
        key: "../evil-issue",
        fields: {
          summary: "Traversal attempt",
          project: { key: "PROJ" },
        },
      },
      ...Array.from({ length: 30 }, (_, idx) => ({
        id: String(1000 + idx + 1),
        key: `PROJ-${idx + 1}`,
        fields: {
          summary: `Issue ke-${idx + 1}`,
          project: { key: "PROJ" },
          updated: "2026-12-16T12:00:00.000Z",
        },
      })),
    ];

    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith("/myself")) {
        return new Response(JSON.stringify({ accountId: "acc-self" }), {
          status: 200,
        });
      }
      if (url.endsWith("/search/jql")) {
        return new Response(JSON.stringify({ issues: thirtyIssues }), {
          status: 200,
        });
      }
      if (url.includes("/changelog")) {
        const match = url.match(/\/issue\/([^/]+)\/changelog/);
        const issueKey = match?.[1] ?? "PROJ-0";
        return new Response(
          JSON.stringify({
            values: [
              {
                id: `h-${issueKey}`,
                author: { accountId: "acc-self" },
                created: "2026-12-16T12:00:00.000Z",
                items: [
                  {
                    field: "status",
                    fromString: "To Do",
                    toString: "In Progress",
                  },
                ],
              },
            ],
          }),
          { status: 200 }
        );
      }
      return new Response("Unexpected request", { status: 500 });
    });

    const res = await fetchJiraActivities({
      accessToken: "jira_valid_token",
      sourceConfig: {
        selected_jira_cloud_ids: [],
        selected_jira_project_keys: [],
        include_worklogs: false,
        accessible_resources: [
          {
            cloud_id: "../unsafe-cloud",
            name: "Unsafe",
            url: "https://evil.example.com",
          },
          {
            cloud_id: "cloud-fallback",
            name: "Fallback Site",
            url: "https://fallback.atlassian.net",
          },
        ],
      },
      accountLabel: "budi-jira",
      sinceIso: null,
      nowMs,
      fetchImpl: fetchMock,
    });

    // 1 /myself + 1 /search/jql + 20 /changelog (0 /worklog)
    expect(fetchMock).toHaveBeenCalledTimes(22);
    expect(res.activities).toHaveLength(20);
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes("worklog"))
    ).toBe(false);
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes("evil-issue"))
    ).toBe(false);
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes("unsafe-cloud"))
    ).toBe(false);
    expect(
      fetchMock.mock.calls.some(([url]) => String(url).includes("PROJ-21"))
    ).toBe(false);

    // Default 7-day lookback in UTC when sinceIso is null
    const searchInit = fetchMock.mock.calls[1]?.[1];
    const searchBody = JSON.parse(String(searchInit?.body ?? "{}")) as {
      jql?: string;
    };
    expect(searchBody.jql).toContain('updated >= "2026-12-10 10:00"');
  });

  it("throws ConnectorRateLimitError with retryAfterMs === 12000 on HTTP 429 Retry-After: 12 and TokenNeedsRelinkError on HTTP 401", async () => {
    const fetch429 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ accountId: "acc-self" }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Rate limit exceeded" }), {
          status: 429,
          headers: { "retry-after": "12" },
        })
      );

    let err429: unknown = null;
    try {
      await fetchJiraActivities({
        accessToken: "jira_token_ok",
        sourceConfig: {
          selected_jira_cloud_ids: ["cloud-1"],
          selected_jira_project_keys: [],
          include_worklogs: true,
        },
        accountLabel: "budi-jira",
        fetchImpl: fetch429,
      });
    } catch (err) {
      err429 = err;
    }
    expect(err429).toBeInstanceOf(ConnectorRateLimitError);
    expect((err429 as ConnectorRateLimitError).status).toBe(429);
    expect((err429 as ConnectorRateLimitError).retryAfterMs).toBe(12_000);

    // Mid-issue loop 429 also throws ConnectorRateLimitError without returning partial cursor
    const fetchMid429 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ accountId: "acc-self" }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            issues: [
              { id: "1", key: "PROJ-1", fields: { summary: "One", project: { key: "PROJ" } } },
              { id: "2", key: "PROJ-2", fields: { summary: "Two", project: { key: "PROJ" } } },
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            values: [
              {
                id: "c1",
                author: { accountId: "acc-self" },
                created: "2026-12-16T09:00:00.000Z",
                items: [{ field: "status", fromString: "To Do", toString: "In Progress" }],
              },
            ],
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ worklogs: [] }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response("Too Many Requests", {
          status: 429,
          headers: { "retry-after": "12" },
        })
      );

    await expect(
      fetchJiraActivities({
        accessToken: "jira_token_ok",
        sourceConfig: {
          selected_jira_cloud_ids: ["cloud-1"],
          selected_jira_project_keys: [],
          include_worklogs: true,
        },
        accountLabel: "budi-jira",
        fetchImpl: fetchMid429,
      })
    ).rejects.toMatchObject({
      name: "ConnectorRateLimitError",
      status: 429,
      retryAfterMs: 12_000,
    });

    // HTTP 401 -> TokenNeedsRelinkError with token redaction
    const leakedJwt = "eyJhbGciOiJIUzI1NiJ9.eyJhIjoiMSJ9.jiraSecretLeak";
    const fetch401 = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(JSON.stringify({ message: `Unauthorized ${leakedJwt}` }), {
        status: 401,
      })
    );

    let err401: unknown = null;
    try {
      await fetchJiraActivities({
        accessToken: leakedJwt,
        sourceConfig: {
          selected_jira_cloud_ids: ["cloud-1"],
          selected_jira_project_keys: [],
          include_worklogs: true,
        },
        accountLabel: "budi-jira",
        fetchImpl: fetch401,
      });
    } catch (err) {
      err401 = err;
    }
    expect(err401).toBeInstanceOf(TokenNeedsRelinkError);
    expect((err401 as TokenNeedsRelinkError).provider).toBe("jira");
    expect((err401 as Error).message).not.toContain(leakedJwt);
  });

  it("treats per-issue 403 as project permission skip (not TokenNeedsRelinkError), detects 403 rate limit, and rejects unsafe project keys from JQL", async () => {
    const fetchPerm403 = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ accountId: "acc-self" }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            issues: [
              {
                id: "1",
                key: "PROJ-1",
                fields: { summary: "Restricted issue", project: { key: "PROJ" } },
              },
              {
                id: "2",
                key: "PROJ-2",
                fields: { summary: "Allowed issue", project: { key: "PROJ" } },
              },
            ],
          }),
          { status: 200 }
        )
      )
      // PROJ-1 changelog -> 403 permission denied, PROJ-1 worklog -> 403 permission denied
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Forbidden issue" }), {
          status: 403,
        })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Forbidden worklog" }), {
          status: 403,
        })
      )
      // PROJ-2 changelog & worklog -> 200
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ values: [] }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            worklogs: [
              {
                id: "wl-2",
                author: { accountId: "acc-self" },
                started: "2026-12-16T10:00:00.000Z",
                timeSpentSeconds: 900,
              },
            ],
          }),
          { status: 200 }
        )
      );

    const permRes = await fetchJiraActivities({
      accessToken: "jira_token_ok",
      sourceConfig: {
        selected_jira_cloud_ids: ["cloud-1"],
        selected_jira_project_keys: ["PROJ", 'BAD") OR (1=1'],
        include_worklogs: true,
      },
      accountLabel: "budi-jira",
      sinceIso: "2026-12-16T00:00:00.000Z",
      fetchImpl: fetchPerm403,
    });

    const jqlBody = JSON.parse(String(fetchPerm403.mock.calls[1]?.[1]?.body ?? "{}")) as {
      jql?: string;
    };
    expect(jqlBody.jql).toContain('project IN ("PROJ")');
    expect(jqlBody.jql).not.toContain("OR (1=1");
    expect(permRes.activities).toHaveLength(1);
    expect(permRes.activities[0]?.externalId).toBe("jira:cloud-1:wl:PROJ-2:wl-2");
    expect(permRes.activities[0]?.durationMinutes).toBe(15);

    // Only invalid project keys -> zero calls, empty result
    const fetchNone = vi.fn<typeof fetch>();
    const emptyRes = await fetchJiraActivities({
      accessToken: "jira_token_ok",
      sourceConfig: {
        selected_jira_cloud_ids: ["cloud-1"],
        selected_jira_project_keys: ['BAD") OR (1=1'],
        include_worklogs: true,
      },
      accountLabel: "budi-jira",
      fetchImpl: fetchNone,
    });
    expect(fetchNone).not.toHaveBeenCalled();
    expect(emptyRes.activities).toEqual([]);

    // 403 with x-ratelimit-remaining: 0 -> ConnectorRateLimitError
    const fetch403RateLimit = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ accountId: "acc-self" }), { status: 200 })
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "Rate limit" }), {
          status: 403,
          headers: { "x-ratelimit-remaining": "0", "retry-after": "8" },
        })
      );

    await expect(
      fetchJiraActivities({
        accessToken: "jira_token_ok",
        sourceConfig: {
          selected_jira_cloud_ids: ["cloud-1"],
          selected_jira_project_keys: [],
          include_worklogs: true,
        },
        accountLabel: "budi-jira",
        fetchImpl: fetch403RateLimit,
      })
    ).rejects.toMatchObject({
      name: "ConnectorRateLimitError",
      status: 403,
      retryAfterMs: 8_000,
    });
  });

  it("formats JQL updated >= timestamp in the Jira /myself profile timeZone and falls back to UTC on invalid timeZone", async () => {
    const fetchJakarta = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accountId: "acc-self",
            timeZone: "Asia/Jakarta",
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ issues: [] }), { status: 200 })
      );

    await fetchJiraActivities({
      accessToken: "jira_token_ok",
      sourceConfig: {
        selected_jira_cloud_ids: ["cloud-1"],
        selected_jira_project_keys: [],
        include_worklogs: true,
      },
      accountLabel: "budi-jira",
      sinceIso: "2026-12-16T10:00:00Z",
      fetchImpl: fetchJakarta,
    });

    const jakartaBody = JSON.parse(
      String(fetchJakarta.mock.calls[1]?.[1]?.body ?? "{}")
    ) as { jql?: string };
    expect(jakartaBody.jql).toContain('updated >= "2026-12-16 17:00"');

    const fetchInvalidTz = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            accountId: "acc-self",
            timeZone: "Invalid/Zone",
          }),
          { status: 200 }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ issues: [] }), { status: 200 })
      );

    await fetchJiraActivities({
      accessToken: "jira_token_ok",
      sourceConfig: {
        selected_jira_cloud_ids: ["cloud-1"],
        selected_jira_project_keys: [],
        include_worklogs: true,
      },
      accountLabel: "budi-jira",
      sinceIso: "2026-12-16T10:00:00Z",
      fetchImpl: fetchInvalidTz,
    });

    const invalidTzBody = JSON.parse(
      String(fetchInvalidTz.mock.calls[1]?.[1]?.body ?? "{}")
    ) as { jql?: string };
    expect(invalidTzBody.jql).toContain('updated >= "2026-12-16 10:00"');
  });
});
