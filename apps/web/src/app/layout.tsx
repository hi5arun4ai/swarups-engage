import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Swarups NXT Engage",
  description: "Omnichannel messaging for Swarups NXT and its clients",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
