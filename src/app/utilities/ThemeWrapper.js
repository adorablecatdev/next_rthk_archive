'use client';
import { ThemeProvider } from './ThemeContext';
import { DownloadProvider } from './DownloadContext';
import { PlayerProvider } from './PlayerContext';
import PwaRegister from '../components/PwaRegister';

// Client-side providers for the whole app.
// PlayerProvider reads the download list (to sit above the task bar), so it goes inside DownloadProvider.
export default function ThemeWrapper({ children }) {
    return (
        <ThemeProvider>
            <DownloadProvider>
                <PlayerProvider>{children}</PlayerProvider>
            </DownloadProvider>
            <PwaRegister />
        </ThemeProvider>
    );
}
