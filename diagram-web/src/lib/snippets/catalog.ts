/**
 * Pieces of Mermaid code offered for each diagram type.
 *
 * In `code`, a name such as `n$1` becomes a name the diagram does not use yet, `#1` the next
 * free number of an event model, and the text between « and » is what is selected once the
 * snippet is in place.
 */

export interface Snippet {
  /** `names`: what the diagram already contains, so a relation can start from it. */
  code: string | ((names: string[]) => string);
  icon: string;
  label: string;
  /** Written one level deeper than the first element, as a child of it. */
  level?: 1;
  /** Where it belongs when that is not after the line of the cursor. */
  place?: 'end' | 'start';
  /**
   * A diagram has this at most once. When it is already there, `edit` selects its value and
   * `replace` puts the snippet in its place.
   */
  once?: 'edit' | 'replace';
}

export interface SnippetGroup {
  items: Snippet[];
  title: string;
}

type Item = [label: string, icon: string, code: Snippet['code'], more?: Partial<Snippet>];
const group = (title: string, items: Item[]): SnippetGroup => ({
  items: items.map(([label, icon, code, more]) => ({ code, icon, label, ...more })),
  title
});
/** A line between two elements of the diagram, or between new ones when there are none. */
const between =
  (write: (from: string, to: string) => string, from: string, to: string): Snippet['code'] =>
  ([first = from, second = first === to ? from : to]) =>
    write(first, second);
const TOP = { place: 'start' } as const;
const SETTING = { once: 'edit', place: 'start' } as const;
const CHOICE = { once: 'replace', place: 'start' } as const;
const END = { place: 'end' } as const;
const CHILD = { level: 1 } as const;

const shape = (label: string, icon: string, open: string, close: string): Item => [
  label,
  icon,
  `n$1${open}"«${label}»"${close}`
];
const named = (label: string, icon: string, name: string): Item => [
  label,
  icon,
  `n$1@{ shape: ${name}, label: "«${label}»" }`
];
const link = (label: string, icon: string, arrow: string): Item => [
  label,
  icon,
  `n$1["«Start»"] ${arrow} n$2["End"]`
];

const flowchart: SnippetGroup[] = [
  group('Flowchart shapes', [
    shape('Rectangle', 'rect', '[', ']'),
    shape('Rounded', 'rounded', '(', ')'),
    shape('Stadium', 'stadium', '([', '])'),
    shape('Subroutine', 'subroutine', '[[', ']]'),
    shape('Database', 'cylinder', '[(', ')]'),
    shape('Decision', 'diamond', '{', '}'),
    shape('Circle', 'circle', '((', '))'),
    shape('Asymmetric', 'flag', '>', ']'),
    shape('Hexagon', 'hexagon', '{{', '}}'),
    shape('Parallelogram', 'parallelogram', '[/', '/]'),
    shape('Parallelogram, alt', 'parallelogram-alt', '[\\', '\\]'),
    shape('Trapezoid', 'trapezoid', '[/', '\\]'),
    shape('Trapezoid, alt', 'trapezoid-alt', '[\\', '/]'),
    shape('Double circle', 'double-circle', '(((', ')))')
  ]),
  group('Flowchart links', [
    link('Arrow', 'line-solid', '-->'),
    link('Arrow with text', 'line-label', '-->|"Text"|'),
    link('Open link', 'line-open', '---'),
    link('Dotted', 'line-dotted', '-.->'),
    link('Thick', 'line-thick', '==>'),
    link('Circle end', 'line-circle', '--o'),
    link('Cross end', 'line-cross', '--x'),
    link('Both ways', 'line-both', '<-->'),
    link('Longer link', 'line-long', '---->')
  ]),
  group('More shapes', [
    named('Document', 'doc', 'doc'),
    named('Documents', 'docs', 'docs'),
    named('Processes', 'st-rect', 'processes'),
    named('Lined process', 'lin-rect', 'lin-rect'),
    named('Manual input', 'sl-rect', 'manual-input'),
    named('Delay', 'delay', 'delay'),
    named('Display', 'curv-trap', 'display'),
    named('Disk storage', 'lin-cyl', 'disk'),
    named('Internal storage', 'win-pane', 'internal-storage'),
    named('Card', 'notch-rect', 'card'),
    named('Cloud', 'cloud', 'cloud'),
    named('Comment', 'brace', 'comment'),
    ['Start point', 'sm-circ', 'n$1@{ shape: start }'],
    ['Stop point', 'fr-circ', 'n$1@{ shape: stop }']
  ]),
  group('Groups and styles', [
    ['Subgraph', 'group', 'subgraph s$1["«Group»"]\n    n$1["First"] --> n$2["Second"]\nend'],
    [
      'Subgraph direction',
      'direction',
      'subgraph s$1["«Group»"]\n    direction LR\n    n$1["First"] --> n$2["Second"]\nend'
    ],
    ['Icon', 'icon', 'n$1("fa:fa-user «User»")'],
    ['Styled node', 'style', 'n$1["«Styled»"]\nstyle n$1 fill:#dbeafe,stroke:#1d4ed8'],
    [
      'Class of nodes',
      'tag',
      'classDef highlight fill:#fef3c7,stroke:#b45309\nn$1["«Highlighted»"]:::highlight'
    ],
    ['Link to a page', 'line-label', 'n$1["«Docs»"]\nclick n$1 "https://mermaid.js.org" _blank']
  ])
];

