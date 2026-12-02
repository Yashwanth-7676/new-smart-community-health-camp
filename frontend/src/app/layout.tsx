import type { Metadata } from "next";
import "@fontsource/space-grotesk/500.css";
import "@fontsource/space-grotesk/700.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "@/styles/globals.css";
import { AuthProvider } from "@/components/auth/AuthContext";
import { ToastProvider } from "@/components/feedback/Toast";
import { AmbientBackground } from "@/components/layout/AmbientBackground";
import { CustomCursor } from "@/components/layout/CustomCursor";
import { SiteChrome } from "@/components/layout/SiteChrome";
import { APP_META } from "@/constants/theme";

export const metadata: Metadata = {
  title: `${APP_META.brandName} | ${APP_META.fullName}`,
  description:
    "Connecting people, healthcare professionals and community health camps through one intelligent platform.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen flex-col font-sans antialiased selection:bg-neon-cyan/25 selection:text-neon-cyan">
        <AmbientBackground />
        <CustomCursor />
        <ToastProvider>
          <AuthProvider>
            <SiteChrome>{children}</SiteChrome>
          </AuthProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
