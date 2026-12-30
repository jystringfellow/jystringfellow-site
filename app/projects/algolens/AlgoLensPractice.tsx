'use client';

import React from 'react';
import Image from 'next/image';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AlgoLensWorkspace from './AlgoLensWorkspace';
import AlgoLensTransferCheck from './components/AlgoLensTransferCheck';
import { buildTransferRound } from './transfer';
import { useWebLlmWorker, type ModelStatus } from './hooks/useWebLlmWorker';
import {
  algorithmPatterns,
  difficultyOptions,
  getAlgorithmPattern,
  type AlgorithmId,
  type AlgorithmPattern,
  type Difficulty,
} from './algorithms';
import {
  generatePractice,
  type GeneratedExercise,
} from './llm/generate-practice';
import { practiceModelId } from './llm/model';

const initialModelStatus: ModelStatus = {
  loadStatus: 'idle',
  error: '',
  progressText: '',
  progressValue: 0,
};

const starterCode =
  'function solveChallenge(input) {\n  // Write your solution here.\n}\n';

type Challenge = {
  exercise: GeneratedExercise;
  topic: string;
  algorithm: AlgorithmPattern;
  choices?: AlgorithmPattern[];
  difficulty: Difficulty;
  version: number;
};

export default function AlgoLensPractice() {
  const [topic, setTopic] = React.useState('');
  const [pattern, setPattern] = React.useState<AlgorithmId>('sliding-window');
  const [difficulty, setDifficulty] = React.useState<Difficulty>('beginner');
  const [challenge, setChallenge] = React.useState<Challenge | null>(null);
  const [hintCount, setHintCount] = React.useState(0);
  const [showSolution, setShowSolution] = React.useState(false);
  const [transferReady, setTransferReady] = React.useState(false);
  const [transferUnlocked, setTransferUnlocked] = React.useState(false);
  const [generationMode, setGenerationMode] = React.useState<
    'practice' | 'transfer'
  >('practice');
  const [stage, setStage] = React.useState('');
  const [error, setError] = React.useState('');
  const operationRef = React.useRef<AbortController | null>(null);
  const challengeTitleRef = React.useRef<HTMLHeadingElement | null>(null);

  const [modelStatus, setModelStatus] = React.useState(initialModelStatus);
  const patchModel = React.useCallback((patch: Partial<ModelStatus>) => {
    setModelStatus((status) => ({ ...status, ...patch }));
  }, []);
  const { engineRef, loadModel, unloadModel } = useWebLlmWorker(
    practiceModelId,
    patchModel
  );
  React.useEffect(() => () => operationRef.current?.abort(), []);
  React.useEffect(() => {
    if (challenge) challengeTitleRef.current?.focus();
  }, [challenge]);

  const cancelGeneration = () => {
    operationRef.current?.abort();
    operationRef.current = null;
    unloadModel();
    setModelStatus(initialModelStatus);
    setStage('');
  };

  const generateChallenge = async (
    interest: string,
    algorithm: AlgorithmPattern,
    level: Difficulty,
    transfer?: { from: GeneratedExercise; choices: AlgorithmPattern[] }
  ) => {
    if (!interest || operationRef.current) return;
    setGenerationMode(transfer ? 'transfer' : 'practice');

    const operation = new AbortController();
    operationRef.current = operation;
    setError('');
    setStage('Starting the local model…');
    let timeout: ReturnType<typeof setTimeout> | undefined;

    try {
      const engine = engineRef.current ?? (await loadModel());
      if (!engine || operation.signal.aborted) return;

      const stopped = new Promise<never>((_, reject) => {
        operation.signal.addEventListener(
          'abort',
          () => reject(operation.signal.reason),
          { once: true }
        );
        timeout = setTimeout(() => {
          operation.abort(
            new Error(
              'Generation timed out. Try again with a shorter topic or a lower difficulty.'
            )
          );
        }, 180_000);
      });
      const exercise = await Promise.race([
        stopped,
        generatePractice(engine, {
          topic: interest,
          algorithm,
          difficulty: level,
          transferFrom: transfer && {
            title: transfer.from.title,
            problem: transfer.from.problem,
          },
          signal: operation.signal,
          onProgress: setStage,
        }),
      ]);
      if (operation.signal.aborted) return;

      setChallenge((previous) => ({
        exercise,
        topic: interest,
        algorithm,
        choices: transfer?.choices,
        difficulty: level,
        version: (previous?.version ?? 0) + 1,
      }));
      setHintCount(0);
      setShowSolution(false);
      setTransferReady(false);
      setTransferUnlocked(false);
    } catch (caught) {
      if (operationRef.current === operation) {
        if (operation.signal.aborted) {
          unloadModel();
          setModelStatus(initialModelStatus);
        }
        setError(
          caught instanceof Error
            ? caught.message
            : 'The model could not generate a challenge.'
        );
      }
    } finally {
      clearTimeout(timeout);
      if (operationRef.current === operation) {
        operationRef.current = null;
        setStage('');
      }
    }
  };

  const startPractice = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void generateChallenge(
      topic.trim(),
      getAlgorithmPattern(pattern),
      difficulty
    );
  };

  const startTransfer = () => {
    if (!challenge || operationRef.current) return;
    const round = buildTransferRound(challenge.algorithm, challenge.topic);
    void generateChallenge(round.topic, round.algorithm, challenge.difficulty, {
      from: challenge.exercise,
      choices: round.choices,
    });
  };

  const problem = challenge?.exercise;
  const issue = error || modelStatus.error;
  const busy = Boolean(stage);
  const progress = busy && (
    <Stack direction="row" alignItems="center" spacing={2}>
      <Box role="status" sx={{ flexGrow: 1, minWidth: 0 }}>
        <Typography variant="body2" color="text.secondary">
          {modelStatus.loadStatus === 'loading'
            ? modelStatus.progressText
            : stage}
        </Typography>
        <LinearProgress
          aria-label="Challenge generation progress"
          variant={
            modelStatus.loadStatus === 'loading'
              ? 'determinate'
              : 'indeterminate'
          }
          value={modelStatus.progressValue}
          sx={{ mt: 1 }}
        />
      </Box>
      <Button onClick={cancelGeneration}>Cancel</Button>
    </Stack>
  );

  return (
    <Container maxWidth="lg">
      <Stack spacing={3}>
        <Box component="header">
          <Stack
            direction="row"
            alignItems="center"
            spacing={1.5}
            sx={{ mb: 1 }}
          >
            <Image
              src="/brand/algolens/algolens-logo.png"
              alt=""
              width={56}
              height={56}
              priority
              style={{ borderRadius: 12 }}
            />
            <Typography component="h1" variant="h2">
              AlgoLens
            </Typography>
          </Stack>
          <Typography color="text.secondary" variant="h6" component="p">
            Generate a coding challenge about something you care about.
          </Typography>
        </Box>

        <Paper
          component="form"
          onSubmit={startPractice}
          variant="outlined"
          sx={{ p: { xs: 2, md: 3 } }}
        >
          <Stack spacing={2}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
              <TextField
                fullWidth
                label="Your interest"
                placeholder="Hiking, baking, basketball…"
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                disabled={busy}
                required
                inputProps={{ maxLength: 100 }}
              />
              <TextField
                select
                fullWidth
                label="Algorithm"
                value={pattern}
                onChange={(event) =>
                  setPattern(event.target.value as AlgorithmId)
                }
                disabled={busy}
              >
                {algorithmPatterns.map(({ id, label }) => (
                  <MenuItem key={id} value={id}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
              <TextField
                select
                label="Difficulty"
                value={difficulty}
                onChange={(event) =>
                  setDifficulty(event.target.value as Difficulty)
                }
                disabled={busy}
                sx={{ minWidth: { md: 170 } }}
              >
                {difficultyOptions.map(({ value, label }) => (
                  <MenuItem key={value} value={value}>
                    {label}
                  </MenuItem>
                ))}
              </TextField>
              <Button
                variant="contained"
                type="submit"
                disabled={!topic.trim() || busy}
                sx={{ flexShrink: 0 }}
              >
                {challenge
                  ? 'Generate another challenge'
                  : 'Generate challenge'}
              </Button>
            </Stack>
            {generationMode === 'practice' && progress}
            {!busy && (
              <Typography variant="body2" color="text.secondary">
                {modelStatus.loadStatus === 'ready'
                  ? 'Local model ready.'
                  : 'First use downloads a local model. Requires WebGPU.'}
              </Typography>
            )}
            {generationMode === 'practice' && issue && (
              <Alert severity="warning">{issue}</Alert>
            )}
          </Stack>
        </Paper>

        {problem && challenge && (
          <>
            <Paper
              component="section"
              aria-labelledby="exercise-title"
              variant="outlined"
              sx={{ p: { xs: 2, md: 3 } }}
            >
              <Stack spacing={2}>
                <Typography variant="overline" color="primary">
                  {challenge.choices
                    ? 'Transfer challenge'
                    : challenge.algorithm.label}{' '}
                  · {challenge.difficulty} · {challenge.topic}
                </Typography>
                <Typography
                  component="h2"
                  variant="h4"
                  id="exercise-title"
                  tabIndex={-1}
                  ref={challengeTitleRef}
                >
                  {problem.title}
                </Typography>
                <Typography sx={{ whiteSpace: 'pre-line' }}>
                  {problem.problem}
                </Typography>
                <Box>
                  <Typography
                    component="h3"
                    variant="subtitle1"
                    sx={{ fontWeight: 700 }}
                  >
                    Input
                  </Typography>
                  <Typography>{problem.input}</Typography>
                </Box>
                <Box>
                  <Typography
                    component="h3"
                    variant="subtitle1"
                    sx={{ fontWeight: 700 }}
                  >
                    Output
                  </Typography>
                  <Typography>{problem.output}</Typography>
                </Box>
                <Box>
                  <Typography
                    component="h3"
                    variant="subtitle1"
                    sx={{ fontWeight: 700 }}
                  >
                    Examples
                  </Typography>
                  <Stack component="ul" spacing={0.5} sx={{ pl: 3, m: 0 }}>
                    {problem.examples.map(({ description, args, expected }) => (
                      <Box
                        component="li"
                        key={description}
                        sx={{ overflowWrap: 'anywhere' }}
                      >
                        <code>
                          solveChallenge({JSON.stringify(args[0])}) →{' '}
                          {JSON.stringify(expected)}
                        </code>
                      </Box>
                    ))}
                  </Stack>
                </Box>
              </Stack>
            </Paper>

            {challenge.choices && (
              <AlgoLensTransferCheck
                key={challenge.version}
                choices={challenge.choices}
                answer={challenge.algorithm.id}
                explanation={
                  problem.patternReason ?? challenge.algorithm.canonicalConcept
                }
                onUnlock={() => setTransferUnlocked(true)}
              />
            )}

            {(!challenge.choices || transferUnlocked) && (
              <Paper
                component="section"
                aria-labelledby="solution-title"
                variant="outlined"
                sx={{ p: { xs: 2, md: 3 } }}
              >
                <Stack spacing={2}>
                  <Typography component="h2" variant="h5" id="solution-title">
                    Write your solution
                  </Typography>
                  <AlgoLensWorkspace
                    key={challenge.version}
                    starterCode={starterCode}
                    initialFunctionName="solveChallenge"
                    testsStatus="ready"
                    testsError=""
                    testCases={problem.examples}
                    onTestRunComplete={({ allPassed }) => {
                      if (allPassed) setTransferReady(true);
                    }}
                  />
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <Button
                      variant="outlined"
                      disabled={hintCount >= problem.hints.length}
                      onClick={() => setHintCount((count) => count + 1)}
                    >
                      {hintCount ? 'Next hint' : 'Show a hint'}
                    </Button>
                    <Button
                      onClick={() => {
                        if (!showSolution) setTransferReady(true);
                        setShowSolution(!showSolution);
                      }}
                      aria-expanded={showSolution}
                    >
                      {showSolution ? 'Hide walkthrough' : 'Show walkthrough'}
                    </Button>
                  </Stack>
                  {hintCount > 0 && (
                    <Box component="ol" aria-live="polite" sx={{ pl: 3 }}>
                      {problem.hints.slice(0, hintCount).map((hint) => (
                        <li key={hint}>{hint}</li>
                      ))}
                    </Box>
                  )}
                  {showSolution && (
                    <Box>
                      <Typography sx={{ whiteSpace: 'pre-line' }}>
                        {problem.walkthrough}
                      </Typography>
                      <Box
                        component="pre"
                        sx={{
                          overflowX: 'auto',
                          bgcolor: 'action.hover',
                          p: 2,
                          borderRadius: 1,
                        }}
                      >
                        <code>{problem.solution}</code>
                      </Box>
                    </Box>
                  )}
                </Stack>
              </Paper>
            )}

            {transferReady && (
              <Paper
                component="section"
                aria-labelledby="transfer-section-title"
                variant="outlined"
                sx={{ p: { xs: 2, md: 3 } }}
              >
                <Stack spacing={1.5}>
                  <Typography
                    id="transfer-section-title"
                    component="h2"
                    variant="h5"
                  >
                    Try a different scenario
                  </Typography>
                  <Typography color="text.secondary">
                    Read a new problem, choose an algorithm, and explain which
                    clues led you to it before writing code.
                  </Typography>
                  {generationMode === 'transfer' && progress}
                  {generationMode === 'transfer' && issue && (
                    <Alert severity="warning">{issue}</Alert>
                  )}
                  <Button
                    variant="outlined"
                    onClick={startTransfer}
                    disabled={busy}
                    sx={{ alignSelf: 'flex-start' }}
                  >
                    Generate transfer challenge
                  </Button>
                </Stack>
              </Paper>
            )}
          </>
        )}
      </Stack>
    </Container>
  );
}