const message = (label: string, icon: string, arrow: string): Item => [
  label,
  icon,
  between((from, to) => `${from}${arrow}${to}: «Message»`, 'Alice', 'Bob')
];
const sequence: SnippetGroup[] = [
  group('Participants', [
    ['Participant', 'rect', 'participant P$1 as «Participant»'],
    ['Actor', 'actor', 'actor A$1 as «Actor»'],
    ['Box', 'box', 'box «Group»\n    participant P$1\n    participant P$2\nend', TOP],
    [
      'Create and destroy',
      'activation',
      ([from = 'Alice']) =>
        `create participant P$1\n${from}->>P$1: «Create»\ndestroy P$1\nP$1-->>${from}: Done`
    ]
  ]),
  group('Messages', [
    message('Request', 'line-solid', '->>'),
    message('Reply', 'message-reply', '-->>'),
    message('Line', 'line-open', '->'),
    message('Dotted line', 'line-dotted', '-->'),
    message('Async', 'message-async', '-)'),
    message('Lost', 'message-lost', '-x'),
    message('Both ways', 'line-both', '<<->>'),
    ['To itself', 'message-self', ([from = 'Alice']) => `${from}->>${from}: «Think»`],
    [
      'Activation',
      'activation',
      between((a, b) => `${a}->>+${b}: «Request»\n${b}-->>-${a}: Reply`, 'Alice', 'Bob')
    ]
  ]),
  group('Notes and blocks', [
    ['Note', 'note', ([from = 'Alice']) => `Note right of ${from}: «Note»`],
    ['Note over two', 'note', between((a, b) => `Note over ${a},${b}: «Note»`, 'Alice', 'Bob')],
    [
      'Loop',
      'loop',
      between((a, b) => `loop «Every minute»\n    ${a}->>${b}: Ping\nend`, 'Alice', 'Bob')
    ],
    [
      'Alternatives',
      'loop',
      between(
        (a, b) => `alt «Success»\n    ${b}->>${a}: OK\nelse Failure\n    ${b}->>${a}: Error\nend`,
        'Alice',
        'Bob'
      )
    ],
    [
      'Optional',
      'loop',
      between((a, b) => `opt «Extra step»\n    ${a}->>${b}: Message\nend`, 'Alice', 'Bob')
    ],
    [
      'Parallel',
      'concurrency',
      between(
        (a, b) => `par «First»\n    ${a}->>${b}: One\nand Second\n    ${a}->>${b}: Two\nend`,
        'Alice',
        'Bob'
      )
    ],
    [
      'Critical',
      'loop',
      between(
        (a, b) =>
          `critical «Connect»\n    ${a}->>${b}: Try\noption Timeout\n    ${a}->>${a}: Log\nend`,
        'Alice',
        'Bob'
      )
    ],
    [
      'Break',
      'loop',
      between((a, b) => `break «On failure»\n    ${b}->>${a}: Error\nend`, 'Alice', 'Bob')
    ],
    [
      'Highlight',
      'style',
      between((a, b) => `rect rgb(219, 234, 254)\n    ${a}->>${b}: «Message»\nend`, 'Alice', 'Bob')
    ],
    ['Numbering', 'number', 'autonumber', SETTING]
  ])
];

