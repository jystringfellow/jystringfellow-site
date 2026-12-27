import React from 'react';
import dynamic from 'next/dynamic';
import CodeIcon from '@mui/icons-material/Code';
import LightbulbIcon from '@mui/icons-material/Lightbulb';
import PsychologyIcon from '@mui/icons-material/Psychology';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import FormControl from '@mui/material/FormControl';
import Grid from '@mui/material/Grid';
import InputLabel from '@mui/material/InputLabel';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select, { type SelectChangeEvent } from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import {
  algorithmPatterns,
  difficultyOptions,
  type AlgorithmId,
  type AlgorithmPattern,
  type Difficulty,
} from '../algorithms';
import type { ChallengeSpec } from '../domain/challenge-spec';
import { inferFunctionName } from '../domain/code-utils';
import type { ProblemTestCase } from '../domain/types';
import type {
  AlgoLensWorkspaceRunSummary,
} from '../AlgoLensWorkspace';
import type {
  GeneratedProblem,
  ProblemQualityCheck,
  ProblemQualityDiagnostics,
} from '../generator';
import type {
  AnswerStatus,
  GenerationAttemptDiagnostics,
  GenerateStatus,
  HintStatus,
  TestsStatus,
  ValidationTelemetry,
  WorkflowPhase,
  WorkshopStatus,
} from '../hooks/useAlgoLensSession';
import type { LlmMessage } from '../llm/types';
import AlgoLensWorkspace from '../AlgoLensWorkspace';
import { DetailList } from './DetailList';

const MonacoEditor = dynamic(() => import('@monaco-editor/react'), {
  ssr: false,
  loading: () => (
    <Box
      sx={{
        border: '1px solid',
        borderColor: 'divider',
        borderRadius: 2,
        minHeight: 280,
        display: 'grid',
        placeItems: 'center',
      }}
    >
      <Typography variant="body2" color="text.secondary">
        Loading walkthrough editor...
      </Typography>
    </Box>
  ),
});

const ReadOnlyMonacoEditor = ({ code }: { code: string }) => {
  return (
    <MonacoEditor
      height="300px"
      defaultLanguage="typescript"
      language="typescript"
      theme="vs-dark"
      value={code}
      options={{
        minimap: { enabled: false },
        fontSize: 13,
        smoothScrolling: true,
        scrollBeyondLastLine: false,
        wordWrap: 'on',
        automaticLayout: true,
        readOnly: true,
        lineNumbers: 'on',
      }}
    />
  );
};

function renderInline(text: string): React.JSX.Element {
  const boldParts = text.split(/\*\*([\s\S]*?)\*\*/g);
  return (
    <>
      {boldParts.map((part, index) => {
        const isBold = index % 2 === 1;
        const codeParts = part.split(/`([\s\S]*?)`/g);
        const rendered = codeParts.map((subPart, subIndex) => {
          const isCode = subIndex % 2 === 1;
          if (isCode) {
            return (
              <Box
                key={subIndex}
                component="code"
                sx={{
                  fontFamily: 'monospace',
                  fontSize: '0.85em',
                  px: 0.5,
                  py: 0.25,
                  borderRadius: 0.5,
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(255, 255, 255, 0.08)'
                      : 'rgba(0, 0, 0, 0.05)',
                  color: (theme) =>
                    theme.palette.mode === 'dark' ? '#57f333' : '#bf34cc',
                }}
              >
                {subPart}
              </Box>
            );
          }
          return subPart;
        });

        if (isBold) {
          return (
            <Box component="span" key={index} sx={{ fontWeight: 700, color: 'text.primary' }}>
              {rendered}
            </Box>
          );
        }
        return <span key={index}>{rendered}</span>;
      })}
    </>
  );
}

function MarkdownGuide({ text }: { text: string }) {
  const lines = text.split('\n');
  return (
    <Stack spacing={1.5} sx={{ py: 1 }}>
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <Box key={idx} sx={{ height: 4 }} />;
        }

        if (trimmed.startsWith('### ')) {
          return (
            <Typography key={idx} variant="subtitle1" sx={{ fontWeight: 700, color: 'primary.main', mt: 1 }}>
              {renderInline(trimmed.substring(4))}
            </Typography>
          );
        }
        if (trimmed.startsWith('## ')) {
          return (
            <Typography key={idx} variant="h6" sx={{ fontWeight: 700, color: 'primary.main', mt: 1.5 }}>
              {renderInline(trimmed.substring(3))}
            </Typography>
          );
        }
        if (trimmed.startsWith('# ')) {
          return (
            <Typography key={idx} variant="h5" sx={{ fontWeight: 800, color: 'primary.main', mt: 2 }}>
              {renderInline(trimmed.substring(2))}
            </Typography>
          );
        }

        if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <Box key={idx} sx={{ display: 'flex', gap: 1, pl: 2, alignItems: 'flex-start' }}>
              <Box component="span" sx={{ color: 'primary.main', mt: 0.5 }}>•</Box>
              <Typography variant="body2" color="text.secondary">
                {renderInline(trimmed.substring(2))}
              </Typography>
            </Box>
          );
        }

        return (
          <Typography key={idx} variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
            {renderInline(trimmed)}
          </Typography>
        );
      })}
    </Stack>
  );
}

