import "@fontsource/source-sans-3/400.css";
import "@fontsource/source-sans-3/500.css";
import "@fontsource/source-sans-3/600.css";
import "@fontsource/newsreader/400.css";
import "@fontsource/newsreader/500.css";
import "@fontsource/newsreader/600.css";
import "./globals.css";
import "./create.css";
import "./episode.css";
import "./dashboard.css";
import "./fullboard.css";
import "./voice.css";
import "./verticut.css";
import "./assistant.css";
import "./seriesmap.css";
import "./contest.css";

export const metadata = {
  title: "Start Writing Your Story | Storyline Studio",
  description:
    "Write your story with Storyline, produce it as an audio drama, and publish it.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
