import { lazy, Suspense } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Route, Routes } from "react-router-dom";
import { Toaster } from "@/components/ui/sonner";
import { ThemeProvider } from "@/components/ThemeProvider";
import Index from "./pages/Index.tsx";
import NotFound from "./pages/NotFound.tsx";

// Nur der oeffentliche Linktree wird eifrig geladen. Alles andere haengt an
// Routen, die die meisten Besucher nie aufrufen - und landete vorher trotzdem
// im Haupt-Bundle, das damit ~110 kB groesser war als noetig.
const Admin = lazy(() => import("./pages/Admin.tsx"));
const Auth = lazy(() => import("./pages/Auth.tsx"));
const V2 = lazy(() => import("./pages/v2/V2.tsx")); // Showcase mit Three.js + GSAP

const queryClient = new QueryClient();

const lazyRoute = (element: React.ReactNode) => (
  <Suspense fallback={null}>{element}</Suspense>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <Toaster />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/v2" element={lazyRoute(<V2 />)} />
          <Route path="/admin" element={lazyRoute(<Admin />)} />
          <Route path="/auth" element={lazyRoute(<Auth />)} />
          <Route path="/login" element={lazyRoute(<Auth />)} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
