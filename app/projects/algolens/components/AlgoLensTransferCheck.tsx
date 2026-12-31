'use client';

import React from 'react';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import Paper from '@mui/material/Paper';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import type { AlgorithmId, AlgorithmPattern } from '../algorithms';

type Props = {
  choices: AlgorithmPattern[];
  answer: AlgorithmId;
  explanation: string;
  onUnlock: () => void;
};

export default function AlgoLensTransferCheck({
  choices,
  answer,
  explanation,
  onUnlock,
}: Props) {
  const [guess, setGuess] = React.useState('');
  const [reason, setReason] = React.useState('');
  const [misses, setMisses] = React.useState(0);
  const [outcome, setOutcome] = React.useState<'matched' | 'revealed' | null>(
    null
  );
  const label = choices.find(({ id }) => id === answer)?.label;

  const finish = (result: 'matched' | 'revealed') => {
    setOutcome(result);
    onUnlock();
  };

  const check = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!guess || !reason.trim() || outcome) return;
    if (guess === answer) finish('matched');
    else setMisses((count) => count + 1);
  };

  return (
    <Paper
      component="section"
      aria-labelledby="transfer-heading"
      variant="outlined"
      sx={{ p: { xs: 2, md: 3 } }}
    >
      <Stack spacing={2}>
        <Typography id="transfer-heading" component="h2" variant="h5">
          Identify the pattern
        </Typography>
        {outcome ? (
          <Stack spacing={1} aria-live="polite">
            <Alert severity={outcome === 'matched' ? 'success' : 'info'}>
              {outcome === 'matched'
                ? misses === 0
                  ? `You identified ${label} on your first try.`
                  : `You identified ${label} after another look.`
                : `The intended pattern is ${label}.`}
            </Alert>
            {reason.trim() && (
              <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>
                <strong>Your reasoning</strong> · {reason.trim()}
              </Typography>
            )}
            <Typography variant="body2">
              <strong>Why this pattern fits</strong> · {explanation}
            </Typography>
          </Stack>
        ) : (
          <Stack component="form" onSubmit={check} spacing={2}>
            <FormControl>
              <FormLabel id="pattern-choice-label">
                Which pattern would you try?
              </FormLabel>
              <RadioGroup
                aria-labelledby="pattern-choice-label"
                value={guess}
                onChange={(event) => setGuess(event.target.value)}
              >
                {choices.map(({ id, label: option }) => (
                  <FormControlLabel
                    key={id}
                    value={id}
                    label={option}
                    control={<Radio />}
                  />
                ))}
              </RadioGroup>
            </FormControl>
            <TextField
              multiline
              minRows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              label="What clue in the problem led you to that pattern?"
              inputProps={{ maxLength: 600 }}
              required
            />
            {misses > 0 && (
              <Alert severity="info" key={misses}>
                This challenge targets a different pattern. Look at what must
                stay true as you process the input, then try another choice.
              </Alert>
            )}
            <Stack direction="row" flexWrap="wrap" useFlexGap spacing={1}>
              <Button
                type="submit"
                variant="contained"
                disabled={!guess || !reason.trim()}
              >
                Check my choice
              </Button>
              <Button onClick={() => finish('revealed')}>Reveal pattern</Button>
            </Stack>
          </Stack>
        )}
      </Stack>
    </Paper>
  );
}
