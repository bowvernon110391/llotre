import { Suspense } from "react";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Toaster } from "@/components/toaster";
import { ThemeProvider } from "@/components/theme";
import { ChatDock } from "@/components/chat/chat-dock";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Llotre",
  description: "Kanban boards for your team",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="min-h-full flex flex-col font-sans">
        <ThemeProvider>
          {children}
          <Suspense fallback={null}>
            <ChatDock />
          </Suspense>
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
