export type AlgorithmId =
  | 'sliding-window'
  | 'two-pointers'
  | 'fast-slow-pointers'
  | 'merge-intervals'
  | 'cyclic-sort'
  | 'linked-list-reversal'
  | 'tree-bfs'
  | 'tree-dfs'
  | 'two-heaps'
  | 'subsets'
  | 'modified-binary-search'
  | 'bitwise-xor'
  | 'top-k-elements'
  | 'k-way-merge'
  | 'zero-one-knapsack'
  | 'unbounded-knapsack'
  | 'fibonacci-numbers'
  | 'palindromic-subsequence'
  | 'longest-common-substring'
  | 'topological-sort'
  | 'trie-traversal'
  | 'number-of-islands'
  | 'trial-and-error'
  | 'union-find'
  | 'unique-paths';

export type Difficulty = 'beginner' | 'intermediate' | 'advanced';

export type AlgorithmPattern = {
  id: AlgorithmId;
  label: string;
  family: string;
  canonicalConcept: string;
};

export const difficultyOptions: { value: Difficulty; label: string }[] = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];

export const algorithmPatterns: AlgorithmPattern[] = [
  {
    id: 'sliding-window',
    label: 'Sliding Window',
    family: 'arrays and strings',
    canonicalConcept:
      'Compare rolling aggregates over fixed-length contiguous ranges, or find the longest range that satisfies a monotone bound. Update the aggregate as values enter and leave the range.',
  },
  {
    id: 'two-pointers',
    label: 'Two Pointers',
    family: 'arrays and strings',
    canonicalConcept:
      'Use two indices in one sequence. Find a pair in sorted data, compare opposite ends, or compact the sequence with read and write indices. Each comparison decides which index moves.',
  },
  {
    id: 'fast-slow-pointers',
    label: 'Fast & Slow Pointers',
    family: 'linked lists and cycles',
    canonicalConcept:
      'Advance pointers at different speeds to detect cycles or middles.',
  },
  {
    id: 'merge-intervals',
    label: 'Merge Intervals',
    family: 'intervals',
    canonicalConcept: 'Sort ranges, then combine overlaps as you scan.',
  },
  {
    id: 'cyclic-sort',
    label: 'Cyclic Sort',
    family: 'arrays',
    canonicalConcept: 'Place each value at the index where it belongs.',
  },
  {
    id: 'linked-list-reversal',
    label: 'In-place Reversal of a Linked List',
    family: 'linked lists',
    canonicalConcept:
      'Reverse the next pointer of each linked-list node in one pass. Represent node links with indices in JSON so pointer updates are part of the task.',
  },
  {
    id: 'tree-bfs',
    label: 'Tree Breadth-First Search',
    family: 'trees',
    canonicalConcept:
      'Use a queue to visit a tree level by level and process each node before visiting its children.',
  },
  {
    id: 'tree-dfs',
    label: 'Tree Depth First Search',
    family: 'trees',
    canonicalConcept:
      'Use recursion or a stack to follow paths before siblings.',
  },
  {
    id: 'two-heaps',
    label: 'Two Heaps',
    family: 'priority queues',
    canonicalConcept:
      'Maintain a max heap and a min heap for the lower and upper halves of a data stream. Rebalance after each insertion to answer median queries.',
  },
  {
    id: 'subsets',
    label: 'Subsets',
    family: 'backtracking',
    canonicalConcept:
      'Build combinations by choosing to include or skip each item.',
  },
  {
    id: 'modified-binary-search',
    label: 'Modified Binary Search',
    family: 'search',
    canonicalConcept:
      'Adapt binary search to rotated, ranged, or answer-space problems.',
  },
  {
    id: 'bitwise-xor',
    label: 'Bitwise XOR',
    family: 'bit manipulation',
    canonicalConcept: 'Use XOR cancellation and bit masks to isolate values.',
  },
  {
    id: 'top-k-elements',
    label: "Top 'K' Elements",
    family: 'priority queues',
    canonicalConcept:
      'Keep only the most relevant K items with a heap or selection strategy.',
  },
  {
    id: 'k-way-merge',
    label: 'K-way Merge',
    family: 'priority queues',
    canonicalConcept:
      'Merge multiple sorted streams by repeatedly taking the next best item.',
  },
  {
    id: 'zero-one-knapsack',
    label: '0/1 Knapsack',
    family: 'dynamic programming',
    canonicalConcept:
      'Choose each item at most once under a capacity constraint.',
  },
  {
    id: 'unbounded-knapsack',
    label: 'Unbounded Knapsack',
    family: 'dynamic programming',
    canonicalConcept:
      'Choose items repeatedly while optimizing under a capacity constraint.',
  },
  {
    id: 'fibonacci-numbers',
    label: 'Fibonacci Numbers',
    family: 'dynamic programming',
    canonicalConcept:
      'Reuse overlapping subproblem results instead of recomputing them.',
  },
  {
    id: 'palindromic-subsequence',
    label: 'Palindromic Subsequence',
    family: 'dynamic programming',
    canonicalConcept:
      'Compare both ends of a sequence while solving inner ranges.',
  },
  {
    id: 'longest-common-substring',
    label: 'Longest Common Substring',
    family: 'dynamic programming',
    canonicalConcept: 'Track contiguous matches across two sequences.',
  },
  {
    id: 'topological-sort',
    label: 'Topological Sort',
    family: 'graphs',
    canonicalConcept:
      'Order directed dependencies so prerequisites come first.',
  },
  {
    id: 'trie-traversal',
    label: 'Trie Traversal',
    family: 'tries',
    canonicalConcept: 'Walk character-by-character through prefix nodes.',
  },
  {
    id: 'number-of-islands',
    label: 'Number of Islands',
    family: 'graphs and grids',
    canonicalConcept: 'Flood-fill connected grid cells and count components.',
  },
  {
    id: 'trial-and-error',
    label: 'Trial & Error',
    family: 'backtracking',
    canonicalConcept:
      'Try choices, reject invalid partial states, and backtrack.',
  },
  {
    id: 'union-find',
    label: 'Union Find',
    family: 'graphs',
    canonicalConcept: 'Maintain disjoint sets with find and union operations.',
  },
  {
    id: 'unique-paths',
    label: 'Unique Paths',
    family: 'dynamic programming',
    canonicalConcept:
      'Count ways to reach each cell from previously solved cells.',
  },
];

export function getAlgorithmPattern(id: AlgorithmId) {
  return (
    algorithmPatterns.find((pattern) => pattern.id === id) ??
    algorithmPatterns[0]
  );
}
