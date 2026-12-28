import { defineConfig } from "cf/config";

// Static assets only: the game runs entirely in the browser.
export default defineConfig(({ mode }) => {
  const staging = mode === "staging";
  return {
    worker: {
      name: staging ? "actual-gameplay-staging" : "actual-gameplay",
      compatibilityDate: "2026-10-19",
      workersDev: staging,
      domains: staging ? [] : ["actual-gameplay.tannerwj.com"],
    },
  };
});