const parseAnswerText = (text: string) => {
  const walkthroughMatch = text.match(/WALKTHROUGH\s*:\s*([\s\S]*?)(?:\n\s*(?:SOLUTION_CODE|SOLUTIONCODE)\s*:|$)/i);
  const solutionMatch = text.match(/(?:SOLUTION_CODE|SOLUTIONCODE)\s*:\s*([\s\S]*)$/i);

  const walkthrough = walkthroughMatch?.[1]?.trim() || '';
  const solution = solutionMatch?.[1]?.trim() || '';

  if (!walkthrough && !solution) {
    return {
      walkthrough: text,
      solution: '',
    };
  }

  return { walkthrough, solution };
};

type AlgoLensProblemPaneProps = {
  generateStatus: GenerateStatus;
  problem: GeneratedProblem | null;
  canGenerate: boolean;
  algorithmId: AlgorithmId;
  difficulty: Difficulty;
  selectedAlgorithm: AlgorithmPattern;
  topic: string;
  targetHintCount: number;
  visibleHintCount: number;
  hintStatus: HintStatus;
  hasReachedHintLimit: boolean;
  hasSolvedProblem: boolean;
  answerStatus: AnswerStatus;
  hasAnswer: boolean;
  allHints: string[];
  answerText: string;
  testsStatus: TestsStatus;
  testsError: string;
  testCases: ProblemTestCase[];
  solutionCode: string;
  generationDiagnostics: ProblemQualityDiagnostics | null;
  generationAttempts: GenerationAttemptDiagnostics[];
  workshopChat: LlmMessage[];
  workshopInput: string;
  workshopStatus: WorkshopStatus;
  workshopError: string;
  workshopSpecDraft: ChallengeSpec | null;
  workflowPhase: WorkflowPhase;
  frozenSpec: ChallengeSpec | null;
  validationCategory: string;
  validationAttempts: number;
  validationTelemetry: ValidationTelemetry;
  qualityRejectionCount: number;
  specFreezeFailureCount: number;
  validationMessage: string;
  onWorkshopInputChange: (value: string) => void;
  onWorkshopSendMessage: () => void;
  onWorkshopSeedDefaults: () => void;
  onWorkshopStartChallenge: () => void;
  onTopicChange: (value: string) => void;
  onAlgorithmChange: (event: SelectChangeEvent) => void;
  onDifficultyChange: (event: SelectChangeEvent) => void;
  onReturnToWorkshop: () => void;
  onShowNextHint: () => void;
  onShowAnswer: () => void;
  onRetryTests: () => void;
  onSolutionCodeChange: (code: string) => void;
  onTestRunComplete: (summary: AlgoLensWorkspaceRunSummary) => void;
};

