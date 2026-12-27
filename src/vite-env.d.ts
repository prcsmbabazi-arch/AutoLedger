/// <reference types="vite/client" />

interface AutoledgerDesktopBridge {
    readonly isDesktop: boolean;
    readonly platform: string;
    readonly print: () => Promise<{ success: boolean; failureReason: string }>;
}

interface Window {
    autoledgerDesktop?: AutoledgerDesktopBridge;
}

interface ImportMetaEnv {
    readonly EXPO_PUBLIC_SUPABASE_URL?: string;
    readonly EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
    readonly VITE_WINDOWS_DOWNLOAD_URL?: string;
    readonly VITE_MAC_DOWNLOAD_URL?: string;
    readonly VITE_LINUX_DOWNLOAD_URL?: string;
    readonly VITE_LINUX_DEB_DOWNLOAD_URL?: string;
    readonly VITE_LINUX_RPM_DOWNLOAD_URL?: string;
    readonly VITE_GITHUB_RELEASES_URL?: string;
}

interface ImportMeta {
    readonly env: ImportMetaEnv;
}