const relation = (label: string, icon: string, arrow: string): Item => [
  label,
  icon,
  between((from, to) => `${from} ${arrow} ${to} : «relates to»`, 'Animal', 'Dog')
];
const classDiagram: SnippetGroup[] = [
  group('Classes', [
    ['Class', 'class', 'class Class$1 {\n    +String «name»\n    +save() void\n}'],
    ['Empty class', 'rect', 'class «Class$1»'],
    ['Interface', 'class', 'class Interface$1 {\n    <<interface>>\n    +«run()» void\n}'],
    ['Abstract class', 'class', 'class Base$1 {\n    <<abstract>>\n    +«run()»* void\n}'],
    [
      'Enumeration',
      'enumeration',
      'class Status$1 {\n    <<enumeration>>\n    «OPEN»\n    CLOSED\n}'
    ],
    [
      'Namespace',
      'group',
      'namespace Space$1 {\n    class Class$1 {\n        +String «name»\n    }\n}'
    ]
  ]),
  group('Class relationships', [
    relation('Inheritance', 'rel-inheritance', '<|--'),
    relation('Composition', 'rel-composition', '*--'),
    relation('Aggregation', 'rel-aggregation', 'o--'),
    relation('Association', 'rel-association', '-->'),
    relation('Dependency', 'rel-dependency', '..>'),
    relation('Realization', 'rel-realization', '..|>'),
    relation('Link', 'line-open', '--'),
    [
      'With numbers',
      'rel-one-many',
      between((from, to) => `${from} "1" --> "*" ${to} : «has»`, 'Customer', 'Order')
    ]
  ]),
  group('Notes and direction', [
    ['Note', 'note', 'note "«Note»"'],
    ['Note for a class', 'note', ([name = 'Animal']) => `note for ${name} "«Note»"`],
    ['Left to right', 'direction', 'direction LR', CHOICE]
  ])
];

const state: SnippetGroup[] = [
  group('States', [
    ['State', 'state', 's$1 : «New state»'],
    ['Start', 'start', ([name = 'Idle']) => `[*] --> «${name}»`],
    ['End', 'stop', ([name = 'Idle']) => `«${name}» --> [*]`],
    ['Transition', 'line-solid', between((a, b) => `${a} --> ${b} : «event»`, 'Idle', 'Active')]
  ]),
  group('State blocks', [
    [
      'Composite state',
      'composite',
      'state "«Working»" as s$1 {\n    [*] --> s$2\n    s$2 --> [*]\n}'
    ],
    [
      'Choice',
      'choice',
      'state c$1 <<choice>>\ns$1 --> c$1\nc$1 --> s$2 : «yes»\nc$1 --> s$3 : no'
    ],
    [
      'Fork and join',
      'fork',
      'state fork$1 <<fork>>\nstate join$1 <<join>>\nfork$1 --> s$1\nfork$1 --> s$2\ns$1 --> join$1\ns$2 --> join$1'
    ],
    [
      'Side by side',
      'concurrency',
      'state "«Parallel»" as s$1 {\n    [*] --> s$2\n    --\n    [*] --> s$3\n}'
    ],
    ['Note', 'note', ([name = 'Idle']) => `note right of ${name}\n    «Note»\nend note`],
    ['Left to right', 'direction', 'direction LR', CHOICE]
  ])
];

const cardinality = (label: string, icon: string, mark: string): Item => [
  label,
  icon,
  between((from, to) => `${from} ${mark} ${to} : «has»`, 'CUSTOMER', 'ORDER')
];
const er: SnippetGroup[] = [
  group('Entities', [
    ['Entity', 'entity', 'TABLE$1 {\n    int id PK\n    string «name»\n}'],
    [
      'With a foreign key',
      'entity',
      ([other = 'CUSTOMER']) =>
        `TABLE$1 {\n    int id PK\n    int «parent_id» FK\n}\n${other} ||--o{ TABLE$1 : has`
    ],
    ['With a schema', 'database', '"sales.TABLE$1" {\n    int id PK\n    string «name»\n}'],
    ['With a title', 'entity', 'TABLE$1["«Order line»"] {\n    int id PK\n}']
  ]),
  group('Entity relationships', [
    cardinality('One to one', 'rel-one-one', '||--||'),
    cardinality('One to many', 'rel-one-many', '||--|{'),
    cardinality('One to zero or many', 'rel-zero-many', '||--o{'),
    cardinality('Zero or one to many', 'rel-zero-many', '|o--o{'),
    cardinality('Many to many', 'rel-many-many', '}|--|{'),
    cardinality('Not identifying', 'line-dotted', '||..o{')
  ]),
  group('Direction', [['Left to right', 'direction', 'direction LR', CHOICE]])
];

