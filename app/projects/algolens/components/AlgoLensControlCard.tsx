import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import BoltIcon from '@mui/icons-material/Bolt';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import Chip from '@mui/material/Chip';
import CircularProgress from '@mui/material/CircularProgress';
import FormControl from '@mui/material/FormControl';
import Grid from '@mui/material/Grid';
import InputLabel from '@mui/material/InputLabel';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Select, { type SelectChangeEvent } from '@mui/material/Select';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { algorithmPatterns, difficultyOptions, type AlgorithmId, type Difficulty } from '../algorithms';
import { modelOptions } from '../generator';
import type { LoadStatus, RuntimeDiagnostics } from '../hooks/useAlgoLensSession';

type AlgoLensControlCardProps = {
  topic: string;
  algorithmId: AlgorithmId;
  difficulty: Difficulty;
  modelId: string;
  isBusy: boolean;
  canGenerate: boolean;
  loadStatus: LoadStatus;
  progressValue: number;
  progressText: string;
  error: string;
  diagnostics: RuntimeDiagnostics;
  runtimeLog: string[];
  onTopicChange: (nextTopic: string) => void;
  onAlgorithmChange: (event: SelectChangeEvent) => void;
  onDifficultyChange: (event: SelectChangeEvent) => void;
  onModelChange: (event: SelectChangeEvent) => void;
  onLoadModel: () => void;
  onGenerateProblem: () => void;
};

export function AlgoLensControlCard({
  topic,
  algorithmId,
  difficulty,
  modelId,
  isBusy,
  canGenerate,
  loadStatus,
  progressValue,
  progressText,
  error,
  diagnostics,
  runtimeLog,
  onTopicChange,
  onAlgorithmChange,
  onDifficultyChange,
  onModelChange,
  onLoadModel,
  onGenerateProblem,
}: AlgoLensControlCardProps) {
  return (
    <Grid item xs={12} md={4}>
      <Card
        variant="outlined"
        sx={{
          height: '100%',
          position: { md: 'sticky' },
          top: { md: 104 },
        }}
      >
        <CardContent sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Stack spacing={2.25}>
            <Box>
              <Typography variant="h5" component="h2" gutterBottom>
                Generate a challenge
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Load the local model once, then create fresh problems from the
                selected topic and algorithm pattern.
              </Typography>
            </Box>

            <TextField
              label="Interest or topic"
              value={topic}
              onChange={(event) => onTopicChange(event.target.value)}
              placeholder="soccer, music, cooking, games"
              fullWidth
            />

            <FormControl fullWidth>
              <InputLabel id="algorithm-select-label">Algorithm</InputLabel>
              <Select
                labelId="algorithm-select-label"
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

            <FormControl fullWidth>
              <InputLabel id="difficulty-select-label">Difficulty</InputLabel>
              <Select
                labelId="difficulty-select-label"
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

            <FormControl fullWidth>
              <InputLabel id="model-select-label">Local model</InputLabel>
              <Select
                labelId="model-select-label"
                value={modelId}
                label="Local model"
                onChange={onModelChange}
                disabled={isBusy}
              >
                {modelOptions.map((option) => (
                  <MenuItem key={option.id} value={option.id}>
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2 }}>
              <Stack spacing={1}>
                <Stack direction="row" spacing={1} alignItems="center">
                  {loadStatus === 'loading' ? (
                    <CircularProgress size={18} />
                  ) : (
                    <AutoAwesomeIcon
                      color={loadStatus === 'ready' ? 'primary' : 'inherit'}
                    />
                  )}
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>
                    {loadStatus === 'ready' ? 'WebLLM ready' : 'WebLLM runtime'}
                  </Typography>
                </Stack>
                <LinearProgress value={progressValue} variant="determinate" />
                <Typography variant="caption" color="text.secondary">
                  {progressText}
                </Typography>
              </Stack>
            </Paper>

            <Stack
              direction={{ xs: 'column', sm: 'row', md: 'column' }}
              spacing={1}
            >
              <Button
                variant="outlined"
                startIcon={<BoltIcon />}
                onClick={onLoadModel}
                disabled={isBusy}
                fullWidth
              >
                {loadStatus === 'loading'
                  ? 'Loading model...'
                  : loadStatus === 'ready'
                    ? 'Reload model'
                    : 'Load local model'}
              </Button>
              <Button
                variant="contained"
                startIcon={<AutoAwesomeIcon />}
                onClick={onGenerateProblem}
                disabled={!canGenerate}
                fullWidth
              >
                Generate problem
              </Button>
            </Stack>

            {error && (
              <Paper
                variant="outlined"
                sx={{
                  p: 1.75,
                  borderRadius: 2,
                  borderColor: 'warning.main',
                }}
              >
                <Stack direction="row" spacing={1} alignItems="flex-start">
                  <WarningAmberIcon color="warning" fontSize="small" />
                  <Typography variant="body2" color="text.secondary">
                    {error}
                  </Typography>
                </Stack>
              </Paper>
            )}

            <Paper
              variant="outlined"
              sx={{
                p: 1.75,
                borderRadius: 2,
                minHeight: 208,
                maxHeight: 208,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <Typography variant="body2" sx={{ fontWeight: 700, mb: 1 }}>
                Runtime diagnostics
              </Typography>
              <Stack
                direction="row"
                spacing={0.75}
                flexWrap="wrap"
                useFlexGap
                sx={{ mb: 1.25 }}
              >
                <Chip
                  label={`WebGPU ${diagnostics.webGpu ? 'yes' : 'no'}`}
                  size="small"
                  color={diagnostics.webGpu ? 'primary' : 'default'}
                />
                <Chip
                  label={`Isolated ${diagnostics.crossOriginIsolated ? 'yes' : 'no'}`}
                  size="small"
                  color={diagnostics.crossOriginIsolated ? 'primary' : 'default'}
                />
                <Chip
                  label={`Secure ${diagnostics.secureContext ? 'yes' : 'no'}`}
                  size="small"
                  color={diagnostics.secureContext ? 'primary' : 'default'}
                />
                <Chip
                  label={`Worker ${diagnostics.worker ? 'yes' : 'no'}`}
                  size="small"
                  color={diagnostics.worker ? 'primary' : 'default'}
                />
              </Stack>
              <Stack
                spacing={0.75}
                sx={{
                  overflowY: 'auto',
                  pr: 0.75,
                  minHeight: 0,
                }}
              >
                {runtimeLog.map((entry) => (
                  <Typography key={entry} variant="caption" color="text.secondary">
                    {entry}
                  </Typography>
                ))}
              </Stack>
            </Paper>
          </Stack>
        </CardContent>
      </Card>
    </Grid>
  );
}
