/**
 * ⚠️ ILLUSTRATIVE DATA — NOT REAL RESEARCH.
 *
 * Every node and edge in this file is a placeholder used to design and test
 * the knowledge-graph rendering. None of it describes actual projects,
 * publications, results or affiliations of Joel Vázquez López.
 *
 * Projects, publications, repositories and directions are deliberately given
 * neutral placeholder names. Concepts and methods use generic field
 * vocabulary purely so the layout can be judged with realistic label lengths.
 *
 * Replace this file (or point src/data/graph/index.ts at a different dataset)
 * once real, explicitly approved public nodes exist.
 */
import type { GraphDataset, GraphEdge, GraphNode, NodeKind, RelationKind } from '../../lib/graph/types';

const n = (
  id: string,
  label: string,
  kind: NodeKind,
  extra: Partial<Omit<GraphNode, 'id' | 'label' | 'kind'>> = {},
): GraphNode => ({ id, label, kind, visibility: 'public', source: 'illustrative', ...extra });

const e = (source: string, target: string, relation: RelationKind, strength?: number): GraphEdge => ({
  source,
  target,
  relation,
  ...(strength === undefined ? {} : { strength }),
});

const nodes: GraphNode[] = [
  // Projects (placeholder)
  n('project-a', 'Project A', 'project', { weight: 5, status: 'active', summary: 'Placeholder research project.' }),
  n('project-b', 'Project B', 'project', { weight: 4, status: 'active', summary: 'Placeholder research project.' }),
  n('project-c', 'Project C', 'project', { weight: 4, status: 'exploratory', summary: 'Placeholder research project.' }),
  n('project-d', 'Project D', 'project', { weight: 3, status: 'complete', summary: 'Placeholder research project.' }),

  // Publications (placeholder)
  n('publication-1', 'Publication I', 'publication', { weight: 3, summary: 'Placeholder publication.' }),
  n('publication-2', 'Publication II', 'publication', { weight: 3, summary: 'Placeholder publication.' }),
  n('publication-3', 'Publication III', 'publication', { weight: 2, summary: 'Placeholder publication.' }),

  // Repositories (placeholder)
  n('repository-1', 'Repository α', 'repository', { weight: 2, summary: 'Placeholder code repository.' }),
  n('repository-2', 'Repository β', 'repository', { weight: 2, summary: 'Placeholder code repository.' }),

  // Future directions (placeholder)
  n('direction-1', 'Open question I', 'direction', { weight: 3, status: 'planned', summary: 'Placeholder future direction.' }),
  n('direction-2', 'Open question II', 'direction', { weight: 3, status: 'planned', summary: 'Placeholder future direction.' }),
  n('direction-3', 'Open question III', 'direction', { weight: 2, status: 'planned', summary: 'Placeholder future direction.' }),

  // Concepts (generic vocabulary, layout testing only)
  n('concept-representation', 'Representation', 'concept', { weight: 4 }),
  n('concept-structure', 'Structure', 'concept', { weight: 3 }),
  n('concept-uncertainty', 'Uncertainty', 'concept', { weight: 3 }),
  n('concept-generalisation', 'Generalisation', 'concept', { weight: 3 }),
  n('concept-interpretability', 'Interpretability', 'concept', { weight: 3 }),
  n('concept-memory', 'Memory', 'concept', { weight: 2 }),
  n('concept-abstraction', 'Abstraction', 'concept', { weight: 2 }),
  n('concept-causality', 'Causality', 'concept', { weight: 2 }),
  n('concept-emergence', 'Emergence', 'concept', { weight: 2 }),
  n('concept-alignment', 'Alignment', 'concept', { weight: 2 }),
  n('concept-compression', 'Compression', 'concept', { weight: 1 }),
  n('concept-dynamics', 'Dynamics', 'concept', { weight: 1 }),

  // Methods (generic vocabulary, layout testing only)
  n('method-probing', 'Probing', 'method', { weight: 2 }),
  n('method-simulation', 'Simulation', 'method', { weight: 2 }),
  n('method-ablation', 'Ablation', 'method', { weight: 2 }),
  n('method-bayesian', 'Bayesian inference', 'method', { weight: 2 }),
  n('method-graph-learning', 'Graph learning', 'method', { weight: 2 }),
  n('method-evaluation', 'Evaluation design', 'method', { weight: 2 }),
  n('method-optimisation', 'Optimisation', 'method', { weight: 1 }),
  n('method-visualisation', 'Visualisation', 'method', { weight: 1 }),

  // Notes (placeholder)
  n('note-1', 'Note', 'note', { weight: 1, summary: 'Placeholder public note.' }),
  n('note-2', 'Note', 'note', { weight: 1, summary: 'Placeholder public note.' }),
  n('note-3', 'Note', 'note', { weight: 1, summary: 'Placeholder public note.' }),
  n('note-4', 'Note', 'note', { weight: 1, summary: 'Placeholder public note.' }),
];

