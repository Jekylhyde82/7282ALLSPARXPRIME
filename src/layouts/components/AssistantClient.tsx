import React, { useState, useEffect } from "react";
import AIInput from "./AIInput";
import ProgramCard from "./ProgramCard";
import LoadingIndicator from "./LoadingIndicator";
import StarCTADialog from "./StarCTADialog";
import { useStarCTA } from "./useStarCTA";
import {
  runAllsparxPrimeTask,
  type AllsparxTaskEvidence,
} from "@/lib/allsparxPrime/runtime";
import {
  getAuthAccessToken,
  restoreAuthSession,
  signInWithPassword,
  signOut,
  signUpWithPassword,
} from "@/lib/allsparxPrime/auth";
import type { ProviderPreference } from "@/lib/allsparxPrime/providers";

interface Program {
  id: string;
  slug?: string;
  collection: string;
  data: {
    title: string;
    intro: string;
    max_value: number;
    value_type: string;
    currency: string;
    status: "Active" | "Discontinued" | "Beta" | "Upcoming";
    tags: string[];
    url: string;
    provider_slug: string;
    tiers: Array<{
      effort_level: number;
    }>;
  };
}

interface Provider {
  id: string;
  slug?: string;
  collection: string;
  data: {
    title?: string;
    slug: string;
    color: string;
    logo?: string;
    website?: string;
  };
}

interface AssistantClientProps {
  allPrograms: Program[];
  allProviders: Provider[];
}

