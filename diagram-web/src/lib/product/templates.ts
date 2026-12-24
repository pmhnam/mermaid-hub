import { defaultState } from '$/constants';
import { getSampleDiagrams } from '$/util/sampleDiagrams';

export interface DiagramTemplate {
  code: string;
  config: string;
  /** Can be changed on the canvas, without the code. */
  editable: boolean;
  id: string;
  name: string;
}

const BLANK: { code: string; id: string; name: string }[] = [
  { code: 'flowchart TD\n  start([Start])\n', id: 'blank-flowchart', name: 'Blank flowchart' },
  {
    code: 'sequenceDiagram\n  participant A as First\n  participant B as Second\n  A->>B: Message\n',
    id: 'blank-sequence',
    name: 'Blank sequence'
  },
  {
    code: 'erDiagram\n  TABLE {\n    int id PK\n  }\n',
    id: 'blank-er',
    name: 'Blank ER diagram'
  }
];

const EDITABLE = ['Sequence', 'Entity Relationship', 'Class', 'State'];

/** Starting points for a new diagram; the first one is preselected. */
export const diagramTemplates = (): DiagramTemplate[] => {
  const samples = getSampleDiagrams();
  const names = [
    ...EDITABLE.filter((name) => samples[name]),
    ...Object.keys(samples).filter((name) => name !== 'Flowchart' && !EDITABLE.includes(name))
  ];
  return [
    {
      code: defaultState.code,
      config: defaultState.mermaid,
      editable: true,
      id: 'flowchart',
      name: 'Flowchart'
    },
    ...BLANK.map((blank) => ({ ...blank, config: defaultState.mermaid, editable: true })),
    ...names.map((name) => ({
      code: samples[name][0].code,
      config: defaultState.mermaid,
      editable: EDITABLE.includes(name),
      id: name.toLowerCase().replaceAll(/\s+/g, '-'),
      name
    }))
  ];
};
