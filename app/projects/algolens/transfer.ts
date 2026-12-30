import { algorithmPatterns, type AlgorithmPattern } from './algorithms.ts';

const transferTopics = [
  'urban gardens',
  'stargazing',
  'baking',
  'cycling',
  'board games',
  'aquariums',
];

export function buildTransferRound(
  previous: AlgorithmPattern,
  previousTopic: string
) {
  const alternatives = algorithmPatterns
    .filter(({ id }) => id !== previous.id)
    .map((pattern) => ({
      pattern,
      preference: Number(pattern.family === previous.family) + Math.random(),
    }))
    .sort((left, right) => right.preference - left.preference)
    .slice(0, 2)
    .map(({ pattern }) => pattern);
  const choices = [previous, ...alternatives].sort((left, right) =>
    left.label.localeCompare(right.label)
  );
  const algorithm =
    Math.random() < 2 / 3
      ? previous
      : alternatives[Math.floor(Math.random() * alternatives.length)];
  const topics = transferTopics.filter(
    (topic) => !previousTopic.toLowerCase().includes(topic)
  );
  const availableTopics = topics.length ? topics : transferTopics;

  return {
    choices,
    algorithm,
    topic: availableTopics[Math.floor(Math.random() * availableTopics.length)],
  };
}
