import { bindings, defineConfig } from "cf/config";

export default defineConfig(({ mode }) => {
  const staging = mode === "staging";
  return {
    worker: {
      name: staging ? "actual-gameplay-staging" : "actual-gameplay",
      entrypoint: "src/worker.js",
      compatibilityDate: "2026-10-19",
      workersDev: staging,
      domains: staging ? [] : ["actual-gameplay.tannerwj.com"],
      assets: { runWorkerFirst: ["/api/*"] },
      env: {
        ASSETS: bindings.assets(),
        DB: bindings.d1({
          id: staging ? "0830ab38-3772-4343-891d-e0a8957f61a9" : "a16337bb-447f-49da-93a1-9fc010186679",
          name: staging ? "actual-gameplay-staging" : "actual-gameplay",
        }),
        LIMIT: bindings.rateLimit({ namespace: staging ? "7302" : "7301", simple: { limit: 40, period: 60 } }),
      },
      observability: { enabled: true },
    },
  };
});