const edges: GraphEdge[] = [
  // Project A cluster
  e('project-a', 'concept-representation', 'explores', 0.9),
  e('project-a', 'concept-interpretability', 'explores', 0.8),
  e('project-a', 'method-probing', 'uses-method', 0.7),
  e('project-a', 'method-ablation', 'uses-method', 0.6),
  e('project-a', 'publication-1', 'published-as', 0.9),
  e('repository-1', 'project-a', 'implements', 0.7),
  e('project-a', 'direction-1', 'leads-to', 0.6),

  // Project B cluster
  e('project-b', 'concept-uncertainty', 'explores', 0.9),
  e('project-b', 'concept-generalisation', 'explores', 0.7),
  e('project-b', 'method-bayesian', 'uses-method', 0.8),
  e('project-b', 'method-evaluation', 'uses-method', 0.6),
  e('project-b', 'publication-2', 'published-as', 0.9),
  e('project-b', 'direction-2', 'leads-to', 0.6),
  e('project-b', 'project-a', 'builds-on', 0.5),

  // Project C cluster
  e('project-c', 'concept-structure', 'explores', 0.9),
  e('project-c', 'concept-abstraction', 'explores', 0.7),
  e('project-c', 'concept-emergence', 'explores', 0.6),
  e('project-c', 'method-graph-learning', 'uses-method', 0.8),
  e('project-c', 'method-simulation', 'uses-method', 0.7),
  e('repository-2', 'project-c', 'implements', 0.7),
  e('project-c', 'direction-3', 'leads-to', 0.6),
  e('project-c', 'direction-1', 'leads-to', 0.4),

  // Project D cluster
  e('project-d', 'concept-memory', 'explores', 0.8),
  e('project-d', 'concept-compression', 'explores', 0.6),
  e('project-d', 'method-optimisation', 'uses-method', 0.6),
  e('project-d', 'publication-3', 'published-as', 0.9),
  e('project-d', 'concept-representation', 'explores', 0.5),

  // Publication citations
  e('publication-2', 'publication-1', 'cites', 0.5),
  e('publication-3', 'publication-1', 'cites', 0.4),

  // Concept web
  e('concept-representation', 'concept-abstraction', 'related-to', 0.5),
  e('concept-representation', 'concept-compression', 'related-to', 0.4),
  e('concept-interpretability', 'concept-alignment', 'related-to', 0.5),
  e('concept-uncertainty', 'concept-causality', 'related-to', 0.4),
  e('concept-generalisation', 'concept-abstraction', 'related-to', 0.4),
  e('concept-structure', 'concept-causality', 'related-to', 0.4),
  e('concept-emergence', 'concept-dynamics', 'related-to', 0.5),
  e('concept-memory', 'concept-dynamics', 'related-to', 0.4),
  e('method-simulation', 'concept-dynamics', 'related-to', 0.4),
  e('method-visualisation', 'concept-interpretability', 'related-to', 0.4),
  e('method-visualisation', 'method-graph-learning', 'related-to', 0.3),

  // Directions
  e('direction-1', 'concept-alignment', 'explores', 0.4),
  e('direction-2', 'concept-causality', 'explores', 0.4),
  e('direction-3', 'concept-emergence', 'explores', 0.4),

  // Notes
  e('note-1', 'concept-representation', 'related-to', 0.3),
  e('note-2', 'method-bayesian', 'related-to', 0.3),
  e('note-3', 'concept-structure', 'related-to', 0.3),
  e('note-4', 'direction-2', 'related-to', 0.3),
];

export const illustrativeGraph: GraphDataset = {
  meta: {
    schema: 1,
    title: 'Illustrative knowledge graph',
    description: 'Placeholder nodes and edges used to design the graph. Not real research.',
    illustrative: true,
    updated: '2026-12-11',
  },
  nodes,
  edges,
};
