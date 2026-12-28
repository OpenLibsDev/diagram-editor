import { useMemo } from "react";
import DiagramEditor from "@openlibsdev/diagram-editor";

export default function Flowchart({ steps = ["Read the file", "Check the data", "Save"] }) {
  // the diagram is plain data: build it again only when the steps change
  const diagram = useMemo(() => {
    const d = DiagramEditor.createDiagram();
    let prev = DiagramEditor.addNode(d, "terminator", 40, 40, { text: "Start" });
    steps.forEach((text, i) => {
      const node = DiagramEditor.addNode(d, "rect", 40, 140 + i * 100, { text });
      DiagramEditor.addEdge(d, prev.id, node.id);
      prev = node;
    });
    return d;
  }, [steps]);

  async function download() {
    const blob = await DiagramEditor.toBlob(diagram, "png");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "flowchart.png";
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <>
      {/* toSVG returns the picture as an SVG string */}
      <div dangerouslySetInnerHTML={{ __html: DiagramEditor.toSVG(diagram) }} />
      <button onClick={download}>Download PNG</button>
    </>
  );
}
