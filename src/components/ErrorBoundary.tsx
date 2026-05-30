"use client";

import { Component, type ReactNode } from "react";

interface ErrorBoundaryProps {
  children: ReactNode;
  /**
   * Renderowane gdy dziecko zgłosi błąd. Może być statyczne lub funkcją
   * przyjmującą obiekt błędu (do prezentacji szczegółów).
   */
  fallback: ReactNode | ((error: Error) => ReactNode);
  /**
   * Etykieta używana w logu — pomaga zidentyfikować źródło w konsoli/Sentry.
   */
  label?: string;
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Lokalny Error Boundary do izolacji niepewnych komponentów (np. zewnętrznych
 * widgetów, embedów). Zapobiega temu, by jeden błąd zewnętrznej usługi (np.
 * `RefererNotAllowedMapError` z Google Maps) zwalał całe drzewo React.
 *
 * Dla błędów segmentowych (route-level) używaj plików `error.tsx` w `app/`.
 * Ten komponent jest dla błędów *poniżej* poziomu segmentu.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error): void {
    if (process.env.NODE_ENV !== "production") {
      console.error(`[ErrorBoundary${this.props.label ? ` · ${this.props.label}` : ""}]`, error);
    }
  }

  render(): ReactNode {
    if (this.state.error) {
      const { fallback } = this.props;
      return typeof fallback === "function" ? fallback(this.state.error) : fallback;
    }
    return this.props.children;
  }
}
