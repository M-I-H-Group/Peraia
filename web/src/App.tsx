import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown, ArrowUpRight, Brain, Check, ChevronDown, CircleHelp, Clock3,
  Heart, LogOut, Menu, MessageCircle, Moon, MoreHorizontal, Plus, Send,
  Settings2, ShieldCheck, Sparkles, SquarePen, Sun, UserRound, X, Zap, Eye, EyeOff,
} from "lucide-react";
import PeraiaMascot from "./PeraiaMascot";

const API = (import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? "http://localhost:8091" : "/api")).replace(/\/$/, "");
const MODEL_LABEL = "Google Gemini";
const GOOGLE_MODEL_PRIORITY = [
  "gemini-3.5-flash-lite",
  "gemini-3.1-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.7-flash",
  "gemini-3.6-flash",
  "gemini-3.5-flash",
  "gemini-helium",
  "gemini-3-flash-preview",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
];

type ResolvedGoogleModel = { puterId: string; storageId: string; name: string };

async function resolveGoogleModels(puter: NonNullable<Window["puter"]>): Promise<ResolvedGoogleModel[]> {
  // Use Puter's documented all-model catalogue. Provider labels differ between
  // services (for example, the Google service can be exposed as "googlesvg"),
  // so do not gate discovery on a hard-coded listModelProviders() label.
  const models = await puter.ai.listModels();
  if (!Array.isArray(models)) {
    throw new Error("Puter returned an invalid AI model catalogue. Refresh the page and retry.");
  }

  const isDirectGoogleGemini = (model: typeof models[number]) => {
    const identifiers = [model.id, model.puterId, ...(model.aliases || [])]
      .filter(Boolean).map(value => String(value).toLowerCase());
    const hasGemini = identifiers.some(value => value.includes("gemini"));
    if (!hasGemini) return false;

    const qualified = String(model.puterId || "");
    const colon = qualified.indexOf(":");
    if (colon >= 0) {
      const service = qualified.slice(0, colon).toLowerCase();
      const route = qualified.slice(colon + 1).toLowerCase();
      const routeProvider = route.split("/")[0];
      // Reject OpenRouter/other aggregators even when they alias a Google model.
      return /^(?:google|googlesvg|google-ai-studio)$/i.test(service) &&
        /^(?:google|googlesvg)$/i.test(routeProvider);
    }

    const provider = String(model.provider || "").toLowerCase();
    const hasGoogleModelId = identifiers.some(value =>
      value.startsWith("google/gemini/") ||
      value.startsWith("google/gemini-") ||
      value.startsWith("google:gemini/")
    );
    return /^(?:google|googlesvg|google-ai-studio)$/i.test(provider) || hasGoogleModelId;
  };

  const geminiModels = models.filter(model => {
    if (!model.puterId || !isDirectGoogleGemini(model)) return false;
    const textInput = model.modalities?.input;
    return !Array.isArray(textInput) || textInput.includes("text");
  });

  const matches = (model: typeof geminiModels[number], slug: string) => {
    const identifiers = [model.id, model.puterId, ...(model.aliases || [])]
      .filter(Boolean).map(value => String(value).toLowerCase());
    return identifiers.some(value =>
      value === slug || value.endsWith("/" + slug) || value.endsWith(":" + slug)
    );
  };
  const ordered = [
    ...GOOGLE_MODEL_PRIORITY
      .map(slug => geminiModels.find(model => matches(model, slug)))
      .filter((model): model is typeof geminiModels[number] => Boolean(model)),
    ...geminiModels,
  ];

  const seen = new Set<string>();
  const resolved: ResolvedGoogleModel[] = [];
  for (const model of ordered) {
    const puterId = String(model.puterId || "");
    if (!puterId || seen.has(puterId)) continue;
    seen.add(puterId);

    const qualifiedPath = puterId.includes(":") ? puterId.slice(puterId.indexOf(":") + 1) : "";
    const id = String(model.id || qualifiedPath || puterId);
    const modelPath = id.includes("/") ? id.slice(id.lastIndexOf("/") + 1) : id;
    const storageId = id.toLowerCase().startsWith("google/")
      ? id
      : "google/" + modelPath;

    resolved.push({
      puterId,
      storageId,
      name: model.name || id,
    });
  }

  if (!resolved.length) {
    throw new Error("Puter's model catalogue did not return a directly served Google Gemini chat model for the connected account. Reconnect the intended Puter account, then retry.");
  }
  return resolved;
}


type User = { id: string; email: string; profile: Profile; onboarding?: { completed?: boolean; step?: number; answers?: any } };
type Profile = {
  name: string; language: string; interests: string[]; communicationStyle: string;
  companionshipGoals: string; notifications: boolean; proactiveCheckIns: boolean;
  quietHours: string; quietMode: boolean; meetingMode: boolean; studyMode: boolean; sleepMode: boolean;
  personalization: { lifeStage?: string; occupation?: string; about?: string; favoriteTopics?: string[]; companionStyle?: string; onboarding?: Partial<OnboardingAnswers> };
};
type Message = { id: string; role: "user" | "peraia"; text: string; time: string; provider?: string };
type Memory = { id: string; type: string; text: string; importance?: number; confidence?: number };
type OnboardingAnswers = {
  name: string; age: string; language: string; interests: string[];
  occupation: string; dailyContext: string; availability: string; duration: string;
  bedtime: string; goals: string[]; mood: string; responseLength: string;
  companionStyle: "friend" | "romantic" | "mentor" | "listener";
};
const initialOnboardingAnswers: OnboardingAnswers = {
  name: "", age: "", language: "English", interests: [], occupation: "",
  dailyContext: "", availability: "", duration: "15 minutes", bedtime: "22:00",
  goals: [], mood: "Okay", responseLength: "Balanced", companionStyle: "friend",
};
type Conversation = { id: string; title: string; updatedAt: string };

const emptyProfile: Profile = {
  name: "", language: "English", interests: [], communicationStyle: "Warm and natural",
  companionshipGoals: "A steady, thoughtful companion",
  notifications: true, proactiveCheckIns: true, quietHours: "22:00-07:00",
  quietMode: false, meetingMode: false, studyMode: false, sleepMode: false,
  personalization: { companionStyle: "friend", favoriteTopics: [] },
};

async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set("Content-Type", "application/json");
  headers.set("X-Peraia-Client", "web");
  const response = await fetch(`${API}${path}`, {
    ...options, headers, credentials: "include",
  });
  const raw = await response.text();
  let data: any = {};
  try { data = raw ? JSON.parse(raw) : {}; } catch { /* non-JSON response */ }
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  return data as T;
}

function timeLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

let localPuterRequestActive = false;
const PUTER_REQUEST_LOCK = "peraia:puter-gemini-request";
const PUTER_MIN_REQUEST_GAP_MS = 1_000;

async function withPuterRequestGuard<T>(request: () => Promise<T>): Promise<T> {
  const execute = async () => {
    if (localPuterRequestActive) {
      throw new Error("A Gemini response is already running in this tab. Please wait for it to finish.");
    }
    localPuterRequestActive = true;
    try {
      let lastRequestAt = 0;
      try {
        lastRequestAt = Number(window.localStorage.getItem(PUTER_REQUEST_LOCK) || 0);
      } catch {
        // Storage may be disabled; the Web Lock still serializes supported browsers.
      }
      const waitMs = Math.max(0, PUTER_MIN_REQUEST_GAP_MS - (Date.now() - lastRequestAt));
      if (waitMs > 0) await new Promise<void>(resolve => window.setTimeout(resolve, waitMs));
      try {
        window.localStorage.setItem(PUTER_REQUEST_LOCK, String(Date.now()));
      } catch {
        // Rate limiting is still enforced by Puter when browser storage is unavailable.
      }
      return await request();
    } finally {
      localPuterRequestActive = false;
    }
  };

  // The exclusive origin-wide lock also prevents two Peraia tabs from generating
  // at the same time. A one-second minimum gap stays well below Puter's free-tier
  // rolling-window limit; Puter remains the authoritative quota enforcer.
  if (navigator.locks?.request) {
    return navigator.locks.request(
      PUTER_REQUEST_LOCK,
      { mode: "exclusive", ifAvailable: true },
      lock => {
        if (!lock) {
          throw new Error("Another Peraia tab is using Gemini. Wait for that response to finish, then try again.");
        }
        return execute();
      },
    );
  }
  return execute();
}

function friendlyPuterError(error: unknown): string {
  const raw = error instanceof Error
    ? error.message
    : String((error as { message?: unknown; code?: unknown } | null)?.message || error || "Puter request failed.");
  const detail = raw.toLowerCase();
  if (/(402|insufficient_funds|subscription_required|credit.*(empty|spent|limit)|quota.*(exhaust|limit))/.test(detail)) {
    return "Your Puter AI allowance is exhausted or this model request requires a paid plan. Check your Puter account's usage or plan, then retry. Peraia will not switch to another model provider.";
  }
  if (/(429|too_many_requests|upstream_rate_limited|rate.?limit|concurrent.?request)/.test(detail)) {
    return "Puter is rate-limiting this account right now. Wait a little before sending another message. Peraia allows only one Gemini generation at a time in this browser and spaces requests apart.";
  }
  if (/(401|403|unauthorized|not_signed_in|authentication)/.test(detail)) {
    return "Your Puter authorization may have expired. Reconnect your Puter account, then try again.";
  }
  return raw;
}