const gantt: SnippetGroup[] = [
  group('Tasks', [
    ['Section', 'section', 'section «New section»\n    First task : 2024-01-01, 7d', END],
    ['Task with a date', 'task', '«New task» : task$1, 2024-01-01, 7d'],
    ['After a task', 'task', '«First» : task$1, 2024-01-01, 5d\nNext : after task$1, 3d'],
    ['Done', 'task-done', '«Done task» : done, task$1, 2024-01-01, 3d'],
    ['Active', 'task-active', '«Current task» : active, task$1, 2024-01-04, 5d'],
    ['Critical', 'task-critical', '«Critical task» : crit, task$1, 2024-01-09, 2d'],
    ['Milestone', 'milestone', '«Release» : milestone, task$1, 2024-01-15, 0d'],
    ['Vertical marker', 'axis', '«Deadline» : vert, task$1, 2024-01-12, 0d']
  ]),
  group('Gantt settings', [
    ['Title', 'title', 'title «Project plan»', SETTING],
    ['Date format', 'number', 'dateFormat «YYYY-MM-DD»', SETTING],
    ['Axis format', 'axis', 'axisFormat «%d/%m»', SETTING],
    ['Skip weekends', 'task-critical', 'excludes weekends', TOP]
  ])
];

const pie: SnippetGroup[] = [
  group('Pie chart', [
    ['Slice', 'pie', '"«New slice»" : 10'],
    ['Three slices', 'pie', '"«First»" : 50\n"Second" : 30\n"Third" : 20']
  ])
];

const gitGraph: SnippetGroup[] = [
  group('Commits', [
    ['Commit', 'commit', 'commit id: "«change-$1»"'],
    ['With a tag', 'tag', 'commit id: "change-$1" tag: "«v1.0.0»"'],
    ['Highlighted', 'commit', 'commit id: "«change-$1»" type: HIGHLIGHT'],
    ['Reverted', 'line-cross', 'commit id: "«change-$1»" type: REVERSE']
  ]),
  group('Branches', [
    ['Branch', 'branch', 'branch branch$1\ncommit id: "«change-$1»"'],
    ['Go to a branch', 'line-solid', 'checkout main'],
    [
      'Branch and merge',
      'merge',
      'branch branch$1\ncommit id: "«change-$1»"\ncheckout main\nmerge branch$1'
    ]
  ])
];

const journey: SnippetGroup[] = [
  group('User journey', [
    ['Section', 'section', 'section «New section»\n  First step: 3: Me', END],
    ['Happy step', 'smile', '«New step»: 5: Me', CHILD],
    ['Neutral step', 'task', '«New step»: 3: Me', CHILD],
    ['Hard step', 'task-critical', '«New step»: 1: Me', CHILD],
    ['Two people', 'actor', '«New step»: 4: Me, Team', CHILD],
    ['Title', 'title', 'title «My journey»', SETTING]
  ])
];

const topic = (label: string, icon: string, open: string, close: string): Item => [
  label,
  icon,
  `idea$1${open}«${label}»${close}`,
  CHILD
];
const mindmap: SnippetGroup[] = [
  group('Topics', [
    ['Topic', 'leaf', '«New topic»', CHILD],
    ['Topic with children', 'mindmap', '«New topic»\n  First\n  Second', CHILD],
    topic('Square', 'rect', '[', ']'),
    topic('Rounded', 'rounded', '(', ')'),
    topic('Circle', 'circle', '((', '))'),
    topic('Cloud', 'cloud', ')', '('),
    topic('Burst', 'bang', '))', '(('),
    topic('Hexagon', 'hexagon', '{{', '}}'),
    ['With an icon', 'icon', '«New topic»\n::icon(fa fa-star)', CHILD]
  ])
];

const timeline: SnippetGroup[] = [
  group('Timeline', [
    ['Period', 'milestone', '«2024» : Event'],
    ['Several events', 'milestone', '«2024» : First event\n     : Second event'],
    ['Section', 'section', 'section «New section»\n    2025 : Event', END],
    ['Title', 'title', 'title «My timeline»', SETTING]
  ])
];

const quadrantChart: SnippetGroup[] = [
  group('Quadrant chart', [
    ['Point', 'point', '«New point»: [0.5, 0.5]'],
    ['Styled point', 'point', '«New point»: [0.7, 0.4] radius: 12, color: #1d4ed8'],
    [
      'Axes',
      'axis',
      'x-axis «Low effort» --> High effort\ny-axis Low value --> High value',
      SETTING
    ],
    [
      'Quadrant names',
      'quadrant',
      'quadrant-1 «Do first»\nquadrant-2 Plan\nquadrant-3 Drop\nquadrant-4 Delegate',
      SETTING
    ],
    ['Title', 'title', 'title «My chart»', SETTING]
  ])
];

