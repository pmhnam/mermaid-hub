import { describe, expect, it } from 'vitest';
import classDiagram from './classDiagram';
import flowchart from './flowchart';
import stateDiagram from './stateDiagram';

const draw = (inner: string): SVGSVGElement => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = 'graph-1';
  svg.innerHTML = inner;
  return svg;
};

const tagged = (svg: SVGSVGElement, kind: string): (string | null)[] =>
  [...svg.querySelectorAll(`[data-ve-kind="${kind}"]`)].map((el) => el.getAttribute('data-ve-id'));

// `rough-node` is what Mermaid calls a node in the hand-drawn look.
describe.each(['node default', 'rough-node default'])('nodes drawn as "%s"', (className) => {
  it('can be edited in a flowchart', () => {
    const svg = draw(
      `<g class="${className}" id="graph-1-flowchart-A-0"></g>
       <g class="${className}" id="graph-1-flowchart-my-node-12"></g>
       <g class="${className}" id="graph-1-flowchart-unknown-3"></g>`
    );
    flowchart.bind(svg, flowchart.parse('flowchart TD\n  A[One] --> my-node[Two]'));
    expect(tagged(svg, 'node')).toEqual(['A', 'my-node']);
  });

  it('can be edited in a state diagram, except the frame of a composite state', () => {
    const svg = draw(
      `<g class="${className}" id="graph-1-state-Still-1"></g>
       <g class="statediagram-state statediagram-cluster" id="graph-1-state-Moving-2"></g>`
    );
    const code = 'stateDiagram-v2\n  Still --> Moving\n  state Moving {\n    a --> b\n  }';
    stateDiagram.bind(svg, stateDiagram.parse(code));
    expect(tagged(svg, 'state')).toEqual(['Still']);
  });

  it('can be edited in a class diagram, with their members', () => {
    const svg = draw(
      `<g class="${className}" id="graph-1-classId-Animal-0">
         <g class="label-group"></g>
         <g class="members-group"><g class="label"></g></g>
         <g class="methods-group"><g class="label"></g></g>
       </g>`
    );
    const code = 'classDiagram\n  class Animal {\n    +int age\n    +run()\n  }';
    classDiagram.bind(svg, classDiagram.parse(code));
    expect(tagged(svg, 'class')).toEqual(['Animal']);
    expect(tagged(svg, 'member')).toHaveLength(2);
  });
});

it('nodes that show an icon or a picture can be edited', () => {
  const svg = draw(
    `<g class="icon-shape default" id="graph-1-flowchart-A-0"></g>
     <g class="image-shape default" id="graph-1-flowchart-B-1"></g>`
  );
  const code =
    'flowchart TD\n  A@{ icon: "mdi:home", label: "Home" }\n  B@{ img: "https://example.com/a.png", label: "Photo" }';
  flowchart.bind(svg, flowchart.parse(code));
  expect(tagged(svg, 'node')).toEqual(['A', 'B']);
});
