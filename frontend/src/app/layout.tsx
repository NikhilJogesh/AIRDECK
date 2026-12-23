import { Rubik_Bubbles, Space_Mono } from "next/font/google";
import "./style.css";
const display = Rubik_Bubbles({
  weight: "400",
  subsets: ["latin"],
  variable: "--display",
});
const mono = Space_Mono({
  weight: "400",
  subsets: ["latin"],
  variable: "--mono",
});
export const metadata = { title: "AIRDECK — Gesture Mixer" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={display.variable + " " + mono.variable}>{children}</body>
    </html>
  );
}