const requires = (label: string, kind: string): Item => [
  label,
  'requirement',
  `${kind} req$1 {\n    id: «1»\n    text: Describe it here\n    risk: medium\n    verifymethod: test\n}`
];
const satisfies = (label: string, kind: string): Item => [
  label,
  'rel-association',
  between((from, to) => `${from} - ${kind} -> ${to}`, 'part', 'need')
];
const requirement: SnippetGroup[] = [
  group('Requirements', [
    requires('Requirement', 'requirement'),
    requires('Functional', 'functionalRequirement'),
    requires('Interface', 'interfaceRequirement'),
    requires('Performance', 'performanceRequirement'),
    requires('Physical', 'physicalRequirement'),
    requires('Design constraint', 'designConstraint'),
    ['Element', 'entity', 'element part$1 {\n    type: «system»\n    docRef: "docs/part"\n}']
  ]),
  group('Requirement links', [
    satisfies('Satisfies', 'satisfies'),
    satisfies('Verifies', 'verifies'),
    satisfies('Contains', 'contains'),
    satisfies('Refines', 'refines'),
    satisfies('Traces', 'traces')
  ])
];

const c4Relation = (label: string, icon: string, kind: string): Item => [
  label,
  icon,
  between((from, to) => `${kind}(${from}, ${to}, "«Uses»", "HTTPS")`, 'user', 'system'),
  END
];
const c4: SnippetGroup[] = [
  group('People and systems', [
    ['Person', 'actor', 'Person(person$1, "«User»", "What they do")'],
    ['External person', 'actor', 'Person_Ext(person$1, "«Partner»", "What they do")'],
    ['System', 'rect', 'System(system$1, "«System»", "What it does")'],
    ['External system', 'cloud', 'System_Ext(system$1, "«Other system»", "What it does")'],
    ['Database', 'cylinder', 'SystemDb(db$1, "«Database»", "What it stores")'],
    ['Queue', 'h-cyl', 'SystemQueue(queue$1, "«Queue»", "What it carries")'],
    [
      'Boundary',
      'boundary',
      'Enterprise_Boundary(boundary$1, "«Company»") {\n    System(system$1, "System")\n}'
    ]
  ]),
  group('C4 relationships', [
    c4Relation('Relationship', 'rel-association', 'Rel'),
    c4Relation('Both ways', 'line-both', 'BiRel')
  ])
];
const c4Container: SnippetGroup[] = [
  group('Containers', [
    ['Container', 'rect', 'Container(app$1, "«Application»", "Technology", "What it does")'],
    ['Container database', 'cylinder', 'ContainerDb(db$1, "«Database»", "SQL", "What it stores")'],
    ['Container queue', 'h-cyl', 'ContainerQueue(queue$1, "«Queue»", "Kafka", "What it carries")'],
    [
      'Container boundary',
      'boundary',
      'Container_Boundary(boundary$1, "«System»") {\n    Container(app$1, "Application", "Technology")\n}'
    ]
  ])
];

const sankey: SnippetGroup[] = [
  group('Sankey', [
    ['Flow', 'flow', '«Source»,Target,10', END],
    ['Split', 'flow', '«Source»,First,6\nSource,Second,4', END],
    ['Two steps', 'flow', '«Source»,Step,10\nStep,Result,10', END]
  ])
];

const xychart: SnippetGroup[] = [
  group('XY chart', [
    ['Bars', 'bar', (values) => `bar [«${values.join(', ') || '20, 35, 50'}»]`, END],
    ['Line', 'curve', (values) => `line [«${values.join(', ') || '20, 35, 50'}»]`, END],
    ['Named x-axis', 'axis', 'x-axis [«Jan, Feb, Mar»]', SETTING],
    ['Y-axis', 'axis', 'y-axis "«Amount»" 0 --> 100', SETTING],
    ['Title', 'title', 'title "«My chart»"', SETTING]
  ])
];

