import "./globals.css";
import { Toaster } from "sonner";
import Script from "next/script";

export const metadata = {
  title: "Askzavo",
  description: "Take orders and bookings on WhatsApp - without the commission.",
  // iPhone "Add to Home Screen" reads these, not the web manifest.
  icons: { apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Zavo", statusBarStyle: "default" },
};

export const viewport = {
  themeColor: "#4f46e5",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-background text-foreground">
        {children}
        <Toaster richColors position="top-right" />

        {/* Init MUST come before SDK */}
        <Script id="fb-init" strategy="beforeInteractive">
          {`
            window.fbAsyncInit = function () {
              FB.init({
                appId: "${process.env.NEXT_PUBLIC_META_APP_ID}",
                autoLogAppEvents: true,
                xfbml: true,
                version: "v25.0"
              });
            };
          `}
        </Script>

        {/* Facebook SDK */}
        <Script
          src="https://connect.facebook.net/en_US/sdk.js"
          strategy="lazyOnload"
        />
      </body>
    </html>
  );
}