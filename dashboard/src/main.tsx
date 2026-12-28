import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ArmProvider } from "@/app/arm-context";
import { BundleProvider, useBundleState } from "@/app/bundle-context";
import { DropTarget, LoadFailure } from "@/app/open-bundle";
import { Frame, Shell } from "@/app/shell";
import { InspectorProvider } from "@/inspector/inspector-context";
import "@/app/settings";
import "@/styles/index.css";

function App() {
  const { bundle, opened, loading, failure } = useBundleState();
  return (
    <>
      {failure ? (
        <Frame>
          <LoadFailure />
        </Frame>
      ) : bundle ? (
        // A new key for each opened file: nothing of the previous bundle stays on screen or in memory.
        <ArmProvider key={opened}>
          <InspectorProvider>
            <Shell />
          </InspectorProvider>
        </ArmProvider>
      ) : (
        <Frame>
          <p role="status">{loading ? "Reading the bundle" : ""}</p>
        </Frame>
      )}
      <DropTarget />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BundleProvider>
      <App />
    </BundleProvider>
  </StrictMode>,
);
