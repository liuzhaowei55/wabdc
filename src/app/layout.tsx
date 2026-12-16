import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { VocabProvider } from "@/lib/vocab";
import { TabBar } from "@/components/TabBar";
import { AuthGuard } from "@/components/AuthGuard";
import { SWRegister } from "@/components/SWRegister";

const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: "牛津背单词 · Oxford 3000–5000",
  description:
    "基于 Oxford 3000/5000 词表的移动端背单词应用：闪卡、拼写、间隔重复，音标与真人发音。",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    title: "背单词",
    statusBarStyle: "default",
  },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#ffffff",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className={cn("h-full antialiased", inter.variable)}>
      <body className="flex min-h-full flex-col bg-background text-foreground">
        <VocabProvider>
          <main className="mx-auto w-full max-w-md flex-1 px-5 pb-28 pt-8 has-[[data-learn]]:p-0">
            <AuthGuard>{children}</AuthGuard>
          </main>
          <TabBar />
          <SWRegister />
        </VocabProvider>
      </body>
    </html>
  );
}
