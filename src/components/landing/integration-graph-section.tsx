"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { motion, useScroll, useTransform } from "motion/react";
import {
  Activity,
  ArrowDown,
  FileSpreadsheet,
  Inbox,
  ShieldCheck,
} from "lucide-react";
import { PrologLogo } from "@/components/prolog-logo";
import { ScrollReveal } from "@/components/landing/scroll-reveal";
import {
  GitHubIcon,
  GoogleCalendarIcon,
  GoogleDriveIcon,
  JiraIcon,
  SupabaseIcon,
  VercelIcon,
  ZoomIcon,
} from "@/components/provider-icons";
import { usePrefersReducedMotion } from "@/components/landing/use-landing-visual-prefs";
import {
  getHighlightedGraphIds,
  INTEGRATION_GRAPH_EDGES,
  INTEGRATION_GRAPH_NODES,
  type GraphNodeId,
  type IntegrationGraphNode,
} from "@/lib/landing/integration-graph";
import { cn } from "@/lib/utils";

const NODE_ICONS: Record<
  GraphNodeId,
  ComponentType<{ className?: string; "aria-hidden"?: boolean }>
> = {
  github: GitHubIcon,
  calendar: GoogleCalendarIcon,
  drive: GoogleDriveIcon,
  vercel: VercelIcon,
  supabase: SupabaseIcon,
  jira: JiraIcon,
  zoom: ZoomIcon,
  "prolog-core": ShieldCheck,
  drafts: Inbox,
  summary: Activity,
  export: FileSpreadsheet,
};

