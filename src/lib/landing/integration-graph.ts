export type GraphNodeColumn = "source" | "core" | "output";

export type GraphNodeId =
  | "github"
  | "calendar"
  | "drive"
  | "vercel"
  | "supabase"
  | "jira"
  | "zoom"
  | "prolog-core"
  | "drafts"
  | "summary"
  | "export";

export interface IntegrationGraphNode {
  id: GraphNodeId;
  column: GraphNodeColumn;
  title: string;
  rowIndex: number;
}

export interface IntegrationGraphEdge {
  id: string;
  from: GraphNodeId;
  to: GraphNodeId;
}

export const INTEGRATION_GRAPH_NODES: readonly IntegrationGraphNode[] = [
  { id: "github", column: "source", title: "GitHub", rowIndex: 0 },
  { id: "calendar", column: "source", title: "Calendar", rowIndex: 1 },
  { id: "drive", column: "source", title: "Drive", rowIndex: 2 },
  { id: "vercel", column: "source", title: "Vercel", rowIndex: 3 },
  { id: "supabase", column: "source", title: "Supabase", rowIndex: 4 },
  { id: "jira", column: "source", title: "Jira", rowIndex: 5 },
  { id: "zoom", column: "source", title: "Zoom", rowIndex: 6 },
  { id: "prolog-core", column: "core", title: "Prolog", rowIndex: 1 },
  { id: "drafts", column: "output", title: "Draf Harian", rowIndex: 0 },
  { id: "summary", column: "output", title: "Ringkasan", rowIndex: 1 },
  { id: "export", column: "output", title: "Excel", rowIndex: 2 },
] as const;

export const INTEGRATION_GRAPH_EDGES: readonly IntegrationGraphEdge[] = [
  { id: "github->core", from: "github", to: "prolog-core" },
  { id: "calendar->core", from: "calendar", to: "prolog-core" },
  { id: "drive->core", from: "drive", to: "prolog-core" },
  { id: "vercel->core", from: "vercel", to: "prolog-core" },
  { id: "supabase->core", from: "supabase", to: "prolog-core" },
  { id: "jira->core", from: "jira", to: "prolog-core" },
  { id: "zoom->core", from: "zoom", to: "prolog-core" },
  { id: "core->drafts", from: "prolog-core", to: "drafts" },
  { id: "core->summary", from: "prolog-core", to: "summary" },
  { id: "core->export", from: "prolog-core", to: "export" },
] as const;

export interface HighlightedGraphState {
  activeNodeIds: Set<GraphNodeId>;
  activeEdgeIds: Set<string>;
}

/**
 * Returns connected node and edge IDs to emphasize when a graph node is active.
 */
export function getHighlightedGraphIds(
  activeNodeId: GraphNodeId | null
): HighlightedGraphState {
  if (!activeNodeId || activeNodeId === "prolog-core") {
    return {
      activeNodeIds: new Set(INTEGRATION_GRAPH_NODES.map((n) => n.id)),
      activeEdgeIds: new Set(INTEGRATION_GRAPH_EDGES.map((e) => e.id)),
    };
  }

  const activeEdgeIds = new Set<string>();
  const activeNodeIds = new Set<GraphNodeId>([activeNodeId, "prolog-core"]);

  for (const edge of INTEGRATION_GRAPH_EDGES) {
    if (edge.from === activeNodeId || edge.to === activeNodeId) {
      activeEdgeIds.add(edge.id);
      activeNodeIds.add(edge.from);
      activeNodeIds.add(edge.to);
    }
  }

  return { activeNodeIds, activeEdgeIds };
}

export function getGraphNodeById(nodeId: GraphNodeId): IntegrationGraphNode {
  const found = INTEGRATION_GRAPH_NODES.find((node) => node.id === nodeId);
  return found ?? INTEGRATION_GRAPH_NODES[3];
}
