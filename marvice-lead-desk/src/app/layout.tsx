import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Marvice Lead Desk",
  description: "Local lead desk for Marvice Media Private Limited.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
