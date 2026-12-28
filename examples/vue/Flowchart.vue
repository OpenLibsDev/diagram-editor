<script setup>
import { computed } from "vue";
import DiagramEditor from "@openlibsdev/diagram-editor";

const props = defineProps({ steps: { type: Array, default: () => ["Read the file", "Check the data", "Save"] } });

// the diagram is plain data: build it again only when the steps change
const diagram = computed(() => {
  const d = DiagramEditor.createDiagram();
  let prev = DiagramEditor.addNode(d, "terminator", 40, 40, { text: "Start" });
  props.steps.forEach((text, i) => {
    const node = DiagramEditor.addNode(d, "rect", 40, 140 + i * 100, { text });
    DiagramEditor.addEdge(d, prev.id, node.id);
    prev = node;
  });
  return d;
});

async function download() {
  const blob = await DiagramEditor.toBlob(diagram.value, "png");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "flowchart.png";
  a.click();
  URL.revokeObjectURL(a.href);
}
</script>

<template>
  <!-- toSVG returns the picture as an SVG string -->
  <div v-html="DiagramEditor.toSVG(diagram)" />
  <button @click="download">Download PNG</button>
</template>
