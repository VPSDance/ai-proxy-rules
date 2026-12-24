import { parse, type DefaultTreeAdapterTypes } from "parse5";

// Net Coffee is the only HTML source. Keep the selector as the cache key.
export const yamlPanelSelector = '.tab-panel[data-panel="yaml"] pre';

interface Frame {
  node: DefaultTreeAdapterTypes.Node;
  inPanel: boolean;
  inPre: boolean;
}

export function extractYamlPanel(html: string): string {
  const stack: Frame[] = [{ node: parse(html), inPanel: false, inPre: false }];
  const parts: string[] = [];
  let matched = false;

  while (stack.length) {
    const { node, inPanel, inPre } = stack.pop()!;
    if (inPre && "value" in node) parts.push(node.value);
    if (!("childNodes" in node)) continue;

    const panel = inPanel || ("attrs" in node &&
      node.attrs.some(({ name, value }) => name === "data-panel" && value === "yaml") &&
      node.attrs.some(({ name, value }) => name === "class" && value.split(/\s+/).includes("tab-panel")));
    const pre = inPanel && node.nodeName === "pre";
    if (pre) {
      if (matched) parts.push("\n");
      matched = true;
    }
    // Reverse push preserves document order without recursing through untrusted HTML.
    for (let i = node.childNodes.length - 1; i >= 0; i--) {
      stack.push({ node: node.childNodes[i]!, inPanel: panel, inPre: inPre || pre });
    }
  }

  if (!matched) throw new Error(`Selector "${yamlPanelSelector}" matched no nodes`);
  return parts.join("");
}
