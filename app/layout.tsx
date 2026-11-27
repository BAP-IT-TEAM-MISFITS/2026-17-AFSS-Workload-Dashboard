import type { Metadata } from "next";
import { Barlow, Barlow_Condensed } from "next/font/google";
import "./globals.css";
import "./workspace.css";
import "./service-record.css";
import AuthProvider from "./components/AuthProvider";
import UserBar from "./components/UserBar";
import AppShell from "./components/AppShell";
import { OperationBrandProvider } from "./components/OperationBrand";

// Service Record type: Barlow for interface text, Barlow Condensed for
// stamped figures, tabs and headings.
const barlow = Barlow({ subsets: ["latin"], weight: ["400", "500", "600", "700"], display: "swap", variable: "--font-ui" });
const barlowCondensed = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "600", "700", "800"], display: "swap", variable: "--font-stamp" });

export const metadata: Metadata = {
  title: "AFSS Operations",
  description: "Simpro operations, workload and auditor capacity",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`sr h-full antialiased ${barlow.variable} ${barlowCondensed.variable}`}
    >
      <body className="h-full flex flex-col">
          <AuthProvider>
            <OperationBrandProvider>
              <UserBar />
              <AppShell>{children}</AppShell>
            </OperationBrandProvider>
          </AuthProvider>
        </body>
    </html>
  );
}
