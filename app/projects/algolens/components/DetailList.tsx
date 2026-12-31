import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

export function DetailList({ items }: { items: string[] }) {
  return (
    <Stack component="ul" spacing={1.25} sx={{ m: 0, pl: 2.5 }}>
      {items.map((item) => (
        <Typography
          key={item}
          component="li"
          variant="body2"
          color="text.secondary"
        >
          {item}
        </Typography>
      ))}
    </Stack>
  );
}
