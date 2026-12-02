import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "PROOFGRID | Real-world verification network",
  description: "An evidence-first, peer-reviewed verification network built for Pi.",
  applicationName: "PROOFGRID",
};
export const viewport: Viewport = {
  themeColor: "#080d18",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};
const sandbox = process.env.NEXT_PUBLIC_PI_SANDBOX !== "false";

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <Script src="https://sdk.minepi.com/pi-sdk.js" strategy="beforeInteractive" />
        <Script id="pi-sdk-init" strategy="afterInteractive">
          {`if (window.Pi && !window.__PROOFGRID_PI_INITIALIZED__) {
            window.Pi.init({ version: "2.0", sandbox: ${sandbox} });
            window.__PROOFGRID_PI_INITIALIZED__ = true;
          }`}
        </Script>
        {children}
      </body>
    </html>
  );
}