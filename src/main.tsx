import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary.tsx";
import { FirebaseProvider } from "./contexts/FirebaseContext.tsx";
import { SocialAccountsProvider } from "./contexts/SocialAccountsContext.tsx";
import "./index.css";

window.addEventListener(
  "error",
  (event: ErrorEvent) => {
    if (
      event.message === "Script error." &&
      !event.filename &&
      event.lineno === 0 &&
      event.colno === 0 &&
      !event.error
    ) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  },
  true
);

createRoot(document.getElementById("root")!).render(
  <ErrorBoundary>
    <FirebaseProvider>
      <SocialAccountsProvider>
        <App />
      </SocialAccountsProvider>
    </FirebaseProvider>
  </ErrorBoundary>
);
