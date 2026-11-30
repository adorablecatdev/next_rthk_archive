import 'bootstrap/dist/css/bootstrap.min.css';
import "./globals.css";
import ThemeWrapper from "./utilities/ThemeWrapper";

export const metadata = {
    title: "香港電台節目重溫",
    description: "隨時重溫及下載香港電台節目",
    manifest: "/manifest.webmanifest",
    icons: {
        icon: "/icons/icon-192.png",
        apple: "/icons/apple-touch-icon.png",
    },
    appleWebApp: {
        capable: true,
        title: "電台重溫",
        statusBarStyle: "default",
    },
};

export const viewport = {
    themeColor: [
        { media: '(prefers-color-scheme: light)', color: '#F4F7FB' },
        { media: '(prefers-color-scheme: dark)', color: '#0A101C' },
    ],
};

// Runs before first paint so the saved / system theme is applied without a flash.
const themeScript = `try{var t=localStorage.getItem('theme');if(t!=='light'&&t!=='dark'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'}document.documentElement.dataset.theme=t}catch(e){}`;

export default function RootLayout({ children })
{
    return (
        <html lang="zh-HK" suppressHydrationWarning>
            <head>
                <script dangerouslySetInnerHTML={{ __html: themeScript }} />
            </head>
            <body className="body">
                <ThemeWrapper>{children}</ThemeWrapper>
            </body>
        </html>
    );
}
