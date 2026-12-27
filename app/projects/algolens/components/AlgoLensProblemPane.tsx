import CodeIcon from '@mui/icons-material/Code';
import ExploreIcon from '@mui/icons-material/Explore';
import LightbulbIcon from '@mui/icons-material/Lightbulb';
import PsychologyIcon from '@mui/icons-material/Psychology';
import SmartToyIcon from '@mui/icons-material/SmartToy';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import type { AlgorithmPattern } from '../algorithms';
import { inferFunctionName } from '../domain/code-utils';
import type { ProblemTestCase } from '../domain/types';
import type { GeneratedProblem } from '../generator';
import type {
  AnswerStatus,
  GenerateStatus,
  HintStatus,
  TestsStatus,
} from '../hooks/useAlgoLensSession';
import AlgoLensWorkspace from '../AlgoLensWorkspace';
import { DetailList } from './DetailList';

type AlgoLensProblemPaneProps = {
  generateStatus: GenerateStatus;
  problem: GeneratedProblem | null;
  canGenerate: boolean;
  selectedAlgorithm: AlgorithmPattern;
  topic: string;
  targetHintCount: number;
  visibleHintCount: number;
  hintStatus: HintStatus;
  hasReachedHintLimit: boolean;
  answerStatus: AnswerStatus;
  hasAnswer: boolean;
  allHints: string[];
  answerText: string;
  testsStatus: TestsStatus;
  testsError: string;
  testCases: ProblemTestCase[];
  solutionCode: string;
  onGenerateProblem: () => void;
  onShowNextHint: () => void;
  onShowAnswer: () => void;
  onRetryTests: () => void;
  onSolutionCodeChange: (code: string) => void;
};

export function AlgoLensProblemPane({
  generateStatus,
  problem,
  canGenerate,
  selectedAlgorithm,
  topic,
  targetHintCount,
  visibleHintCount,
  hintStatus,
  hasReachedHintLimit,
  answerStatus,
  hasAnswer,
  allHints,
  answerText,
  testsStatus,
  testsError,
  testCases,
  solutionCode,
  onGenerateProblem,
  onShowNextHint,
  onShowAnswer,
  onRetryTests,
  onSolutionCodeChange,
}: AlgoLensProblemPaneProps) {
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

        {!problem && generateStatus !== 'generating' && (
          <Paper variant="outlined" sx={{ p: { xs: 2.75, sm: 3.25 }, borderRadius: 3 }}>
            <Typography variant="h6" gutterBottom>
              Your challenge appears here after generation.
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Click Generate problem to start.
            </Typography>
            {generateStatus === 'error' && (
              <Button
                variant="contained"
                size="small"
                onClick={onGenerateProblem}
                disabled={!canGenerate}
                sx={{ mt: 1.5 }}
              >
                Try generating problem again
              </Button>
            )}
          </Paper>
        )}

        {problem && (
          <>
            <Paper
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
                <Chip label={topic.trim() || 'music'} size="small" />
              </Stack>
              <Typography variant="h4" component="h2" gutterBottom>
                {problem.title}
              </Typography>
              <Typography variant="body1" color="text.secondary">
                {problem.problemStatement}
              </Typography>
            </Paper>

            <Grid container spacing={2.5}>
              <Grid item xs={12} sm={6}>
                <Card variant="outlined" sx={{ height: '100%' }}>
                  <CardContent>
                    <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                      <ExploreIcon color="primary" />
                      <Typography variant="h6" component="h3">
                        Examples
                      </Typography>
                    </Stack>
                    <DetailList items={problem.examples} />
                  </CardContent>
                </Card>
              </Grid>

              <Grid item xs={12} sm={6}>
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
                        <Box
                          component="pre"
                          sx={{
                            m: 0,
                            p: 1.25,
                            borderRadius: 2,
                            border: '1px solid',
                            borderColor: 'divider',
                            whiteSpace: 'pre-wrap',
                            fontSize: 13,
                            lineHeight: 1.5,
                            bgcolor: (theme) =>
                              theme.palette.mode === 'dark'
                                ? 'rgba(7, 10, 18, 0.72)'
                                : 'rgba(242, 245, 251, 0.95)',
                          }}
                        >
                          {answerText}
                        </Box>
                      )}
                    </Stack>
                  </CardContent>
                </Card>
              </Grid>
            </Grid>

            <Card variant="outlined">
              <CardContent>
                <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1.5 }}>
                  <PsychologyIcon color="primary" />
                  <Typography variant="h5" component="h3">
                    Canonical algorithm mapping
                  </Typography>
                </Stack>
                <DetailList items={problem.canonicalMapping} />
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
