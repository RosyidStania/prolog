import { describe, expect, it } from "vitest";
import {
  getGraphNodeById,
  getHighlightedGraphIds,
  INTEGRATION_GRAPH_EDGES,
  INTEGRATION_GRAPH_NODES,
} from "../integration-graph";

describe("integration-graph topology", () => {
  it("ensures every edge references valid graph node IDs", () => {
    const nodeIds = new Set(INTEGRATION_GRAPH_NODES.map((node) => node.id));
    expect(INTEGRATION_GRAPH_NODES).toHaveLength(7);
    expect(INTEGRATION_GRAPH_EDGES).toHaveLength(6);

    for (const edge of INTEGRATION_GRAPH_EDGES) {
      expect(nodeIds.has(edge.from)).toBe(true);
      expect(nodeIds.has(edge.to)).toBe(true);
    }
  });

  it("highlights connected rails through Prolog Core for source and output selections", () => {
    const full = getHighlightedGraphIds(null);
    expect(full.activeNodeIds.size).toBe(INTEGRATION_GRAPH_NODES.length);
    expect(full.activeEdgeIds.size).toBe(INTEGRATION_GRAPH_EDGES.length);

    const core = getHighlightedGraphIds("prolog-core");
    expect(core.activeEdgeIds.size).toBe(INTEGRATION_GRAPH_EDGES.length);

    const github = getHighlightedGraphIds("github");
    expect(github.activeNodeIds).toEqual(new Set(["github", "prolog-core"]));
    expect(github.activeEdgeIds).toEqual(new Set(["github->core"]));

    const exportNode = getHighlightedGraphIds("export");
    expect(exportNode.activeNodeIds).toEqual(new Set(["export", "prolog-core"]));
    expect(exportNode.activeEdgeIds).toEqual(new Set(["core->export"]));

    expect(getGraphNodeById("calendar").title).toBe("Calendar");
    expect(getGraphNodeById("prolog-core").title).toBe("Prolog");
    expect(getGraphNodeById("export").title).toBe("Excel");
  });
});
