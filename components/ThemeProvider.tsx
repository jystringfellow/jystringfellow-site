'use client';

import React, {
  createContext,
  useContext,
  useState,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { ThemeProvider as MuiThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';
import { lightTheme, darkTheme } from '@/app/theme';

type ThemeMode = 'light' | 'dark';

type ThemeContextType = {
  mode: ThemeMode;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextType>({
  mode: 'light',
  toggleTheme: () => {},
});

export const useThemeContext = () => useContext(ThemeContext);

function readBrowserTheme(): ThemeMode | null {
  try {
    const cookieMode = document.cookie
      .split(';')
      .map((part) => part.trim())
      .find((part) => part.startsWith('theme-mode='))
      ?.split('=')[1];
    const decodedMode = cookieMode ? decodeURIComponent(cookieMode) : null;
    if (decodedMode === 'light' || decodedMode === 'dark') return decodedMode;

    const storedMode = window.localStorage.getItem('theme-mode');
    if (storedMode === 'light' || storedMode === 'dark') return storedMode;
  } catch {
    // Use the server preference if browser storage is unavailable.
  }
  return null;
}

// Resolve the browser preference at hydration. User toggles are tracked in React state.
function subscribeToBrowserTheme() {
  return () => {};
}

export default function ThemeProvider({
  children,
  initialMode = 'dark',
}: {
  children: React.ReactNode;
  initialMode?: ThemeMode;
}) {
  const browserMode = useSyncExternalStore(
    subscribeToBrowserTheme,
    readBrowserTheme,
    () => undefined
  );
  const [selectedMode, setSelectedMode] = useState<ThemeMode | null>(null);
  const mode = selectedMode ?? browserMode ?? initialMode;
  const isModeResolved = browserMode !== undefined;

  React.useEffect(() => {
    if (!isModeResolved) return;

    try {
      window.localStorage.setItem('theme-mode', mode);
    } catch {
      // Ignore storage write failures so theme updates still apply.
    }
    const encodedMode = encodeURIComponent(mode);
    const secureAttr = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `theme-mode=${encodedMode}; path=/; max-age=31536000; SameSite=Lax${secureAttr}`;
    document.documentElement.setAttribute('data-theme-mode', mode);
    document.documentElement.style.colorScheme = mode;
  }, [mode, isModeResolved]);

  const toggleTheme = () => {
    setSelectedMode((current) =>
      (current ?? mode) === 'light' ? 'dark' : 'light'
    );
  };

  const theme = useMemo(
    () => (mode === 'light' ? lightTheme : darkTheme),
    [mode]
  );

  return (
    <ThemeContext.Provider value={{ mode, toggleTheme }}>
      <MuiThemeProvider theme={theme}>
        <CssBaseline />
        {children}
      </MuiThemeProvider>
    </ThemeContext.Provider>
  );
}
