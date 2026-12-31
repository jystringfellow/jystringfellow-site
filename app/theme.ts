import { createTheme } from '@mui/material/styles';

const offWhite = '#F5F6FA';
const carbon = '#08080B';
const ink = '#101116';
const parallaxPurple = '#A020F0';
const multiplyGreen = '#1BC352';

const sharedTheme = {
  typography: {
    fontFamily: '"Inter", system-ui, sans-serif',
  },
  shape: {
    borderRadius: 12,
  },
} as const;

export const lightTheme = createTheme({
  ...sharedTheme,
  palette: {
    mode: 'light',
    primary: {
      main: parallaxPurple,
      contrastText: '#FFFFFF',
    },
    secondary: {
      main: '#117A33',
      contrastText: '#FFFFFF',
    },
    background: {
      default: offWhite,
      paper: '#FFFFFF',
    },
    text: {
      primary: ink,
      secondary: '#4E4D5B',
    },
    divider: 'rgba(16, 17, 22, 0.12)',
  },
  components: {
    MuiAppBar: {
      styleOverrides: {
        root: ({ theme }) => ({
          backgroundImage: 'none',
          backgroundColor: theme.palette.background.paper,
          borderBottom: `1px solid ${theme.palette.divider}`,
          color: theme.palette.text.primary,
        }),
      },
    },
    MuiCard: {
      styleOverrides: {
        root: ({ theme }) => ({
          border: `1px solid ${theme.palette.divider}`,
        }),
      },
    },
  },
});

export const darkTheme = createTheme({
  ...sharedTheme,
  palette: {
    mode: 'dark',
    primary: {
      main: multiplyGreen,
      contrastText: carbon,
    },
    secondary: {
      main: '#CA88FA',
      contrastText: carbon,
    },
    background: {
      default: carbon,
      paper: '#15131B',
    },
    text: {
      primary: offWhite,
      secondary: '#BBB7C5',
    },
    divider: 'rgba(202, 136, 250, 0.22)',
  },
  components: {
    MuiAppBar: {
      styleOverrides: {
        root: ({ theme }) => ({
          backgroundImage: 'none',
          backgroundColor: 'rgba(8, 8, 11, 0.92)',
          backdropFilter: 'blur(8px)',
          borderBottom: `1px solid ${theme.palette.divider}`,
        }),
      },
    },
    MuiCard: {
      styleOverrides: {
        root: ({ theme }) => ({
          border: `1px solid ${theme.palette.divider}`,
        }),
      },
    },
  },
});