const block: SnippetGroup[] = [
  group('Blocks', [
    ['Block', 'rect', 'b$1["«Block»"]'],
    ['Wide block', 'rect', 'b$1["«Wide block»"]:2'],
    ['Rounded', 'rounded', 'b$1("«Rounded»")'],
    ['Database', 'cylinder', 'b$1[("«Database»")]'],
    ['Circle', 'circle', 'b$1(("«Circle»"))'],
    ['Decision', 'diamond', 'b$1{"«Decision»"}'],
    ['Empty space', 'boundary', 'space'],
    ['Block arrow', 'line-thick', 'b$1<["«Next»"]>(right)'],
    ['Nested blocks', 'group', 'block:group$1\n  columns 2\n  b$1["«First»"]\n  b$2["Second"]\nend']
  ]),
  group('Block links', [
    ['Arrow', 'line-solid', 'b$1["«First»"]\nb$2["Second"]\nb$1 --> b$2'],
    ['Arrow with text', 'line-label', 'b$1["«First»"]\nb$2["Second"]\nb$1 -- "text" --> b$2'],
    ['Style', 'style', 'b$1["«Styled»"]\nstyle b$1 fill:#dbeafe,stroke:#1d4ed8'],
    ['Columns', 'slot', 'columns «3»', SETTING]
  ])
];

const packet: SnippetGroup[] = [
  group('Packet', [
    ['Next 8 bits', 'slot', '+8: "«Field»"', END],
    ['Next 16 bits', 'slot', '+16: "«Field»"', END],
    ['Next 32 bits', 'slot', '+32: "«Field»"', END],
    ['Flag', 'tag', '+1: "«Flag»"', END]
  ])
];

const kanbanCard = (label: string, icon: string, text: string, metadata: string): Item => [
  label,
  icon,
  `card$1[«${text}»]${metadata}`,
  CHILD
];
const kanban: SnippetGroup[] = [
  group('Kanban', [
    ['Column', 'section', 'column$1[«New column»]\n  card$1[First card]', END],
    kanbanCard('Card', 'task', 'New card', ''),
    kanbanCard('High priority', 'priority', 'Urgent card', "@{ priority: 'High' }"),
    kanbanCard('Low priority', 'priority', 'Later card', "@{ priority: 'Low' }"),
    kanbanCard('Assigned', 'actor', 'New card', "@{ assigned: 'Alex' }"),
    kanbanCard('With a ticket', 'tag', 'New card', "@{ ticket: 'ABC-1' }")
  ])
];

const service = (label: string, icon: string, name: string): Item => [
  label,
  icon,
  `service ${name}$1(${name})[«${label}»]`
];
const architecture: SnippetGroup[] = [
  group('Services', [
    service('Server', 'win-pane', 'server'),
    service('Database', 'cylinder', 'database'),
    service('Disk', 'lin-cyl', 'disk'),
    service('Cloud', 'cloud', 'cloud'),
    service('Internet', 'cloud', 'internet'),
    [
      'Group',
      'group',
      'group group$1(cloud)[«Group»]\nservice server$1(server)[Server] in group$1'
    ],
    ['Junction', 'cross-circ', 'junction junction$1']
  ]),
  group('Architecture links', [
    [
      'Line',
      'line-open',
      'service server$1(server)[«First»]\nservice server$2(server)[Second]\nserver$1:R -- L:server$2'
    ],
    [
      'Arrow',
      'line-solid',
      'service server$1(server)[«First»]\nservice server$2(server)[Second]\nserver$1:R --> L:server$2'
    ],
    [
      'Vertical arrow',
      'direction',
      'service server$1(server)[«Top»]\nservice server$2(server)[Bottom]\nserver$1:B --> T:server$2'
    ]
  ])
];

const radar: SnippetGroup[] = [
  group('Radar', [
    ['Axes', 'axis', 'axis axis$1["«First»"], axis$2["Second"], axis$3["Third"]', TOP],
    ['Curve', 'curve', 'curve curve$1["«New curve»"]{3}', END],
    ['Polygon grid', 'hexagon', 'graticule polygon', { once: 'replace', place: 'end' }],
    ['Highest value', 'number', 'max «100»', { once: 'edit', place: 'end' }],
    ['Title', 'title', 'title «My radar»', SETTING]
  ])
];

const treemap: SnippetGroup[] = [
  group('Treemap', [
    ['Section', 'section', '"«New section»"\n    "First": 10\n    "Second": 20', END],
    ['Value', 'leaf', '"«New value»": 10', CHILD],
    ['Colored section', 'style', '"«Highlight»":::accent\n    "First": 10', END],
    ['Color', 'style', 'classDef accent fill:#dbeafe,stroke:#1d4ed8;', END]
  ])
];

const treeView: SnippetGroup[] = [
  group('Tree', [
    ['File', 'doc', '«file.txt»', CHILD],
    ['Folder', 'folder', '«folder»/\n    file.txt', CHILD],
    ['With a comment', 'note', '«file.txt» ## what it is for', CHILD]
  ])
];

