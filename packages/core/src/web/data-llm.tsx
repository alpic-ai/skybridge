import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
} from "react";
import { getAdaptor } from "./bridges/index.js";

/** Text content surfaced to the model by a {@link DataLLM} component. */
export type DataLLMContent = string;

/**
 * A node in the {@link DataLLM} tree. Nested `<DataLLM>` elements form a
 * hierarchy that is serialized as an indented bullet list for the model.
 */
export interface DataLLMNode {
  id: string;
  parentId: string | null;
  content: string | null;
}

/**
 * Key under which the serialized {@link DataLLM} tree is persisted on the
 * host's `viewState`. The host exposes the value to the model on subsequent
 * turns.
 */
export const VIEW_CONTEXT_KEY = "__view_context" as const;

const nodes = new Map<string, DataLLMNode>();

// Incremented on every DataLLM render. Components render in tree order, so
// among nodes rendered in the same commit, a higher count is further down.
let renderCounter = 0;
let lastDescription: string | undefined;
// Render count of each node re-rendered in the current commit.
const renderedThisCommit = new Map<string, number>();
let reorderScheduled = false;
// True once a commit's layout effects ran and no DataLLM has rendered since.
let commitPending = false;

// Layout effects of one commit all run before the next render starts, so the
// first render after them closes that commit.
function closeCommit() {
  if (!commitPending) {
    return;
  }
  commitPending = false;
  applyRenderedOrder();
  renderedThisCommit.clear();
}

function removeNode(id: string) {
  if (nodes.delete(id)) {
    onChange();
  }
}

// On-screen position of each mounted node among its siblings. React keeps
// keyed instances (and their `useId()`) across reorders, so the id alone
// cannot tell the current order. Kept apart from `nodes` because a content
// update removes and re-adds the node, and must not move it.
const orderById = new Map<string, number>();

function setNode(node: DataLLMNode, order: number) {
  if (!orderById.has(node.id)) {
    orderById.set(node.id, order);
  }
  nodes.set(node.id, node);
  onChange();
}

function markRendered(id: string, order: number) {
  renderedThisCommit.set(id, order);
  commitPending = true;
  if (reorderScheduled) {
    return;
  }
  reorderScheduled = true;
  // Runs once after all layout effects of the commit.
  queueMicrotask(() => {
    reorderScheduled = false;
    closeCommit();
    if (getLLMDescriptionString() !== lastDescription) {
      onChange();
    }
  });
}

/**
 * When every sibling under a parent re-rendered in the same commit (a list
 * that was sorted or reversed), their render order is their on-screen order.
 * If only some of them re-rendered, their relative position to the others is
 * unknown, so the previous order is kept.
 */
function applyRenderedOrder() {
  const siblingsByParent = new Map<string | null, DataLLMNode[]>();
  for (const node of nodes.values()) {
    const list = siblingsByParent.get(node.parentId) ?? [];
    list.push(node);
    siblingsByParent.set(node.parentId, list);
  }
  for (const siblings of siblingsByParent.values()) {
    if (siblings.every((node) => renderedThisCommit.has(node.id))) {
      for (const node of siblings) {
        const order = renderedThisCommit.get(node.id);
        if (order !== undefined) {
          orderById.set(node.id, order);
        }
      }
    }
  }
}

function onChange() {
  const description = getLLMDescriptionString();
  lastDescription = description;
  const adaptor = getAdaptor();
  adaptor.setViewState((prevState) => ({
    ...prevState,
    [VIEW_CONTEXT_KEY]: description,
  }));
}

const ParentIdContext = createContext<string | null>(null);

interface DataLLMProps {
  content: DataLLMContent | null | undefined;
  children?: ReactNode;
}

/**
 * Surface in-view content to the LLM so it can reason about what the user is
 * seeing without an extra tool call.
 *
 * Each `<DataLLM>` registers `content` as a node in a tree (parented by any
 * enclosing `<DataLLM>`). The flattened tree is serialized as an indented
 * bullet list and persisted on the host's `viewState` under
 * {@link VIEW_CONTEXT_KEY}; the host then surfaces it to the model as part of
 * the next turn's context.
 *
 * Pass `null`/`undefined` for `content` to register only as a structural
 * parent (useful for grouping).
 *
 * @example
 * ```tsx
 * <DataLLM content="Active filters">
 *   <DataLLM content={`Sort: ${sort}`} />
 *   <DataLLM content={`Page: ${page}`} />
 * </DataLLM>
 * ```
 *
 * @see https://docs.skybridge.tech/api-reference/data-llm
 */
export function DataLLM({ content, children }: DataLLMProps) {
  const parentId = useContext(ParentIdContext);
  const id = useId();
  const order = useRef(0);
  closeCommit();
  order.current = ++renderCounter;

  useEffect(() => {
    if (content) {
      setNode(
        {
          id,
          parentId,
          content,
        },
        order.current,
      );
    } else {
      removeNode(id);
    }

    return () => {
      removeNode(id);
    };
  }, [id, parentId, content]);

  useEffect(() => {
    return () => {
      orderById.delete(id);
    };
  }, [id]);

  // Runs on every commit that re-rendered this node, e.g. after its list was
  // reordered, to record where it now sits among its siblings.
  useLayoutEffect(() => {
    markRendered(id, order.current);
  });

  return (
    <ParentIdContext.Provider value={content ? id : parentId}>
      {children}
    </ParentIdContext.Provider>
  );
}

function getLLMDescriptionString(): string {
  const byParent = new Map<string | null, DataLLMNode[]>();
  for (const node of Array.from(nodes.values())) {
    const key = node.parentId ?? null;
    if (!byParent.has(key)) {
      byParent.set(key, []);
    }
    byParent.get(key)?.push(node);
  }

  for (const list of byParent.values()) {
    list.sort(
      (a, b) =>
        (orderById.get(a.id) ?? 0) - (orderById.get(b.id) ?? 0) ||
        a.id.localeCompare(b.id),
    );
  }

  const lines: string[] = [];

  function traverseTree(parentId: string | null, depth: number) {
    const children = byParent.get(parentId);
    if (!children) {
      return;
    }

    for (const child of children) {
      if (child.content?.trim()) {
        const indent = "  ".repeat(depth);
        lines.push(`${indent}- ${child.content.trim()}`);
      }
      traverseTree(child.id, depth + 1);
    }
  }

  traverseTree(null, 0);

  return lines.join("\n");
}
