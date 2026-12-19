import dagre from '@dagrejs/dagre';
import { Background, Controls, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Maximize2, Minimize2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';

/** Under one parent, children without children of their own go below each other, so a wide team stays readable. */
function stackLeaves(edges, size) {
  const parents = new Set(edges.map((e) => e.source));
  return [...Map.groupBy(edges, (e) => e.source).values()].flatMap((list) => {
    const leaves = list.filter((e) => !parents.has(e.target));
    return [...list.filter((e) => parents.has(e.target)), ...leaves.map((e, i) => (i % size ? { ...e, source: leaves[i - 1].target } : e))];
  });
}

/** Places nodes so that arrows point one way. Pure; also used to draw the printable chart. */
export function layout(nodes, allEdges, { direction = 'LR', width = 220, height = 76, stack = 0 } = {}) {
  const edges = stack ? stackLeaves(allEdges, stack) : allEdges;
  const g = new dagre.graphlib.Graph().setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: direction, nodesep: 22, ranksep: stack ? 28 : 56 });
  for (const n of nodes) g.setNode(n.id, { width: n.width ?? width, height: n.height ?? height });
  const ids = new Set(nodes.map((n) => n.id));
  for (const e of edges) if (ids.has(e.source) && ids.has(e.target)) g.setEdge(e.source, e.target);
  dagre.layout(g);
  return nodes.map((n) => { const { x, y, width: w, height: h } = g.node(n.id); return { ...n, width: w, height: h, position: { x: x - w / 2, y: y - h / 2 } }; });
}

function FlowNode({ data }) {
  return <div className="h-full w-full"><Handle type="target" position={data.vertical ? Position.Top : Position.Left} className="!size-1.5 !border-0 !bg-faint" isConnectable={data.connectable ?? false} />{data.content}<Handle type="source" position={data.vertical ? Position.Bottom : Position.Right} className="!size-1.5 !border-0 !bg-faint" isConnectable={data.connectable ?? false} /></div>;
}
const nodeTypes = { card: FlowNode };

function Inner({ nodes, edges, direction, stack, label, focus, height, connectable, ...props }) {
  const box = useRef(null);
  const [isFull, setFull] = useState(false);
  const { fitView, setCenter } = useReactFlow();
  const vertical = direction === 'TB';
  const placed = useMemo(() => layout(nodes, edges, { direction, stack }).map((n) => ({ ...n, type: 'card', data: { ...n.data, vertical, connectable } })), [nodes, edges, direction, stack, vertical, connectable]);
  const shape = `${nodes.length}:${nodes[0]?.id}:${isFull}`;
  useEffect(() => { const t = setTimeout(() => fitView({ padding: '28px', duration: 200, maxZoom: 1 }), 60); return () => clearTimeout(t); }, [shape, fitView]);
  useEffect(() => { const n = placed.find((x) => x.id === focus); if (n) setCenter(n.position.x + n.width / 2, n.position.y + n.height / 2, { zoom: 1, duration: 250 }); }, [focus, placed, setCenter]);
  useEffect(() => { const on = () => setFull(document.fullscreenElement === box.current); document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on); }, []);
  return (
    <div ref={box} role="region" aria-label={label} className="relative overflow-hidden rounded-card border bg-canvas" style={{ height: isFull ? '100dvh' : height }}>
      <ReactFlow nodes={placed} edges={edges} nodeTypes={nodeTypes} nodesDraggable={false} nodesConnectable={Boolean(connectable)} minZoom={0.05} maxZoom={1.75} proOptions={{ hideAttribution: false }} {...props}>
        <Background gap={20} color="var(--line)" /><Controls showInteractive={false} /><MiniMap pannable zoomable nodeColor="var(--accent)" maskColor="color-mix(in srgb, var(--canvas) 70%, transparent)" style={{ width: 150, height: 96 }} className="hidden md:block" />
      </ReactFlow>
      <Button variant="outline" size="icon" className="absolute top-3 right-3 z-10" aria-label={isFull ? 'Leave full screen' : 'Full screen'} onClick={() => (isFull ? document.exitFullscreen() : box.current.requestFullscreen())}>{isFull ? <Minimize2 /> : <Maximize2 />}</Button>
    </div>
  );
}
/** Zoomable diagram with fit, minimap and full screen. Node data needs `content`. */
export const FlowGraph = ({ height = 560, direction = 'LR', ...props }) => <ReactFlowProvider><Inner height={height} direction={direction} {...props} /></ReactFlowProvider>;
