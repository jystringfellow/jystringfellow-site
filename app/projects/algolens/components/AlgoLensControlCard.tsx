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
import Typography from '@mui/material/Typography';
import { modelOptions } from '../generator';
import type {
  LoadStatus,
  RuntimeDiagnostics,
  ValidationTelemetry,
  WorkflowPhase,
} from '../hooks/useAlgoLensSession';

type AlgoLensControlCardProps = {
  modelId: string;
  workshopSpecReady: boolean;
  isBusy: boolean;
  loadStatus: LoadStatus;
  workflowPhase: WorkflowPhase;
  progressValue: number;
  progressText: string;
  error: string;
  validationAttempts: number;
  validationCategory: string;
  validationMessage: string;
  maxGenerationAttempts: number;
  maxValidationAttempts: number;
  validationTelemetry: ValidationTelemetry;
  qualityRejectionCount: number;
  specFreezeFailureCount: number;
  diagnostics: RuntimeDiagnostics;
  runtimeLog: string[];
  onModelChange: (event: SelectChangeEvent) => void;
  onLoadModel: () => void;
};

export function AlgoLensControlCard({
  modelId,
  workshopSpecReady,
  isBusy,
  loadStatus,
  workflowPhase,
  progressValue,
  progressText,
  error,
  validationAttempts,
  validationCategory,
  validationMessage,
  maxGenerationAttempts,
  maxValidationAttempts,
  validationTelemetry,
  qualityRejectionCount,
  specFreezeFailureCount,
  diagnostics,
  runtimeLog,
  onModelChange,
  onLoadModel,
}: AlgoLensControlCardProps) {
  const workflowLabels: Record<WorkflowPhase, string> = {
    workshop: 'Workshop',
    'spec-freeze': 'Spec Freeze',
    validating: 'Validating',
    'ide-ready': 'IDE Ready',
    failed: 'Validation Failed',
  };

  const workflowColor =
    workflowPhase === 'ide-ready'
      ? 'success'
      : workflowPhase === 'failed'
        ? 'warning'
        : 'default';

  const workflowGuidance =
    workflowPhase === 'workshop'
      ? workshopSpecReady
        ? 'Spec draft is ready. Use Start challenge in the workshop pane.'
        : 'Use workshop chat to shape the spec before generation.'
      : workflowPhase === 'spec-freeze'
        ? 'Freezing the challenge contract from structured examples.'
        : workflowPhase === 'validating'
          ? 'Validating the reference solution against frozen examples.'
          : workflowPhase === 'ide-ready'
            ? 'Challenge, IDE, and tests are ready for solving.'
            : 'Validation failed. Revise and retry from workshop.';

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
                Runtime and pipeline controls
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Configure the local model and monitor workflow status.
              </Typography>
            </Box>

            <FormControl fullWidth>
              <InputLabel id="model-select-label">Local model</InputLabel>
              <Select
                labelId="model-select-label"
                value={modelId}
                label="Local model"
                onChange={onModelChange}
                disabled={isBusy}
              >
                {modelOptions.map((option: { id: string; label: string }) => (
                  <MenuItem key={option.id} value={option.id}>
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>

            <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2 }}>
              <Stack spacing={1}>
                <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                  <Typography variant="caption" sx={{ fontWeight: 700 }}>
                    Pipeline phase
                  </Typography>
                  <Chip
                    size="small"
                    color={workflowColor}
                    label={workflowLabels[workflowPhase]}
                  />
                </Stack>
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
                <Typography variant="caption" color="text.secondary">
                  {workflowGuidance}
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

            <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2 }}>
              <Stack spacing={1}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  Retry policy
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Generation attempts: {maxGenerationAttempts}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Validation retries: {maxValidationAttempts}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  Validation attempts used: {validationAttempts}
                </Typography>
                {validationCategory && validationMessage && (
                  <Typography variant="caption" color="warning.main">
                    Last validation failure ({validationCategory}): {validationMessage}
                  </Typography>
                )}
              </Stack>
            </Paper>

            <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2 }}>
              <Stack spacing={1}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  Validation telemetry
                </Typography>
                <Stack direction="row" spacing={0.75} flexWrap="wrap" useFlexGap>
                  <Chip size="small" label={`Signature ${validationTelemetry.SIGNATURE_INVALID}`} />
                  <Chip size="small" label={`Timeout ${validationTelemetry.EXECUTION_TIMEOUT}`} />
                  <Chip size="small" label={`Mismatch ${validationTelemetry.OUTPUT_MISMATCH}`} />
                  <Chip size="small" label={`Runtime ${validationTelemetry.RUNTIME_EXCEPTION}`} />
                  <Chip size="small" label={`Quality rejects ${qualityRejectionCount}`} />
                  <Chip size="small" label={`Spec freeze ${specFreezeFailureCount}`} />
                </Stack>
              </Stack>
            </Paper>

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
