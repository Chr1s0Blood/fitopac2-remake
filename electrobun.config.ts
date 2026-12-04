import type { ElectrobunConfig } from "electrobun";

export default {
  app: {
    name: "Fitopac 2 Remake",
    identifier: "org.fitopac.remake",
    version: "0.1.1",
  },
  build: {
    mainProcess: "bun",
    bun: { entrypoint: "src/bun/index.ts" },
    copy: { "dist/index.html": "views/mainview/index.html", "dist/assets": "views/mainview/assets" },
    win: { bundleCEF: false },
  },
} satisfies ElectrobunConfig;
