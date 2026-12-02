import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Job tracker",
  description: "Track your job applications on a kanban board.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
