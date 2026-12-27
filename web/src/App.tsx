import { useCallback, useEffect, useRef, useState } from "react";
import {
  Brain, Check, Heart, LogOut, MessageCircle, Moon, Send,
  Settings2, ShieldCheck, Sparkles, Sun, X,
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
  dailyContext: "", availability: "", duration: "15 min", bedtime: "22:00",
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



function PeraiaIntro({ onDone }: { onDone: () => void }) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const mascotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const overlay = overlayRef.current;
    const mascot = mascotRef.current;
    if (!overlay || !mascot) return;
    let active = true;
    const timers: number[] = [];
    const finish = () => { if (active) onDone(); };
    const skip = (event: KeyboardEvent) => { if (event.key === "Escape") finish(); };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.addEventListener("keydown", skip);
    if (reduced) {
      timers.push(window.setTimeout(finish, 1400));
    } else {
      timers.push(window.setTimeout(() => overlay.classList.add("is-ready"), 60));
      timers.push(window.setTimeout(() => {
        if (!active || !mascot.isConnected) return;
        const target = document.querySelector<HTMLElement>(".ref-hero-mascot,.ref-chat-mascot");
        const from = mascot.getBoundingClientRect();
        const to = target?.getBoundingClientRect();
        overlay.classList.add("is-leaving");
        if (to && from.width > 0) {
          const dx = to.left + to.width / 2 - (from.left + from.width / 2);
          const dy = to.top + to.height / 2 - (from.top + from.height / 2);
          const scale = Math.min(1, to.width / from.width);
          mascot.animate(
            [
              { transform: "translate(0,0) scale(1)", opacity: 1 },
              { transform: "translate(" + dx + "px," + dy + "px) scale(" + scale + ")", opacity: .12 },
            ],
            { duration: 850, easing: "cubic-bezier(.7,0,.2,1)", fill: "forwards" },
          );
        }
      }, 2300));
      timers.push(window.setTimeout(finish, 3250));
    }
    return () => {
      active = false;
      timers.forEach(window.clearTimeout);
      document.removeEventListener("keydown", skip);
    };
  }, [onDone]);

  return (
    <div ref={overlayRef} className="ref-intro-overlay" onClick={onDone} role="button" tabIndex={0} aria-label="Skip Peraia introduction">
      <div className="ref-intro-stage">
        <div ref={mascotRef} className="ref-intro-mascot"><PeraiaMascot className="ref-intro-robot" /></div>
        <div className="ref-intro-word"><h1>Peraia</h1><p>A little closer</p></div>
      </div>
      <small>Tap to skip</small>
    </div>
  );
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
  const [introVisible, setIntroVisible] = useState(true);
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


  const introOverlay = introVisible ? <PeraiaIntro onDone={() => setIntroVisible(false)} /> : null;

  if (checking) return <><div className="ref-loading"><div className="ref-loading-mark">P</div><p>Preparing your space…</p></div>{introOverlay}</>;

  if (!user) return (
    <><div className="ref-split ref-auth-screen">
      <aside className="ref-hero">
        <div className="ref-hero-robot"><PeraiaMascot className="ref-hero-mascot" /></div>
        <h2>Talk. Feel heard. Grow.</h2>
      </aside>
      <section className="ref-pane">
        <form className="ref-box" onSubmit={event => { event.preventDefault(); void authenticate(); }}>
          <div className="ref-brand"><img src="/assets/peraia-logo.svg" alt="" /><span>Peraia</span></div>
          <h1>{mode === "register" ? "Create your account" : "Welcome back"}</h1>
          <div className={mode === "login" ? "ref-tabs two" : "ref-tabs"}>
            <button type="button" className={mode === "register" ? "on" : ""} onClick={() => { setMode("register"); setAuthError(""); setConfirmPassword(""); }}>Sign up</button>
            <button type="button" className={mode === "login" ? "on" : ""} onClick={() => { setMode("login"); setAuthError(""); setConfirmPassword(""); }}>Log in</button>
          </div>
          <label htmlFor="peraia-email">Email</label>
          <input id="peraia-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" required />
          <label htmlFor="peraia-password">Password</label>
          <div className="ref-password">
            <input id="peraia-password" type={passwordVisible ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" minLength={8} required />
            <button type="button" aria-label={passwordVisible ? "Hide password" : "Show password"} onClick={() => setPasswordVisible(value => !value)}>{passwordVisible ? "Hide" : "Show"}</button>
          </div>
          {mode === "register" && <>
            <label htmlFor="peraia-confirm-password">Confirm password</label>
            <div className="ref-password">
              <input id="peraia-confirm-password" type={confirmVisible ? "text" : "password"} autoComplete="new-password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Enter your password again" minLength={8} required />
              <button type="button" aria-label={confirmVisible ? "Hide confirmation" : "Show confirmation"} onClick={() => setConfirmVisible(value => !value)}>{confirmVisible ? "Hide" : "Show"}</button>
            </div>
            <div className="ref-meter" aria-label={password.length >= 12 && /[A-Z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password) ? "Strong password" : password.length >= 8 ? "Fair password" : "Password too short"}>
              {[0,1,2,3].map(index => <i key={index} className={password.length >= (index === 0 ? 8 : index === 1 ? 10 : index === 2 ? 12 : 14) ? "on" : ""} />)}
            </div>
            <div className="ref-password-hint">{password.length >= 14 && /[A-Z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password) ? "Strong password" : password.length >= 8 ? "Use a unique password" : "Use at least 8 characters"}</div>
            {confirmPassword && password !== confirmPassword && <p className="ref-inline-error">The passwords don’t match.</p>}
          </>}
          <div className="ref-error" role="alert">{authError}</div>
          <button className="ref-primary" type="submit" disabled={authBusy || !email.trim() || password.length < 8 || (mode === "register" && (!confirmPassword || password !== confirmPassword))}>
            {authBusy ? "Please wait…" : mode === "register" ? "Create account" : "Log in"}
          </button>
          <p className="ref-privacy">Peraia is an AI, not a person or a therapist. Your login, conversations and memories are stored securely in your Peraia account.</p>
        </form>
      </section>
    </div>{introOverlay}</>
  );

  if (user && setupRequired) return (
    <><div className="ref-split ref-onboarding-screen">
      <aside className="ref-hero ref-onboarding-hero">
        <div className="ref-hero-robot"><PeraiaMascot className="ref-hero-mascot" /></div>
        <h2>{setupStep === 1 ? "Let’s get to know you." : "Nice to meet you, " + (setupAnswers.name.trim() || user.profile.name || "friend") + "."}</h2>
      </aside>
      <section className="ref-pane">
        <form className="ref-box ref-onboarding-box" onSubmit={event => { event.preventDefault(); if (setupStep < 8) void advanceSetup(); else void completeSetup(); }}>
          <div className="ref-brand"><img src="/assets/peraia-logo.svg" alt="" /><span>Peraia</span></div>
          <p className="ref-step">Step {setupStep} of 8</p>
          <div className="ref-progress"><i style={{ width: (setupStep / 8 * 100) + "%" }} /></div>
          <h1>{[
            "First, what’s your name?",
            "How old are you?",
            "Your preferred language",
            "Things you enjoy",
            "Tell me about your day",
            "When do you have time?",
            "What would help most?",
            "Choose your companion style",
          ][setupStep - 1]}</h1>
          <div className="ref-step-content">
            {setupStep === 1 && <>
              <label htmlFor="setup-name">Your name</label>
              <input id="setup-name" autoFocus value={setupAnswers.name} onChange={e => setSetupAnswers(a => ({ ...a, name: e.target.value }))} maxLength={80} placeholder="What should I call you?" autoComplete="given-name" />
            </>}
            {setupStep === 2 && <>
              <label htmlFor="setup-age">Age</label>
              <input id="setup-age" autoFocus type="number" inputMode="numeric" min={13} max={120} value={setupAnswers.age} onChange={e => setSetupAnswers(a => ({ ...a, age: e.target.value }))} placeholder="Your age" />
              <p className="ref-helper">Peraia is for people aged 13 and over.</p>
            </>}
            {setupStep === 3 && <>
              <label>Choose a language</label>
              <div className="ref-chips" data-mascot-wink>
                {["English","नेपाली","हिन्दी","Español","日本語"].map(language => <button type="button" key={language} className={setupAnswers.language === language ? "on" : ""} onClick={() => setSetupAnswers(a => ({ ...a, language }))}>{language}</button>)}
              </div>
            </>}
            {setupStep === 4 && <>
              <label>Pick as many as you like</label>
              <div className="ref-chips" data-mascot-wink>
                {["Music","Movies","Books","Games","Travel","Food","Fitness","Art","Tech","Nature"].map(interest => <button type="button" key={interest} className={setupAnswers.interests.includes(interest) ? "on" : ""} onClick={() => setSetupAnswers(a => ({ ...a, interests: a.interests.includes(interest) ? a.interests.filter(v => v !== interest) : [...a.interests, interest] }))}>{interest}</button>)}
              </div>
            </>}
            {setupStep === 5 && <>
              <label>What do you do?</label>
              <div className="ref-chips" data-mascot-wink>
                {["Student","Working","Both","Something else"].map(occupation => <button type="button" key={occupation} className={setupAnswers.occupation === occupation ? "on" : ""} onClick={() => setSetupAnswers(a => ({ ...a, occupation }))}>{occupation}</button>)}
              </div>
              <label htmlFor="setup-day">What did you do today? <span className="ref-optional">OPTIONAL</span></label>
              <textarea id="setup-day" rows={3} value={setupAnswers.dailyContext} onChange={e => setSetupAnswers(a => ({ ...a, dailyContext: e.target.value }))} maxLength={600} placeholder="Anything, big or small" />
            </>}
            {setupStep === 6 && <>
              <label>Usual time to chat</label>
              <div className="ref-chips" data-mascot-wink>
                {["Morning","Afternoon","Evening","Late night"].map(value => <button type="button" key={value} className={setupAnswers.availability === value ? "on" : ""} onClick={() => setSetupAnswers(a => ({ ...a, availability: value }))}>{value}</button>)}
              </div>
              <label>How long?</label>
              <div className="ref-chips" data-mascot-wink>
                {["5 min","15 min","30 min+"].map(value => <button type="button" key={value} className={setupAnswers.duration === value ? "on" : ""} onClick={() => setSetupAnswers(a => ({ ...a, duration: value }))}>{value}</button>)}
              </div>
              <label htmlFor="setup-bedtime">Usual bedtime</label>
              <input id="setup-bedtime" type="time" value={setupAnswers.bedtime} onChange={e => setSetupAnswers(a => ({ ...a, bedtime: e.target.value }))} />
            </>}
            {setupStep === 7 && <>
              <label>I’m here to</label>
              <div className="ref-chips" data-mascot-wink>
                {["Unwind","Feel heard","Stay motivated","Build habits","Just chat"].map(goal => <button type="button" key={goal} className={setupAnswers.goals.includes(goal) ? "on" : ""} onClick={() => setSetupAnswers(a => ({ ...a, goals: a.goals.includes(goal) ? a.goals.filter(v => v !== goal) : [...a.goals, goal] }))}>{goal}</button>)}
              </div>
              <label>Lately I feel</label>
              <div className="ref-chips" data-mascot-wink>
                {["Good","Okay","Stressed","Low"].map(mood => <button type="button" key={mood} className={setupAnswers.mood === mood ? "on" : ""} onClick={() => setSetupAnswers(a => ({ ...a, mood }))}>{mood}</button>)}
              </div>
              <label>Replies should be</label>
              <div className="ref-chips" data-mascot-wink>
                {["Short","Detailed"].map(value => <button type="button" key={value} className={setupAnswers.responseLength === value ? "on" : ""} onClick={() => setSetupAnswers(a => ({ ...a, responseLength: value }))}>{value}</button>)}
              </div>
            </>}
            {setupStep === 8 && <>
              <div className="ref-style-options" data-mascot-wink>
                {[
                  ["friend","Close friend","Warm, curious and gently playful.",Heart],
                  ["romantic","Romantic companion","Affectionate and expressive, always clear that Peraia is AI.",Sparkles],
                  ["mentor","Mentor","Encouraging, thoughtful and practical.",Sun],
                  ["listener","Calm listener","Patient, gentle and ready to listen.",Moon],
                ].map(([value,label,description,Icon]: any) => (
                  <button type="button" key={value} disabled={value === "romantic" && Number(setupAnswers.age) < 18} className={setupAnswers.companionStyle === value ? "ref-style-option on" : "ref-style-option"} onClick={() => setSetupAnswers(a => ({ ...a, companionStyle: value }))}>
                    <span><b>{label}</b><small>{value === "romantic" && Number(setupAnswers.age) < 18 ? "Available from age 18." : description}</small></span>
                    {setupAnswers.companionStyle === value && <Check size={17} />}
                  </button>
                ))}
              </div>
            </>}
          </div>
          <div className="ref-error" role="alert">{pageError}</div>
          <div className="ref-actions">
            <button type="button" className="ref-secondary" disabled={setupStep === 1 || setupBusy} onClick={() => { setPageError(""); setSetupStep(step => Math.max(1, step - 1)); }}>Back</button>
            <button type="submit" className="ref-primary" disabled={setupBusy}>{setupBusy ? "Saving…" : setupStep === 8 ? "Meet Peraia" : "Continue"}</button>
          </div>
          <p className="ref-privacy">You can update your preferences any time in your Peraia account.</p>
        </form>
      </section>
    </div>{introOverlay}</>
  );

  return (
    <><div className="ref-chat-shell">
      <main className="ref-chat-card">
        <header className="ref-chat-side">
          <div className="ref-chat-side-top">
            <PeraiaMascot className="ref-chat-mascot" expression={breathing ? "half" : "normal"} />
            <div className="ref-side-brand"><b>Peraia</b><small>AI {(user.profile.personalization?.companionStyle || "friend").toLowerCase()}</small></div>
          </div>
          <div className="ref-checkin">
            <p>How are you feeling?</p>
            <div className="ref-mood-chips">
              {["Good","Calm","Low","Stressed"].map(mood => <button type="button" key={mood} className={currentMood === mood ? "on" : ""} onClick={() => { setCurrentMood(mood); setMemoryOpen(false); setSettingsOpen(false); if (puterUser) void sendMessage("I feel " + mood.toLowerCase()); else setInput("I feel " + mood.toLowerCase()); }}>{mood}</button>)}
            </div>
            {breathing && <div className="ref-breath-state">{breathElapsed % 12 < 4 ? "Breathe in" : breathElapsed % 12 < 6 ? "Hold" : "Breathe out"}</div>}
            <button type="button" className="ref-breathe" onClick={() => { if (breathing) { setBreathing(false); setBreathElapsed(0); } else { setBreathElapsed(0); setBreathing(true); } }}>{breathing ? "Stop" : "Breathe with me"}</button>
          </div>
          <nav className="ref-sidebar-links" aria-label="Peraia navigation">
            <button type="button" className={memoryOpen ? "on" : ""} onClick={() => { setMemoryOpen(true); setSettingsOpen(false); }}><Brain size={15}/> Memories <span>{memories.length}</span></button>
            <button type="button" className={settingsOpen ? "on" : ""} onClick={() => { setSettingsOpen(true); setMemoryOpen(false); }}><Settings2 size={15}/> Companion settings</button>
            <button type="button" onClick={() => { setMemoryOpen(false); setSettingsOpen(false); }}><MessageCircle size={15}/> Conversation</button>
          </nav>
          <div className="ref-side-foot"><ShieldCheck size={14}/> Your Peraia account and memories are private to you.</div>
          <button type="button" className="ref-logout" onClick={() => void signOut()}><LogOut size={14}/> Log out</button>
        </header>
        <section className="ref-chat-main">
          {memoryOpen ? (
            <section className="ref-chat-page">
              <div className="ref-page-head"><div><span>WHAT PERAIA REMEMBERS</span><h1>Your memories</h1><p>Useful details are brought back when they matter. You can review them here.</p></div><button type="button" onClick={() => setMemoryOpen(false)} aria-label="Back to conversation"><X size={18}/></button></div>
              <div className="ref-memory-grid">
                {memories.length ? memories.map(memory => <article className="ref-memory-card" key={memory.id}><span>{memory.type.replaceAll("_"," ")}</span><p>{memory.text}</p><small>Importance {Math.round((memory.importance || 0.5) * 100)}%</small></article>) : <div className="ref-empty-memory"><PeraiaMascot className="ref-empty-mascot"/><b>Your memory will grow with conversation.</b><small>Peraia keeps meaningful details, not just a transcript.</small></div>}
              </div>
            </section>
          ) : settingsOpen ? (
            <section className="ref-chat-page">
              <div className="ref-page-head"><div><span>MAKE IT YOURS</span><h1>Companion settings</h1><p>Choose the conversation style that feels right.</p></div><button type="button" onClick={() => setSettingsOpen(false)} aria-label="Back to conversation"><X size={18}/></button></div>
              <div className="ref-settings-card">
                <h3>How should Peraia show up?</h3>
                <div className="ref-style-options">
                  {[
                    ["friend","Close friend","Warm, relaxed, curious and gently playful.",Heart],
                    ["romantic","Romantic companion","Tender and expressive; always clear it is AI.",Sparkles],
                    ["mentor","Mentor","Encouraging, thoughtful and practical.",Sun],
                    ["listener","Calm listener","Patient, validating and never rushed.",Moon],
                  ].map(([value,label,description,Icon]: any) => <button key={value} disabled={savingSettings || (value === "romantic" && Number(setupAnswers.age) < 18)} className={user.profile.personalization?.companionStyle === value ? "ref-style-option on" : "ref-style-option"} onClick={() => void savePersona(value)}><span><b>{label}</b><small>{description}</small></span>{user.profile.personalization?.companionStyle === value && <Check size={17}/>}</button>)}
                </div>
              </div>
              <div className="ref-settings-card"><h3>Gentle check-ins</h3><p>Peraia may send a limited check-in when a meaningful event or recent conversation makes one useful.</p><label className="ref-switch"><span><b>Allow proactive check-ins</b><small>At most two thoughtful check-ins per day, with cooldowns.</small></span><input type="checkbox" checked={proactive} disabled={savingSettings} onChange={e => void updateProactive(e.target.checked)} /></label></div>
              <div className="ref-settings-card"><h3>Improve Peraia (optional)</h3><p>Your chat history stays in your private Peraia database. When enabled, future conversation pairs are also copied into a separate training dataset. This is off by default and can be revoked.</p><label className="ref-switch"><span><b>Contribute future conversations to training</b><small>Only future turns. Turning this off deletes your separate training records.</small></span><input type="checkbox" checked={trainingConsent} disabled={trainingBusy} onChange={e => void updateTraining(e.target.checked)} /></label></div>
              <div className="ref-settings-card">
                <div className="ref-provider-head"><div><span>AI PROVIDER</span><h3>Google Gemini</h3></div><small>{puterUser ? "Connected" : "Not connected"}</small></div>
                <p>Connect your own Puter account to generate Gemini replies. Peraia does not need a Gemini API key and does not pay for your AI usage.</p>
                {puterUser ? <div className="ref-provider-actions"><span>Connected as {puterUser.username || "Puter account"}</span><button type="button" onClick={() => void connectPuter(true)}>Switch account</button><button type="button" onClick={() => void disconnectPuter()}>Disconnect</button></div> : <button type="button" className="ref-secondary" disabled={!puterReady || puterConnecting} onClick={() => void connectPuter()}>{puterConnecting ? "Connecting…" : "Connect Puter account"}</button>}
              </div>
              {pageError && <p className="ref-inline-error" role="alert">{pageError}</p>}
              <button type="button" className="ref-settings-signout" onClick={() => void signOut()}>Sign out of Peraia</button>
            </section>
          ) : (
            <>
              <div className="ref-log" ref={scrollRef} aria-live="polite">
                {!puterUser ? (
                  <div className="ref-connect-state">
                    <PeraiaMascot className="ref-connect-mascot" />
                    <span>ONE SMALL STEP</span>
                    <h1>Let’s make this a conversation.</h1>
                    <p>Connect Google Gemini through your own Puter account to turn on thoughtful, model-generated replies. Your Peraia account, conversation and memories stay here.</p>
                    <button type="button" className="ref-primary" disabled={!puterReady || puterConnecting} onClick={() => void connectPuter()}>{puterConnecting ? "Connecting…" : puterReady ? "Connect Google Gemini" : "Loading secure connection…"}</button>
                    <p className="ref-privacy"><ShieldCheck size={13}/> Provider usage and any upgrades are controlled by your Puter account.</p>
                    <button type="button" className="ref-link" onClick={() => void refreshPuter()}>Already connected? Check again</button>
                  </div>
                ) : messages.length === 0 && !sending ? (
                  <div className="ref-welcome">
                    <PeraiaMascot className="ref-welcome-mascot" />
                    <div className="ref-bubble ai">Hi{user.profile.name ? ", " + user.profile.name : ""}! I’m Peraia, your AI companion. There’s no rush here. Say as much or as little as you like. How are you, really?</div>
                  </div>
                ) : (
                  <div className="ref-message-list">
                    {messages.map(message => <div key={message.id} className={message.role === "user" ? "ref-bubble me" : "ref-bubble ai"}>{message.text}</div>)}
                    {sending && <div className="ref-think" aria-label="Peraia is typing"><i/><i/><i/></div>}
                  </div>
                )}
              </div>
              {pageError && puterUser && <p className="ref-error ref-chat-error" role="alert">{pageError}<button type="button" onClick={() => setPageError("")}><X size={13}/></button></p>}
              {puterUser && messages.length === 0 && <div className="ref-quick">{["Pretty good","A bit tired","I need to talk"].map(prompt => <button type="button" key={prompt} onClick={() => void sendMessage(prompt)}>{prompt}</button>)}</div>}
              <form className="ref-send" onSubmit={event => { event.preventDefault(); void sendMessage(); }}>
                <textarea ref={composerRef} rows={1} value={input} onChange={e => setInput(e.target.value)} placeholder={puterUser ? "Type a message…" : "Connect Google Gemini to start chatting…"} aria-label="Message" enterKeyHint="send" onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void sendMessage(); } }} disabled={!puterUser || sending} />
                <button className="ref-primary ref-send-btn" type="submit" aria-label="Send" disabled={!puterUser || !input.trim() || sending}>{sending ? <span className="mini-spinner"/> : <Send size={18}/>}</button>
              </form>
            </>
          )}
        </section>
      </main>
    </div>{introOverlay}</>
  );
}

export default App;
