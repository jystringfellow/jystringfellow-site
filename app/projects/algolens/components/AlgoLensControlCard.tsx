import AutoAwesomeIcon from '@mui/icons-material/AutoAwesome';
import BoltIcon from '@mui/icons-material/Bolt';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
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
import type { StageLocks } from '../domain/stage-locks';
import { modelOptions } from '../generator';
import type {
  LoadStatus,
  RuntimeDiagnostics,
  WorkflowPhase,
} from '../hooks/useAlgoLensSession';

type AlgoLensControlCardProps = {
  modelId: string;
  isBusy: boolean;
  loadStatus: LoadStatus;
  workflowPhase: WorkflowPhase;
  stageLocks: StageLocks;
  progressValue: number;
  progressText: string;
  error: string;
  diagnostics: RuntimeDiagnostics;
  runtimeLog: string[];
  onModelChange: (event: SelectChangeEvent) => void;
  onLoadModel: () => void;
};

export function AlgoLensControlCard({
  modelId,
  isBusy,
  loadStatus,
  workflowPhase,
  stageLocks,
  progressValue,
  progressText,
  error,
  diagnostics,
  runtimeLog,
  onModelChange,
  onLoadModel,
}: AlgoLensControlCardProps) {
  const workflowLabels: Record<WorkflowPhase, string> = {
    workshop: 'Setup',
    'workshop-problem': 'Problem',
    'workshop-contract': 'Contract',
    'workshop-examples': 'Examples',
    'spec-freeze': 'Generating',
    validating: 'Validating',
    'implementation-review': 'Review',
    'ide-ready': 'IDE Ready',
    failed: 'Needs Fix',
  };

  const workflowColor =
    workflowPhase === 'ide-ready'
      ? 'success'
      : workflowPhase === 'failed'
      ? 'warning'
      : 'default';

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
                Load Model
              </Typography>
              <Typography variant="body2" color="text.secondary">
                Choose a local model, load it, then the guided challenge builder appears.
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

            <Button
              variant="contained"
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

            <Paper variant="outlined" sx={{ p: 1.75, borderRadius: 2 }}>
              <Stack spacing={1}>
                <Stack
                  direction="row"
                  spacing={1}
                  alignItems="center"
                  justifyContent="space-between"
                >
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
                <Stack direction="row" spacing={0.5} flexWrap="wrap" useFlexGap>
                  <Chip
                    size="small"
                    label={`P ${stageLocks.problemLocked ? 'OK' : '...'}`}
                    color={stageLocks.problemLocked ? 'success' : 'default'}
                  />
                  <Chip
                    size="small"
                    label={`C ${stageLocks.contractLocked ? 'OK' : '...'}`}
                    color={stageLocks.contractLocked ? 'success' : 'default'}
                  />
                  <Chip
                    size="small"
                    label={`E ${stageLocks.examplesLocked ? 'OK' : '...'}`}
                    color={stageLocks.examplesLocked ? 'success' : 'default'}
                  />
                  <Chip
                    size="small"
                    label={`I ${stageLocks.implementationLocked ? 'OK' : '...'}`}
                    color={stageLocks.implementationLocked ? 'success' : 'default'}
                  />
                </Stack>
              </Stack>
            </Paper>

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

            <Accordion
              disableGutters
              elevation={0}
              sx={{
                border: '1px solid',
                borderColor: 'divider',
                borderRadius: 2,
                '&:before': { display: 'none' },
              }}
            >
              <AccordionSummary expandIcon={<ExpandMoreIcon />}>
                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                  Runtime diagnostics
                </Typography>
              </AccordionSummary>
              <AccordionDetails>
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
                    maxHeight: 180,
                  }}
                >
                  {runtimeLog.map((entry) => (
                    <Typography key={entry} variant="caption" color="text.secondary">
                      {entry}
                    </Typography>
                  ))}
                </Stack>
              </AccordionDetails>
            </Accordion>
          </Stack>
        </CardContent>
      </Card>
    </Grid>
  );
}