const venn: SnippetGroup[] = [
  group('Venn diagram', [
    ['Set', 'set', 'set Set$1["«New set»"]'],
    ['Two sets', 'union', 'set Set$1["«First»"]\nset Set$2["Second"]\nunion Set$1,Set$2["Both"]'],
    ['Overlap', 'union', between((a, b) => `union ${a},${b}["«Both»"]`, 'First', 'Second'), END],
    ['Title', 'title', 'title "«My sets»"', SETTING]
  ])
];

const wardley: SnippetGroup[] = [
  group('Wardley map', [
    ['Component', 'point', 'component «Component$1» [0.5, 0.5]'],
    ['Anchor', 'actor', 'anchor «User$1» [0.95, 0.6]'],
    [
      'Link',
      'line-solid',
      'component «Need$1» [0.7, 0.5]\ncomponent Part$1 [0.4, 0.6]\nNeed$1 -> Part$1'
    ],
    ['Evolution', 'evolve', 'component «Moving$1» [0.5, 0.3]\nevolve Moving$1 0.7'],
    ['Note', 'note', 'note "«Note»" [0.2, 0.2]'],
    ['Title', 'title', 'title «My map»', SETTING]
  ])
];

const ishikawa: SnippetGroup[] = [
  group('Causes', [
    ['Category', 'mindmap', '«New category»\n    First cause\n    Second cause', CHILD],
    ['Cause', 'leaf', '«New cause»', CHILD]
  ])
];

const domain = (label: string, icon: string, name: string): Item => [
  label,
  icon,
  `${name}\n  "«New item»"`,
  END
];
const cynefin: SnippetGroup[] = [
  group('Domains', [
    domain('Complex', 'curve', 'complex'),
    domain('Complicated', 'hexagon', 'complicated'),
    domain('Clear', 'circle', 'clear'),
    domain('Chaotic', 'bang', 'chaotic'),
    domain('Confusion', 'cross-circ', 'confusion'),
    ['Movement', 'line-solid', 'complex --> complicated : "«Pattern found»"', END],
    ['Title', 'title', 'title «My situation»', SETTING]
  ])
];

const frame = (label: string, icon: string, kind: string, name: string): Item => [
  label,
  icon,
  `tf #1 ${kind} «${name}»`,
  END
];
const eventmodeling: SnippetGroup[] = [
  group('Event model', [
    frame('Screen', 'entity', 'ui', 'NewScreen'),
    frame('Command', 'line-solid', 'cmd', 'DoSomething'),
    frame('Event', 'milestone', 'evt', 'SomethingDone'),
    frame('View', 'class', 'rmo', 'SomethingView'),
    frame('Processor', 'loop', 'pcr', 'SomethingProcessor'),
    [
      'Whole step',
      'composite',
      'tf #1 ui «NewScreen»\ntf #2 cmd DoSomething\ntf #3 evt SomethingDone\ntf #4 rmo SomethingView ->> #3',
      END
    ]
  ])
];

const railroad: SnippetGroup[] = [
  group('Rules', [
    ['Text', 'rule', 'rule$1 = terminal("«text»") ;', END],
    ['Sequence', 'rule', 'rule$1 = sequence(terminal("«a»"), terminal("b")) ;', END],
    ['Choice', 'choice', 'rule$1 = choice(terminal("«a»"), terminal("b")) ;', END],
    ['Optional', 'rule', 'rule$1 = optional(terminal("«a»")) ;', END],
    ['One or more', 'loop', 'rule$1 = oneOrMore(terminal("«a»")) ;', END],
    ['Zero or more', 'loop', 'rule$1 = zeroOrMore(terminal("«a»")) ;', END]
  ])
];
const railroadEbnf: SnippetGroup[] = [
  group('Rules', [
    ['Text', 'rule', 'rule$1 = "«text»" ;', END],
    ['Choice', 'choice', 'rule$1 = "«a»" | "b" ;', END],
    ['Optional', 'rule', 'rule$1 = "«a»"? ;', END],
    ['One or more', 'loop', 'rule$1 = "«a»"+ ;', END],
    ['Zero or more', 'loop', 'rule$1 = "«a»"* ;', END]
  ])
];
const railroadAbnf: SnippetGroup[] = [
  group('Rules', [
    ['Text', 'rule', 'rule$1 = "«text»" ;', END],
    ['Choice', 'choice', 'rule$1 = "«a»" / "b" ;', END],
    ['Optional', 'rule', 'rule$1 = [ "«a»" ] ;', END],
    ['One or more', 'loop', 'rule$1 = 1*"«a»" ;', END]
  ])
];
const railroadPeg: SnippetGroup[] = [
  group('Rules', [
    ['Text', 'rule', 'Rule$1 <- "«text»" ;', END],
    ['Choice', 'choice', 'Rule$1 <- "«a»" / "b" ;', END],
    ['Optional', 'rule', 'Rule$1 <- "«a»"? ;', END],
    ['One or more', 'loop', 'Rule$1 <- "«a»"+ ;', END],
    ['Not', 'line-cross', 'Rule$1 <- !"«a»" "b" ;', END]
  ])
];

