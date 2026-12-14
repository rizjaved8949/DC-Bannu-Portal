// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

const appMode = process.env["NWD_APP_MODE"] ?? "prototype";
if (appMode !== "prototype" && appMode !== "live")
  throw new Error("NWD_APP_MODE must be prototype or live");

export default defineConfig({
  // Standalone builds emit Vercel's Build Output API. The Lovable wrapper
  // still selects its own managed preset when running in the Lovable editor.
  nitro: { preset: "vercel" },
  vite: {
    // Both previews can run together without replacing each other's optimized dependencies.
    cacheDir: appMode === "live" ? "node_modules/.vite-live" : "node_modules/.vite",
    define: { "import.meta.env.VITE_NWD_APP_MODE": JSON.stringify(appMode) },
    plugins:
      appMode === "live"
        ? [
            {
              name: "reject-preview-data-in-live-build",
              generateBundle(_options, bundle) {
                for (const chunk of Object.values(bundle)) {
                  if (chunk.type !== "chunk") continue;
                  for (const id of Object.keys(chunk.modules)) {
                    if (
                      this.environment.name === "client" &&
                      /\.server\.[cm]?[jt]sx?(?:\?|$)/.test(id)
                    ) {
                      this.error(
                        "A server-only module entered the live browser bundle. Deployment blocked.",
                      );
                    }
                    if (
                      /[\\/]src[\\/](?:data[\\/]|routes[\\/]|lib[\\/](?:app-state|workspace-storage))/.test(
                        id,
                      )
                    ) {
                      this.error(
                        "The live build imported public prototype data or routes. Deployment blocked.",
                      );
                    }
                  }
                }
              },
            },
          ]
        : [],
    optimizeDeps: {
      // use-sync-external-store's shim picks its implementation with a
      // conditional require(), so Vite cannot detect its named exports and
      // @tanstack/react-store fails to import useSyncExternalStoreWithSelector
      // at runtime, which breaks hydration in dev. Pre-bundling both resolves it.
      include: ["use-sync-external-store/shim/with-selector", "@tanstack/react-store"],
    },
  },
  tanstackStart: {
    // Keep the prototype's source data out of ALL live client assets, not just the UI.
    ...(appMode === "live"
      ? {
          router: {
            entry: "live/router",
            routesDirectory: "live/routes",
            generatedRouteTree: "live/routeTree.gen.ts",
          },
        }
      : {}),
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
});
