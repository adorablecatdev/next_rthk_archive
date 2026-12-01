'use client'; // Mark this as a Client Component

import { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext();

function applyTheme(theme) {
    document.documentElement.dataset.theme = theme;
}

export const ThemeProvider = ({ children }) => {
    const [theme, setTheme] = useState('light');

    useEffect(() => {
        let saved = null;
        try {
            saved = localStorage.getItem('theme');
        } catch {}

        const initial =
            saved === 'light' || saved === 'dark'
                ? saved
                : window.matchMedia?.('(prefers-color-scheme: dark)').matches
                  ? 'dark'
                  : 'light';

        setTheme(initial);
        applyTheme(initial);
    }, []);

    const toggleTheme = () => {
        const newTheme = theme === 'light' ? 'dark' : 'light';
        setTheme(newTheme);
        applyTheme(newTheme);
        try {
            localStorage.setItem('theme', newTheme);
        } catch {}
    };

    return <ThemeContext.Provider value={{ theme, toggleTheme }}>{children}</ThemeContext.Provider>;
};

export const useTheme = () => useContext(ThemeContext);