const zenuml: SnippetGroup[] = [
  group('ZenUML', [
    ['Participant', 'rect', '@Actor «User$1»', TOP],
    ['Message', 'message-async', 'Alice->Bob: «Message»', END],
    ['Call', 'line-solid', 'Service.«run»()', END],
    ['Call with a result', 'activation', 'result = Service.«run»()', END],
    ['If and else', 'loop', 'if («ready») {\n  Service.run()\n} else {\n  Service.wait()\n}', END],
    ['Loop', 'loop', 'while («more») {\n  Service.next()\n}', END],
    ['Parallel', 'concurrency', 'par {\n  First.«run»()\n  Second.run()\n}', END]
  ])
];

/** Shown while there is no diagram yet. */
const templates: SnippetGroup[] = [
  group('Start a diagram', [
    [
      'Flowchart',
      'diamond',
      'flowchart TB\n    n1["«Start»"] --> n2{"Ready?"}\n    n2 -->|Yes| n3["Go"]'
    ],
    ['Sequence', 'message-self', 'sequenceDiagram\n    Alice->>Bob: «Hello»\n    Bob-->>Alice: Hi'],
    ['Class', 'class', 'classDiagram\n    class «Animal» {\n        +String name\n    }'],
    ['State', 'state', 'stateDiagram-v2\n    [*] --> «Idle»\n    Idle --> [*]'],
    ['Entity relationship', 'entity', 'erDiagram\n    CUSTOMER ||--o{ ORDER : «places»'],
    [
      'Gantt',
      'task',
      'gantt\n    dateFormat YYYY-MM-DD\n    section «Plan»\n    First task : task1, 2024-01-01, 7d\n    Next task : after task1, 5d'
    ],
    ['Mindmap', 'mindmap', 'mindmap\n  root((«Idea»))\n    First\n    Second'],
    ['Pie', 'pie', 'pie\n    "«First»" : 60\n    "Second" : 40'],
    ['Timeline', 'milestone', 'timeline\n    title «My timeline»\n    2024 : Event'],
    ['Git', 'branch', 'gitGraph\n    commit id: "«first»"\n    branch develop\n    commit'],
    ['Kanban', 'section', 'kanban\n  todo[«To do»]\n    card1[First card]'],
    [
      'User journey',
      'smile',
      'journey\n    title «My day»\n    section Morning\n      Coffee: 5: Me'
    ]
  ])
];

/** By the first word of a diagram in lower case, without `-beta` or a version. */
const CATALOG: Record<string, SnippetGroup[]> = {
  architecture,
  block,
  c4component: [...c4, ...c4Container],
  c4container: [...c4, ...c4Container],
  c4context: c4,
  c4deployment: [...c4, ...c4Container],
  c4dynamic: [...c4, ...c4Container],
  classdiagram: classDiagram,
  cynefin,
  erdiagram: er,
  eventmodeling,
  flowchart,
  gantt,
  gitgraph: gitGraph,
  graph: flowchart,
  ishikawa,
  journey,
  kanban,
  mindmap,
  packet,
  pie,
  quadrantchart: quadrantChart,
  radar,
  railroad,
  'railroad-abnf': railroadAbnf,
  'railroad-ebnf': railroadEbnf,
  'railroad-peg': railroadPeg,
  requirement,
  requirementdiagram: requirement,
  sankey,
  sequencediagram: sequence,
  statediagram: state,
  timeline,
  treemap,
  treeview: treeView,
  venn,
  wardley,
  xychart,
  zenuml
};

/** The word a diagram starts with (`flowchart TD` → `flowchart`), or nothing when it is empty. */
export const snippetType = (header: string): string =>
  (/^[\w-]+/.exec(header)?.[0] ?? '').toLowerCase().replace(/-(beta|elk|v2)$/, '');

export const snippetGroups = (type: string): SnippetGroup[] =>
  type ? (CATALOG[type] ?? []) : templates;

export const SNIPPET_TYPES = Object.keys(CATALOG);