interface ComputedEdgePath {
  id: string;
  d: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const SOURCE_NODES = INTEGRATION_GRAPH_NODES.filter(
  (n) => n.column === "source"
);
const CORE_NODE = INTEGRATION_GRAPH_NODES.find((n) => n.column === "core")!;
const OUTPUT_NODES = INTEGRATION_GRAPH_NODES.filter(
  (n) => n.column === "output"
);

function GraphIconNode({
  node,
  isSelected,
  isConnected,
  hasActiveSelection,
  onSelect,
  onHover,
  registerRef,
}: {
  node: IntegrationGraphNode;
  isSelected: boolean;
  isConnected: boolean;
  hasActiveSelection: boolean;
  onSelect: (id: GraphNodeId) => void;
  onHover: (id: GraphNodeId | null) => void;
  registerRef?: (el: HTMLButtonElement | null) => void;
}) {
  const Icon = NODE_ICONS[node.id];
  const dimmed = hasActiveSelection && !isConnected;
  const isCore = node.column === "core";

  return (
    <div
      className={cn(
        "relative z-10 flex flex-col items-center gap-2 transition-opacity duration-150",
        dimmed && "opacity-35"
      )}
    >
      <button
        ref={registerRef}
        type="button"
        title={node.title}
        aria-label={node.title}
        aria-pressed={isSelected}
        onClick={() => onSelect(node.id)}
        onMouseEnter={() => onHover(node.id)}
        onMouseLeave={() => onHover(null)}
        onFocus={() => onHover(node.id)}
        onBlur={() => onHover(null)}
        className={cn(
          "inline-flex items-center justify-center rounded-2xl border bg-card transition-[border-color,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer",
          isCore
            ? "h-20 w-20 sm:h-24 sm:w-24 border-border-strong"
            : "h-16 w-16 sm:h-[72px] sm:w-[72px]",
          isSelected
            ? "border-foreground bg-surface-active scale-[1.03]"
            : isConnected && hasActiveSelection
              ? "border-border-strong hover:bg-surface-hover"
              : "border-border hover:border-border-strong hover:bg-surface-hover"
        )}
      >
        {isCore ? (
          <PrologLogo className="h-8 w-auto sm:h-9 text-foreground" />
        ) : (
          <Icon className="h-6 w-6 sm:h-7 sm:w-7 text-foreground" aria-hidden />
        )}
      </button>
      <span className="text-[11px] font-medium tracking-tight text-muted-foreground text-center whitespace-nowrap">
        {node.title}
      </span>
    </div>
  );
}

/**
 * Icon-based Platform Integration graph with crisp short labels and an
 * antigravity.google-inspired scroll scale-up entrance between Hero and Section 2.
 */
export function IntegrationGraphSection() {
  const [selectedNodeId, setSelectedNodeId] = useState<GraphNodeId | null>(null);
  const [hoveredNodeId, setHoveredNodeId] = useState<GraphNodeId | null>(null);
  const [svgSize, setSvgSize] = useState({ width: 960, height: 320 });
  const [edgePaths, setEdgePaths] = useState<ComputedEdgePath[]>([]);

  const sectionRef = useRef<HTMLElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Partial<Record<GraphNodeId, HTMLButtonElement | null>>>(
    {}
  );

  const reducedMotion = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({
    target: sectionRef,
    offset: ["start end", "center center"],
  });
  const cardScale = useTransform(scrollYProgress, [0, 0.88], [0.84, 1]);
  const cardOpacity = useTransform(scrollYProgress, [0, 0.45], [0.55, 1]);
  const cardY = useTransform(scrollYProgress, [0, 0.88], [28, 0]);

  const activeNodeId = hoveredNodeId ?? selectedNodeId;
  const { activeNodeIds, activeEdgeIds } = getHighlightedGraphIds(activeNodeId);
  const hasActiveSelection = Boolean(activeNodeId && activeNodeId !== "prolog-core");

  const handleSelect = useCallback((id: GraphNodeId) => {
    setSelectedNodeId((prev) => (prev === id ? null : id));
  }, []);

  const recomputeEdges = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    if (containerRect.width <= 0 || containerRect.height <= 0) return;

    // Scale compensation: if container is temporarily scaled by scroll transform,
    // normalize measured offsets back to unscaled SVG coordinate space.
    const scaleX = container.offsetWidth > 0 ? containerRect.width / container.offsetWidth : 1;
    const scaleY = container.offsetHeight > 0 ? containerRect.height / container.offsetHeight : 1;

    const paths: ComputedEdgePath[] = [];

    for (const edge of INTEGRATION_GRAPH_EDGES) {
      const fromEl = nodeRefs.current[edge.from];
      const toEl = nodeRefs.current[edge.to];
      if (!fromEl || !toEl) continue;

      const fromRect = fromEl.getBoundingClientRect();
      const toRect = toEl.getBoundingClientRect();

      const x1 = (fromRect.right - containerRect.left) / scaleX;
      const y1 = (fromRect.top + fromRect.height * 0.5 - containerRect.top) / scaleY;
      const x2 = (toRect.left - containerRect.left) / scaleX;
      const y2 = (toRect.top + toRect.height * 0.5 - containerRect.top) / scaleY;
      const dx = (x2 - x1) * 0.5;

      paths.push({
        id: edge.id,
        d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + dx).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - dx).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        x1,
        y1,
        x2,
        y2,
      });
    }

    setSvgSize({
      width: Math.round(container.offsetWidth || containerRect.width),
      height: Math.round(container.offsetHeight || containerRect.height),
    });
    setEdgePaths(paths);
  }, []);

  useEffect(() => {
    recomputeEdges();
    const container = containerRef.current;
    if (!container || typeof ResizeObserver === "undefined") return;

    const observer = new ResizeObserver(recomputeEdges);
    observer.observe(container);
    return () => observer.disconnect();
  }, [recomputeEdges]);

  return (
    <section
      ref={sectionRef}
      id="integrations"
      aria-labelledby="integrations-heading"
      className="border-t border-border bg-surface-subtle/35 py-14 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-4 sm:px-8 space-y-8">
        <ScrollReveal y={16}>
          <h2
            id="integrations-heading"
            className="text-2xl sm:text-3xl font-semibold tracking-tight text-foreground"
          >
            Terhubung dengan alat kerjamu.
          </h2>
        </ScrollReveal>

        <motion.div
          style={
            reducedMotion
              ? undefined
              : {
                  scale: cardScale,
                  opacity: cardOpacity,
                  y: cardY,
                  transformOrigin: "center top",
                }
          }
          className="overflow-hidden rounded-xl border border-border bg-surface-subtle"
        >
          {/* Desktop Interactive Icon Graph */}
          <div
            ref={containerRef}
            className="relative hidden lg:block px-14 py-10 bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:20px_20px]"
          >
            <svg
              width={svgSize.width}
              height={svgSize.height}
              viewBox={`0 0 ${svgSize.width} ${svgSize.height}`}
              fill="none"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-0 h-full w-full"
            >
              {edgePaths.map((edge) => {
                const isActive = activeEdgeIds.has(edge.id);
                const isFocused = hasActiveSelection && isActive;
                const dimmed = hasActiveSelection && !isActive;

                return (
                  <g key={edge.id}>
                    <path
                      d={edge.d}
                      stroke={
                        isFocused
                          ? "var(--foreground)"
                          : "var(--border-strong)"
                      }
                      strokeWidth={isFocused ? 2 : 1.25}
                      strokeOpacity={dimmed ? 0.25 : isFocused ? 0.9 : 0.7}
                      className="transition-[stroke,stroke-opacity,stroke-width] duration-200"
                    />
                    {isActive ? (
                      <path
                        d={edge.d}
                        stroke={
                          isFocused
                            ? "var(--signal-border)"
                            : "var(--foreground)"
                        }
                        strokeWidth={isFocused ? 2 : 1.5}
                        strokeOpacity={isFocused ? 0.95 : 0.45}
                        strokeDasharray="6 14"
                        strokeLinecap="round"
                        className="animate-graph-flow"
                      />
                    ) : null}
                    <circle
                      cx={edge.x1}
                      cy={edge.y1}
                      r={isFocused ? 3.5 : 2.5}
                      fill={
                        isFocused
                          ? "var(--signal-border)"
                          : "var(--border-strong)"
                      }
                      opacity={dimmed ? 0.3 : 1}
                    />
                    <circle
                      cx={edge.x2}
                      cy={edge.y2}
                      r={isFocused ? 3.5 : 2.5}
                      fill={
                        isFocused
                          ? "var(--signal-border)"
                          : "var(--border-strong)"
                      }
                      opacity={dimmed ? 0.3 : 1}
                    />
                  </g>
                );
              })}
            </svg>

            <div className="relative z-10 mx-auto grid max-w-3xl grid-cols-[auto_auto_auto] items-center justify-between gap-16">
              <div className="grid grid-cols-2 items-center justify-items-center gap-x-5 gap-y-4">
                {SOURCE_NODES.map((node) => (
                  <GraphIconNode
                    key={node.id}
                    node={node}
                    isSelected={selectedNodeId === node.id}
                    isConnected={activeNodeIds.has(node.id)}
                    hasActiveSelection={hasActiveSelection}
                    onSelect={handleSelect}
                    onHover={setHoveredNodeId}
                    registerRef={(el) => {
                      nodeRefs.current[node.id] = el;
                    }}
                  />
                ))}
              </div>

              <div className="flex items-center justify-center">
                <GraphIconNode
                  node={CORE_NODE}
                  isSelected={selectedNodeId === CORE_NODE.id}
                  isConnected={activeNodeIds.has(CORE_NODE.id)}
                  hasActiveSelection={hasActiveSelection}
                  onSelect={handleSelect}
                  onHover={setHoveredNodeId}
                  registerRef={(el) => {
                    nodeRefs.current[CORE_NODE.id] = el;
                  }}
                />
              </div>

              <div className="flex flex-col items-center gap-5">
                {OUTPUT_NODES.map((node) => (
                  <GraphIconNode
                    key={node.id}
                    node={node}
                    isSelected={selectedNodeId === node.id}
                    isConnected={activeNodeIds.has(node.id)}
                    hasActiveSelection={hasActiveSelection}
                    onSelect={handleSelect}
                    onHover={setHoveredNodeId}
                    registerRef={(el) => {
                      nodeRefs.current[node.id] = el;
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Mobile Compact Icon Graph */}
          <div className="lg:hidden px-4 py-6 space-y-4 bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:20px_20px]">
            <div className="flex flex-wrap items-center justify-center gap-3">
              {SOURCE_NODES.map((node) => (
                <GraphIconNode
                  key={node.id}
                  node={node}
                  isSelected={selectedNodeId === node.id}
                  isConnected={activeNodeIds.has(node.id)}
                  hasActiveSelection={hasActiveSelection}
                  onSelect={handleSelect}
                  onHover={setHoveredNodeId}
                />
              ))}
            </div>

            <div
              className="flex items-center justify-center text-text-secondary"
              aria-hidden="true"
            >
              <ArrowDown className="h-4 w-4" />
            </div>

            <div className="flex items-center justify-center">
              <GraphIconNode
                node={CORE_NODE}
                isSelected={selectedNodeId === CORE_NODE.id}
                isConnected={activeNodeIds.has(CORE_NODE.id)}
                hasActiveSelection={hasActiveSelection}
                onSelect={handleSelect}
                onHover={setHoveredNodeId}
              />
            </div>

            <div
              className="flex items-center justify-center text-text-secondary"
              aria-hidden="true"
            >
              <ArrowDown className="h-4 w-4" />
            </div>

            <div className="grid grid-cols-3 justify-items-center gap-2">
              {OUTPUT_NODES.map((node) => (
                <GraphIconNode
                  key={node.id}
                  node={node}
                  isSelected={selectedNodeId === node.id}
                  isConnected={activeNodeIds.has(node.id)}
                  hasActiveSelection={hasActiveSelection}
                  onSelect={handleSelect}
                  onHover={setHoveredNodeId}
                />
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
