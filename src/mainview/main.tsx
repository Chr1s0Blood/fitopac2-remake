import { createRoot } from "react-dom/client";
import { Electroview } from "electrobun/view";
import type { AppRPC } from "../rpc.ts";
import { App } from "./App.tsx";
import "./style.css";

const rpc = Electroview.defineRPC<AppRPC>({
  maxRequestTime: 300_000, handlers: { requests: {}, messages: {} },
});
new Electroview({ rpc });

createRoot(document.getElementById("root")!).render(<App api={rpc.request} />);
