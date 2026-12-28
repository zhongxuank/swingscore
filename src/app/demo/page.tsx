import type { Metadata } from "next";
import { DemoView } from "./demo-view";

export const metadata: Metadata = {
  title: "Try Swingscore",
  description: "Judge a heat, act as chief judge and score a final with made-up dancers. Runs in your browser; nothing is saved."
};

export default function DemoPage() {
  return <DemoView />;
}