export function AlgoLensProblemPane({
  generateStatus,
  problem,
  canGenerate,
  algorithmId,
  difficulty,
  selectedAlgorithm,
  topic,
  targetHintCount,
  visibleHintCount,
  hintStatus,
  hasReachedHintLimit,
  hasSolvedProblem,
  answerStatus,
  hasAnswer,
  allHints,
  answerText,
  testsStatus,
  testsError,
  testCases,
  solutionCode,
  generationDiagnostics,
  generationAttempts,
  workshopChat,
  workshopInput,
  workshopStatus,
  workshopError,
  workshopSpecDraft,
  workflowPhase,
  frozenSpec,
  validationCategory,
  validationAttempts,
  validationTelemetry,
  qualityRejectionCount,
  specFreezeFailureCount,
  validationMessage,
  onWorkshopInputChange,
  onWorkshopSendMessage,
  onWorkshopSeedDefaults,
  onWorkshopStartChallenge,
  onTopicChange,
  onAlgorithmChange,
  onDifficultyChange,
  onReturnToWorkshop,
  onShowNextHint,
  onShowAnswer,
  onRetryTests,
  onSolutionCodeChange,
  onTestRunComplete,
}: AlgoLensProblemPaneProps) {
  const problemHeaderRef = React.useRef<HTMLDivElement | null>(null);
  const [walkthroughTab, setWalkthroughTab] = React.useState(0);

  const parsedWalkthrough = React.useMemo(() => {
    return parseAnswerText(answerText);
  }, [answerText]);

  React.useEffect(() => {
    if (!problem) {
      return;
    }

    problemHeaderRef.current?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }, [problem]);

  const patternRationale =
    problem?.canonicalMapping.find((item: string) => item.trim().length > 0) ??
    selectedAlgorithm.canonicalConcept;
  const hasWorkshopStarted = workshopChat.length > 0 || Boolean(workshopSpecDraft);
  const isTopicMissing = topic.trim().length === 0;

  const workflowLabels: Record<WorkflowPhase, string> = {
    workshop: 'Workshop',
    'spec-freeze': 'Spec Freeze',
    validating: 'Validating',
    'ide-ready': 'IDE Ready',
    failed: 'Validation Failed',
  };

  return (
    <Grid item xs={12} md={8}>
      <Stack spacing={3}>
        {generateStatus === 'generating' && (
          <Paper
            variant="outlined"
            sx={{
              p: { xs: 3, sm: 4 },
              borderRadius: 3,
              minHeight: 280,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: (theme) =>
                theme.palette.mode === 'dark'
                  ? 'radial-gradient(circle at 30% 20%, rgba(87, 243, 51, 0.18), rgba(9, 13, 25, 0.9) 60%)'
                  : 'radial-gradient(circle at 30% 20%, rgba(76, 195, 35, 0.2), rgba(245, 249, 255, 0.95) 62%)',
            }}
          >
            <Stack spacing={1.75} alignItems="center" textAlign="center">
              <Box
                sx={{
                  display: 'inline-flex',
                  p: 1.25,
                  borderRadius: '50%',
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: (theme) =>
                    theme.palette.mode === 'dark'
                      ? 'rgba(12, 18, 35, 0.8)'
                      : 'rgba(255, 255, 255, 0.92)',
                  animation: 'robotDance 900ms ease-in-out infinite',
                  '@keyframes robotDance': {
                    '0%': { transform: 'translateY(0px) rotate(-4deg) scale(1)' },
                    '25%': { transform: 'translateY(-6px) rotate(5deg) scale(1.05)' },
                    '50%': { transform: 'translateY(0px) rotate(0deg) scale(1.02)' },
                    '75%': { transform: 'translateY(-4px) rotate(-5deg) scale(1.05)' },
                    '100%': { transform: 'translateY(0px) rotate(-4deg) scale(1)' },
                  },
                }}
              >
                <SmartToyIcon color="primary" sx={{ fontSize: 64 }} />
              </Box>
              <Typography variant="h5" component="h2">
                Cooking up your next challenge...
              </Typography>
              <Typography variant="body2" color="text.secondary">
                The local model is generating your problem and IDE-ready test context.
              </Typography>
            </Stack>
          </Paper>
        )}

        {workflowPhase === 'workshop' && !problem && (
          <Card variant="outlined">
            <CardContent>
              <Grid container spacing={2}>
                <Grid item xs={12} md={hasWorkshopStarted ? 7 : 12}>
                  <Stack spacing={1.5}>
                    <Typography variant="h6" component="h3">
                      Challenge workshop
                    </Typography>
                    <Typography variant="body2" color="text.secondary">
                      Set theme and pattern, then collaborate to shape a clean
                      challenge spec.
                    </Typography>

                    <Paper variant="outlined" sx={{ p: 1.25, borderRadius: 2 }}>
                      <Stack spacing={1.25}>
                        <Typography variant="caption" sx={{ fontWeight: 700 }}>
                          Workshop setup
                        </Typography>
                        <TextField
                          label="Theme or topic"
                          value={topic}
                          onChange={(event) => onTopicChange(event.target.value)}
                          placeholder="e.g., music, sports, food, etc."
                          error={!hasWorkshopStarted && isTopicMissing && Boolean(workshopError)}
                          helperText={
                            !hasWorkshopStarted && isTopicMissing
                              ? 'Theme/topic is required before Get Started.'
                              : ' '
                          }
                          fullWidth
                          size="small"
                        />
                        <Grid container spacing={1}>
                          <Grid item xs={12} sm={6}>
                            <FormControl fullWidth size="small">
                              <InputLabel id="workshop-algorithm-select-label">
                                Algorithm
                              </InputLabel>
                              <Select
                                labelId="workshop-algorithm-select-label"
                                value={algorithmId}
                                label="Algorithm"
                                onChange={onAlgorithmChange}
                              >
                                {algorithmPatterns.map((option) => (
                                  <MenuItem key={option.id} value={option.id}>
                                    {option.label}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </Grid>
                          <Grid item xs={12} sm={6}>
                            <FormControl fullWidth size="small">
                              <InputLabel id="workshop-difficulty-select-label">
                                Difficulty
                              </InputLabel>
                              <Select
                                labelId="workshop-difficulty-select-label"
                                value={difficulty}
                                label="Difficulty"
                                onChange={onDifficultyChange}
                              >
                                {difficultyOptions.map((option) => (
                                  <MenuItem key={option.value} value={option.value}>
                                    {option.label}
                                  </MenuItem>
                                ))}
                              </Select>
                            </FormControl>
                          </Grid>
                        </Grid>
                        <Button
                          variant="outlined"
                          size="small"
                          onClick={onWorkshopSeedDefaults}
                          disabled={
                            workshopStatus === 'generating' ||
                            isTopicMissing
                          }
                          sx={{ alignSelf: 'flex-start' }}
                        >
                          {workshopStatus === 'generating' ? 'Getting started...' : 'Get Started'}
                        </Button>
                      </Stack>
                    </Paper>

                    {hasWorkshopStarted ? (
                      <>
                        <Paper
                          variant="outlined"
                          sx={{
                            p: 1.25,
                            maxHeight: 320,
                            minHeight: 220,
                            overflowY: 'auto',
                            borderRadius: 2,
                          }}
                        >
                          <Stack spacing={1}>
                            {workshopChat.length === 0 && (
                              <Typography variant="caption" color="text.secondary">
                                Start by describing a theme and desired problem style.
                              </Typography>
                            )}
                            {workshopChat.map((message, index) => (
                              <Paper
                                key={`workshop-message-${index}`}
                                variant="outlined"
                                sx={{
                                  p: 1,
                                  borderRadius: 1.5,
                                  bgcolor:
                                    message.role === 'assistant'
                                      ? 'transparent'
                                      : (theme) =>
                                          theme.palette.mode === 'dark'
                                            ? 'rgba(87, 243, 51, 0.08)'
                                            : 'rgba(76, 195, 35, 0.08)',
                                }}
                              >
                                <Typography variant="caption" sx={{ fontWeight: 700, display: 'block' }}>
                                  {message.role === 'assistant' ? 'Assistant' : 'You'}
                                </Typography>
                                <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'pre-wrap' }}>
                                  {message.content}
                                </Typography>
                              </Paper>
                            ))}
                          </Stack>
                        </Paper>

                        <TextField
                          label="Workshop message"
                          multiline
                          minRows={2}
                          value={workshopInput}
                          onChange={(event) => onWorkshopInputChange(event.target.value)}
                          placeholder="Ex: I want a music-themed sliding-window challenge with object input."
                          fullWidth
                        />
                        <Stack direction="row" spacing={1}>
                          <Button
                            variant="outlined"
                            size="small"
                            onClick={onWorkshopSendMessage}
                            disabled={workshopStatus === 'generating' || workshopInput.trim().length === 0}
                          >
                            {workshopStatus === 'generating' ? 'Thinking...' : 'Send'}
                          </Button>
                        </Stack>
                      </>
                    ) : (
                      <Typography variant="caption" color="text.secondary">
                        Click Get Started to generate your first workshop draft, then continue refining it with assistant chat.
                      </Typography>
                    )}

                    {workshopError && (
                      <Typography variant="body2" color="warning.main">
                        {workshopError}
                      </Typography>
                    )}
                  </Stack>
                </Grid>

                {hasWorkshopStarted && (
                  <Grid item xs={12} md={5}>
                    <Stack spacing={1.25}>
                      <Typography variant="h6" component="h3">
                        Live spec card
                      </Typography>
                      <Paper
                        variant="outlined"
                        sx={{
                          p: 1.25,
                          borderRadius: 2,
                          minHeight: 300,
                          position: 'relative',
                          overflow: 'hidden',
                          '@keyframes pulseGlow': {
                            '0%': { opacity: 0.5 },
                            '50%': { opacity: 1 },
                            '100%': { opacity: 0.5 },
                          },
                        }}
                      >
                        {workshopStatus === 'generating' ? (
                          <Stack spacing={2} sx={{ width: '100%', py: 0.5 }}>
                            {/* Algorithm / Complexity class slot skeleton */}
                            <Stack direction="row" spacing={1}>
                              <Box
                                sx={{
                                  width: 80,
                                  height: 24,
                                  borderRadius: 1,
                                  background: (theme) =>
                                    theme.palette.mode === 'dark'
                                      ? 'linear-gradient(90deg, #1f2937, #111827)'
                                      : 'linear-gradient(90deg, #e5e7eb, #f3f4f6)',
                                  animation: 'pulseGlow 1.5s ease-in-out infinite',
                                }}
                              />
                              <Box
                                sx={{
                                  width: 100,
                                  height: 24,
                                  borderRadius: 1,
                                  background: (theme) =>
                                    theme.palette.mode === 'dark'
                                      ? 'linear-gradient(90deg, #1f2937, #111827)'
                                      : 'linear-gradient(90deg, #e5e7eb, #f3f4f6)',
                                  animation: 'pulseGlow 1.5s ease-in-out infinite',
                                }}
                              />
                            </Stack>
                            {/* Title skeleton with JYS glow accent */}
                            <Box
                              sx={{
                                width: '70%',
                                height: 28,
                                borderRadius: 1.5,
                                background: (theme) =>
                                  theme.palette.mode === 'dark'
                                    ? 'linear-gradient(90deg, rgba(87, 243, 51, 0.25), rgba(184, 109, 255, 0.25))'
                                    : 'linear-gradient(90deg, rgba(76, 195, 35, 0.2), rgba(156, 39, 176, 0.2))',
                                animation: 'pulseGlow 2s ease-in-out infinite',
                              }}
                            />
                            {/* Problem description lines */}
                            <Stack spacing={1}>
                              <Box
                                sx={{
                                  width: '100%',
                                  height: 14,
                                  borderRadius: 0.5,
                                  background: (theme) =>
                                    theme.palette.mode === 'dark' ? '#1f2937' : '#e5e7eb',
                                  animation: 'pulseGlow 1.5s ease-in-out infinite',
                                }}
                              />
                              <Box
                                sx={{
                                  width: '95%',
                                  height: 14,
                                  borderRadius: 0.5,
                                  background: (theme) =>
                                    theme.palette.mode === 'dark' ? '#1f2937' : '#e5e7eb',
                                  animation: 'pulseGlow 1.5s ease-in-out infinite',
                                }}
                              />
                              <Box
                                sx={{
                                  width: '80%',
                                  height: 14,
                                  borderRadius: 0.5,
                                  background: (theme) =>
                                    theme.palette.mode === 'dark' ? '#1f2937' : '#e5e7eb',
                                  animation: 'pulseGlow 1.5s ease-in-out infinite',
                                }}
                              />
                            </Stack>
                            {/* Complexity / Contract shapes */}
                            <Stack direction="row" spacing={1} alignItems="center">
                              <Box
                                sx={{
                                  width: 140,
                                  height: 18,
                                  borderRadius: 0.75,
                                  background: (theme) =>
                                    theme.palette.mode === 'dark' ? '#1f2937' : '#e5e7eb',
                                  animation: 'pulseGlow 1.5s ease-in-out infinite',
                                }}
                              />
                            </Stack>
                            {/* JSON Examples */}
                            <Stack spacing={1} sx={{ mt: 1 }}>
                              <Typography variant="caption" sx={{ color: 'text.secondary', fontWeight: 600 }}>
                                Deterministic Examples:
                              </Typography>
                              <Box
                                sx={{
                                  width: '90%',
                                  height: 20,
                                  borderRadius: 1,
                                  background: (theme) =>
                                    theme.palette.mode === 'dark'
                                      ? 'linear-gradient(90deg, rgba(87, 243, 51, 0.1), rgba(87, 243, 51, 0.18))'
                                      : 'linear-gradient(90deg, rgba(76, 195, 35, 0.1), rgba(76, 195, 35, 0.18))',
                                  animation: 'pulseGlow 1.8s ease-in-out infinite',
                                }}
                              />
                              <Box
                                sx={{
                                  width: '85%',
                                  height: 20,
                                  borderRadius: 1,
                                  background: (theme) =>
                                    theme.palette.mode === 'dark'
                                      ? 'linear-gradient(90deg, rgba(184, 109, 255, 0.1), rgba(184, 109, 255, 0.18))'
                                      : 'linear-gradient(90deg, rgba(156, 39, 176, 0.1), rgba(156, 39, 176, 0.18))',
                                  animation: 'pulseGlow 1.8s ease-in-out infinite',
                                }}
                              />
                            </Stack>
                          </Stack>
                        ) : !workshopSpecDraft ? (
                          <Typography variant="caption" color="text.secondary">
                            Waiting for structured JSON spec draft from workshop responses.
                          </Typography>
                        ) : (
                          <Stack spacing={1}>
                            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                              <Chip size="small" label={workshopSpecDraft.algorithmPattern} />
                              <Chip size="small" label={workshopSpecDraft.difficulty} />
                              <Chip size="small" label={`v${workshopSpecDraft.version}`} />
                            </Stack>
                            <Typography variant="body2" sx={{ fontWeight: 700 }}>
                              {workshopSpecDraft.title}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'pre-wrap' }}>
                              {workshopSpecDraft.problemStatement}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              Input contract: {workshopSpecDraft.inputContract.type}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{ whiteSpace: 'pre-wrap' }}>
                              {workshopSpecDraft.inputContract.shapeDescription}
                            </Typography>
                            <Typography variant="caption" color="text.secondary">
                              Examples: {workshopSpecDraft.examples.length}
                            </Typography>
                            <Stack spacing={0.35}>
                              {workshopSpecDraft.examples.slice(0, 2).map((example, index) => (
                                <Typography
                                  key={`workshop-example-preview-${index}`}
                                  variant="caption"
                                  color="text.secondary"
                                  sx={{ whiteSpace: 'pre-wrap' }}
                                >
                                  {index + 1}. {JSON.stringify(example.input)} {'->'} {JSON.stringify(example.output)}
                                </Typography>
                              ))}
                            </Stack>
                          </Stack>
                        )}
                      </Paper>

                      <Button
                        variant="contained"
                        size="small"
                        onClick={onWorkshopStartChallenge}
                        disabled={!workshopSpecDraft || workshopStatus === 'generating'}
                      >
                        Start challenge from spec
                      </Button>
                    </Stack>
                  </Grid>
                )}
              </Grid>
            </CardContent>
          </Card>
        )}

        {!problem && generateStatus !== 'generating' && workflowPhase !== 'workshop' && (
          <Paper variant="outlined" sx={{ p: { xs: 2.75, sm: 3.25 }, borderRadius: 3 }}>
            <Typography variant="h6" gutterBottom>
              Your challenge appears here after generation.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Use workshop chat to draft a spec, then start the challenge from
              the live spec card.
            </Typography>
            <Button
              variant="contained"
              size="small"
              onClick={onReturnToWorkshop}
              sx={{ mt: 1.5 }}
            >
              Return to workshop
            </Button>
          </Paper>
        )}

        {generationDiagnostics && generateStatus !== 'generating' && (
          <Card variant="outlined">
            <CardContent>
              <Stack spacing={1.5}>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                >
                  <Typography variant="h6" component="h3">
                    Generation quality diagnostics
                  </Typography>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <Chip
                      size="small"
                      color={generationDiagnostics.passed ? 'success' : 'warning'}
                      label={generationDiagnostics.passed ? 'Accepted' : 'Rejected'}
                    />
                    <Chip
                      size="small"
                      color={generationDiagnostics.score >= 8 ? 'success' : 'default'}
                      label={`Quality ${generationDiagnostics.score}/10`}
                    />
                  </Stack>
                </Stack>

                <Typography variant="body2" color="text.secondary">
                  Attempt history: {generationAttempts.length > 0
                    ? generationAttempts
                        .map(
                          (attemptResult) =>
                            `#${attemptResult.attempt} ${attemptResult.diagnostics.passed ? 'pass' : 'fail'} (${attemptResult.diagnostics.score}/10)`,
                        )
                        .join(' | ')
                    : 'none'}
                </Typography>

                <Stack spacing={0.9}>
                  {generationDiagnostics.checks.map((check: ProblemQualityCheck) => (
                    <Stack
                      key={check.key}
                      direction={{ xs: 'column', sm: 'row' }}
                      spacing={1}
                      justifyContent="space-between"
                      alignItems={{ xs: 'flex-start', sm: 'center' }}
                      sx={{
                        border: '1px solid',
                        borderColor: 'divider',
                        borderRadius: 1.5,
                        px: 1,
                        py: 0.75,
                      }}
                    >
                      <Box>
                        <Typography variant="body2" sx={{ fontWeight: 700 }}>
                          {check.label}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {check.detail}
                        </Typography>
                      </Box>
                      <Chip
                        size="small"
                        color={check.passed ? 'success' : 'warning'}
                        label={check.passed ? 'PASS' : 'FAIL'}
                      />
                    </Stack>
                  ))}
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        )}

        {frozenSpec && (
          <Card variant="outlined">
            <CardContent>
              <Stack spacing={1.25}>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                >
                  <Typography variant="h6" component="h3">
                    Spec freeze contract
                  </Typography>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <Chip size="small" label={`v${frozenSpec.version}`} />
                    <Chip size="small" label={workflowLabels[workflowPhase]} color={workflowPhase === 'ide-ready' ? 'success' : 'default'} />
                  </Stack>
                </Stack>

                <Typography variant="body2" color="text.secondary">
                  Input contract: {frozenSpec.inputContract.type} - {frozenSpec.inputContract.shapeDescription}
                </Typography>

                <Typography variant="body2" color="text.secondary">
                  Frozen examples: {frozenSpec.examples.length}
                </Typography>

                <Typography variant="body2" color="text.secondary">
                  Validation attempts used: {validationAttempts}
                </Typography>

                <Stack spacing={0.75}>
                  {frozenSpec.examples.slice(0, 3).map((example, index) => (
                    <Typography key={`frozen-spec-example-${index}`} variant="caption" color="text.secondary">
                      Example {index + 1}: Input {JSON.stringify(example.input)} {'->'} Output {JSON.stringify(example.output)}
                    </Typography>
                  ))}
                </Stack>
              </Stack>
            </CardContent>
          </Card>
        )}

        {workflowPhase === 'failed' && validationMessage && (
          <Paper
            variant="outlined"
            sx={{
              p: 1.75,
              borderRadius: 2,
              borderColor: 'warning.main',
            }}
          >
            <Typography variant="body2" color="warning.main" sx={{ fontWeight: 700 }}>
              Validation gate failed
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
              {validationMessage}
            </Typography>
            {validationCategory && (
              <Typography variant="caption" color="warning.main" sx={{ display: 'block', mt: 0.5 }}>
                Category: {validationCategory}
              </Typography>
            )}
            <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap sx={{ mt: 1 }}>
              <Chip size="small" label={`Signature ${validationTelemetry.SIGNATURE_INVALID}`} />
              <Chip size="small" label={`Timeout ${validationTelemetry.EXECUTION_TIMEOUT}`} />
              <Chip size="small" label={`Mismatch ${validationTelemetry.OUTPUT_MISMATCH}`} />
              <Chip size="small" label={`Runtime ${validationTelemetry.RUNTIME_EXCEPTION}`} />
              <Chip size="small" label={`Quality rejects ${qualityRejectionCount}`} />
              <Chip size="small" label={`Spec freeze ${specFreezeFailureCount}`} />
            </Stack>
          </Paper>
        )}

        {problem && (
          <>
            <Paper
              ref={problemHeaderRef}
              variant="outlined"
              sx={{
                p: { xs: 2.5, sm: 3 },
                borderRadius: 3,
                overflow: 'hidden',
                position: 'relative',
                background: (theme) =>
                  theme.palette.mode === 'dark'
                    ? 'linear-gradient(135deg, rgba(87, 243, 51, 0.08), rgba(184, 109, 255, 0.08))'
                    : 'linear-gradient(135deg, rgba(99, 65, 226, 0.08), rgba(76, 195, 35, 0.08))',
              }}
            >
              <Stack
                direction="row"
                spacing={1}
                flexWrap="wrap"
                useFlexGap
                sx={{ mb: 2 }}
              >
                <Chip label={selectedAlgorithm.label} color="primary" size="small" />
                <Chip label={selectedAlgorithm.family} size="small" />
                {topic.trim() ? <Chip label={topic.trim()} size="small" /> : null}
              </Stack>
              <Typography variant="h4" component="h2" gutterBottom>
                {problem.title}
              </Typography>
              <Typography variant="body1" color="text.secondary">
                {problem.problemStatement}
              </Typography>
              <Stack
                direction="row"
                spacing={1}
                alignItems="flex-start"
                sx={{ mt: 2 }}
              >
                <PsychologyIcon color="primary" sx={{ mt: 0.15 }} />
                <Typography variant="body2" color="text.secondary">
                  <Box component="span" sx={{ color: 'text.primary', fontWeight: 700 }}>
                    Why this pattern:
                  </Box>{' '}
                  {patternRationale}
                </Typography>
              </Stack>
            </Paper>

            <Card variant="outlined" sx={{ height: '100%' }}>
              <CardContent>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                  <LightbulbIcon color="primary" />
                  <Typography variant="h6" component="h3">
                    Hints
                  </Typography>
                </Stack>
                <Stack spacing={1.25}>
                  <Typography variant="body2" color="text.secondary">
                    Hints are generated from your current code. Reveal up to {targetHintCount}, then unlock a full walkthrough.
                  </Typography>
                  {hasSolvedProblem && (
                    <Typography variant="body2" color="success.main">
                      All tests passed. Nice work. Walkthrough is unlocked.
                    </Typography>
                  )}
                  {!hasReachedHintLimit ? (
                    <Button
                      variant="outlined"
                      size="small"
                      onClick={onShowNextHint}
                      disabled={hintStatus === 'generating'}
                      sx={{ alignSelf: 'flex-start' }}
                    >
                      {hintStatus === 'generating'
                        ? 'Generating hint...'
                        : `Show me a hint (${Math.min(
                            visibleHintCount + 1,
                            targetHintCount,
                          )}/${targetHintCount})`}
                    </Button>
                  ) : (
                    <Button
                      variant="contained"
                      size="small"
                      onClick={onShowAnswer}
                      disabled={answerStatus === 'generating' || hasAnswer}
                      sx={{ alignSelf: 'flex-start' }}
                    >
                      {answerStatus === 'generating'
                        ? 'Generating walkthrough...'
                        : hasAnswer
                          ? 'Solution walkthrough ready'
                          : 'Walk me through the solution'}
                    </Button>
                  )}
                  {visibleHintCount > 0 && (
                    <DetailList items={allHints.slice(0, visibleHintCount)} />
                  )}
                  {hasAnswer && (
                    <Box sx={{ mt: 1.5, width: '100%' }}>
                      <Tabs
                        value={walkthroughTab}
                        onChange={(e, val) => setWalkthroughTab(val)}
                        sx={{
                          borderBottom: 1,
                          borderColor: 'divider',
                          mb: 1.5,
                          '& .MuiTab-root': {
                            fontSize: '0.85rem',
                            fontWeight: 650,
                            minHeight: 36,
                            py: 1,
                          },
                        }}
                      >
                        <Tab label="Intuition (O)" />
                        <Tab label="Interactive Code (Monaco)" />
                      </Tabs>

                      {walkthroughTab === 0 && (
                        <Box
                          sx={{
                            p: 2,
                            borderRadius: 2,
                            border: '1px solid',
                            borderColor: 'divider',
                            bgcolor: (theme) =>
                              theme.palette.mode === 'dark'
                                ? 'rgba(7, 10, 18, 0.4)'
                                : 'rgba(242, 245, 251, 0.5)',
                            maxHeight: 480,
                            overflowY: 'auto',
                          }}
                        >
                          <MarkdownGuide text={parsedWalkthrough.walkthrough || answerText} />
                        </Box>
                      )}

                      {walkthroughTab === 1 && (
                        <Stack spacing={1.5}>
                          <Paper
                            variant="outlined"
                            sx={{
                              overflow: 'hidden',
                              borderRadius: 2,
                              minHeight: 320,
                            }}
                          >
                            <Box
                              sx={{
                                borderBottom: '1px solid',
                                borderColor: 'divider',
                                px: 1.5,
                                py: 1,
                                bgcolor: (theme) =>
                                  theme.palette.mode === 'dark'
                                    ? 'rgba(255, 255, 255, 0.04)'
                                    : 'rgba(0, 0, 0, 0.03)',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center',
                              }}
                            >
                              <Typography variant="caption" sx={{ fontWeight: 700 }}>
                                reference_solution.ts (Read-Only)
                              </Typography>
                              <Button
                                size="small"
                                variant="text"
                                sx={{ py: 0, fontSize: '0.75rem', textTransform: 'none' }}
                                onClick={() => {
                                  onSolutionCodeChange(parsedWalkthrough.solution);
                                  navigator.clipboard.writeText(parsedWalkthrough.solution).catch(() => {});
                                }}
                                disabled={!parsedWalkthrough.solution}
                              >
                                Copy Solution to Editor
                              </Button>
                            </Box>

                            {parsedWalkthrough.solution ? (
                              <ReadOnlyMonacoEditor code={parsedWalkthrough.solution} />
                            ) : (
                              <Box sx={{ p: 2 }}>
                                <Typography variant="caption" color="text.secondary">
                                  No solution code found in walkthrough payload.
                                </Typography>
                              </Box>
                            )}
                          </Paper>
                        </Stack>
                      )}
                    </Box>
                  )}
                </Stack>
              </CardContent>
            </Card>

            <Card variant="outlined">
              <CardContent>
                <Stack
                  direction={{ xs: 'column', sm: 'row' }}
                  spacing={1.25}
                  justifyContent="space-between"
                  alignItems={{ xs: 'flex-start', sm: 'center' }}
                  sx={{ mb: 1.5 }}
                >
                  <Stack direction="row" spacing={1} alignItems="center">
                    <CodeIcon color="primary" />
                    <Typography variant="h5" component="h3">
                      Web IDE + tests
                    </Typography>
                  </Stack>
                  <Chip
                    size="small"
                    label={`Tests ${testCases.length}`}
                    color={testCases.length > 0 ? 'primary' : 'default'}
                  />
                </Stack>

                <Stack spacing={1.5}>
                  <AlgoLensWorkspace
                    starterCode={solutionCode}
                    initialFunctionName={inferFunctionName(solutionCode)}
                    testsStatus={testsStatus}
                    testsError={testsError}
                    testCases={testCases}
                    onRetryTests={onRetryTests}
                    onSolutionCodeChange={onSolutionCodeChange}
                    onTestRunComplete={onTestRunComplete}
                  />
                </Stack>
              </CardContent>
            </Card>
          </>
        )}
      </Stack>
    </Grid>
  );
}