function App() {
  const [user, setUser] = useState<User | null>(null);
  const [setupRequired, setSetupRequired] = useState(false);
  const [setupName, setSetupName] = useState("");
  const [setupLanguage, setSetupLanguage] = useState("English");
  const [setupInterests, setSetupInterests] = useState("");
  const [setupPersona, setSetupPersona] = useState("friend");
  const [setupBusy, setSetupBusy] = useState(false);
  const [setupStep, setSetupStep] = useState(1);
  const [setupAnswers, setSetupAnswers] = useState<OnboardingAnswers>(initialOnboardingAnswers);
  const [currentMood, setCurrentMood] = useState("Calm");
  const [breathing, setBreathing] = useState(false);
  const [breathElapsed, setBreathElapsed] = useState(0);
  const [puterReady, setPuterReady] = useState(false);
  const [puterUser, setPuterUser] = useState<{ uuid: string; username?: string } | null>(null);
  const [puterConnecting, setPuterConnecting] = useState(false);
  const [checking, setChecking] = useState(true);
  const [mode, setMode] = useState<"login" | "register">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [streamingText, setStreamingText] = useState("");
  const [pageError, setPageError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [mobileSidebar, setMobileSidebar] = useState(false);
  const [trainingConsent, setTrainingConsent] = useState(false);
  const [trainingBusy, setTrainingBusy] = useState(false);
  const [proactive, setProactive] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const userProfile = user?.profile || emptyProfile;

  const refreshPuter = useCallback(async () => {
    const p = window.puter;
    if (!p) { setPuterReady(false); return; }
    setPuterReady(true);
    if (!p.auth.isSignedIn()) { setPuterUser(null); return; }
    try {
      const identity = await p.auth.getUser();
      if (!identity?.uuid) throw new Error("Puter did not return a stable account identifier.");
      const status = await api<{ linked: boolean; hasLink: boolean }>("/puter-link/verify", {
        method: "POST", body: JSON.stringify({ uuid: identity.uuid }),
      });
      if (status.linked) {
        setPuterUser(identity);
        return;
      }
      if (!status.hasLink) {
        await api("/puter-link", { method: "PUT", body: JSON.stringify({ uuid: identity.uuid, username: identity.username || "" }) });
        setPuterUser(identity);
        return;
      }
      setPuterUser(null);
      setPageError("This Peraia account is linked to a different Puter account. Use “Switch Puter account” to reconnect the intended account.");
    } catch (error) {
      setPuterUser(null);
      setPageError(error instanceof Error ? error.message : "Unable to verify your Puter account.");
    }
  }, []);

  const loadWorkspace = useCallback(async () => {
    const me = await api<{ user: User }>("/me");
    const normalizedProfile = {
      ...emptyProfile,
      ...me.user.profile,
      personalization: { ...emptyProfile.personalization, ...me.user.profile?.personalization },
    };
    setUser({ ...me.user, profile: normalizedProfile });
    const savedOnboarding = normalizedProfile.personalization?.onboarding || me.user.onboarding?.answers?.personalization?.onboarding || {};
    setSetupAnswers({
      ...initialOnboardingAnswers,
      ...savedOnboarding,
      name: savedOnboarding.name || normalizedProfile.name || "",
      language: savedOnboarding.language || normalizedProfile.language || "English",
      interests: savedOnboarding.interests || normalizedProfile.interests || [],
      companionStyle: savedOnboarding.companionStyle || normalizedProfile.personalization?.companionStyle || "friend",
    });
    setSetupStep(Math.min(8, Math.max(1, Number(me.user.onboarding?.step || 1))));
    setSetupRequired(!me.user.onboarding?.completed);
    const list = await api<{ conversations: Conversation[] }>("/conversations");
    const current = list.conversations[0] || null;
    setConversation(current);
    if (current) {
      const history = await api<{ messages: Message[] }>(`/conversations/${encodeURIComponent(current.id)}/messages`);
      setMessages(history.messages || []);
    } else setMessages([]);
    const [memoryResult, trainingResult, settingsResult] = await Promise.all([
      api<{ memories: Memory[] }>("/memory"),
      api<{ enabled: boolean }>("/training/consent"),
      api<{ settings: { proactiveMessages?: boolean } }>("/settings"),
    ]);
    setMemories(memoryResult.memories || []);
    setTrainingConsent(Boolean(trainingResult.enabled));
    setProactive(settingsResult.settings?.proactiveMessages !== false);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        await api("/me");
        if (!active) return;
        await loadWorkspace();
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setChecking(false);
      }
    })();
    return () => { active = false; };
  }, [loadWorkspace]);

  useEffect(() => {
    let active = true;
    let pollId: number | undefined;
    const inspectPuter = () => {
      if (!active || !window.puter) return;
      setPuterReady(true);
      if (pollId !== undefined) window.clearInterval(pollId);
      if (user) void refreshPuter();
    };
    inspectPuter();
    pollId = window.setInterval(inspectPuter, 250);
    return () => {
      active = false;
      if (pollId !== undefined) window.clearInterval(pollId);
    };
  }, [user, refreshPuter]);

  useEffect(() => {
    if (!breathing) return;
    const timer = window.setInterval(() => setBreathElapsed(value => value + 1), 1000);
    return () => window.clearInterval(timer);
  }, [breathing]);

  useEffect(() => {
    if (breathing && breathElapsed >= 48) setBreathing(false);
  }, [breathing, breathElapsed]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, streamingText]);

  useEffect(() => {
    if (!user || !conversation?.id) return;
    const poll = window.setInterval(async () => {
      try {
        const response = await api<{ messages: Message[] }>(`/conversations/${encodeURIComponent(conversation.id)}/messages`);
        if (response.messages) setMessages(response.messages);
      } catch { /* best-effort background refresh */ }
    }, 45000);
    return () => window.clearInterval(poll);
  }, [user, conversation?.id]);

  async function authenticate() {
    setAuthError("");
    if (mode === "register" && password !== confirmPassword) {
      setAuthError("Your passwords do not match. Please check both fields.");
      return;
    }
    if (password.length < 8) {
      setAuthError("Use at least 8 characters for your password.");
      return;
    }
    setAuthBusy(true);
    try {
      const result = await api<{ user: User }>(`/auth/${mode === "login" ? "login" : "register"}`, {
        method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
      setUser(result.user);
      await loadWorkspace();
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : "Unable to sign in.");
    } finally { setAuthBusy(false); }
  }

  async function advanceSetup() {
    const a = setupAnswers;
    const validation: Record<number, string> = {
      1: !a.name.trim() ? "Please enter your name to continue." : "",
      2: !(Number(a.age) >= 13 && Number(a.age) <= 120) ? "Peraia is for people aged 13 and above. Please enter a valid age." : "",
      3: !a.language ? "Choose the language you would like to use." : "",
      4: !a.interests.length ? "Choose at least one thing you enjoy." : "",
      5: !a.occupation ? "Choose the option that best describes your day." : "",
      6: !a.availability || !a.duration || !a.bedtime ? "Choose your usual time, chat length and bedtime." : "",
      7: !a.goals.length || !a.mood || !a.responseLength ? "Choose at least one goal, your current mood and a reply style." : "",
    };
    if (validation[setupStep]) { setPageError(validation[setupStep]); return; }
    setPageError("");
    setSetupBusy(true);
    try {
      await api("/profile/onboarding", {
        method: "PATCH",
        body: JSON.stringify({
          step: setupStep,
          answers: {
            personalization: {
              ...userProfile.personalization,
              onboarding: a,
            },
          },
        }),
      });
      setSetupStep(step => Math.min(8, step + 1));
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to save your progress.");
    } finally {
      setSetupBusy(false);
    }
  }

  async function completeSetup() {
    if (!user) return;
    const name = setupAnswers.name.trim();
    if (!name) { setPageError("Please tell Peraia what to call you."); return; }
    const interests = [...new Set(setupAnswers.interests)].slice(0, 10);
    const companionStyle = Number(setupAnswers.age) < 18 && setupAnswers.companionStyle === "romantic"
      ? "friend"
      : setupAnswers.companionStyle;
    const profile: Profile = {
      ...user.profile,
      name,
      language: setupAnswers.language,
      interests,
      communicationStyle: setupAnswers.responseLength === "Short"
        ? "Concise and warm"
        : setupAnswers.responseLength === "Detailed"
          ? "Detailed, thoughtful and clear"
          : "Warm and natural",
      companionshipGoals: setupAnswers.goals.join(", ") || "A steady, thoughtful companion",
      personalization: {
        ...user.profile.personalization,
        occupation: setupAnswers.occupation,
        about: setupAnswers.dailyContext,
        favoriteTopics: interests,
        companionStyle,
        onboarding: { ...setupAnswers, companionStyle, interests, goals: setupAnswers.goals.slice(0, 8) },
      },
    };
    setSetupBusy(true);
    setPageError("");
    try {
      const result = await api<{ user: User }>("/profile", {
        method: "PUT",
        body: JSON.stringify({ profile }),
      });
      setUser(current => current ? {
        ...current,
        ...result.user,
        profile: {
          ...emptyProfile,
          ...result.user.profile,
          personalization: { ...emptyProfile.personalization, ...result.user.profile.personalization },
        },
      } : current);
      setSetupRequired(false);
    } catch (error) {
      setPageError(error instanceof Error ? error.message : "Unable to save your companion profile.");
    } finally {
      setSetupBusy(false);
    }
  }

  async function connectPuter(switchAccount = false) {
    setPageError("");
    setPuterConnecting(true);
    try {
      const p = window.puter;
      if (!p) throw new Error("Puter.js is still loading. Refresh the page and try again.");
      // Only an explicit account switch should force the account picker.
      // For first connection, reuse an existing Puter session or let Puter
      // create a temporary user when there is no session.
      if (switchAccount) {
        await p.auth.signIn({ request_auth: true });
      } else if (!p.auth.isSignedIn()) {
        await p.auth.signIn({ attempt_temp_user_creation: true });
      }

      const identity = await p.auth.getUser();
      if (!identity?.uuid) throw new Error("Puter did not return a stable account identifier.");
      // Explicit reconnect permits replacing this Peraia account's previous link,
      // but the database uniqueness constraint prevents sharing one Puter identity across Peraia users.
      await api("/puter-link", { method: "PUT", body: JSON.stringify({ uuid: identity.uuid, username: identity.username || "" }) });
      setPuterUser(identity);
    } catch (error) {
      setPuterUser(null);
      setPageError(error instanceof Error ? error.message : "Puter authorization was not completed.");
    } finally {
      setPuterConnecting(false);
    }
  }

  async function disconnectPuter() {
    try {
      await api("/puter-link", { method: "DELETE", body: "{}" });
      await window.puter?.auth.signOut();
      setPuterUser(null);
    } catch (error) { setPageError(error instanceof Error ? error.message : "Unable to disconnect Puter."); }
  }

  async function signOut() {
    try { await api("/auth/logout", { method: "POST", body: "{}" }); } catch { /* clear local UI either way */ }
    setUser(null); setMessages([]); setConversation(null); setMemories([]);
    setPuterUser(null);
    setPassword("");
  }

  async function sendMessage(messageOverride?: string) {
    const text = (messageOverride ?? input).trim();
    const p = window.puter;
    if (!text || sending || !user || !puterUser || !p) return;
    if (messageOverride === undefined) setInput(""); setSending(true); setStreamingText(""); setPageError("");
    const localUser: Message = { id: `web-${crypto.randomUUID()}`, role: "user", text, time: new Date().toISOString() };
    setMessages(current => [...current, localUser]);
    let prepared: any;
    try {
      prepared = await api("/puter-chat/prepare", {
        method: "POST",
        body: JSON.stringify({ message: text, clientMessageId: localUser.id, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }),
      });
      setConversation(prepared.conversation);
      if (prepared.safetyReply) {
        const safety: Message = { id: prepared.assistantMessageId, role: "peraia", text: prepared.safetyReply, time: prepared.assistantMessageTime || new Date().toISOString(), provider: "safety-policy" };
        setMessages(current => [...current.slice(0, -1), { ...localUser, id: prepared.userMessageId }, safety]);
        return;
      }
      const promptMessages = [
        { role: "system" as const, content: prepared.systemPrompt },
        ...(prepared.messages || []).map((item: any) => ({
          role: item.role === "peraia" || item.role === "assistant" ? "assistant" as const : "user" as const,
          content: String(item.text || item.content || ""),
        })),
      ];
      let activeModelId = "google/gemini";
      const answer = await withPuterRequestGuard(async () => {
        const googleModels = await resolveGoogleModels(p);
        let lastRoutingError: Error | null = null;

        for (const selectedModel of googleModels) {
          let generated = "";
          try {
            const stream = await p.ai.chat(promptMessages, false, {
              // The catalogue's puterId pins this request to the Google-serving
              // service that advertises the model. Puter cross-provider fallback
              // stays disabled; retries below only use this Google catalogue.
              model: selectedModel.puterId,
              fallback: false,
              stream: true,
              temperature: 0.78,
              max_tokens: 560,
            });
            for await (const part of stream) {
              if (part.type === "error") throw new Error(part.message || "Gemini returned a streaming error.");
              if (part.type === "text" && part.text) {
                generated += part.text;
                setStreamingText(generated);
              }
            }
            const result = generated.trim();
            if (!result) throw new Error("Gemini returned an empty response. Please try again.");
            activeModelId = selectedModel.storageId;
            return result;
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            const isModelRoutingError = /(not served by provider|model.*(?:not served|not found|not available)|unknown model|unsupported model)/i.test(message);
            if (!isModelRoutingError || generated.length > 0) throw error;
            lastRoutingError = error instanceof Error ? error : new Error(message);
          }
        }

        throw lastRoutingError || new Error("No currently served Google Gemini model was available to this Puter account.");
      });
      const completed = await api<{ assistantMessage: { id: string; text: string; time: string } }>("/puter-chat/complete", {
        method: "POST",
        body: JSON.stringify({
          conversationId: prepared.conversation.id,
          userMessageId: prepared.userMessageId,
          reply: answer,
          model: activeModelId,
        }),
      });
      const userRow: Message = { ...localUser, id: prepared.userMessageId };
      const assistantRow: Message = {
        id: completed.assistantMessage.id,
        role: "peraia",
        text: completed.assistantMessage.text,
        time: completed.assistantMessage.time,
        provider: activeModelId || MODEL_LABEL,
      };
      setMessages(current => [...current.filter(m => m.id !== localUser.id), userRow, assistantRow]);
      try { setMemories((await api<{ memories: Memory[] }>("/memory")).memories || []); } catch { /* memory refresh is non-critical */ }
    } catch (error) {
      setPageError(friendlyPuterError(error));
      // Keep the user message visible; it has already been saved by /prepare when that call succeeded.
    } finally {
      setSending(false); setStreamingText("");
      window.setTimeout(() => composerRef.current?.focus(), 30);
    }
  }

  async function savePersona(value: string) {
    if (!user) return;
    const next = { ...user.profile, personalization: { ...user.profile.personalization, companionStyle: value } };
    setSavingSettings(true);
    try {
      const result = await api<{ user: User }>("/profile", { method: "PUT", body: JSON.stringify({ profile: next }) });
      setUser(current => current ? { ...current, profile: { ...current.profile, ...result.user.profile } } : current);
    } catch (error) { setPageError(error instanceof Error ? error.message : "Unable to save persona."); }
    finally { setSavingSettings(false); }
  }

  async function updateTraining(enabled: boolean) {
    setTrainingBusy(true);
    try {
      await api("/training/consent", { method: "PUT", body: JSON.stringify({ enabled }) });
      setTrainingConsent(enabled);
    } catch (error) { setPageError(error instanceof Error ? error.message : "Unable to update training preference."); }
    finally { setTrainingBusy(false); }
  }

  async function updateProactive(enabled: boolean) {
    setSavingSettings(true);
    try {
      await api("/settings", { method: "PUT", body: JSON.stringify({ proactiveMessages: enabled }) });
      setProactive(enabled);
    } catch (error) { setPageError(error instanceof Error ? error.message : "Unable to update check-ins."); }
    finally { setSavingSettings(false); }
  }

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  }, []);

  if (checking) return <div className="boot"><div className="brand-mark">P</div><p>Preparing your space…</p></div>;

  if (!user) return (
    <main className="auth-shell reference-auth-shell">
      <section className="auth-panel reference-auth-panel">
        <form className="auth-card reference-auth-card" onSubmit={event => { event.preventDefault(); void authenticate(); }}>
          <div className="reference-brand"><span className="reference-brand-mark">p</span><span>peraia</span></div>
          <div className="reference-auth-heading">
            <span className="eyebrow dark">{mode === "login" ? "WELCOME BACK" : "YOUR SPACE STARTS HERE"}</span>
            <h2>{mode === "login" ? "Good to see you again." : "A little closer, every day."}</h2>
            <p className="muted">{mode === "login" ? "Sign in to continue your conversations and pick up right where you left off." : "One account for your conversations, memories and everything that makes your space yours."}</p>
          </div>
          <div className="auth-tabs reference-auth-tabs">
            <button type="button" className={mode === "register" ? "active" : ""} onClick={() => { setMode("register"); setAuthError(""); setConfirmPassword(""); }}>Create account</button>
            <button type="button" className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setAuthError(""); setConfirmPassword(""); }}>Sign in</button>
          </div>
          <label className="reference-field">Email address
            <input type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required />
          </label>
          <label className="reference-field">Password
            <span className="reference-password-wrap">
              <input type={passwordVisible ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} required />
              <button type="button" className="password-visibility" aria-label={passwordVisible ? "Hide password" : "Show password"} onClick={() => setPasswordVisible(value => !value)}>{passwordVisible ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
            </span>
          </label>
          {mode === "register" && <>
            <label className="reference-field">Confirm password
              <span className="reference-password-wrap">
                <input type={confirmVisible ? "text" : "password"} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Enter your password again" minLength={8} required />
                <button type="button" className="password-visibility" aria-label={confirmVisible ? "Hide confirmation" : "Show confirmation"} onClick={() => setConfirmVisible(value => !value)}>{confirmVisible ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
              </span>
            </label>
            <div className="reference-password-meta">
              <span>Password strength</span>
              <div className="reference-strength" aria-label={password.length >= 12 && /[A-Z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password) ? "Strong password" : password.length >= 8 ? "Fair password" : "Password too short"}>
                {[0,1,2,3].map(index => <i key={index} className={password.length >= (index === 0 ? 8 : index === 1 ? 10 : index === 2 ? 12 : 14) ? "filled" : ""}/>)}
              </div>
              <span>{password.length >= 14 && /[A-Z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password) ? "Strong" : password.length >= 8 ? "Keep it unique" : "8+ characters"}</span>
            </div>
          </>}
          {mode === "register" && confirmPassword && password !== confirmPassword && <div className="reference-inline-error">Passwords do not match yet.</div>}
          {authError && <div className="error-note" role="alert">{authError}</div>}
          <button className="primary-btn full reference-submit" type="submit" disabled={authBusy || !email.trim() || password.length < 8 || (mode === "register" && !confirmPassword)}>
            {authBusy ? "Opening your space…" : mode === "login" ? "Sign in to Peraia" : "Create my account"} <ArrowUpRight size={17}/>
          </button>
          <div className="auth-note reference-auth-note"><ShieldCheck size={14}/> Your Peraia account keeps your login, conversations and memories together.</div>
          <div className="reference-auth-legal">By continuing, you agree to use Peraia thoughtfully and keep your account secure.</div>
        </form>
      </section>
      <aside className="auth-art reference-auth-art">
        <div className="reference-art-glow reference-art-glow-one"/>
        <div className="reference-art-glow reference-art-glow-two"/>
        <div className="auth-brand reference-hero-brand"><span className="reference-brand-mark">p</span><span>peraia</span></div>
        <div className="reference-hero-content">
          <PeraiaMascot className="reference-auth-mascot"/>
          <span className="eyebrow">A LITTLE CLOSER</span>
          <h1>Talk. Feel heard.<br/><em>Grow at your pace.</em></h1>
          <p>A thoughtful companion for the little things, the big things, and everything in between.</p>
        </div>
        <div className="auth-foot reference-auth-foot"><span><ShieldCheck size={15}/> Private by design. Yours to shape.</span><span>PERAIA</span></div>
      </aside>
    </main>
  );

  if (user && setupRequired) return (
    <main className="reference-onboarding-shell">
      <section className="reference-onboarding-card">
        <div className="reference-onboarding-top">
          <div className="reference-brand"><span className="reference-brand-mark">p</span><span>peraia</span></div>
          <span className="reference-step-count">STEP {setupStep} OF 8</span>
        </div>
        <div className="reference-progress"><span style={{ width: `${setupStep / 8 * 100}%` }}/></div>
        <div className="reference-onboarding-mascot"><PeraiaMascot className="setup-mascot"/></div>
        <span className="eyebrow dark">LET'S MAKE THIS YOURS</span>
        <h1>{[
          "First, what’s your name?",
          "How old are you?",
          "What language feels natural?",
          "What do you enjoy?",
          "Tell me a little about your day.",
          "When do you have time?",
          "What would help most?",
          "Choose your companion.",
        ][setupStep - 1]}</h1>
        <p className="reference-onboarding-intro">{
          [
            "A name makes this space feel a little more personal.",
            "This helps us keep the experience age-appropriate.",
            "Peraia can meet you in the language you prefer.",
            "Pick a few things you would enjoy talking about.",
            "Share as much or as little as you like.",
            "We’ll use this to make check-ins feel considerate, never intrusive.",
            "There is no right answer. Choose what feels useful today.",
            "You can change your companion style at any time.",
          ][setupStep - 1]
        }</p>
        <div className="reference-step-content">
          {setupStep === 1 && (
            <label className="reference-onboarding-field">Your name
              <input autoFocus value={setupAnswers.name} onChange={e => setSetupAnswers(a => ({ ...a, name: e.target.value }))} maxLength={80} placeholder="What should I call you?" autoComplete="given-name"/>
            </label>
          )}
          {setupStep === 2 && (
            <label className="reference-onboarding-field">Your age
              <input autoFocus type="number" inputMode="numeric" min={13} max={120} value={setupAnswers.age} onChange={e => setSetupAnswers(a => ({ ...a, age: e.target.value }))} placeholder="Your age"/>
              <small>Peraia is designed for people aged 13 and above.</small>
            </label>
          )}
          {setupStep === 3 && (
            <div className="reference-choice-grid">
              {["English","नेपाली","हिन्दी","Español","日本語"].map(language => (
                <button type="button" key={language} className={setupAnswers.language === language ? "reference-choice active" : "reference-choice"} onClick={() => setSetupAnswers(a => ({ ...a, language }))}>{language}{setupAnswers.language === language && <Check size={15}/>}</button>
              ))}
            </div>
          )}
          {setupStep === 4 && (
            <div className="reference-chip-grid">
              {["Music","Movies","Books","Games","Travel","Food","Fitness","Art","Tech","Nature"].map(interest => (
                <button type="button" key={interest} className={setupAnswers.interests.includes(interest) ? "reference-chip active" : "reference-chip"} onClick={() => setSetupAnswers(a => ({ ...a, interests: a.interests.includes(interest) ? a.interests.filter(v => v !== interest) : [...a.interests, interest] }))}>
                  {interest}{setupAnswers.interests.includes(interest) && <Check size={14}/>}
                </button>
              ))}
            </div>
          )}
          {setupStep === 5 && (
            <>
              <div className="reference-choice-grid two">
                {["Student","Working","Both","Something else"].map(occupation => (
                  <button type="button" key={occupation} className={setupAnswers.occupation === occupation ? "reference-choice active" : "reference-choice"} onClick={() => setSetupAnswers(a => ({ ...a, occupation }))}>{occupation}{setupAnswers.occupation === occupation && <Check size={15}/>}</button>
                ))}
              </div>
              <label className="reference-onboarding-field">Anything about today you’d like to share? <span className="optional-label">OPTIONAL</span>
                <textarea value={setupAnswers.dailyContext} onChange={e => setSetupAnswers(a => ({ ...a, dailyContext: e.target.value }))} maxLength={600} rows={3} placeholder="A busy day, something exciting, or just how things have been…"/>
              </label>
            </>
          )}
          {setupStep === 6 && (
            <>
              <span className="reference-field-title">When do you usually have a moment?</span>
              <div className="reference-choice-grid three">
                {["Morning","Afternoon","Evening","Late night"].map(value => (
                  <button type="button" key={value} className={setupAnswers.availability === value ? "reference-choice active" : "reference-choice"} onClick={() => setSetupAnswers(a => ({ ...a, availability: value }))}>{value}{setupAnswers.availability === value && <Check size={15}/>}</button>
                ))}
              </div>
              <span className="reference-field-title">How long do you usually have?</span>
              <div className="reference-choice-grid three">
                {["5 minutes","15 minutes","30 minutes+"].map(value => (
                  <button type="button" key={value} className={setupAnswers.duration === value ? "reference-choice active" : "reference-choice"} onClick={() => setSetupAnswers(a => ({ ...a, duration: value }))}>{value}{setupAnswers.duration === value && <Check size={15}/>}</button>
                ))}
              </div>
              <label className="reference-onboarding-field">Usual bedtime
                <input type="time" value={setupAnswers.bedtime} onChange={e => setSetupAnswers(a => ({ ...a, bedtime: e.target.value }))}/>
              </label>
            </>
          )}
          {setupStep === 7 && (
            <>
              <span className="reference-field-title">What would feel helpful?</span>
              <div className="reference-chip-grid compact">
                {["Unwind","Feel heard","Stay motivated","Build habits","Just chat"].map(goal => (
                  <button type="button" key={goal} className={setupAnswers.goals.includes(goal) ? "reference-chip active" : "reference-chip"} onClick={() => setSetupAnswers(a => ({ ...a, goals: a.goals.includes(goal) ? a.goals.filter(v => v !== goal) : [...a.goals, goal] }))}>{goal}{setupAnswers.goals.includes(goal) && <Check size={14}/>}</button>
                ))}
              </div>
              <span className="reference-field-title">How are you feeling today?</span>
              <div className="reference-choice-grid four">
                {["Good","Okay","Stressed","Low"].map(mood => (
                  <button type="button" key={mood} className={setupAnswers.mood === mood ? "reference-choice active" : "reference-choice"} onClick={() => setSetupAnswers(a => ({ ...a, mood }))}>{mood}</button>
                ))}
              </div>
              <span className="reference-field-title">How do you like replies?</span>
              <div className="reference-choice-grid three">
                {["Short","Balanced","Detailed"].map(value => (
                  <button type="button" key={value} className={setupAnswers.responseLength === value ? "reference-choice active" : "reference-choice"} onClick={() => setSetupAnswers(a => ({ ...a, responseLength: value }))}>{value}</button>
                ))}
              </div>
            </>
          )}
          {setupStep === 8 && (
            <div className="reference-persona-grid">
              {[
                ["friend","Close friend","Warm, curious and gently playful.",Heart],
                ["romantic","Romantic companion","Affectionate and expressive, with healthy boundaries.",Sparkles],
                ["mentor","Mentor","Encouraging, thoughtful and practical.",Sun],
                ["listener","Calm listener","Patient, gentle and ready to listen.",Moon],
              ].map(([value,label,description,Icon]: any) => (
                <button type="button" key={value} disabled={value === "romantic" && Number(setupAnswers.age) < 18} className={setupAnswers.companionStyle === value ? "reference-persona active" : "reference-persona"} onClick={() => setSetupAnswers(a => ({ ...a, companionStyle: value }))}>
                  <Icon size={19}/><span><b>{label}</b><small>{description}{value === "romantic" && Number(setupAnswers.age) < 18 ? " Available from age 18." : ""}</small></span>{setupAnswers.companionStyle === value && <Check size={17}/>}
                </button>
              ))}
            </div>
          )}
        </div>
        {pageError && <div className="error-note" role="alert">{pageError}</div>}
        <div className="reference-onboarding-actions">
          <button type="button" className="reference-back-btn" onClick={() => { setPageError(""); setSetupStep(step => Math.max(1, step - 1)); }} disabled={setupStep === 1 || setupBusy}>Back</button>
          {setupStep < 8 ? (
            <button type="button" className="primary-btn reference-next-btn" disabled={setupBusy} onClick={() => void advanceSetup()}>{setupBusy ? "Saving…" : "Continue"} <ArrowUpRight size={17}/></button>
          ) : (
            <button type="button" className="primary-btn reference-next-btn" disabled={setupBusy} onClick={() => void completeSetup()}>{setupBusy ? "Saving your space…" : "Meet Peraia"} <ArrowUpRight size={17}/></button>
          )}
        </div>
        <div className="reference-onboarding-foot"><ShieldCheck size={14}/> Your answers stay within your private Peraia account. You can update them any time.</div>
      </section>
    </main>
  );


  return (
    <div className="reference-app-frame">
      <aside className={mobileSidebar ? "reference-chat-sidebar is-open" : "reference-chat-sidebar"}>
        <div className="reference-side-brand">
          <div className="reference-brand"><span className="reference-brand-mark">p</span><span>peraia</span></div>
          <button className="reference-mobile-close" aria-label="Close menu" onClick={() => setMobileSidebar(false)}><X size={18}/></button>
        </div>

        <div className="reference-profile-row">
          <div className="reference-user-avatar">{(user.profile.name || user.email).slice(0,1).toUpperCase()}</div>
          <div className="reference-profile-copy"><b>{user.profile.name || "Your space"}</b><span>{user.email}</span></div>
          <button className="reference-small-action" title="Sign out" onClick={signOut}><LogOut size={16}/></button>
        </div>

        <div className="reference-side-divider"/>
        <section className="reference-mood-panel">
          <div className="reference-side-label">A LITTLE CHECK-IN</div>
          <h3>How are you feeling?</h3>
          <p>No pressure to explain. Just choose what feels closest.</p>
          <div className="reference-mood-options">
            {[
              ["Good","☀"],["Calm","☁"],["Low","♡"],["Stressed","〰"],
            ].map(([mood,icon]) => (
              <button type="button" key={mood} className={currentMood === mood ? "reference-mood-choice active" : "reference-mood-choice"} onClick={() => setCurrentMood(mood)}>
                <span>{icon}</span>{mood}
              </button>
            ))}
          </div>
        </section>

        <section className="reference-breathe-card">
          <div className="reference-side-label">A MOMENT FOR YOU</div>
          <div className={breathing ? "reference-breathe-orb is-breathing" : "reference-breathe-orb"}>
            <div className="reference-breathe-orb-inner"><Heart size={21}/></div>
          </div>
          <div className="reference-breathe-copy">
            <b>{breathing ? (breathElapsed % 12 < 4 ? "Breathe in" : breathElapsed % 12 < 6 ? "Hold gently" : "Breathe out") : "Breathe with me"}</b>
            <span>{breathing ? "Easy does it. There’s no rush." : "A small pause can make room for a clearer moment."}</span>
          </div>
          <button type="button" className="reference-breathe-button" disabled={breathing} onClick={() => { setBreathElapsed(0); setBreathing(true); }}>
            {breathing ? `A gentle pause · ${Math.max(0, 48 - breathElapsed)}s` : "Start a breathing pause"} <ArrowUpRight size={15}/>
          </button>
          {breathing && <div className="reference-breathe-progress"><span style={{ width: `${Math.min(100, breathElapsed / 48 * 100)}%` }}/></div>}
        </section>

        <nav className="reference-side-nav" aria-label="Your Peraia space">
          <span className="reference-side-label">YOUR SPACE</span>
          <button type="button" className={memoryOpen ? "reference-nav-item active" : "reference-nav-item"} onClick={() => { setMemoryOpen(true); setSettingsOpen(false); setMobileSidebar(false); }}><Brain size={17}/> Memories <span>{memories.length}</span></button>
          <button type="button" className={settingsOpen ? "reference-nav-item active" : "reference-nav-item"} onClick={() => { setSettingsOpen(true); setMemoryOpen(false); setMobileSidebar(false); }}><Settings2 size={17}/> Companion settings</button>
          <button type="button" className="reference-nav-item" onClick={() => { setMemoryOpen(false); setSettingsOpen(false); setMobileSidebar(false); }}><MessageCircle size={17}/> Conversation</button>
        </nav>

        <div className="reference-side-footer">
          <div className="reference-provider-status">
            <span className={puterUser ? "reference-status-dot connected" : "reference-status-dot"}/>
            <div><b>Google Gemini</b><span>{puterUser ? "Connected and ready" : "Connect to chat with Peraia"}</span></div>
            <span className="reference-status-badge">{puterUser ? "ON" : "OFF"}</span>
          </div>
          <div className="reference-privacy-note"><ShieldCheck size={14}/> Your account and memories stay private to you.</div>
        </div>
      </aside>
      {mobileSidebar && <button className="reference-chat-scrim" aria-label="Close menu" onClick={() => setMobileSidebar(false)}/>}

      <main className="reference-chat-main">
        <header className="reference-chat-header">
          <div className="reference-chat-heading">
            <button className="reference-mobile-menu" aria-label="Open menu" onClick={() => setMobileSidebar(true)}><Menu size={19}/></button>
            <PeraiaMascot className="reference-header-mascot"/>
            <div><b>Peraia</b><span>A little closer, every day.</span></div>
          </div>
          <div className="reference-chat-header-actions">
            <span className="reference-ai-label"><span className={puterUser ? "reference-status-dot connected" : "reference-status-dot"}/>{puterUser ? "AI connected" : "AI not connected"}</span>
            <button type="button" className="reference-header-icon" title="Memories" onClick={() => { setMemoryOpen(true); setSettingsOpen(false); }}><Brain size={17}/></button>
            <button type="button" className="reference-header-icon" title="Settings" onClick={() => { setSettingsOpen(true); setMemoryOpen(false); }}><Settings2 size={17}/></button>
          </div>
        </header>

        {memoryOpen ? (
          <section className="reference-chat-page">
            <div className="reference-page-heading">
              <div><span className="eyebrow dark">WHAT PERAIA REMEMBERS</span><h1>Your memories</h1><p>Useful details are brought back when they matter. You can review them here.</p></div>
              <button type="button" className="reference-page-close" onClick={() => setMemoryOpen(false)} aria-label="Back to conversation"><X size={18}/></button>
            </div>
            <div className="reference-memory-grid">
              {memories.length ? memories.map(memory => (
                <article className="reference-memory-card" key={memory.id}>
                  <span>{memory.type.replaceAll("_"," ")}</span><p>{memory.text}</p><small>Importance {Math.round((memory.importance || 0.5) * 100)}%</small>
                </article>
              )) : (
                <div className="reference-empty-memory"><PeraiaMascot/><b>Your memory will grow with conversation.</b><span>Peraia keeps meaningful details, not just a transcript.</span></div>
              )}
            </div>
          </section>
        ) : settingsOpen ? (
          <section className="reference-chat-page">
            <div className="reference-page-heading">
              <div><span className="eyebrow dark">MAKE IT YOURS</span><h1>Companion settings</h1><p>Choose the conversation style that feels right. You can adjust these preferences anytime.</p></div>
              <button type="button" className="reference-page-close" onClick={() => setSettingsOpen(false)} aria-label="Back to conversation"><X size={18}/></button>
            </div>
            <div className="settings-card reference-settings-card">
              <h3>How should Peraia show up?</h3>
              <div className="persona-options">
                {[
                  ["friend","A close friend","Warm, relaxed, curious and gently playful.",Heart],
                  ["romantic","Affectionate companion","Tender, expressive and caring; always clear it is AI.",Sparkles],
                  ["mentor","Mentor","Encouraging, thoughtful and practical.",Sun],
                  ["listener","Calm listener","Patient, validating and never rushed.",Moon],
                ].map(([value,label,desc,Icon]: any) => (
                  <button key={value} className={user.profile.personalization?.companionStyle === value ? "persona-option active" : "persona-option"} disabled={savingSettings} onClick={() => savePersona(value)}>
                    <Icon size={19}/><span><b>{label}</b><small>{desc}</small></span>{user.profile.personalization?.companionStyle === value && <Check size={17}/>}
                  </button>
                ))}
              </div>
            </div>
            <div className="settings-card reference-settings-card">
              <h3>Gentle check-ins</h3><p>Peraia may send a limited check-in when a meaningful event or recent conversation makes one useful. It respects quiet hours and daily limits.</p>
              <label className="switch-row"><span><b>Allow proactive check-ins</b><small>At most two thoughtful check-ins per day, with cooldowns.</small></span><input type="checkbox" checked={proactive} disabled={savingSettings} onChange={e => updateProactive(e.target.checked)}/></label>
            </div>
            <div className="settings-card reference-settings-card">
              <h3>Improve Peraia (optional)</h3><p>Your chat history stays in your private Peraia database either way. When enabled, new user/assistant pairs are also copied into a separate training dataset for later review. This is off by default and can be revoked.</p>
              <label className="switch-row"><span><b>Contribute future conversations to training</b><small>Only future turns. Turning this off deletes your separate training records.</small></span><input type="checkbox" checked={trainingConsent} disabled={trainingBusy} onChange={e => updateTraining(e.target.checked)}/></label>
            </div>
            <div className="settings-card ai-provider-settings reference-settings-card">
              <div className="ai-provider-heading"><div><span className="eyebrow dark">AI PROVIDER</span><h3>Google Gemini</h3></div><span className={puterUser ? "provider-status connected" : "provider-status"}>{puterUser ? "Connected" : "Not connected"}</span></div>
              <p>Connect your own Puter account to generate Gemini replies. Peraia does not need a Gemini API key and does not pay for your AI usage. Puter includes a free monthly allowance; additional usage may require a Puter upgrade.</p>
              {puterUser ? <div className="provider-account-row"><span>Connected account: <b>{puterUser.username || "Puter account"}</b></span><div><button className="inline-link" disabled={puterConnecting} onClick={() => void connectPuter(true)}>Switch account</button><button className="inline-link" disabled={puterConnecting} onClick={() => void disconnectPuter()}>Disconnect</button></div></div> :
                <button className="primary-btn ai-connect-button" disabled={!puterReady || puterConnecting} onClick={() => void connectPuter()}>{puterConnecting ? "Connecting…" : puterReady ? "Connect Puter account" : "Loading secure AI connection…"} <ArrowUpRight size={16}/></button>}
              {pageError && !puterUser && <div className="error-note ai-provider-error" role="alert">{pageError}</div>}
            </div>
            <div className="settings-card subtle-card reference-settings-card"><ShieldCheck size={17}/><span>Your Peraia login, profile, conversation and memories are stored under the same account.</span></div>
            <button type="button" className="reference-signout-link" onClick={signOut}><LogOut size={15}/> Sign out of Peraia</button>
          </section>
        ) : (
          <section className="reference-chat-content">
            <div className="reference-chat-history" ref={scrollRef}>
              {!puterUser ? (
                <div className="reference-connect-state">
                  <PeraiaMascot className="reference-connect-mascot"/>
                  <span className="eyebrow dark">ONE SMALL STEP</span>
                  <h1>Let’s make this a conversation.</h1>
                  <p>Connect Google Gemini through your own Puter account to turn on thoughtful, model-generated replies. Your Peraia account, lifetime conversation and memories stay right here.</p>
                  <button className="primary-btn reference-connect-button" disabled={!puterReady || puterConnecting} onClick={() => void connectPuter()}>
                    {puterConnecting ? "Connecting…" : puterReady ? "Connect Google Gemini" : "Loading secure connection…"} <ArrowUpRight size={17}/>
                  </button>
                  <div className="reference-connect-note"><ShieldCheck size={15}/> No Gemini API key is stored in Peraia. Provider usage and any upgrades are controlled by your Puter account.</div>
                  {pageError && <div className="error-note" role="alert">{pageError}</div>}
                  <button className="inline-link" onClick={() => void refreshPuter()}>Already connected? Check again</button>
                </div>
              ) : messages.length === 0 && !sending ? (
                <div className="reference-welcome">
                  <PeraiaMascot className="reference-welcome-mascot"/>
                  <span className="eyebrow dark">YOUR SPACE, YOUR PACE</span>
                  <h1>Hey{user.profile.name ? `, ${user.profile.name}` : ""}.<br/><em>What’s on your mind?</em></h1>
                  <p>I’m here for the little things, the big things, and everything in between. You can start anywhere.</p>
                  <div className="reference-quick-prompts">
                    {["Pretty good, actually.","A bit tired today.","I need to talk about something."].map(prompt => (
                      <button type="button" key={prompt} onClick={() => setInput(prompt)}>{prompt}<ArrowUpRight size={14}/></button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="reference-message-list">
                  {messages.map(message => (
                    <article key={message.id} className={message.role === "user" ? "reference-message user" : "reference-message assistant"}>
                      {message.role !== "user" && <span className="reference-message-brand">p</span>}
                      <div className="reference-message-bubble">{message.text}<time>{timeLabel(message.time)}</time></div>
                    </article>
                  ))}
                  {sending && <article className="reference-message assistant"><span className="reference-message-brand">p</span><div className="reference-message-bubble">{streamingText || <span className="typing"><i/><i/><i/></span>}</div></article>}
                </div>
              )}
            </div>
            {pageError && puterUser && <div className="chat-error reference-chat-error"><CircleHelp size={15}/>{pageError}<button onClick={() => setPageError("")}><X size={14}/></button></div>}
            <div className="reference-composer-dock">
              <div className="reference-composer">
                <textarea
                  ref={composerRef}
                  rows={1}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  placeholder={puterUser ? "Write what’s on your mind…" : "Connect Google Gemini to start chatting…"}
                  onKeyDown={e => { if(e.key === "Enter" && !e.shiftKey){e.preventDefault();void sendMessage();} }}
                  disabled={!puterUser || sending}
                />
                <div className="reference-composer-bottom">
                  <span><ShieldCheck size={13}/> Your conversation is private to your Peraia account</span>
                  <button className="reference-send-button" type="button" disabled={!puterUser || !input.trim() || sending} onClick={() => void sendMessage()}>{sending ? <span className="mini-spinner"/> : <Send size={17}/>}</button>
                </div>
              </div>
              <div className="reference-composer-foot">Peraia is an AI companion and can make mistakes. Keep important decisions in your own hands.</div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

export default App;
