import type { Metadata } from "next";
import { Geist_Mono } from "next/font/google";
import { TooltipProvider } from "@/components/ui/tooltip";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import "./globals.css";
import "../styles/os.css";
import "../styles/os-details.css";
import "../styles/os-tasks.css";
import "../styles/os-projects.css";
import "../styles/os-report.css";
import "../styles/os-traffic.css";
import "../styles/os-management.css";
import "../styles/os-plans.css";
import "../styles/os-relationship.css";
import "../styles/os-contracts.css";
import "../styles/os-finance.css";
import "../styles/os-settings.css";
import "../styles/os-package.css";
import "../styles/os-portal.css";
import "../styles/os-auth.css";
import "../styles/os-ai.css";
import "../styles/os-crm.css";
import "../styles/os-activity.css";
import "../styles/os-files.css";
import "../styles/os-play.css";
import "../styles/os-bulk.css";
import "../styles/os-mobile.css";
import "../styles/os-motion.css";

// A Mona Sans (a fonte da casa) é servida do próprio domínio, declarada em
// styles/vizantu.css. A mono continua vindo do Google porque só aparece em
// número técnico e token, fora do caminho crítico.
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Vizantu OS",
  description: "Gestão de tarefas e projetos da equipe Vizantu.",
  icons: { icon: "/favicon.svg" },
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="pt-BR" className={geistMono.variable} suppressHydrationWarning>
      <head>
        {/* Antes da primeira pintura: sem isso a tela nasce clara e pisca pro
            escuro quando o React hidrata. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="vz-root" suppressHydrationWarning>
        <TooltipProvider delay={200}>{children}</TooltipProvider>
      </body>
    </html>
  );
}
