// Pure helpers over the layer tree (no DOM, no OL).
import type { LayerTreeNode } from "./types";

/**
 * Ids of the tree nodes that contain any of `layerIds`, directly or through a descendant, so a
 * drawer can open the path down to them. Unknown ids and an empty set give an empty result.
 */
export function ancestorsOf(tree: readonly LayerTreeNode[], layerIds: ReadonlySet<string>): Set<string> {
  const out = new Set<string>();
  if (!layerIds.size) return out;
  const visit = (n: LayerTreeNode): boolean => {
    let hit = (n.layers ?? []).some((id) => layerIds.has(id));
    for (const c of n.children ?? []) if (visit(c)) hit = true;
    if (hit) out.add(n.id);
    return hit;
  };
  for (const n of tree) visit(n);
  return out;
}