export default function AssistantClient({
  allPrograms,
  allProviders,
}: AssistantClientProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [summary, setSummary] = useState("");
  const [runtimeEvidence, setRuntimeEvidence] =
    useState<AllsparxTaskEvidence | null>(null);
  const [matchedPrograms, setMatchedPrograms] = useState<Program[]>([]);
  const [prompt, setPrompt] = useState("");
  const [hasProcessedUrlPrompt, setHasProcessedUrlPrompt] = useState(false);
  const supabaseUrl = import.meta.env.PUBLIC_SUPABASE_URL ?? "";
  const publishableKey = import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";
  const gatewayUrl = import.meta.env.PUBLIC_ALLSPARX_GATEWAY_URL ?? "";
  const configuredProvider = import.meta.env.PUBLIC_ALLSPARX_PROVIDER ?? "auto";
  const [authReady, setAuthReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [providerPreference, setProviderPreference] = useState<ProviderPreference>(
    ["auto", "openai", "anthropic", "google", "ollama"].includes(configuredProvider)
      ? configuredProvider as ProviderPreference
      : "auto",
  );
  const { shouldShow, triggerStarCTA, closeStarCTA } = useStarCTA();

  useEffect(() => {
    let active = true;
    const restore = async () => {
      if (!supabaseUrl || !publishableKey) {
        if (active) {
          setAuthMessage("Ask AI authentication is not configured for this deployment.");
          setAuthReady(true);
        }
        return;
      }
      try {
        const token = await restoreAuthSession(supabaseUrl, publishableKey);
        if (active) setIsAuthenticated(Boolean(token));
      } catch (restoreError) {
        if (active) setAuthMessage(restoreError instanceof Error ? restoreError.message : "Could not restore your sign-in session.");
      } finally {
        if (active) setAuthReady(true);
      }
    };
    void restore();
    return () => { active = false; };
  }, []);

  // Restore cached results on mount
  useEffect(() => {
    const cached = sessionStorage.getItem("ai-assistant-results");
    if (cached) {
      try {
        const {
          prompt: cachedPrompt,
          summary: cachedSummary,
          programIds,
        } = JSON.parse(cached);
        setPrompt(cachedPrompt);
        setSummary(cachedSummary);

        // Restore matched programs from IDs
        const matched = programIds
          .map((id: string) => allPrograms.find((p) => p.id === id))
          .filter((p: Program | undefined): p is Program => p !== undefined);
        setMatchedPrograms(matched);
      } catch (e) {
        console.error("Failed to restore cached results:", e);
      }
    }
  }, []);

  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    const urlPrompt = urlParams.get("prompt");

    if (urlPrompt && !hasProcessedUrlPrompt) {
      setPrompt(urlPrompt);
      setHasProcessedUrlPrompt(true);

      // Clear the URL parameter immediately to prevent re-processing
      const newUrl = new URL(window.location.href);
      newUrl.searchParams.delete("prompt");
      window.history.replaceState({}, "", newUrl.toString());

      handleAPICall(urlPrompt);
    }
  }, [hasProcessedUrlPrompt]);

  const handleSignIn = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!supabaseUrl || !publishableKey) {
      setAuthMessage("Ask AI authentication is not configured for this deployment.");
      return;
    }
    setAuthBusy(true);
    setAuthMessage("");
    try {
      await signInWithPassword(authEmail, authPassword, supabaseUrl, publishableKey);
      setIsAuthenticated(true);
      setAuthPassword("");
      setAuthMessage("Signed in successfully.");
    } catch (authError) {
      setAuthMessage(authError instanceof Error ? authError.message : "Sign-in failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignUp = async () => {
    if (!supabaseUrl || !publishableKey) {
      setAuthMessage("Ask AI authentication is not configured for this deployment.");
      return;
    }
    setAuthBusy(true);
    setAuthMessage("");
    try {
      const token = await signUpWithPassword(authEmail, authPassword, supabaseUrl, publishableKey);
      setIsAuthenticated(Boolean(token));
      setAuthPassword("");
      setAuthMessage(token
        ? "Account created and signed in."
        : "Account created. Check your email to confirm the account, then sign in.");
    } catch (authError) {
      setAuthMessage(authError instanceof Error ? authError.message : "Account creation failed.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (supabaseUrl && publishableKey) await signOut(supabaseUrl, publishableKey);
    setIsAuthenticated(false);
    setAuthPassword("");
    setSummary("");
    setRuntimeEvidence(null);
    setMatchedPrograms([]);
    sessionStorage.removeItem("ai-assistant-results");
    setAuthMessage("You have been signed out.");
  };

  const handleAPICall = async (inputPrompt: string) => {
    setIsLoading(true);
    setError("");
    setSummary("");
    setRuntimeEvidence(null);
    setMatchedPrograms([]);

    try {
      if (!supabaseUrl || !publishableKey) {
        throw new Error("Ask AI authentication is not configured for this deployment.");
      }
      const accessToken = await getAuthAccessToken(supabaseUrl, publishableKey);
      if (!accessToken) {
        setIsAuthenticated(false);
        throw new Error("Sign in before starting an ALLSPARX PRIME task.");
      }
      if (!gatewayUrl) {
        throw new Error("Ask AI is not configured. Set PUBLIC_ALLSPARX_GATEWAY_URL to the approved HTTPS gateway endpoint.");
      }
      const catalogTitles = allPrograms
        .filter((program) => ["Active", "Beta", "Upcoming"].includes(program.data.status))
        .map((program) => program.data.title);
      const apiResponse = await runAllsparxPrimeTask(
        inputPrompt,
        gatewayUrl,
        providerPreference,
        accessToken,
        catalogTitles,
      );

      setSummary(apiResponse.summary);
      setRuntimeEvidence(apiResponse.evidence);

      // Find programs by title from the collection
      if (apiResponse.programs.length > 0) {
        const matched = apiResponse.programs
          .map((program: { title: string }) => {
            return allPrograms.find((p) => p.data.title === program.title);
          })
          .filter((p): p is Program => p !== undefined);
        setMatchedPrograms(matched);

        // Cache results in sessionStorage
        sessionStorage.setItem(
          "ai-assistant-results",
          JSON.stringify({
            prompt: inputPrompt,
            summary: apiResponse.summary,
            programIds: matched.map((p) => p.id),
          }),
        );
      }

      // Trigger star CTA after successful response
      triggerStarCTA();
    } catch (err) {
      console.error("Error fetching data:", err);
      setError(
        err instanceof Error
          ? err.message
          : "AI can't handle this right now. Please try again later.",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (value: string) => {
    setPrompt(value);

    // Don't update URL with prompt parameter to avoid re-processing
    // Just call the API directly
    await handleAPICall(value);
  };

  return (
    <>
      {/* AI Input Section - Full width but with max-width for the input */}
      <div className="container">
        <div className="max-w-3xl mx-auto mb-8 mt-8">
          {!authReady ? (
            <p className="text-center text-sm text-gray-500" role="status">Restoring your sign-in session…</p>
          ) : !isAuthenticated ? (
            <form onSubmit={handleSignIn} className="rounded-xl border border-gray-200 dark:border-gray-700 p-6 space-y-4">
              <h2 className="text-xl font-semibold text-center">Sign in to Ask AI</h2>
              <label className="block text-sm">
                Email
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={authEmail}
                  onChange={(event) => setAuthEmail(event.target.value)}
                  className="mt-1 w-full rounded-md border border-gray-300 dark:border-gray-600 bg-transparent px-3 py-2"
                />
              </label>
              <label className="block text-sm">
                Password
                <input
                  type="password"
                  autoComplete="current-password"
                  minLength={8}
                  required
                  value={authPassword}
                  onChange={(event) => setAuthPassword(event.target.value)}
                  className="mt-1 w-full rounded-md border border-gray-300 dark:border-gray-600 bg-transparent px-3 py-2"
                />
              </label>
              <div className="flex flex-wrap justify-center gap-3">
                <button type="submit" disabled={authBusy} className="btn bg-primary text-white px-5 py-2 rounded-md disabled:opacity-50">
                  {authBusy ? "Please wait…" : "Sign in"}
                </button>
                <button type="button" onClick={handleSignUp} disabled={authBusy} className="btn border border-gray-400 px-5 py-2 rounded-md disabled:opacity-50">
                  Create account
                </button>
              </div>
              {authMessage && <p className="text-center text-sm" role="status">{authMessage}</p>}
            </form>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <label className="text-sm flex items-center gap-2">
                  Provider
                  <select
                    value={providerPreference}
                    onChange={(event) => setProviderPreference(event.target.value as ProviderPreference)}
                    className="rounded-md border border-gray-300 dark:border-gray-600 bg-transparent px-2 py-1"
                  >
                    <option value="auto">Automatic</option>
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="google">Google</option>
                    <option value="ollama">Ollama</option>
                  </select>
                </label>
                <button type="button" onClick={handleSignOut} className="text-sm underline">Sign out</button>
              </div>
              <AIInput onSubmit={handleSubmit} loading={isLoading} />
              <p className="text-xs text-gray-500 dark:text-gray-400 text-center mt-2">
                ⏱️ I usually respond within 30 seconds - hang tight!
              </p>
            </>
          )}
        </div>
      </div>

      <section className="section-sm">
        <div className="container">
          {/* Error message container */}
          {error && (
            <div
              id="error-message"
              className="text-center py-6 px-6 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-lg mb-6 animate-fade-in"
            >
              <div className="py-2">{error}</div>
              <div className="mt-4 flex flex-col sm:flex-row gap-3 justify-center">
                <button
                  onClick={() => prompt && handleAPICall(prompt)}
                  className="btn bg-primary text-white px-6 py-2 rounded-md inline-flex items-center gap-2 hover:bg-opacity-90"
                  disabled={isLoading}
                >
                  <span className="leading-none self-center">Try Again</span>
                </button>
                <a
                  href="/providers"
                  className="btn border border-gray-600 text-gray-700 dark:text-gray-300 px-6 py-2 rounded-md hover:bg-gray-100 dark:hover:bg-gray-800 inline-flex items-center gap-2"
                >
                  <span className="leading-none self-center">
                    Explore Deals
                  </span>
                  <span className="leading-none self-center ml-1">→</span>
                </a>
              </div>
            </div>
          )}

          {/* Loading state */}
          {isLoading && <LoadingIndicator />}

          {/* Results container */}
          {!isLoading && (summary || matchedPrograms.length > 0) && (
            <div id="results-container" className="animate-fade-in">
              {/* Summary - Full width but readable */}
              {summary && (
                <div
                  className="mb-10 prose prose-lg dark:prose-invert max-w-5xl mx-auto bg-white/50 dark:bg-gray-800/50 backdrop-blur-sm rounded-xl p-6 border border-gray-200/50 dark:border-gray-700/50"
                  data-summary
                >
                  <p
                    id="summary-container"
                    className="whitespace-pre-wrap break-words"
                  >
                    {summary}
                  </p>
                </div>
              )}

              {runtimeEvidence && (
                <p
                  className="mb-6 text-center text-xs text-gray-500 dark:text-gray-400"
                  role="status"
                  data-syphon-evidence
                >
                  ALLSPARX PRIME · SYPHON task {runtimeEvidence.status.toLowerCase()} ·
                  request {runtimeEvidence.requestId} · independent verification pending
                </p>
              )}

              {/* Programs - Full width grid */}
              {matchedPrograms.length > 0 && (
                <div id="programs-container" className="animate-fade-in">
                  <h2 className="mb-6 text-2xl font-bold text-center">
                    Recommended Programs
                  </h2>
                  <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-3 auto-rows-fr">
                    {matchedPrograms.map((program, index) => (
                      <div
                        key={program.id}
                        className="animate-fade-in"
                        style={{ animationDelay: `${index * 100}ms` }}
                      >
                        <ProgramCard
                          program={program}
                          allProviders={allProviders}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* No results state */}
          {!isLoading &&
            prompt &&
            !error &&
            !summary &&
            matchedPrograms.length === 0 && (
              <div
                id="no-results"
                className="text-center py-12 animate-fade-in"
              >
                <div className="max-w-md mx-auto">
                  <h3 className="text-xl font-semibold mb-3">
                    No matching programs found
                  </h3>
                  <p className="text-gray-600 dark:text-gray-400 mb-6">
                    Try rephrasing your query or explore our full catalog of
                    deals.
                  </p>
                  <a
                    href="/providers"
                    className="btn bg-primary text-white px-6 py-3 rounded-md inline-flex items-center gap-2 hover:bg-opacity-90"
                  >
                    <span className="leading-none self-center">
                      Browse All Deals
                    </span>
                    <span className="leading-none self-center ml-1">→</span>
                  </a>
                </div>
              </div>
            )}

          {/* Empty state */}
          {!prompt && !isLoading && !error && (
            <div id="empty-state" className="text-center py-16 animate-fade-in">
              <div className="max-w-lg mx-auto">
                <h3 className="text-2xl font-semibold mb-4 text-gray-800 dark:text-white">
                  Ask me anything about cloud deals
                </h3>
                <p className="text-gray-600 dark:text-gray-400 mb-8">
                  I can help you find the perfect cloud credits, SaaS discounts,
                  and startup programs based on your specific needs.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
                  {[
                    "GPU credits in Europe for AI training",
                    "Free transactional email sending credits",
                    "Cheapest cloud storage for startups",
                    "Database hosting with 12 months free",
                    "CDN credits for media streaming",
                    "Kubernetes hosting for early stage startups",
                    "Free monitoring tools for production apps",
                    "Video transcoding credits for content creators",
                    "Analytics platforms with startup discounts",
                    "API gateway credits for microservices",
                  ].map((example, index) => (
                    <button
                      key={index}
                      onClick={() => handleSubmit(example)}
                      className="p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors text-sm text-gray-700 dark:text-gray-300 hover:border-primary"
                    >
                      "{example}"
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Star CTA Dialog */}
      <StarCTADialog show={shouldShow} onClose={closeStarCTA} />
    </>
  );
}
