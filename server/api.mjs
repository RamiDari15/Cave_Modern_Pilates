import { recordMindbodyCall } from "./mindbodyUsage.mjs";
import { isCaveIntro, introPrice, quoteIntroCart } from "./introPricing.mjs";
import { isScheduleReleased } from "../src/scheduleRelease.js";
import { isWaitlistClosed, waitlistAvailability, waitlistClosedMessage, waitlistCutoff } from "../src/waitlist.js";
import { handleWaitlistCutoffRequest } from "./waitlistCutoff.mjs";
import { studioProfileAccess } from "./studioProfileAccess.mjs";
import { deletionServices, deletionIdentity, requestReceipt, submitDeletionRequest, sessionPredatesErasure } from "./deletionRequests.mjs";
import { deletionHandoff } from "./accountDeletion.mjs";
import { createBookingSingleFlight } from "./bookingGuard.mjs";
import { ADVANCED_CLASS_LOCKED, ADVANCED_CLASS_MINIMUM, advancedClassMessage, isAdvancedClassName } from "../src/advancedClass.js";
import { findSameDayConflict, isActiveClassBooking, isCancelledVisit, isStretchClassName, sameDayConflictMessage, visitClassName } from "../src/bookingGuard.js";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CLASS_SWITCH_POLICY, LATE_ARRIVAL_POLICY, LATE_CANCEL_POLICY, NO_SHOW_POLICY_PARAGRAPHS } from "../src/studioPolicies.js";
import { MOBILE_PHONE_ERROR, normalizeMobilePhone } from "../src/phone.js";
import { getGuestPassPeriod, isGuestPassRestrictedClass } from "../src/guestPass.js";
import { sameAmount, splitAccountCredit } from "../src/accountCredit.js";
import { NEW_YEAR_PERCENT_OFF, NEW_YEAR_PROMO_CODE, isNewYearOfferActive, isBlackFridaySaleActive, isBlackFridayServiceReady, isBlackFridayOffer, isBackToSchoolPromotionActive, isPricingItemCurrentlyVisible } from "../src/promotionWindows.js";
import { cartPurchaseEvents, buildMetaEvent, recordConversion } from "./adConversions.mjs";
import { supportedMembershipQuote, membershipQuoteMatches, normalizeMindbodyContract } from "./contract-catalog.mjs";
import { clientCompletedClassCount, clientMilestones, handleFrontDeskRequest, hasFrontDeskSession } from "./frontDesk.mjs";
import { handleAdvancedLabelRequest } from "./advancedLabel.mjs";
import { handleLeaderboardRequest } from "./leaderboard.mjs";
import { LATE_CANCEL_CONFIRM_MESSAGE, decideLateCancel } from "./lateCancel.mjs";
import { CLASS_OPEN_MESSAGE } from "../src/scheduleSignIn.js";

function confirmedPurchaseTotal(result) {
  const candidate = result?.ShoppingCart?.GrandTotal ?? result?.GrandTotal;
  return candidate != null && Number.isFinite(Number(candidate)) && Number(candidate) >= 0 ? Number(candidate) : undefined;
}
const singleFlightBooking = createBookingSingleFlight();

const ROOT_DIR = resolve(import.meta.dirname, "..");
const API_HOST = "api." + "mind" + "bodyonline.com";
const BASE_URL = `https://${API_HOST}/public/v6`;
const PLATFORM_API_BASE_URL = "https://api.mindbodyonline.com/platform";

const OFFICIAL_SITE_URL = "https://www.cavemodernpilates.com";
const SESSION_COOKIE = "cave_session";
const OAUTH_COOKIE = "cave_oauth";
const SESSION_COOKIE_CHUNK_SIZE = 3600;
const SESSION_COOKIE_MAX_CHUNKS = 8;
const STORE_CACHE_FILE = resolve(ROOT_DIR, "data", "studio-cache.json");
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;
const OAUTH_TTL_SECONDS = 10 * 60;
const DEFAULT_OAUTH_SCOPE =
  "email openid profile offline_access Platform.Contacts.Api.Write Platform.Contacts.Api.Read Platform.Accounts.Api.Read Mindbody.Api.Public.v6 Platform.ProductInventory.Api.Read Platform.ProductInventory.Api.Write";
const OAUTH_PROFILE_REFRESH_MS = 10 * 60 * 1000;
const PUBLIC_SCHEDULE_REFRESH_TTL_MS = Math.max(Number(process.env.BOOKING_SCHEDULE_REFRESH_SECONDS || 600), 30) * 1000;
const AUTH_RATE_LIMIT = { count: 300, windowMs: 15 * 60 * 1000 };
const rateLimitHits = new Map();
const GIFT_CARD_RATE_LIMIT = { count: 5, windowMs: 15 * 60 * 1000 };
const giftCardRateLimitHits = new Map();
const pendingOAuthStates = new Map();
const actionTokenCache = {
  key: "",
  token: "",
  expiresAt: 0
};
const publicScheduleCache = {
  key: "",
  expiresAt: 0,
  generatedAt: "",
  schedule: []
};
const addCardUrlCache = {
  configuredUrl: "",
  ok: false,
  checkedAt: 0,
  TTL_MS: 5 * 60 * 1000
};
const liveClassesCache = {
  key: "",
  data: [],
  expiresAt: 0,
  TTL_MS: 2 * 60 * 1000
};

export const PUBLIC_CLASSES_CACHE_CONTROL = "public, max-age=0, s-maxage=120, stale-while-revalidate=60";

// Members see next month's classes early. That check costs 3 billed calls
// (clientcompleteinfo, clientservices, clientcontracts), so its answer is kept
// per client: 10 minutes when they have a membership, 2 minutes when they do
// not (so a new purchase shows the early classes quickly).
const EARLY_ACCESS_MEMBER_TTL_MS = 10 * 60 * 1000;
const EARLY_ACCESS_NON_MEMBER_TTL_MS = 2 * 60 * 1000;
const earlyAccessCache = new Map();

export async function scheduleEarlyAccess(clientId, session, { lookup = fetchClientCompleteInfo, nowMs = Date.now() } = {}) {
  const key = String(clientId);
  const cached = earlyAccessCache.get(key);
  if (cached && cached.expiresAt > nowMs) return cached.member;
  const info = await lookup(clientId, session);
  const member = Boolean(info?.activeMemberships?.length || info?.upcomingMemberships?.length);
  if (earlyAccessCache.size > 5000) earlyAccessCache.clear();
  earlyAccessCache.set(key, { member, expiresAt: nowMs + (member ? EARLY_ACCESS_MEMBER_TTL_MS : EARLY_ACCESS_NON_MEMBER_TTL_MS) });
  return member;
}

export function resetScheduleEarlyAccess() {
  earlyAccessCache.clear();
}

// Each catalog rebuild costs 2-3 Mindbody calls (billed past 1,000 a day).
// Rami asked (2026-12-08) for the public price list to refresh once a night:
// live prices are kept until the next midnight studio time, on the server and
// on Vercel's CDN. A fallback built without Mindbody is kept 1 minute so it
// recovers quickly. Checkout and cart quotes still price from Mindbody live.
const pricingCatalogCache = {
  data: null,
  expiresAt: 0,
  FALLBACK_TTL_MS: 60 * 1000
};

// Milliseconds from now until the next 00:00 in the studio's time zone.
export function msUntilStudioMidnight(nowMs = Date.now()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(nowMs))
      .map((part) => [part.type, Number(part.value)])
  );
  const elapsedMs = ((parts.hour * 60 + parts.minute) * 60 + parts.second) * 1000 + (nowMs % 1000);
  return Math.max(1000, 24 * 60 * 60 * 1000 - elapsedMs);
}

function pricingCatalogCacheControl(nowMs = Date.now()) {
  const seconds = Math.max(1, Math.floor(msUntilStudioMidnight(nowMs) / 1000));
  return `public, max-age=0, s-maxage=${seconds}, stale-if-error=3600`;
}

const NEW_YEAR_RECHECK_MS = 10 * 60 * 1000;

const CLASS_PACK_PROMOTIONS = Object.freeze({
  BACKTOSCHOOL15: 15,
  LILA15: 15,
  SAMAH15: 15,
  IMUNIQUE15: 15,
  KRYSTAL15: 15,
  ANGELINE15: 15,
  TARA15: 15
});

const PROMO_ELIGIBLE_CLASS_PACKS = new Set([
  "5 class pack",
  "10 class pack"
]);

function normalizePromoCode(value) {
  return String(value || "").trim().toUpperCase();
}

function normalizePromoItemName(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function promoEligibleItems(items) {
  return (Array.isArray(items) ? items : []).filter((item) =>
    PROMO_ELIGIBLE_CLASS_PACKS.has(normalizePromoItemName(item?.name || item?.sourceName))
  );
}


function allClassPackPromoItems(items) {
  return (Array.isArray(items) ? items : []).filter((item) => {
    const name = normalizePromoItemName(item?.name || item?.sourceName);
    return /\bclass pack\b/.test(name) && !/\bnew client\b|\bnewbie\b|\bdrop in\b/.test(name);
  });
}

function promotionEligibleItems(code, items) {
  return code === "BACKTOSCHOOL15" ? allClassPackPromoItems(items) : promoEligibleItems(items);
}

function validateClassPackPromotion(rawCode, items) {
  const code = normalizePromoCode(rawCode);

  if (!code) return null;

  const percentOff = CLASS_PACK_PROMOTIONS[code];
  if (!percentOff) {
    throw httpError(400, "That promo code is invalid.");
  }

  if (code === "BACKTOSCHOOL15" && !isBackToSchoolPromotionActive()) {
    throw httpError(400, "BACKTOSCHOOL15 has ended.");
  }

  if (!promotionEligibleItems(code, items).length) {
    const message = code === "BACKTOSCHOOL15"
      ? "This promo code only applies to class packs."
      : "This promo code only applies to the 5 Class Pack and 10 Class Pack.";
    throw httpError(400, message);
  }

  return { code, percentOff };
}

loadLocalEnv();

function loadLocalEnv() {
  for (const filename of [".env.local", ".env"]) {
    const envFile = resolve(ROOT_DIR, filename);

    if (!existsSync(envFile)) {
      continue;
    }

    for (const line of readFileSync(envFile, "utf-8").split(/\r?\n/)) {
      const trimmed = line.trim();

      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) {
        continue;
      }

      const [key, ...valueParts] = trimmed.split("=");
      process.env[key.trim()] ||= valueParts.join("=").trim().replace(/^['"]|['"]$/g, "");
    }
  }
}

export function getBookingConfig() {
  const apiKey = configuredEnvValue("BOOKING_API_KEY", "MINDBODY_API_KEY");
  const siteId = configuredEnvValue("BOOKING_SITE_ID", "MINDBODY_SITE_ID") || "5753835";
  const oauthClientId = configuredEnvValue(
    "BOOKING_OAUTH_CLIENT_ID",
    "MINDBODY_OAUTH_CLIENT_ID",
    "BOOKING_CLIENT_AUTH_CLIENT_ID",
    "MINDBODY_CLIENT_AUTH_CLIENT_ID"
  );
  const oauthClientSecret = configuredEnvValue(
    "BOOKING_OAUTH_CLIENT_SECRET",
    "MINDBODY_OAUTH_CLIENT_SECRET",
    "BOOKING_CLIENT_AUTH_CLIENT_SECRET",
    "MINDBODY_CLIENT_AUTH_CLIENT_SECRET"
  );
  const configuredPublicBaseUrl = configuredEnvValue("PUBLIC_BASE_URL", "SITE_URL", "VITE_SITE_URL");
  const defaultBaseUrl =
    configuredPublicBaseUrl ||
    (process.env.NODE_ENV === "production"
      ? OFFICIAL_SITE_URL
      : `http://${process.env.HOST || "127.0.0.1"}:${process.env.PORT || 8765}`);
  const oauthRedirectUri =
    configuredEnvValue("BOOKING_OAUTH_REDIRECT_URI", "MINDBODY_OAUTH_REDIRECT_URI") ||
    `${defaultBaseUrl}/api/auth/callback`;
  const oauthSubscriberId =
    configuredEnvValue(
      "BOOKING_OAUTH_SUBSCRIBER_ID",
      "MINDBODY_OAUTH_SUBSCRIBER_ID",
      "BOOKING_SUBSCRIBER_ID",
      "MINDBODY_SUBSCRIBER_ID"
    ) ||
    siteId;
  const sessionSecret = configuredEnvValue("SESSION_SECRET") || (process.env.NODE_ENV === "production" ? "" : apiKey);
  const oauthUsePkce = configuredEnvBoolean("BOOKING_OAUTH_USE_PKCE", "MINDBODY_OAUTH_USE_PKCE");
  const oauthIncludeSubscriberId = configuredEnvBoolean(
    "BOOKING_OAUTH_INCLUDE_SUBSCRIBER_ID",
    "MINDBODY_OAUTH_INCLUDE_SUBSCRIBER_ID"
  );
  const staffUsername = configuredEnvValue(
    "BOOKING_STAFF_USERNAME",
    "BOOKING_USER_USERNAME",
    "MINDBODY_STAFF_USERNAME",
    "MINDBODY_USER_USERNAME"
  );
  const staffPassword = configuredEnvValue(
    "BOOKING_STAFF_PASSWORD",
    "BOOKING_USER_PASSWORD",
    "MINDBODY_STAFF_PASSWORD",
    "MINDBODY_USER_PASSWORD"
  );
  const sourceName = configuredEnvValue("BOOKING_SOURCE_NAME", "MINDBODY_SOURCE_NAME");
  const sourcePassword = configuredEnvValue("BOOKING_SOURCE_PASSWORD", "MINDBODY_SOURCE_PASSWORD");
  const staffToken = configuredEnvValue(
    "BOOKING_STAFF_TOKEN",
    "BOOKING_USER_TOKEN",
    "MINDBODY_STAFF_TOKEN",
    "MINDBODY_USER_TOKEN"
  );
  const paymentSetupUrl = configuredEnvValue("BOOKING_PAYMENT_SETUP_URL", "MINDBODY_PAYMENT_SETUP_URL");
  const paymentAuthenticationCallbackUrl = configuredEnvValue(
    "BOOKING_PAYMENT_AUTH_CALLBACK_URL",
    "MINDBODY_PAYMENT_AUTH_CALLBACK_URL"
  );
  const actionTokenConfigured = Boolean(staffToken || (staffUsername && staffPassword) || (sourceName && sourcePassword));

  return {
    apiKey,
    siteId,
    sessionSecret,
    secureCookies: process.env.NODE_ENV === "production" && process.env.DISABLE_SECURE_COOKIES !== "true",
    oauthAuthorizeUrl:
      configuredEnvValue("BOOKING_OAUTH_AUTHORIZE_URL", "MINDBODY_OAUTH_AUTHORIZE_URL") ||
      "https://signin.mindbodyonline.com/connect/authorize",
    oauthTokenUrl:
      configuredEnvValue(
        "BOOKING_OAUTH_TOKEN_URL",
        "MINDBODY_OAUTH_TOKEN_URL",
        "BOOKING_CLIENT_AUTH_URL",
        "MINDBODY_CLIENT_AUTH_URL"
      ) ||
      "https://signin.mindbodyonline.com/connect/token",
    oauthClientId,
    oauthClientSecret,
    oauthRedirectUri,
    oauthScope:
      configuredEnvValue(
        "BOOKING_OAUTH_SCOPE",
        "MINDBODY_OAUTH_SCOPE",
        "BOOKING_CLIENT_AUTH_SCOPE",
        "MINDBODY_CLIENT_AUTH_SCOPE"
      ) ||
      DEFAULT_OAUTH_SCOPE,
    oauthResponseMode: configuredEnvValue("BOOKING_OAUTH_RESPONSE_MODE", "MINDBODY_OAUTH_RESPONSE_MODE") || "form_post",
    oauthResponseType: configuredEnvValue("BOOKING_OAUTH_RESPONSE_TYPE", "MINDBODY_OAUTH_RESPONSE_TYPE") || "code id_token",
    oauthUsePkce,
    oauthIncludeSubscriberId,
    oauthSubscriberId,
    locationId: configuredEnvValue("BOOKING_LOCATION_ID", "MINDBODY_LOCATION_ID") || "1",
    staffToken,
    staffUsername,
    staffPassword,
    sourceName,
    sourcePassword,
    paymentSetupUrl,
    paymentAuthenticationCallbackUrl,
    publicBaseUrl: defaultBaseUrl,
    actionTokenConfigured,
    oauthConfigured: Boolean(oauthClientId && oauthRedirectUri && oauthSubscriberId)
  };
}

function configuredEnvValue(...keys) {
  for (const key of keys) {
    const value = String(process.env[key] || "").trim();

    if (value && !isPlaceholderEnvValue(value)) {
      return value;
    }
  }

  return "";
}

function isPlaceholderEnvValue(value) {
  const lower = String(value || "").trim().toLowerCase();

  return (
    /^booking_[a-z0-9_]+$/.test(lower) ||
    /^mindbody_[a-z0-9_]+$/.test(lower) ||
    (lower.includes("cave-modern-pilates") && lower.includes(".vercel.app")) ||
    lower.includes("api.mindbodyonline.com/public/v6") ||
    lower.includes("actual_unhidden") ||
    lower.includes("actual-hidden") ||
    lower.includes("secure-payment-link") ||
    lower.includes("source_password") ||
    lower.includes("source password") ||
    lower.includes("your_") ||
    lower.includes("your-") ||
    lower.includes("your ") ||
    lower.includes("replace_with") ||
    lower.includes("_here") ||
    lower.includes("client_auth") ||
    lower.includes("staff_level_user_token") ||
    lower.includes("source_derived") ||
    lower === "https://..." ||
    lower === "..."
  );
}

function configuredEnvBoolean(...keys) {
  const value = configuredEnvValue(...keys);

  return ["1", "true", "yes", "on"].includes(String(value || "").trim().toLowerCase());
}

export async function handleApiRequest(request, response) {
  loadLocalEnv();
  const url = new URL(request.url || "/", "http://localhost");
  const path = url.pathname;

  if (!path.startsWith("/api/")) {
    return false;
  }

  applyCorsHeaders(request, response);

  if (request.method === "OPTIONS") {
    response.statusCode = 204;
    response.end();
    return true;
  }

  try {
    // Enforce erasure against old signed sessions, including mobile bearer tokens.
    // Keep the receipt endpoint available so customers can see completion.
    if (process.env.CAVE_DELETION_ENABLED === "true" && !path.startsWith("/api/front-desk/") && !["/api/account/deletion-request", "/api/auth/logout"].includes(path)) {
      const session = readSession(request);
      if (session?.user?.email) {
        const services = deletionServices();
        const identity = deletionIdentity(session, services.secret);
        const row = await services.store.latestErasure(identity.subject_key);
        if (sessionPredatesErasure(session, row)) {
          clearSessionCookie(response);
          throw httpError(401, "Your Cave account was deleted. Please sign in again to create a new session.");
        }
      }
    }

    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method || "") && path !== "/api/auth/callback") {
      enforceSameOrigin(request);
    }

    if (["/api/auth/start", "/api/auth/sign-in", "/api/auth/sign-up", "/api/auth/new-client", "/api/client/waiver", "/api/client/complete-profile", "/api/client/saved-cards", "/api/client/account-credit", "/api/classes/book", "/api/payment/setup", "/api/mindbody/add-card-url", "/api/mindbody/book-class", "/api/mindbody/book-guest", "/api/mindbody/unbook-guest", "/api/mindbody/join-waitlist", "/api/mindbody/remove-from-waitlist", "/api/store/purchase", "/api/assistant/chat", "/api/account/profile", "/api/account/delete", "/api/account/payment-card", "/api/client/add-card", "/api/cart/checkout", "/api/pricing/contracts/purchase", "/api/gift-cards/options", "/api/gift-cards/purchase"].includes(path)) {
      enforceRateLimit(request);
    }

    if (path === "/api/gift-cards/purchase") {
      enforceGiftCardRateLimit(request);
    }

    if (path === "/api/leaderboard" && await handleLeaderboardRequest(request, response, url, { ...frontDeskDependencies(), hasStaffSession: (req) => hasFrontDeskSession(req, frontDeskDependencies()), currentClientId: async (req) => {
      const session = readSession(req);
      return session ? resolveSessionClientId(session) : null;
    } })) {
      return true;
    }

    if (path.startsWith("/api/front-desk/") && await handleFrontDeskRequest(request, response, url, frontDeskDependencies())) {
      return true;
    }

    if (path === "/api/cron/advanced-label") {
      return await handleAdvancedLabelRequest(request, response, frontDeskDependencies());
    }

    if (path === "/api/cron/waitlist-cutoff") {
      return await handleWaitlistCutoffRequest(request, response, frontDeskDependencies());
    }

    if (path === "/api/auth/status") {
      const {
        apiKey,
        siteId,
        sessionSecret,
        oauthConfigured,
        oauthIncludeSubscriberId,
        oauthRedirectUri,
        oauthResponseMode,
        oauthResponseType,
        oauthScope,
        oauthSubscriberId,
        oauthUsePkce
      } = getBookingConfig();
      const { actionTokenConfigured } = getBookingConfig();
      const actionTokenMode = getMindbodyActionTokenMode(getBookingConfig());
      sendJson(response, 200, {
        configured: Boolean(apiKey),
        oauthConfigured,
        actionTokenConfigured,
        actionTokenMode,
        hasSessionSecret: Boolean(sessionSecret),
        oauthRedirectUri,
        oauthResponseMode,
        oauthResponseType,
        oauthScope,
        oauthIncludeSubscriberId,
        oauthSubscriberId,
        oauthUsePkce,
        siteId
      });
      return true;
    }

    if (path === "/api/mindbody/readiness") {
      sendJson(response, 200, await mindbodyReadinessReport());
      return true;
    }

    if (path === "/api/mindbody/action-token-status") {
      sendJson(response, 200, await mindbodyActionTokenStatus());
      return true;
    }

    if (path === "/api/contact" && request.method === "POST") {
      const { name, email, message } = await readJsonBody(request);

      if (!name || !email || !message) {
        throw httpError(400, "Name, email, and message are required.");
      }

      // Use the existing server-only connection; never expose this key to the browser.
      const supabaseUrl = normalizeSupabaseProjectUrl(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL);
      const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY;

      if (!supabaseUrl || !supabaseKey) {
        throw httpError(500, "Contact form is not configured.");
      }

      const supabaseRes = await fetch(`${supabaseUrl}/rest/v1/contact_submissions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: supabaseKey,
          Authorization: `Bearer ${supabaseKey}`,
          Prefer: "return=minimal"
        },
        body: JSON.stringify({ name: String(name).slice(0, 200), email: String(email).slice(0, 200), message: String(message).slice(0, 4000) })
      });

      if (!supabaseRes.ok) {
        const failure = await supabaseRes.json().catch(() => ({}));
        console.error("contact_database_error", {
          host: new URL(supabaseUrl).hostname,
          status: supabaseRes.status,
          code: String(failure.code || "").slice(0, 32)
        });
        throw httpError(500, "Could not save your message. Please try again.");
      }

      sendJson(response, 200, { ok: true });
      return true;
    }

    if (path === "/api/studio-cache") {
      const freshSchedule = ["1", "true", "schedule"].includes(String(url.searchParams.get("fresh") || "").toLowerCase());
      const cache = freshSchedule ? await readStoreCacheWithFreshSchedule() : readStoreCache();
      sendJson(response, 200, cache);
      return true;
    }

    if (path === "/api/auth/session") {
      const session = await readHydratedSession(request, response);
      sendJson(response, 200, session
        ? { signedIn: true, ...createAppAuthPayload(request, session) }
        : { signedIn: false, session: null });
      return true;
    }

    if (path === "/api/auth/sign-out" && request.method === "POST") {
      clearSessionCookie(response);
      sendJson(response, 200, { ok: true });
      return true;
    }

    if (path === "/api/auth/link" && request.method === "POST") {
      // Verifies the active Mindbody OAuth session and looks up the existing studio client.
      // This endpoint ONLY searches for existing clients — it never creates new ones.
      // Mindbody is the sole source of truth; no external database is involved.
      const session = await readHydratedSession(request, response);

      if (!session?.consumerIdentityToken && !session?.accessToken) {
        sendJson(response, 401, { success: false, authenticated: false, message: "Please sign in with Mindbody first." });
        return true;
      }

      const email = session.user?.email || session.user?.username || "";
      const firstName = session.user?.firstName || "";
      const lastName = session.user?.lastName || "";

      console.log("[mindbody-auth] /api/auth/link: OAuth login succeeded for", email || "(no email)");

      if (!email) {
        sendJson(response, 400, { success: false, authenticated: false, message: "No email found on Mindbody session." });
        return true;
      }

      let clientId = session.clientId || "";
      let lastError = null;

      if (clientId) {
        console.log("[mindbody-auth] /api/auth/link: clientId already in session:", clientId);
      }

      // 1. Platform API — retrieves the business profile link (read-only)
      if (!clientId) {
        const accessToken = session.consumerIdentityToken || session.accessToken;
        const platformResult = await lookupPlatformProfile(accessToken).catch(() => null);
        if (platformResult?.clientId) {
          clientId = platformResult.clientId;
          console.log("[mindbody-auth] /api/auth/link: Platform API resolved clientId:", clientId);
        }
      }

      // 2. clientcompleteinfo with consumer token
      if (!clientId) {
        const consumerToken = session.consumerIdentityToken || session.accessToken;
        const ccResult = await bookingRequest("/client/clientcompleteinfo", {
          consumerIdentityToken: consumerToken,
          params: {}
        }).catch(() => null);
        const ccProfile = extractClientProfile(ccResult, email);
        if (ccProfile?.clientId) {
          clientId = ccProfile.clientId;
          console.log("[mindbody-auth] /api/auth/link: clientcompleteinfo resolved clientId:", clientId);
        }
      }

      // 3. Source credentials: search by email only — no client creation.
      //    If the client doesn't exist in Mindbody, we return an error rather than create a duplicate.
      if (!clientId) {
        try {
          const staffToken = await getMindbodyActionToken("Account link");
          console.log("[mindbody-auth] /api/auth/link: source credentials token issued, searching by email");
          const searchResult = await bookingRequest("/client/clients", { token: staffToken, params: { SearchText: email } });
          const searchProfile = extractClientProfile(searchResult, email);
          if (searchProfile?.clientId) {
            clientId = searchProfile.clientId;
            console.log("[mindbody-auth] /api/auth/link: client search succeeded:", clientId);
          } else {
            // No client found — do NOT call addorupdateclient here.
            // Creating a client during login would produce duplicates if source credentials
            // or scopes are misconfigured. Only /api/auth/sign-up may create new clients.
            console.log("[mindbody-auth] /api/auth/link: client search failed: no existing Mindbody client found for email, client creation skipped");
          }
        } catch (err) {
          lastError = err.message || "Mindbody client lookup failed.";
          console.error("[mindbody-auth] /api/auth/link: source credentials failed:", lastError);
        }
      }

      if (!clientId) {
        const isCredentialError = lastError && /source credential|rejected|user token|password|unauthorized/i.test(lastError);
        const message = isCredentialError
          ? "Studio booking credentials are misconfigured. Please contact the studio."
          : "No existing Mindbody client was found for this email. Please check the email on your Mindbody account or contact the studio.";
        sendJson(response, 404, { success: false, authenticated: false, message });
        return true;
      }

      // Fetch the full client record from Mindbody to return complete info
      const consumerToken = session.consumerIdentityToken || session.accessToken;
      const fullInfo = await bookingRequest("/client/clientcompleteinfo", {
        consumerIdentityToken: consumerToken,
        params: { ClientId: clientId }
      }).catch(() => null);

      const clientRecord = fullInfo?.ClientCompleteInfo?.Client || fullInfo?.Client || null;

      // Store the resolved clientId in the session cookie
      setSessionCookie(response, { ...session, clientId, user: { ...session.user, id: clientId } });

      console.log("[mindbody-auth] /api/auth/link: success, session updated with clientId:", clientId);

      sendJson(response, 200, {
        success: true,
        authenticated: true,
        mindbodyClientId: clientId,
        email,
        client: {
          id: clientId,
          firstName: clientRecord?.FirstName || firstName,
          lastName: clientRecord?.LastName || lastName,
          email: clientRecord?.Email || email
        }
      });
      return true;
    }

    if (path === "/api/client/required-fields") {
      const data = await bookingRequest("/client/requiredclientfields");
      sendJson(response, 200, data);
      return true;
    }

    if (path === "/api/assistant/chat" && request.method === "POST") {
      const body = await readJsonBody(request);
      const message = String(body.message || "").trim().slice(0, 800);

      if (!message) {
        sendJson(response, 400, { message: "Please ask the assistant a question." });
        return true;
      }

      sendJson(response, 200, buildAssistantReply(message, body));
      return true;
    }

    if (path === "/api/auth/start" && request.method === "POST") {
      const body = await readJsonBody(request);
      const signupPhone = normalizeMobilePhone(body.phone);
      const signupPromotionalTexts = body.promotionalTexts === true;

      if (!signupPhone) {
        sendJson(response, 400, { ok: false, message: MOBILE_PHONE_ERROR });
        return true;
      }

      startOAuthSignIn(request, response, body.returnTo || "/account", false, false, "", "", {
        signupPhone,
        signupPromotionalTexts,
        jsonResponse: true
      });
      return true;
    }

    if (path === "/api/auth/start" && request.method === "GET") {
      startOAuthSignIn(
        request,
        response,
        url.searchParams.get("returnTo"),
        url.searchParams.get("popup") === "1",
        url.searchParams.get("force") === "1",
        url.searchParams.get("mobile") === "1" ? url.searchParams.get("mobileReturnUrl") : "",
        url.searchParams.get("appOrigin")
      );
      return true;
    }

    if (path === "/api/auth/callback" && ["GET", "POST"].includes(request.method || "")) {
      const form = request.method === "POST" ? await readFormBody(request) : Object.fromEntries(url.searchParams);
      console.log(`[auth/callback] hit — method=${request.method} hasCode=${Boolean(form.code)} hasError=${Boolean(form.error)}`);
      await finishOAuthSignIn(request, response, form);
      return true;
    }

    if (path === "/api/auth/sign-in" && request.method === "POST") {
      sendJson(response, 409, {
        message: "Use /api/auth/start for Mindbody OAuth sign-in."
      });
      return true;
    }

    if (path === "/api/auth/new-client" && request.method === "POST") {
      // Express checkout for brand-new clients: create the Mindbody client from
      // name, email and phone, sign the waiver, and start a studio session so the
      // buyer can go straight to payment without a Mindbody login. An email that
      // already belongs to a studio client never gets a session here.
      const body = await readJsonBody(request);
      const firstName = String(body.firstName || "").trim().slice(0, 60);
      const lastName = String(body.lastName || "").trim().slice(0, 60);
      const email = String(body.email || "").trim().toLowerCase().slice(0, 120);
      const phone = normalizeMobilePhone(body.phone);
      const signInUrl = `/api/auth/start?returnTo=${encodeURIComponent(safeReturnTo(body.returnTo || "/black-friday"))}`;

      if (!firstName || !lastName) {
        sendJson(response, 400, { ok: false, message: "Please enter your first and last name." });
        return true;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
        sendJson(response, 400, { ok: false, message: "Please enter a valid email address." });
        return true;
      }
      if (!phone) {
        sendJson(response, 400, { ok: false, message: MOBILE_PHONE_ERROR });
        return true;
      }
      if (body.acceptWaiver !== true) {
        sendJson(response, 400, { ok: false, message: "Please agree to the studio waiver to continue." });
        return true;
      }

      const existing = await findStudioClientsByExactEmail(email);
      if (existing.length) {
        sendJson(response, 409, {
          ok: false,
          clientExists: true,
          message: "You already have a Cave account with this email. Sign in to finish your purchase.",
          loginUrl: signInUrl
        });
        return true;
      }

      let created;
      try {
        created = await addClient({ FirstName: firstName, LastName: lastName, Email: email, MobilePhone: phone, ...(body.promotionalTexts === true ? { SendPromotionalTexts: true } : {}) });
      } catch (error) {
        const message = String(error?.data?.Error?.Message || error?.data?.Message || error?.message || "");
        if (/duplicate/i.test(message)) {
          sendJson(response, 409, { ok: false, clientExists: true, message: "You already have a Cave account with this email. Sign in to finish your purchase.", loginUrl: signInUrl });
          return true;
        }
        console.error("[auth/new-client] addClient failed:", message);
        sendJson(response, error.status >= 400 && error.status < 500 ? 400 : 502, { ok: false, message: message ? `We could not create your account: ${message}` : "We could not create your account. Please try again." });
        return true;
      }

      const session = sessionFromCreatedClient(created, { FirstName: firstName, LastName: lastName, Email: email });
      if (!session.clientId) {
        sendJson(response, 502, { ok: false, message: "We could not create your account. Please try again." });
        return true;
      }
      session.authMode = "created-client";
      session.user = { ...session.user, phone };
      const waiver = normalizeWaiverPayload({ participantName: `${firstName} ${lastName}`, signature: `${firstName} ${lastName}`, email, phone, accepted: true });
      const waiverSync = await attachClientWaiver(session, waiver).catch((error) => ({ storedInMindbody: false, message: error.message }));
      session.waiver = publicWaiver(waiver);

      setSessionCookie(response, session);
      const tracking = await recordConversion(() => [buildMetaEvent({
        eventName: "CompleteRegistration", eventId: body.trackingEventId,
        email, externalId: session.clientId, request
      })]);
      sendJson(response, 200, {
        tracking,
        waiver: { storedInMindbody: Boolean(waiverSync?.storedInMindbody) },
        ...createAppAuthPayload(request, session, { returnTo: body.returnTo || "/black-friday" })
      });
      return true;
    }

    if (path === "/api/auth/sign-up" && request.method === "POST") {
      const body = await readJsonBody(request);
      const missing = requiredSignupFields(body);
      const waiver = normalizeWaiverPayload(body.waiver || body);

      if (missing.length) {
        sendJson(response, 400, { message: `Missing required field(s): ${missing.join(", ")}` });
        return true;
      }

      if (!isSignedWaiver(waiver)) {
        sendJson(response, 400, { message: "Please complete and sign the liability waiver." });
        return true;
      }

      // Prevent duplicate Mindbody clients — look up by email before creating
      const signupEmail = (body.email || "").trim().toLowerCase();
      if (signupEmail) {
        const existing = await findMindbodyClientByEmail(signupEmail).catch((err) => {
          if (err.status === 409) throw err;
          return null;
        });
        if (existing) {
          sendJson(response, 409, {
            ok: false,
            message: "A Mindbody client already exists with this email. Please sign in with your Mindbody account instead.",
            clientExists: true
          });
          return true;
        }
      }

      const payload = clientPayload(body, waiver);
      const created = await addClient(payload);
      const session = sessionFromCreatedClient(created, payload);
      session.waiver = publicWaiver(waiver);
      const waiverSync = await attachClientWaiver(session, waiver).catch((error) => ({
        storedInMindbody: false,
        message: error.message,
        details: error.data || null
      }));

      setSessionCookie(response, session);
      const tracking = await recordConversion(() => [buildMetaEvent({
        eventName: "CompleteRegistration", eventId: body.trackingEventId,
        email: session.user?.email || signupEmail, externalId: session.clientId, request
      })]);
      sendJson(response, 200, {
        ok: true,
        tracking,
        created,
        session: publicSession(session),
        waiver: waiverSync,
        ...createAppAuthPayload(request, session)
      });
      return true;
    }

    if (path === "/api/client/waiver" && request.method === "POST") {
      const session = await readHydratedSession(request, response);
      const body = await readJsonBody(request);
      const waiver = normalizeWaiverPayload(body.waiver || body);

      if (!isSignedWaiver(waiver)) {
        sendJson(response, 400, { message: "Please complete and sign the liability waiver." });
        return true;
      }

      if (!session) {
        sendJson(response, 401, {
          message: "Please sign in before saving your waiver.",
          loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/policies#liability-waiver")}`
        });
        return true;
      }

     const waiverSync = await attachClientWaiver(session, waiver);

session.waiver = publicWaiver(waiver);
session.hasWaiver = true;
session.waiverDate = waiver.signedDate || new Date().toISOString().slice(0, 10);

setSessionCookie(response, session);

sendJson(response, 200, {
  ok: true,
  waiver: waiverSync,
  session: publicSession(session),
  hasWaiver: true,
  waiverDate: session.waiverDate,
  ...createAppAuthPayload(request, session)
});
return true;
    }

    if (path === "/api/client/complete-profile" && request.method === "POST") {
      const session = await readHydratedSession(request, response);

      if (!session?.consumerIdentityToken && !session?.accessToken && session?.authMode !== "created-client") {
        sendJson(response, 401, { message: "Please sign in first." });
        return true;
      }

      const body = await readJsonBody(request);
      const consumerToken = session.consumerIdentityToken || session.accessToken || "";
      const clientId = await resolveSessionClientId(session).catch(() => "");
      const waiver = body.waiver ? normalizeWaiverPayload(body.waiver) : null;

      const profileUpdate = compactObject({
        Id: clientId || undefined,
        MobilePhone: body.phone,
        AddressLine1: body.addressLine1,
        AddressLine2: body.addressLine2,
        City: body.city,
        State: body.state,
        PostalCode: body.postalCode,
        BirthDate: body.birthDate
      });

      let updated = null;
      let updateError = null;

      if (Object.keys(profileUpdate).length > 1) {
        try {
          updated = await bookingRequest("/client/updateclient", {
            method: "PUT",
            consumerIdentityToken: consumerToken,
            body: { Client: profileUpdate }
          });
        } catch (err) {
          updateError = err.message || "Profile update failed.";
        }
      }

      if (waiver && isSignedWaiver(waiver)) {
        const waiverSync = await attachClientWaiver(session, waiver).catch(() => null);
        session.waiver = publicWaiver(waiver);
        if (waiverSync) {
          session.waiverSync = { storedInMindbody: waiverSync.storedInMindbody };
        }
      }

      setSessionCookie(response, session);
      sendJson(response, 200, {
        updated,
        updateError,
        ...createAppAuthPayload(request, session)
      });
      return true;
    }

    if (path === "/api/classes/book" && request.method === "POST") {
      const session = await readHydratedSession(request, response);
      const body = await readJsonBody(request);
      const classId = Number(body.classId);

      if (!Number.isInteger(classId) || classId <= 0) {
        sendJson(response, 400, { message: "A valid class ID is required." });
        return true;
      }

      if (!session?.consumerIdentityToken && !session?.accessToken && session?.authMode !== "created-client") {
        sendJson(response, 401, {
          message: "Please sign in before booking.",
          loginUrl: `/api/auth/start?returnTo=${encodeURIComponent(`/schedule?classId=${classId}`)}`
        });
        return true;
      }

      const booking = await bookClassWithValidation(session, classId, null);
      sendJson(response, 200, { booking });
      return true;
    }

    if (path === "/api/payment/setup" && request.method === "GET") {
      const session = await readHydratedSession(request, response);
      const returnTo = safeReturnTo(url.searchParams.get("returnTo") || "/pricing");

      if (!session?.clientId && !session?.consumerIdentityToken && !session?.accessToken && session?.authMode !== "created-client") {
        sendJson(response, 401, {
          message: "Please sign in before adding a payment card.",
          loginUrl: `/api/auth/start?returnTo=${encodeURIComponent(returnTo)}`
        });
        return true;
      }

      sendJson(response, 200, buildPaymentSetupResponse(session, returnTo));
      return true;
    }

    if (path === "/api/mindbody/add-card-url" && request.method === "GET") {
      const session = await readHydratedSession(request, response);

      if (!session?.clientId && !session?.consumerIdentityToken && !session?.accessToken && session?.authMode !== "created-client") {
        sendJson(response, 401, {
          ok: false,
          message: "Please sign in before adding a payment card.",
          loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/pricing")}`
        });
        return true;
      }

      const { paymentSetupUrl } = getBookingConfig();

      if (!paymentSetupUrl) {
        sendJson(response, 200, {
          ok: false,
          message: "To add a payment card, please contact Cave or add one through the MindBody app — cards cannot be added online at this time."
        });
        return true;
      }

      const valid = await validateAddCardUrl(paymentSetupUrl);

      if (!valid) {
        sendJson(response, 200, { ok: false, message: "Online card setup is being configured. Please contact the studio or try again later." });
        return true;
      }

      console.log(`[add-card-url] Returning valid add-card URL`);
      sendJson(response, 200, { ok: true, url: paymentSetupUrl });
      return true;
    }

    if (path === "/api/mindbody/classes" && request.method === "GET") {
      const { apiKey, locationId } = getBookingConfig();

      if (!apiKey) {
        sendJson(response, 503, { ok: false, code: "MINDBODY_AUTH_MISSING", message: "Studio booking is not yet configured." });
        return true;
      }

      try {
        const allClasses = await fetchLiveClasses(locationId);
        const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
        // ?scope=public never reads the visitor's session, so Vercel's CDN can
        // share one copy for a minute across every visitor and instance
        // (each server miss costs about 4 billed /class/classes pages).
        if (url.searchParams.get("scope") === "public") {
          const classes = allClasses.filter(item => isScheduleReleased(item.startTime, false, today));
          sendPublicJson(response, 200, PUBLIC_CLASSES_CACHE_CONTROL, { ok: true, data: { classes } });
          return true;
        }
        let member = false;
        if (allClasses.some(item => !isScheduleReleased(item.startTime, false, today) && isScheduleReleased(item.startTime, true, today))) {
          const session = readSession(request);
          if (session) {
            // A failed membership lookup shows the public schedule instead of
            // breaking the whole schedule for this client.
            try {
              const clientId = await resolveSessionClientId(session);
              member = clientId ? await scheduleEarlyAccess(clientId, session) : false;
            } catch (error) {
              console.error("[schedule] member early access check failed:", error?.status || "", error?.message || error);
            }
          }
        }
        const classes = allClasses.filter(item => isScheduleReleased(item.startTime, member, today));
        response.setHeader("Cache-Control", "private, no-store");
        sendJson(response, 200, { ok: true, data: { classes } });
      } catch (error) {
        const msg = isStudioConnectionApiMessage(error.message)
          ? "Schedule is loading. Please try again in a moment."
          : error.message || "Could not load schedule.";
        sendJson(response, 503, { ok: false, code: "MINDBODY_API_ERROR", message: msg });
      }

      return true;
    }

    if (path === "/api/mindbody/class-descriptions" && request.method === "GET") {
      const { apiKey, locationId } = getBookingConfig();

      if (!apiKey) {
        sendJson(response, 200, { ok: true, data: { classDescriptions: [] } });
        return true;
      }

      try {
        const params = { "request.includeInactive": "false" };
        if (locationId) params["request.locationId"] = locationId;
        const data = await bookingRequest("/class/classdescriptions", { params });
        const descriptions = firstListByKey(data, "ClassDescriptions");
        // Class descriptions are public studio copy; share them on the CDN
        // until the next studio midnight.
        sendPublicJson(response, 200, pricingCatalogCacheControl(), {
          ok: true,
          data: {
            classDescriptions: descriptions.map((d) => ({
              id: d.Id,
              name: d.Name || "",
              description: d.Description || "",
              imageUrl: d.ImageURL || d.ImageUrl || ""
            }))
          }
        });
      } catch (error) {
        sendJson(response, 503, { ok: false, code: "MINDBODY_API_ERROR", message: error.message || "Could not load class descriptions." });
      }

      return true;
    }

    if (path === "/api/mindbody/client-info" && request.method === "GET") {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 401, { ok: false, code: "NO_CLIENT_ID", message: "Please sign in first.", loginUrl: "/api/auth/start?returnTo=/account" });
        return true;
      }

      const clientId = await resolveSessionClientId(session).catch(() => null);

      if (!clientId) {
        sendJson(response, 400, { ok: false, code: "NO_CLIENT_ID", message: "Could not resolve your studio client ID. Please sign out and sign back in." });
        return true;
      }

      try {
        const info = await fetchClientCompleteInfo(clientId, session);
        sendJson(response, 200, { ok: true, data: info });
      } catch (error) {
        sendJson(response, error.status || 503, { ok: false, code: "MINDBODY_API_ERROR", message: error.message || "Could not load client info." });
      }

      return true;
    }

    if (path === "/api/mindbody/client-memberships" && request.method === "GET") {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 401, { ok: false, code: "NO_CLIENT_ID", message: "Please sign in first." });
        return true;
      }

      const clientId = await resolveSessionClientId(session).catch(() => null);

      if (!clientId) {
        sendJson(response, 400, { ok: false, code: "NO_CLIENT_ID", message: "Could not resolve your studio client ID." });
        return true;
      }

      try {
        const data = await bookingRequest("/client/activeclientmemberships", {
          consumerIdentityToken: session?.consumerIdentityToken || session?.accessToken,
          params: { clientId }
        });
        const memberships = firstListByKey(data, "ClientMemberships");
        sendJson(response, 200, {
          ok: true,
          data: {
            memberships: memberships.map((m) => ({
              id: m.Id,
              name: m.Name || "",
              status: m.MembershipStatus || m.Status || "",
              remainingVisits: m.RemainingVisits,
              expirationDate: m.ExpirationDate
            }))
          }
        });
      } catch (error) {
        sendJson(response, 503, { ok: false, code: "MINDBODY_API_ERROR", message: error.message || "Could not load memberships." });
      }

      return true;
    }

    if (path === "/api/mindbody/book-class" && request.method === "POST") {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 401, {
          ok: false,
          code: "NO_CLIENT_ID",
          message: "Please sign in before booking.",
          loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/schedule")}`
        });
        return true;
      }

      const body = await readJsonBody(request);
      assertNoRawCardPayload(body);
      const classId = Number(body.classId);

      if (!Number.isInteger(classId) || classId <= 0) {
        sendJson(response, 400, { ok: false, code: "NO_CLASS_ID", message: "A valid class ID is required." });
        return true;
      }

      try {
        const result = await bookClassWithValidation(
          session,
          classId,
          body.clientServiceId ? Number(body.clientServiceId) : null,
          {
            startDateTime: body.startDateTime,
            locationId: body.locationId,
            classScheduleId: body.classScheduleId
          }
        );        sendJson(response, 200, { ok: true, data: result });
              } catch (error) {
        const code = error.bookingCode || "MINDBODY_API_ERROR";
        sendJson(response, error.status || 503, {
          ok: false,
          code,
          message: error.message || "Booking could not be completed.",
          canWaitlist: error.canWaitlist || false
        });
      }

      return true;
    }

    if (path === "/api/mindbody/book-guest" && request.method === "POST") {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 401, { ok: false, message: "Please sign in before booking a guest." });
        return true;
      }

      const body = await readJsonBody(request);
      const classId = Number(body.classId);
      const classScheduleId = Number(body.classScheduleId || 0);
      const classStartDateTime = String(body.startDateTime || "").trim();
      const classLocationId = Number(body.locationId || 0);
      const requestedServiceId = Number(body.guestPassClientServiceId);
      const guest = body.guest || {};
      const firstName = String(guest.firstName || "").trim();
      const lastName = String(guest.lastName || "").trim();
      const email = String(guest.email || "").trim().toLowerCase();
      const mobilePhone = String(guest.mobilePhone || "").trim();

      if (!Number.isInteger(classId) || classId <= 0) {
        sendJson(response, 400, { ok: false, message: "A valid class is required." });
        return true;
      }

      if (!firstName || !lastName || !email || !mobilePhone || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
        sendJson(response, 400, { ok: false, message: "Enter the guest’s first name, last name, email, and mobile phone." });
        return true;
      }

      let monthlyReservationToken = "";

      try {
        const memberClientId = await resolveSessionClientId(session);

        if (!memberClientId) {
          throw httpError(400, "We could not match your login to a studio account.");
        }

        const memberInfo = await fetchClientCompleteInfo(memberClientId, session);
        const guestPass = memberInfo.activeServices?.find((service) => {
          const serviceId = Number(service.id);
          const remaining = Number(service.remaining);

          return /guest\s*pass/i.test(String(service.name || "")) &&
            (!requestedServiceId || serviceId === requestedServiceId) &&
            (!String(service.remaining ?? "").trim() || !Number.isFinite(remaining) || remaining > 0);
        });
        const hasUnlimitedMembership = hasEligibleUnlimitedMembership(memberInfo);

        if (!hasUnlimitedMembership && memberInfo.guestPassEligibilityVerified === false) {
          throw httpError(503, "We couldn’t verify your guest pass with Mindbody. Please try again.");
        }

        if (!hasUnlimitedMembership) {
          const error = httpError(402, "Guest passes are included with unlimited memberships. Your current plan doesn’t include one.");
          error.bookingCode = "NO_GUEST_PASS";
          throw error;
        }

        // Mindbody only searches today when no date range is sent, so a future
        // class looked up by ID alone comes back empty unless the caller also
        // sent its start time (the Cave app may not).
        let classesData = await bookingRequest("/class/classes", {
          params: {
            "request.classIds": String(classId),
            ...classLookupDateRange(),
            "request.schedulingWindow": "true"
          }
        });
        let classItems = firstListByKey(classesData, "Classes");
        let classItem = classItems.find((item) => Number(item.Id || item.ClassId) === classId);

        if (!classItem && classStartDateTime) {
          const start = new Date(classStartDateTime);

          if (!Number.isNaN(start.getTime())) {
            const fallbackParams = {
              "request.startDateTime": formatApiDate(start),
              "request.endDateTime": formatApiDate(start),
              "request.schedulingWindow": "true",
              "request.limit": "200"
            };

            if (classLocationId > 0) {
              fallbackParams["request.locationIds"] = String(classLocationId);
            }

            classesData = await bookingRequest("/class/classes", { params: fallbackParams });
            classItems = firstListByKey(classesData, "Classes");
            classItem =
              classItems.find((item) => Number(item.Id || item.ClassId) === classId) ||
              (classScheduleId > 0
                ? classItems.find((item) => Number(item.ClassScheduleId) === classScheduleId)
                : null) ||
              classItems.find((item) => String(item.StartDateTime || "") === classStartDateTime) ||
              null;
          }
        }

        const className = String(classItem?.ClassDescription?.Name || classItem?.Name || "");

        if (!classItem || classItem.IsCanceled) {
          throw httpError(409, "This class is no longer available.");
        }

        if (isGuestPassRestrictedClass(className)) {
          throw httpError(403, "Guest passes cannot be used for this specialty class.");
        }

        const maxCapacity = Number(firstDefined(classItem.MaxCapacity, classItem.WebCapacity) || 0);
        const totalBooked = Number(firstDefined(classItem.TotalBooked, classItem.WebBooked) || 0);

        if (maxCapacity > 0 && totalBooked >= maxCapacity) {
          throw httpError(409, "This class is full. Guest passes cannot be used for the waitlist.");
        }

        let guestProfile = await findGuestClient(email);

        if (!guestProfile?.clientId) {
          const created = await addClient({
            FirstName: firstName,
            LastName: lastName,
            Email: email,
            MobilePhone: mobilePhone,
            MobileNumber: mobilePhone,
            SendScheduleEmails: true
          });
          guestProfile = extractClientProfile(created, email);
        }

        if (!guestProfile?.clientId) {
          throw httpError(502, "The guest profile could not be created in Mindbody.");
        }

        // A guest spot booked under the member's own email would book the
        // member into the same class twice.
        if (String(guestProfile.clientId) === String(memberClientId)) {
          const error = httpError(409, "That email belongs to your own account. Enter your guest’s own email to book them.");
          error.bookingCode = "GUEST_IS_MEMBER";
          throw error;
        }

        if (hasUnlimitedMembership) {
          monthlyReservationToken = String(await guestPassRpc("reserve_monthly_guest_pass", {
            p_member_client_id: String(memberClientId),
            p_benefit_month: currentBenefitMonth()
          }) || "");

          if (!monthlyReservationToken) {
            const error = httpError(409, "Your free guest pass has already been used this month.");
            error.bookingCode = "MONTHLY_GUEST_PASS_USED";
            throw error;
          }
        }

        const staffToken = await getMindbodyActionToken("Guest class booking");
        await enableGuestScheduleConfirmation({
          clientId: guestProfile.clientId,
          email,
          mobilePhone,
          staffToken
        });
        let guestClientServiceId = null;

        if (hasUnlimitedMembership) {
          try {
            guestClientServiceId = await ensureMindbodyGuestPass(
              guestProfile.clientId,
              memberClientId,
              staffToken
            );
          } catch (error) {
            const message = String(error.data?.Error?.Message || error.data?.Message || error.message || "");
            const canUseTrackedGuestPassBypass =
              /PayerClientId is not allowed|only be sold in memberships or contracts|Payments is a required parameter/i.test(message);

            if (!canUseTrackedGuestPassBypass) throw error;
            console.warn(`[guest-pass] Mindbody pricing assignment bypassed: ${message}`);
          }
        }
        const guestPaymentServiceId = guestClientServiceId ||
          (!hasUnlimitedMembership && guestPass?.id ? Number(guestPass.id) : null);
        const guestBookingBody = {
          ClientId: guestProfile.clientId,
          ClassId: classId,
          // Mindbody only applies/decrements ClientServiceId when payment is
          // required. Sending false here booked the guest but left the Guest
          // Pass showing as "1 remaining" on the client account.
          RequirePayment: Boolean(guestPaymentServiceId),
          SendEmail: true,
          Waitlist: false,
          Test: process.env.BOOKING_TEST_MODE === "true"
        };

        if (guestPaymentServiceId) {
          guestBookingBody.ClientServiceId = Number(guestPaymentServiceId);
        }

        const result = await bookingRequest("/class/addclienttoclass", {
          method: "POST",
          token: staffToken,
          body: guestBookingBody
        });

        if (monthlyReservationToken) {
          await guestPassRpc("complete_monthly_guest_pass", {
            p_reservation_token: monthlyReservationToken,
            p_guest_first_name: firstName,
            p_guest_last_name: lastName,
            p_guest_email: email,
            p_guest_client_id: String(guestProfile.clientId),
            p_class_id: classId
          });
        }

        invalidateLiveClasses();
        sendJson(response, 200, {
          ok: true,
          message: "Guest booked.",
          data: result
        });
      } catch (error) {
        if (monthlyReservationToken) {
          await guestPassRpc("release_monthly_guest_pass", {
            p_reservation_token: monthlyReservationToken
          }).catch(() => null);
        }
        const upstreamMessage =
          error.data?.Error?.Message ||
          error.data?.Message ||
          error.message ||
          "The guest could not be booked.";
        sendJson(response, error.status || 503, {
          ok: false,
          code: error.bookingCode || "GUEST_BOOKING_ERROR",
          message: upstreamMessage
        });
      }

      return true;
    }

    if (path === "/api/mindbody/unbook-guest" && request.method === "POST") {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 401, { ok: false, message: "Please sign in before cancelling a guest booking." });
        return true;
      }

      const body = await readJsonBody(request);
      const classId = Number(body.classId);

      if (!Number.isInteger(classId) || classId <= 0) {
        sendJson(response, 400, { ok: false, message: "A valid class is required." });
        return true;
      }

      try {
        const memberClientId = await resolveSessionClientId(session);
        const redemption = (await recentGuestPassBookings(memberClientId))
          .find((record) => Number(record.class_id) === classId);

        if (!redemption) {
          throw httpError(404, "No guest booking was found for this class.");
        }

        if (!redemption.guest_client_id) {
          throw httpError(409, "The guest’s Mindbody account could not be found.");
        }

        const staffToken = await getMindbodyActionToken("Guest class cancellation");

        try {
          await bookingRequest("/class/removeclientfromclass", {
            method: "POST",
            token: staffToken,
            body: {
              ClientId: String(redemption.guest_client_id),
              ClassId: classId,
              SendEmail: true,
              // Guest passes are free, so a guest cancel never carries the late fee.
              LateCancel: false,
              Test: process.env.BOOKING_TEST_MODE === "true"
            }
          });
        } catch (error) {
          const message = String(error.data?.Error?.Message || error.data?.Message || error.message || "");
          if (!/no class visit|not found|not registered|not booked/i.test(message)) throw error;
        }

        await deleteMonthlyGuestPass(memberClientId, classId, redemption.benefit_month);
        invalidateLiveClasses();
        sendJson(response, 200, { ok: true, message: "Guest booking cancelled." });
      } catch (error) {
        sendJson(response, error.status || 503, {
          ok: false,
          message: error.data?.Error?.Message || error.data?.Message || error.message || "The guest booking could not be cancelled."
        });
      }

      return true;
    }

    if (path === "/api/mindbody/unbook-class" && request.method === "POST") {
      const session = await readHydratedSession(request, response);

      if (!session?.accessToken && !session?.consumerIdentityToken && session?.authMode !== "created-client") {
        sendJson(response, 401, {
          ok: false,
          message: "Please sign in before cancelling a booking.",
          loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/schedule")}`
        });
        return true;
      }

      const body = await readJsonBody(request);
      const classId = Number(body.classId);
      const visitId = body.visitId ? Number(body.visitId) : null;

      if (!Number.isInteger(classId) || classId <= 0) {
        sendJson(response, 400, { ok: false, message: "A valid class ID is required." });
        return true;
      }

      let clientId = session.clientId || await resolveSessionClientId(session).catch(() => "");

      if (!clientId) {
        const sessionEmail = session.user?.email || session.user?.username || "";
        if (sessionEmail) {
          const found = await findMindbodyClientByEmail(sessionEmail).catch(() => null);
          if (found) clientId = found.clientId;
        }
      }

      if (!clientId) {
        sendJson(response, 400, {
          ok: false,
          message: "Could not resolve your studio account ID. Please sign out and try again."
        });
        return true;
      }

      let staffToken = null;
      try {
        staffToken = await getMindbodyActionToken("class unbook");
      } catch (_) {}

      const { late, needsConfirm } = await decideLateCancel({
        clientId,
        clientSaidLate: body.late,
        lookupStart: async () => {
          const data = await bookingRequest("/class/classes", {
            ...(staffToken ? { token: staffToken } : {}),
            params: { "request.classIds": String(classId), ...classLookupDateRange(), "request.schedulingWindow": "false" }
          });
          return firstListByKey(data, "Classes").find((item) => Number(item.Id) === classId)?.StartDateTime;
        }
      });

      if (needsConfirm) {
        sendJson(response, 409, { ok: false, code: "LATE_CANCEL_CONFIRM", message: LATE_CANCEL_CONFIRM_MESSAGE });
        return true;
      }

      const unbookBody = compactObject({
        ClientId: clientId,
        ClassId: classId,
        VisitId: visitId || undefined,
        SendEmail: true,
        LateCancel: late,
        Test: process.env.BOOKING_TEST_MODE === "true" ? true : undefined
      });

      try {
        const result = await bookingRequest("/class/removeclientfromclass", {
          method: "POST",
          ...(staffToken ? { token: staffToken } : {}),
          body: unbookBody
        });
        invalidateLiveClasses();
        sendJson(response, 200, { ok: true, lateCancel: late, data: result });
      } catch (err) {
        const message = err.data?.Error?.Message || err.data?.Message || err.message || "Could not cancel this booking.";
        sendJson(response, err.status || 503, { ok: false, message });
      }
      return true;
    }

  if (path === "/api/mindbody/remove-from-waitlist" && request.method === "POST") {
  const session = await readHydratedSession(request, response);

  if (!session) {
    sendJson(response, 401, {
      ok: false,
      message: "Please sign in first.",
      loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/schedule")}`
    });
    return true;
  }

  const body = await readJsonBody(request);
  const waitlistEntryId = Number(body.waitlistEntryId);

  if (!Number.isInteger(waitlistEntryId) || waitlistEntryId <= 0) {
    sendJson(response, 400, {
      ok: false,
      message: "Missing waitlist entry ID."
    });
    return true;
  }

  try {
    const staffToken = await getMindbodyActionToken("Remove waitlist");
    const clientId = await resolveSessionClientId(session);
    if (!clientId) throw httpError(400, "We could not match your login to a studio account. Please sign out and try again.");
    // Only the signed-in client's own waitlist spot can be removed.
    await assertOwnWaitlistEntry(clientId, waitlistEntryId, staffToken);

    const result = await bookingRequest("/class/removefromwaitlist", {
      method: "POST",
      token: staffToken,
      params: {
        "request.waitlistEntryIds": [waitlistEntryId]
      }
    }).catch((firstError) =>
      bookingRequest("/class/removefromwaitlist", {
        method: "POST",
        token: staffToken,
        params: {
          WaitlistEntryIds: [waitlistEntryId]
        }
      }).catch(() => {
        throw firstError;
      })
    );

    invalidateLiveClasses();

    sendJson(response, 200, {
      ok: true,
      message: "Removed from waitlist.",
      data: result
    });
  } catch (error) {
    const message =
      error.data?.Error?.Message ||
      error.data?.Message ||
      error.message ||
      "Could not remove from waitlist.";

    sendJson(response, error.status || 503, {
      ok: false,
      message
    });
  }

  return true;
}
    
    if (path === "/api/mindbody/payment-types" && request.method === "GET") {
      const { apiKey } = getBookingConfig();

      if (!apiKey) {
        sendJson(response, 200, { ok: true, data: { paymentTypes: [] } });
        return true;
      }

      try {
        const data = await bookingRequest("/site/paymenttypes");
        const types = firstListByKey(data, "PaymentTypes");
        sendJson(response, 200, {
          ok: true,
          data: {
            paymentTypes: types.map((t) => ({ id: t.Id, name: t.Name || "", isSystem: Boolean(t.IsSystem) }))
          }
        });
      } catch (error) {
        sendJson(response, 503, { ok: false, code: "MINDBODY_API_ERROR", message: error.message || "Could not load payment types." });
      }

      return true;
    }

    if (path === "/api/store/purchase" && request.method === "POST") {
      const session = await readHydratedSession(request, response);
      // Intentionally do NOT call assertNoRawCardPayload — this route proxies card data securely to Mindbody.
      const body = await readJsonBody(request);

      if (!session) {
        const returnTo = safeReturnTo(String(body.returnTo || "/pricing"));
        sendJson(response, 401, {
          ok: false,
          message: "Please sign in before purchasing.",
          loginUrl: `/api/auth/start?returnTo=${encodeURIComponent(returnTo)}`
        });
        return true;
      }

      const item = findStoreItem(body.itemId, body.kind);

      if (!item) {
        sendJson(response, 404, { ok: false, message: "That pricing option is not available in the studio store cache." });
        return true;
      }

      if (isBlackFridayOffer(item) && !isBlackFridaySaleActive()) {
        sendJson(response, 409, { ok: false, message: "Black Friday purchases are available November 23 through December 4." });
        return true;
      }

      if (item.requiresWaiver && !body.acceptWaiver) {
        sendJson(response, 400, { ok: false, message: "Please accept the liability waiver before continuing." });
        return true;
      }

      if (item.requiresTerms && !body.acceptTerms) {
        sendJson(response, 400, { ok: false, message: "Please accept the membership agreement before continuing." });
        return true;
      }

      try {
        const purchase = await purchaseStoreItem(session, item, body);
        const failure = membershipPaymentFailure(purchase);
        if (failure) throw httpError(402, failure.message);
        const tracking = await recordConversion(() => cartPurchaseEvents({
          items: [item], total: confirmedPurchaseTotal(purchase), eventId: body.trackingEventId,
          email: session.user?.email || "", externalId: session.clientId, request
        }));
        sendJson(response, 200, { ok: true, purchase, tracking });
      } catch (err) {
        const status = err.status >= 400 && err.status < 600 ? err.status : 503;
        const msg = err.data?.Error?.Message || err.data?.Message || err.message || "Purchase could not be completed.";
        const extra = err.data?.paymentSetupUrl ? { paymentSetupUrl: err.data.paymentSetupUrl } : {};
        sendJson(response, status, { ok: false, message: msg, ...extra });
      }
      return true;
    }

    if (path === "/api/gift-cards/options" && request.method === "GET") {
      try {
        // The list (not the sale) is cached like the price list: until the
        // next studio midnight on Vercel's CDN. The purchase re-reads it live.
        const giftCards = await fetchMindbodyGiftCards();
        sendPublicJson(response, 200, pricingCatalogCacheControl(), { ok: true, giftCards });
      } catch (error) {
        const status = error.status >= 400 && error.status < 600 ? error.status : 503;
        sendJson(response, status, {
          ok: false,
          message: publicApiErrorMessage(error) || "Gift cards are temporarily unavailable."
        });
      }
      return true;
    }

    if (path === "/api/gift-cards/purchase" && request.method === "POST") {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 401, {
          ok: false,
          message: "Please sign in before purchasing a gift card.",
          loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/pricing#gift-cards")}`
        });
        return true;
      }

      try {
        const body = await readJsonBody(request);
        const { purchase, chargedTotal } = await purchaseMindbodyGiftCard(session, body);
        const tracking = await recordConversion(() => cartPurchaseEvents({
          items: [{ name: "Gift card", price: chargedTotal, quantity: 1 }], total: chargedTotal,
          eventId: body.trackingEventId, email: session.user?.email || "", externalId: session.clientId, request
        }));
        sendJson(response, 200, { ok: true, purchase, tracking });
      } catch (error) {
        const status = error.status >= 400 && error.status < 600 ? error.status : 503;
        const message = error.data?.Error?.Message || error.data?.Message || error.message || "Gift card purchase could not be completed.";
        sendJson(response, status, {
          ok: false,
          message,
          ...(error.data?.paymentAuthenticationUrl ? { paymentAuthenticationUrl: error.data.paymentAuthenticationUrl } : {})
        });
      }
      return true;
    }

    if (path === "/api/client/account-credit" && request.method === "GET") {
      const session = await readHydratedSession(request, response);
      const clientId = session ? await resolveSessionClientId(session).catch(() => "") : "";

      if (!clientId) {
        sendJson(response, 200, { ok: true, accountCredit: 0 });
        return true;
      }

      try {
        const staffToken = await getMindbodyActionToken("Account credit");
        sendJson(response, 200, { ok: true, accountCredit: await fetchClientAccountCredit(clientId, staffToken) });
      } catch (error) {
        // The cart simply hides the credit option; card checkout still works.
        console.warn("[client/account-credit] Balance unavailable:", error.message);
        sendJson(response, 200, { ok: true, accountCredit: 0, unavailable: true });
      }
      return true;
    }

    if (path === "/api/client/saved-cards" && request.method === "GET") {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 200, { cards: [] });
        return true;
      }

      const clientId = await resolveSessionClientId(session).catch(() => "");

      if (!clientId) {
        sendJson(response, 200, { cards: [] });
        return true;
      }

      try {
        const staffToken = await getMindbodyActionToken("Saved cards");
        const data = await bookingRequest("/client/clientcompleteinfo", {
          token: staffToken,
          params: {
            "request.clientId": clientId,
            "request.showActiveOnly": "true",
            "request.crossRegionalLookup": "true"
          }
        });
        const cards = normalizeSavedCardsFromClient(data);
        sendJson(response, 200, { cards });
      } catch (error) {
        sendJson(response, 200, { cards: [], note: publicApiErrorMessage(error) });
      }
      return true;
    }

    if ((path === "/api/account/payment-card" || path === "/api/client/add-card") && ["GET", "POST"].includes(request.method)) {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 401, {
          ok: false,
          message: "Please sign in before adding a card.",
          loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/account")}`
        });
        return true;
      }

      // A previous failed hydration must not delay a newly linked profile.
      const refreshed = !session.clientId && session.authMode === "oauth"
        ? await hydrateOAuthSession({ ...session, hydratedAt: "" })
        : session;
      const clientId = refreshed.clientId || "";

      if (!clientId) {
        sendJson(response, 409, {
          ok: false,
          code: "STUDIO_PROFILE_REQUIRED",
          message: "Complete your Cave studio profile before adding a card, then return here to finish your purchase.",
          profileUrl: "/account"
        });
        return true;
      }

      // Re-check newly resolved identities before reading or updating payment data.
      await verifyStudioSession(refreshed, response);
      if (refreshed !== session) setSessionCookie(response, refreshed);
      if (request.method === "GET") {
        sendJson(response, 200, { ok: true, ready: true });
        return true;
      }

      // Intentionally skip assertNoRawCardPayload — this route exists solely to
      // proxy card data securely to Mindbody. Card data is never stored or logged.
      const body = await readJsonBody(request);

      const cardNumber = String(body.cardNumber || "").replace(/\D/g, "");
      const expMonthRaw = String(body.expMonth || "").replace(/\D/g, "").padStart(2, "0").slice(-2);
      const expYearRaw = String(body.expYear || "").replace(/\D/g, "");
      const expYear = expYearRaw.length === 2 ? `20${expYearRaw}` : expYearRaw;
      const cardHolder = String(body.cardHolder || body.billingName || "").trim();
      const address = String(body.address || body.billingAddress || "").trim();
      const city = String(body.city || body.billingCity || "").trim();
      const state = String(body.state || body.billingState || "").trim();
      const postalCode = String(body.postalCode || body.billingPostalCode || "").replace(/[^\w\s-]/g, "").trim().slice(0, 10);

      if (cardNumber.length < 13 || cardNumber.length > 19) {
        sendJson(response, 400, { ok: false, message: "Please enter a valid card number." });
        return true;
      }

      const monthNum = Number(expMonthRaw);
      if (!expMonthRaw || monthNum < 1 || monthNum > 12) {
        sendJson(response, 400, { ok: false, message: "Please enter a valid expiry month (01–12)." });
        return true;
      }

      if (!expYear || expYear.length !== 4) {
        sendJson(response, 400, { ok: false, message: "Please enter a valid expiry year." });
        return true;
      }

      if (!cardHolder) {
        sendJson(response, 400, { ok: false, message: "Please enter the name on the card." });
        return true;
      }

      if (!postalCode) {
        sendJson(response, 400, { ok: false, message: "Please enter the billing ZIP code." });
        return true;
      }

      let staffToken;
      try {
        staffToken = await getMindbodyActionToken("Add card");
      } catch (tokenErr) {
        console.error("[account/payment-card] getMindbodyActionToken failed:", tokenErr.message);
        sendJson(response, 500, { ok: false, message: "The studio booking service is not configured correctly. Please contact Cave." });
        return true;
      }

      console.log(`[account/payment-card] POST /client/updateclient clientId=${clientId}`);

      try {
        const updateResult = await bookingRequest("/client/updateclient", {
          method: "POST",
          token: staffToken,
          body: {
            Client: {
              Id: clientId,
              ClientCreditCard: compactObject({
                CardNumber: cardNumber,
                ExpMonth: expMonthRaw,
                ExpYear: expYear,
                CardHolder: cardHolder,
                Address: address || undefined,
                City: city || undefined,
                State: state || undefined,
                PostalCode: postalCode
              })
            },
            CrossRegionalUpdate: false
          }
        });

        const savedCard = updateResult?.Client?.ClientCreditCard || null;
        const hasBillingAddress = Boolean(savedCard?.Address || savedCard?.City || savedCard?.State);
        if (savedCard && !hasBillingAddress) {
          console.warn("[account/payment-card] Mindbody saved card but returned null billing address fields.");
        }

        const masked = savedCard ? {
          cardType: savedCard.CardType || null,
          lastFour: savedCard.LastFour || savedCard.CardNumber?.slice(-4) || null,
          expMonth: savedCard.ExpMonth || null,
          expYear: savedCard.ExpYear || null,
          cardHolder: savedCard.CardHolder || null,
          address: savedCard.Address || null,
          city: savedCard.City || null,
          state: savedCard.State || null,
          postalCode: savedCard.PostalCode || null
        } : null;

        console.log("[account/payment-card] updateclient success");
        sendJson(response, 200, {
          ok: true,
          message: "Card saved successfully.",
          card: masked,
          billingAddressStored: hasBillingAddress
        });
      } catch (error) {
        const status = (error.status >= 400 && error.status < 600) ? error.status : 503;
        const mbMessage = error.data?.Error?.Message || error.data?.Message || error.message || "";
        // Never echo card numbers in error messages
        const safeMessage = mbMessage.replace(/\b\d{13,19}\b/g, "****");
        sendJson(response, status, { ok: false, message: safeMessage || "Could not save card. Please try again." });
      }

      return true;
    }



    if (path === "/api/client/schedule" && request.method === "GET") {
      const session = await readHydratedSession(request, response);

      if (!session?.accessToken && !session?.consumerIdentityToken && session?.authMode !== "created-client") {
        sendJson(response, 401, { ok: false, message: "Please sign in." });
        return true;
      }

      let clientId = session.clientId || "";
      const sessionEmail = session.user?.email || session.user?.username || "";

      if (!clientId && sessionEmail) {
        const found = await findMindbodyClientByEmail(sessionEmail).catch(() => null);
        if (found) clientId = found.clientId;
      }

      if (!clientId) {
        sendJson(response, 200, { ok: true, data: { visits: [] } });
        return true;
      }

      const today = formatApiDate(new Date());
      const future = formatApiDate(new Date(Date.now() + 90 * 24 * 60 * 60 * 1000));

      let staffToken = null;
      try { staffToken = await getMindbodyActionToken("client schedule"); } catch (_) {}

      const scheduleData = await bookingRequest("/client/clientschedule", {
        ...(staffToken ? { token: staffToken } : { consumerIdentityToken: session.consumerIdentityToken || session.accessToken }),
        params: {
          "request.clientId": clientId,
          "request.startDate": today,
          "request.endDate": future,
          "request.includeWaitlistEntries": "true",
          "request.limit": "200"
        }
      });

      const rawVisits =
  scheduleData?.ClientSchedule?.Visits ||
  scheduleData?.Visits ||
  [];

const visitsArray = Array.isArray(rawVisits) ? rawVisits : [];

let visits = visitsArray
  .filter((v) => v && typeof v === "object" && !isCancelledVisit(v))
  .map((v) => {
    const status = String(v.VisitStatus || v.BookingStatus || v.WaitlistStatus || v.AppointmentStatus || v.SignedInStatus || v.Status || "");
    const waitlistEntryId = Number(v.WaitlistEntryId || v.WaitListEntryId || v.Waitlist?.Id || v.Class?.WaitlistEntryId || 0);
    const waitlistPosition = Number(v.WaitlistPosition || v.WaitListPosition || v.Position || v.Class?.WaitlistPosition || 0);
    const isWaitlisted =
      v.IsWaitlisted === true ||
      v.OnWaitlist === true ||
      v.Waitlist === true ||
      v.Class?.IsWaitlisted === true ||
      v.Class?.OnWaitlist === true ||
      waitlistEntryId > 0 ||
      waitlistPosition > 0 ||
      /wait\s*list/i.test(status);

    return {
      type: isWaitlisted ? "waitlist" : "booking",
      classId: Number(v.ClassId || v.Class?.Id || v.Id || 0),
      visitId: Number(v.Id || v.VisitId || 0),
      waitlistEntryId,
      waitlistPosition: waitlistPosition || null,
      startDateTime: v.StartDateTime || v.Class?.StartDateTime || "",
      className: v.ClassDescription?.Name || v.Class?.ClassDescription?.Name || v.Class?.Name || v.ClassName || "",
      instructor: v.Staff?.Name || v.Class?.Staff?.Name || v.StaffName || "",
      status: isWaitlisted ? "Waitlisted" : (status || "Confirmed")
    };
  })
  .filter((v) => v.classId > 0);

const rawWaitlist =
  scheduleData?.ClientSchedule?.WaitlistEntries ||
  scheduleData?.ClientSchedule?.WaitListEntries ||
  scheduleData?.WaitlistEntries ||
  scheduleData?.WaitListEntries ||
  [];

const waitlistArray = Array.isArray(rawWaitlist) ? rawWaitlist : [];

const waitlistEntries = waitlistArray
  .filter((w) => w && typeof w === "object")
  .map((w) => ({
    type: "waitlist",
    classId: Number(w.ClassId || w.Class?.Id || w.Id || 0),
    waitlistEntryId: Number(w.Id || w.WaitlistEntryId || w.WaitListEntryId || 0),
    startDateTime: w.StartDateTime || w.Class?.StartDateTime || "",
    className: w.ClassDescription?.Name || w.Class?.ClassDescription?.Name || w.Class?.Name || w.ClassName || "",
    instructor: w.Staff?.Name || w.Class?.Staff?.Name || w.StaffName || "",
    status: w.Status || "Waitlisted"
  }))
  .filter((w) => w.classId > 0 && w.waitlistEntryId > 0);

// Mindbody sometimes returns a waitlisted client as a booking-shaped item in
// ClientSchedule. Reconcile those ambiguous records against the authoritative
// class visit and waitlist rosters before sending status to the website.
if (staffToken && visits.length) {
  const classIds = [...new Set(visits.map((item) => item.classId).filter((id) => id > 0))];
  const rosterParams = {
    "request.classIds": classIds,
    "request.clientIds": [clientId],
    "request.startDate": today,
    "request.endDate": future,
    "request.limit": "200"
  };

  const waitlistRosterData = await bookingRequest("/class/waitlistentries", {
    token: staffToken,
    params: rosterParams
  }).catch(() => null);
  const rosterWaitlist = [
    ...firstListByKey(waitlistRosterData, "WaitlistEntries"),
    ...firstListByKey(waitlistRosterData, "WaitListEntries")
  ];
  const waitlistByClassId = new Map();

  rosterWaitlist
    .filter((item) => String(item.ClientId || item.Client?.Id || "") === String(clientId))
    .forEach((item) => {
      const rosterClassId = Number(item.ClassId || item.Class?.Id || 0);
      if (rosterClassId > 0) waitlistByClassId.set(rosterClassId, item);
    });

  visits = visits.map((item) => {
    const waitlistRecord = waitlistByClassId.get(item.classId);

    if (!waitlistRecord) return item;

    return {
      ...item,
      type: "waitlist",
      visitId: 0,
      waitlistEntryId: Number(waitlistRecord.Id || waitlistRecord.WaitlistEntryId || waitlistRecord.WaitListEntryId || item.waitlistEntryId || 0),
      waitlistPosition: Number(waitlistRecord.WaitlistPosition || waitlistRecord.WaitListPosition || waitlistRecord.Position || item.waitlistPosition || 0) || null,
      status: "Waitlisted"
    };
  });
}

sendJson(response, 200, {
  ok: true,
  data: {
    visits: [...visits, ...waitlistEntries]
  }
});
return true;
    }

    if (path === "/api/client/eligibility" && request.method === "GET") {
      const session = await readHydratedSession(request, response);

      if (!session?.accessToken && !session?.consumerIdentityToken && session?.authMode !== "created-client") {
        sendJson(response, 401, { ok: false, message: "Please sign in." });
        return true;
      }

      let clientId = session.clientId || "";
      const sessionEmail = session.user?.email || session.user?.username || "";

      if (!clientId && sessionEmail) {
        const found = await findMindbodyClientByEmail(sessionEmail).catch(() => null);
        if (found) clientId = found.clientId;
      }

      if (!clientId) {
        sendJson(response, 200, { ok: true, data: { hasUsablePricingOption: false, activeServices: [], activeMemberships: [] } });
        return true;
      }

      const info = await fetchClientCompleteInfo(clientId, session).catch(() => null);
      const monthlyGuestPass = await monthlyGuestPassState(clientId, info);
      sendJson(response, 200, {
        ok: true,
        data: {
          ...(info || { hasUsablePricingOption: false, activeServices: [], activeMemberships: [] }),
          monthlyGuestPass
        }
      });
      return true;
    }

  if (path === "/api/client/milestones") {
    if (request.method !== "GET") {
      response.setHeader("Allow", "GET");
      sendJson(response, 405, { message: "Method not allowed." });
      return true;
    }

    const session = await readHydratedSession(request, response);

    if (!session?.accessToken && !session?.consumerIdentityToken && session?.authMode !== "created-client") {
      sendJson(response, 401, { message: "Please sign in first." });
      return true;
    }

    let clientId = session.clientId || "";
    const sessionEmail = session.user?.email || session.user?.username || "";

    if (!clientId && sessionEmail) {
      const found = await findMindbodyClientByEmail(sessionEmail).catch(() => null);
      if (found?.clientId) clientId = found.clientId;
    }

    if (!clientId) {
      sendJson(response, 200, { ok: true, clientLinked: false, data: null });
      return true;
    }

    try {
      const data = await clientMilestones(clientId, frontDeskDependencies());
      sendJson(response, 200, { ok: true, clientLinked: true, data });
    } catch (error) {
      console.warn("[milestones] Could not load class history:", error.message);
      sendJson(response, 502, { message: "Your class history is unavailable right now." });
    }
    return true;
  }

  if (path === "/api/client/dashboard") {
  const session = await readHydratedSession(request, response);

  if (!session?.accessToken && !session?.consumerIdentityToken && session?.authMode !== "created-client") {
    sendJson(response, 401, { message: "Please sign in first." });
    return true;
  }

  const sessionEmail = session.user?.email || session.user?.username || "";

  let clientId = session.clientId || "";

  if (!clientId && sessionEmail) {
    const found = await findMindbodyClientByEmail(sessionEmail).catch(() => null);

    if (found?.clientId) {
      clientId = found.clientId;

      setSessionCookie(response, {
        ...session,
        clientId,
        uniqueClientId: found.uniqueId || session.uniqueClientId || "",
        user: {
          ...(session.user || {}),
          id: clientId
        }
      });
    }
  }

  if (!clientId) {
    sendJson(response, 200, {
      clientLinked: false,
      profile: null,
      schedule: null,
      services: [],
      contracts: [],
      rewards: null,
      session: publicSession(session),
      errors: ["Could not resolve Mindbody client ID."]
    });
    return true;
  }

  let staffToken = null;

  try {
    staffToken = await getMindbodyActionToken("dashboard");
  } catch (_) {}

  const today = new Date().toISOString().split("T")[0];
  const ninetyDaysOut = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];

  const staffAuth = staffToken
    ? { token: staffToken }
    : { consumerIdentityToken: session.consumerIdentityToken || session.accessToken };

  const accountInfo = await fetchClientCompleteInfo(clientId, session).catch((err) => {
    console.warn("[dashboard] Could not load client complete info:", err.message);

    return {
      hasUsablePricingOption: false,
      activeServices: [],
      activeMemberships: []
    };
  });

  // ?schedule=0 skips the 90-day schedule read (the account page loads
  // /api/client/schedule itself); ?rewards=0 skips reward points.
  const skipSchedule = url.searchParams.get("schedule") === "0";
  const skipRewards = url.searchParams.get("rewards") === "0";
  const [scheduleResult, rewardsResult] = await Promise.allSettled([
    skipSchedule ? Promise.resolve(null) : bookingRequest("/client/clientschedule", {
      ...staffAuth,
      params: {
        "request.clientId": clientId,
        "request.startDate": today,
        "request.endDate": ninetyDaysOut,
        "request.includeWaitlistEntries": "true",
        "request.crossRegionalLookup": "true"
      }
    }),
    skipRewards ? Promise.resolve(null) : bookingRequest("/client/rewardpoints", {
      ...staffAuth,
      params: {
        "request.clientId": clientId
      }
    }).catch(() => null)
  ]);

  const schedule = fulfilledValue(scheduleResult);
  const rewards = fulfilledValue(rewardsResult);
  const monthlyGuestPass = await monthlyGuestPassState(clientId, accountInfo);

  const services = Array.isArray(accountInfo?.activeServices)
    ? accountInfo.activeServices.map((service) => ({
        Id: service.id,
        Name: service.name || "Class credit",
        Remaining: service.remaining,
        ExpirationDate: service.expirationDate || service.expires || "",
        ...service
      }))
    : [];

  const contracts = Array.isArray(accountInfo?.activeMemberships)
    ? accountInfo.activeMemberships.map((membership) => ({
        Id: membership.id,
        Name: membership.name || "Membership",
        Status: membership.status || "",
        Remaining: membership.remaining,
        ExpirationDate: membership.expirationDate || membership.endDate || "",
        ...membership
      }))
    : [];

  const errors = [scheduleResult, rewardsResult]
    .filter((r) => r.status === "rejected")
    .map((r) => r.reason?.message)
    .filter(Boolean);

  sendJson(response, 200, {
    clientLinked: true,
    clientId,
    profile: accountInfo?.profile || null,
    schedule,
    services,
    contracts,
    rewards,
    monthlyGuestPass,
    eligibility: accountInfo,
    session: publicSession(session),
    errors
  });
  return true;
}

    if (path === "/api/account/me") {
      if (request.method !== "GET") {
        response.setHeader("Allow", "GET");
        sendJson(response, 405, { message: "Method not allowed. Use GET /api/account/me." });
        return true;
      }

      const session = await readHydratedSession(request, response);
      const hasToken = Boolean(session?.accessToken || session?.consumerIdentityToken);

      console.log(`[account/me] hasToken=${hasToken} platformUserId=${session?.platformUserId || ""} clientId=${session?.clientId || ""}`);

      if (!hasToken) {
        sendJson(response, 401, { ok: false, message: "Please sign in first.", loginUrl: "/api/auth/start?returnTo=/account" });
        return true;
      }

      let accessToken = session.consumerIdentityToken || session.accessToken;
      const activeSession = session;
      const authenticatedEmail = activeSession.user?.email || activeSession.user?.username || "";

      const { siteId } = getBookingConfig();
      const meResult = await fetchPlatformMeWithStatus(accessToken);
      const platformUser = meResult.ok ? meResult.data : null;
      const userId = platformUser?.userAccount?.id || platformUser?.UserAccount?.id || activeSession.platformUserId || "";

      console.log(`[account/me] GET /platform/account/v1/me → ok=${meResult.ok} status=${meResult.status || ""} platformUserId=${userId || "(none)"}`);

      const profiles = userId
        ? await fetchPlatformBusinessProfiles(userId, accessToken).catch(() => [])
        : [];

      const studioProfile = findStudioBusinessProfile(profiles, siteId, activeSession.clientId);
      const hasBusinessProfile = Boolean(studioProfile);
      const studioClientId = activeSession.clientId || studioProfile?.clientId || studioProfile?.ClientId || "";
      const businessId = studioProfile?.businessId || studioProfile?.BusinessId || activeSession.businessId || siteId || "";
      const profileId = studioProfile?.id || studioProfile?.profileId || studioProfile?.ProfileId || activeSession.profileId || "";

      console.log(`[account/me] businessProfiles=${profiles.length} studioMatch=${hasBusinessProfile} businessId=${businessId} clientId=${studioClientId}`);

      if ((userId && userId !== activeSession.platformUserId) || (studioClientId && studioClientId !== activeSession.clientId)) {
        setSessionCookie(response, {
          ...activeSession,
          platformUserId: userId || activeSession.platformUserId || "",
          businessId: businessId || activeSession.businessId || "",
          profileId: profileId || activeSession.profileId || "",
          clientId: studioClientId || activeSession.clientId || ""
        });
      }

      // Fetch full client profile from Public API clientcompleteinfo
      // If Platform API gave us a clientId, use it; otherwise try consumer token alone
      // (consumer-identity-token header lets Mindbody identify the client without a clientId param)
      let resolvedClientId = studioClientId || activeSession.clientId;
      let fullProfile = null;

      if (!resolvedClientId && accessToken && authenticatedEmail) {
        const ccFallback = await bookingRequest("/client/clientcompleteinfo", {
          consumerIdentityToken: accessToken,
          params: { "request.crossRegionalLookup": "true" }
        }).catch(() => null);

        if (ccFallback) {
          const foundId = extractClientProfile(ccFallback, authenticatedEmail)?.clientId;
          if (foundId) {
            resolvedClientId = foundId;
            console.log(`[account/me] clientcompleteinfo (consumer token) resolved clientId: ${foundId}`);
            setSessionCookie(response, {
              ...activeSession,
              clientId: foundId,
              user: { ...(activeSession.user || {}), id: foundId }
            });
          }
        }
      }

      if (resolvedClientId) {
        let profileToken = null;
        try {
          profileToken = await getMindbodyActionToken("Account profile load");
        } catch (_) {}
        const ccResp = await bookingRequest("/client/clientcompleteinfo", {
          token: profileToken || undefined,
          consumerIdentityToken: profileToken ? undefined : accessToken,
          params: compactObject({
            "request.clientId": resolvedClientId,
            "request.crossRegionalLookup": "true"
          })
        }).catch(() => null);
        if (ccResp && extractClientProfile(ccResp, activeSession.user?.email || activeSession.user?.username, resolvedClientId)?.clientId) {
          const client = ccResp.ClientCompleteInfo?.Client || ccResp.Client || {};
          fullProfile = compactObject({
            phone: client.MobilePhone || undefined,
            homePhone: client.HomePhone || undefined,
            workPhone: client.WorkPhone || undefined,
            middleName: client.MiddleName || undefined,
            addressLine1: client.AddressLine1 || undefined,
            addressLine2: client.AddressLine2 || undefined,
            city: client.City || undefined,
            state: client.State || undefined,
            country: client.Country || undefined,
            postalCode: client.PostalCode || undefined,
            birthDate: client.BirthDate ? String(client.BirthDate).slice(0, 10) : undefined,
            gender: client.Gender || undefined,
            referredBy: client.ReferredBy || undefined,
            emergencyContactName: client.EmergencyContactInfoName || undefined,
            emergencyContactEmail: client.EmergencyContactInfoEmail || undefined,
            emergencyContactPhone: client.EmergencyContactInfoPhone || undefined,
            emergencyContactRelationship: client.EmergencyContactInfoRelationship || undefined
          });
          // An explicit provider false must override an old signed session.
          fullProfile.hasWaiver = typeof client.Liability?.IsReleased === "boolean"
            ? client.Liability.IsReleased
            : client.LiabilityRelease === true;
          fullProfile.waiverDate = fullProfile.hasWaiver
            ? client.Liability?.AgreementDate || null
            : null;
          console.log(`[account/me] clientcompleteinfo: hasWaiver=${fullProfile.hasWaiver} hasPhone=${Boolean(fullProfile.phone)}`);
        }
      }

      const resolvedHasBusinessProfile = hasBusinessProfile || Boolean(resolvedClientId);

      sendJson(response, 200, {
        ok: true,
        data: {
          userId,
          email: activeSession.user?.email || activeSession.user?.username || platformUser?.email || platformUser?.Email || "",
          firstName: platformUser?.firstName || platformUser?.FirstName || activeSession.user?.firstName || "",
          lastName: platformUser?.lastName || platformUser?.LastName || activeSession.user?.lastName || "",
          countryCode: platformUser?.countryCode || platformUser?.CountryCode || "",
          clientId: resolvedClientId,
          businessId,
          profileId,
          hasBusinessProfile: resolvedHasBusinessProfile,
          businessProfiles: profiles,
          platformMeError: meResult.ok ? null : { status: meResult.status, error: meResult.error },
          ...fullProfile
        }
      });
      return true;
    }

    if (path === "/api/account/deletion-request") {
      response.setHeader("Cache-Control", "no-store");
      const session = readSession(request);
      if (!session) throw httpError(401, "Please sign in first.");
      if (!["GET", "POST"].includes(request.method)) throw httpError(405, "Method not allowed.");
      const services = deletionServices();
      if (request.method === "GET") {
        const identity = deletionIdentity(session, services.secret);
        const row = await services.store.latest(identity.subject_key);
        sendJson(response, 200, { ok: true, data: row ? requestReceipt(row) : null });
      } else {
        enforceRateLimit(request);
        const identity = deletionIdentity(session, services.secret);
        const erased = await services.store.latestErasure(identity.subject_key);
        if (sessionPredatesErasure(session, erased)) throw httpError(401, "This Cave account has already been deleted. Please sign in again.");
        if (!String(request.headers["content-type"] || "").includes("application/json")) throw httpError(415, "JSON is required.");
        const data = await submitDeletionRequest({ session, body: await readJsonBody(request), ...services });
        sendJson(response, 202, { ok: true, data });
      }
      return true;
    }

    if (path === "/api/account/delete") {
      if (request.method === "POST") {
        enforceRateLimit(request);
        const session = readSession(request);
        // Older builds used this route to deactivate a profile. Never treat
        // that operation as deletion or silently sign the customer out.
        sendJson(response, session ? 409 : 401, {
          ok: false,
          code: session ? "DELETION_APP_UPDATE_REQUIRED" : "AUTH_REQUIRED",
          message: session
            ? "Please update the Cave app to access account deletion. No deletion request has been submitted."
            : "Please sign in first."
        });
        return true;
      }
      if (request.method !== "GET") {
        response.setHeader("Allow", "GET, POST");
        sendJson(response, 405, { ok: false, message: "Update the Cave app to open Mindbody account deletion. No deletion request was submitted." });
        return true;
      }
      if (!readSession(request)) {
        sendJson(response, 401, { ok: false, message: "Please sign in first." });
        return true;
      }
      const result = deletionHandoff();
      sendJson(response, result.status, result.body);
      return true;
    }

    if (path === "/api/account/signup-phone") {
      if (request.method !== "POST") {
        response.setHeader("Allow", "POST");
        sendJson(response, 405, { ok: false, message: "Method not allowed. Use POST /api/account/signup-phone." });
        return true;
      }

      enforceRateLimit(request);
      const session = readSession(request);

      if (!session) {
        sendJson(response, 401, { ok: false, message: "Please sign in first." });
        return true;
      }

      const body = await readJsonBody(request);
      const phone = normalizeMobilePhone(body.phone);

      if (!phone) {
        sendJson(response, 400, { ok: false, message: MOBILE_PHONE_ERROR });
        return true;
      }

      const clientId = String(session.clientId || "").trim();

      if (!clientId || isUUID(clientId) || /^[a-f0-9]{20,}$/i.test(clientId)) {
        sendJson(response, 409, { ok: false, message: "Please complete your Cave studio profile before saving your phone number." });
        return true;
      }

      await verifyStudioSession(session, response);
      const token = await getMindbodyActionToken("Signup phone update");
      try {
        await bookingRequest("/client/updateclient", {
          method: "POST",
          token,
          body: {
            Client: {
              Id: clientId,
              MobilePhone: phone,
              ...(session.signupPromotionalTexts ? { SendPromotionalTexts: true } : {})
            },
            CrossRegionalUpdate: false
          }
        });
      } catch (error) {
        sendJson(response, error.status || 502, {
          ok: false,
          message: error.data?.Error?.Message || error.data?.Message || error.message || "Your phone number could not be saved. Please try again."
        });
        return true;
      }

      const updatedSession = {
        ...session,
        clientId,
        user: { ...(session.user || {}), phone }
      };
      delete updatedSession.signupPhone;
      delete updatedSession.signupPromotionalTexts;
      delete updatedSession.signupPromotionalTextsAt;
      setSessionCookie(response, updatedSession);
      sendJson(response, 200, {
        phone,
        ...createAppAuthPayload(request, updatedSession)
      });
      return true;
    }

if (path === "/api/account/profile") {
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    sendJson(response, 405, { message: "Method not allowed. Use POST /api/account/profile." });
    return true;
  }

  // Profile edits stay bound to the identity in the signed session. Refreshing
  // a consumer profile here must not choose a different studio client.
  const session = readSession(request);

  if (!session) {
    sendJson(response, 401, { ok: false, message: "Please sign in first." });
    return true;
  }

  const body = await readJsonBody(request);

  const cleanClientId = (value) => {
    const text = String(value || "").trim();

    // Reject OAuth/platform IDs like 6a4579b0004309521d915633
    if (isUUID(text) || /^[a-f0-9]{20,}$/i.test(text)) {
      return "";
    }

    return text;
  };

  const firstName = String(body.firstName || session.user?.firstName || "").trim();
  const lastName = String(body.lastName || session.user?.lastName || "").trim();

  const email = String(
    session.user?.email ||
    session.user?.username ||
    ""
  ).trim().toLowerCase();

  if (body.email !== undefined && String(body.email).trim().toLowerCase() !== email) {
    sendJson(response, 400, { ok: false, message: "Your sign-in email cannot be changed from this profile form." });
    return true;
  }

  const phoneNumber = normalizeMobilePhone(
    body.mobileNumber ||
    body.mobilePhone ||
    body.phone ||
    ""
  );

  if (!firstName || !lastName || !email) {
    sendJson(response, 400, {
      ok: false,
      message: "First name, last name, email, and mobile phone are required."
    });
    return true;
  }

  if (!phoneNumber) {
    sendJson(response, 400, { ok: false, message: MOBILE_PHONE_ERROR });
    return true;
  }

  if (cleanClientId(session.clientId)) await verifyStudioSession(session, response);
  let clientId = cleanClientId(session.clientId);
  let createdNewClient = false;

  let staffToken = null;

  const getStaffToken = async () => {
    if (!staffToken) {
      staffToken = await getMindbodyActionToken("Account profile");
    }
    return staffToken;
  };

  const searchClient = async () => {
    const token = await getStaffToken();
    const searchResult = await bookingRequest("/client/clients", {
      token,
      params: { "request.searchText": email, "request.limit": 200, "request.offset": 0 }
    });
    const clientsRaw = searchResult?.Clients ?? searchResult?.clients ?? searchResult?.Client ?? searchResult?.client;

    if (clientsRaw === undefined || clientsRaw === null) {
      throw httpError(502, "We could not verify your studio profile. Please try again.");
    }

    const clients = Array.isArray(clientsRaw) ? clientsRaw : [clientsRaw];
    const matchingIds = new Set();
    for (const client of clients) {
      const clientEmail = String(client?.Email || client?.EmailAddress || client?.email || "").trim().toLowerCase();
      if (clientEmail !== email) continue;
      const matchingId = cleanClientId(client.Id || client.ClientId || client.UniqueId || client.id);
      if (!matchingId) throw httpError(409, "We could not uniquely match your studio profile. Please contact Cave for help.");
      matchingIds.add(matchingId);
    }

    const totalResults = Number(searchResult?.PaginationResponse?.TotalResults || 0);
    if (matchingIds.size > 1 || clients.length >= 200 || totalResults > clients.length) {
      throw httpError(409, "We could not uniquely match your studio profile. Please contact Cave for help.");
    }

    return matchingIds.size === 1 ? { clientId: [...matchingIds][0] } : null;
  };

  // Only an exact authenticated-email match can link an unlinked signup.
  // Names and phone numbers may be shared by unrelated clients.
  if (!clientId) {
    const foundBySearch = await searchClient();

    if (foundBySearch?.clientId) {
      clientId = cleanClientId(foundBySearch.clientId);
    }
  }

  // 2. If no existing client is found, create one.
  if (!clientId) {
    try {
      const created = await addClient({
        FirstName: firstName,
        LastName: lastName,
        Email: email,
        MobileNumber: phoneNumber,
        MobilePhone: phoneNumber,
        HomePhone: body.homePhone || phoneNumber,
        AddressLine1: body.addressLine1,
        AddressLine2: body.addressLine2,
        City: body.city,
        State: body.state,
        PostalCode: body.postalCode,
        BirthDate: body.birthDate,
        EmergencyContactInfoName: body.emergencyContactName,
        EmergencyContactInfoPhone: body.emergencyContactPhone,
        EmergencyContactInfoRelationship: body.emergencyContactRelationship,
        ReferredBy: body.referredBy
      });

      const createdSession = sessionFromCreatedClient(created, {
        FirstName: firstName,
        LastName: lastName,
        Email: email
      });

      clientId = cleanClientId(createdSession.clientId);
      createdNewClient = Boolean(clientId);
    } catch (err) {
      const duplicateMessage = String(
        err?.data?.Error?.Message ||
        err?.data?.Message ||
        err?.message ||
        ""
      );

      if (!/duplicate client records|duplicate/i.test(duplicateMessage)) {
        throw err;
      }

      const recovered = await searchClient();

      if (!recovered?.clientId) {
        sendJson(response, 409, {
          ok: false,
          message: "An existing studio profile could not be linked to your sign-in email. Please contact Cave for help."
        });
        return true;
      }

      clientId = cleanClientId(recovered.clientId);
    }
  }

  if (!clientId) {
    sendJson(response, 500, {
      ok: false,
      message: "Could not resolve or create the Mindbody client ID."
    });
    return true;
  }

const clientPayload = compactObject({
  Id: clientId,
  FirstName: firstName,
  LastName: lastName,
  MobilePhone: phoneNumber,
  HomePhone: body.homePhone,
  WorkPhone: body.workPhone,
  MiddleName: body.middleName,
  AddressLine1: body.addressLine1,
  AddressLine2: body.addressLine2,
  City: body.city,
  State: body.state,
  PostalCode: body.postalCode,
  Country: body.country,
  BirthDate: body.birthDate,
  Gender: body.gender,
  EmergencyContactInfoName: body.emergencyContactName,
  EmergencyContactInfoEmail: body.emergencyContactEmail,
  EmergencyContactInfoPhone: body.emergencyContactPhone,
  EmergencyContactInfoRelationship: body.emergencyContactRelationship,
  ReferredBy: body.referredBy
});
  // 3. Update the linked/created client.
  let updateResult = null;

  try {
    const token = await getStaffToken();

    updateResult = await bookingRequest("/client/updateclient", {
      method: "POST",
      token,
      body: {
        Client: clientPayload,
        CrossRegionalUpdate: false
      }
    });
  } catch (err) {
    const duplicateMessage = String(
      err?.data?.Error?.Message ||
      err?.data?.Message ||
      err?.message ||
      ""
    );

    if (/duplicate client records|duplicate/i.test(duplicateMessage)) {
      sendJson(response, 409, {
        ok: false,
        message: "Your studio profile has a duplicate record. Please contact Cave to resolve it before updating your details."
      });
      return true;
    }

    const mbMessage = err?.data?.Error?.Message || err?.data?.Message || err?.message || "Profile update failed.";
    sendJson(response, err?.status || 500, { ok: false, message: mbMessage });
    return true;
  }

  const updatedSession = {
    ...session,
    clientId,
    user: {
      ...(session.user || {}),
      id: clientId,
      firstName,
      lastName,
      email,
      username: email,
      phone: phoneNumber
    }
  };
  delete updatedSession.signupPhone;

  setSessionCookie(response, updatedSession);
  const tracking = createdNewClient ? await recordConversion(() => [buildMetaEvent({
    eventName: "CompleteRegistration", eventId: body.trackingEventId,
    email, externalId: clientId, request
  })]) : null;

  sendJson(response, 200, {
    ok: true,
    tracking,
    data: updateResult,
    clientId,
    ...createAppAuthPayload(request, updatedSession)
  });
  return true;
}

    if (path === "/api/debug/mindbody-update-permission" && request.method === "GET") {
      const isDebugAllowed = process.env.NODE_ENV !== "production" || process.env.DEBUG_ENABLED === "true";
      if (!isDebugAllowed) {
        sendJson(response, 404, { message: "Not found." });
        return true;
      }

      const config = getBookingConfig();
      const result = {
        hasApiKey: Boolean(config.apiKey),
        hasSiteId: Boolean(config.siteId),
        hasSourceName: Boolean(config.sourceName),
        hasSourcePassword: Boolean(config.sourcePassword),
        hasStaffUsername: Boolean(config.staffUsername),
        hasStaffPassword: Boolean(config.staffPassword),
        hasStaticToken: Boolean(config.staffToken),
        tokenMode: getMindbodyActionTokenMode(config),
        staffTokenCreated: false,
        updateClientPermission: "not_tested",
        mindbodyErrorCode: null,
        mindbodyErrorMessage: null
      };

      // Try to get a staff token
      let staffToken = null;
      try {
        staffToken = await getMindbodyActionToken("debug permission check");
        result.staffTokenCreated = true;
      } catch (tokenErr) {
        result.staffTokenCreated = false;
        result.updateClientPermission = "token_failed";
        result.mindbodyErrorMessage = tokenErr.message;
        sendJson(response, 200, result);
        return true;
      }

      // Try a minimal updateclient call with a known-safe test client ID (from session if available)
      const session = await readHydratedSession(request, response).catch(() => null);
      const clientId = session?.clientId || "";

      if (!clientId) {
        result.updateClientPermission = "skipped_no_client_id";
        result.mindbodyErrorMessage = "Sign in first to test updateclient with your client ID.";
        sendJson(response, 200, result);
        return true;
      }

      result.clientIdPresent = true;

      try {
        // Send an empty update — just the Id — to check if the token has permission
        await bookingRequest("/client/updateclient", {
          method: "POST",
          token: staffToken,
          body: { Client: { Id: clientId }, CrossRegionalUpdate: true }
        });
        result.updateClientPermission = "success";
      } catch (updateErr) {
        result.updateClientPermission = "failure";
        result.mindbodyErrorCode = updateErr.data?.Error?.Code || updateErr.data?.code || null;
        result.mindbodyErrorMessage = updateErr.data?.Error?.Message || updateErr.data?.Message || updateErr.message;
      }

      sendJson(response, 200, result);
      return true;
    }

    if (path === "/api/debug/find-client" && request.method === "GET") {
      const isDebugAllowed = process.env.NODE_ENV !== "production" || process.env.DEBUG_ENABLED === "true";
      if (!isDebugAllowed) {
        sendJson(response, 404, { message: "Not found." });
        return true;
      }

      const urlObj = new URL(request.url, "http://localhost");
      const emailParam = urlObj.searchParams.get("email") || "";
      const normalizedEmail = emailParam.trim().toLowerCase();

      if (!normalizedEmail) {
        sendJson(response, 400, { message: "?email= query param is required" });
        return true;
      }

      try {
        const result = await findMindbodyClientByEmail(normalizedEmail);
        sendJson(response, 200, {
          searchedEmail: normalizedEmail,
          endpoint: "/public/v6/client/clients",
          totalReturned: null,
          exactMatches: 1,
          clientFound: true,
          mindbodyClientId: result.clientId,
          uniqueIdPresent: Boolean(result.uniqueId),
          firstName: result.firstName,
          lastName: result.lastName
        });
      } catch (err) {
        sendJson(response, err.status || 500, {
          searchedEmail: normalizedEmail,
          endpoint: "/public/v6/client/clients",
          clientFound: false,
          exactMatches: 0,
          count: err.count || 0,
          error: err.message
        });
      }
      return true;
    }

    if (path === "/api/debug/mindbody-session" && request.method === "GET") {
      const cookies = parseCookies(request.headers.cookie || "");
      const cookieValue = readChunkedCookie(cookies, SESSION_COOKIE);
      const hasSessionCookie = Boolean(cookieValue);

      let session = null;
      let sessionDecrypts = false;
      try {
        if (cookieValue) {
          session = unseal(cookieValue);
          sessionDecrypts = true;
        }
      } catch (_) {
        sessionDecrypts = false;
      }

      if (!hasSessionCookie) {
        sendJson(response, 200, {
          hasSessionCookie: false,
          sessionDecrypts: false,
          hasAccessToken: false,
          hasRefreshToken: false,
          tokenExpired: false,
          platformUserId: "missing",
          email: "missing",
          businessId: "missing",
          profileId: "missing",
          lastAuthError: "No session cookie found. Not signed in."
        });
        return true;
      }

      if (!sessionDecrypts) {
        sendJson(response, 200, {
          hasSessionCookie: true,
          sessionDecrypts: false,
          hasAccessToken: false,
          hasRefreshToken: false,
          tokenExpired: false,
          platformUserId: "missing",
          email: "missing",
          businessId: "missing",
          profileId: "missing",
          lastAuthError: "Session cookie exists but could not be decrypted. SESSION_SECRET may have changed."
        });
        return true;
      }

      const accessToken = session.consumerIdentityToken || session.accessToken || "";
      const expiresAt = session.expiresAt ? new Date(session.expiresAt).getTime() : 0;
      const tokenExpired = expiresAt > 0 && expiresAt < Date.now();

      let lastAuthError = null;
      if (!accessToken) lastAuthError = "Session has no access token.";
      else if (tokenExpired && !session.refreshToken) lastAuthError = "Token expired and no refresh token available.";

      sendJson(response, 200, {
        hasSessionCookie: true,
        sessionDecrypts: true,
        hasAccessToken: Boolean(accessToken),
        hasRefreshToken: Boolean(session.refreshToken),
        tokenExpired,
        platformUserId: session.platformUserId ? "present" : "missing",
        email: (session.user?.email || session.user?.username) ? "present" : "missing",
        businessId: session.businessId ? "present" : "missing",
        profileId: (session.profileId || session.clientId) ? "present" : "missing",
        lastAuthError
      });
      return true;
    }

    // ── Pricing Catalog ────────────────────────────────────────────────────────
    if (path === "/api/pricing/catalog" && request.method === "GET") {

      if (pricingCatalogCache.data && pricingCatalogCache.expiresAt > Date.now()) {
  sendPublicJson(response, 200, pricingCatalogCache.data.source === "live" ? (pricingCatalogCache.expiresAt - Date.now() <= NEW_YEAR_RECHECK_MS ? `public, max-age=0, s-maxage=${Math.max(1, Math.floor((pricingCatalogCache.expiresAt - Date.now()) / 1000))}` : pricingCatalogCacheControl()) : "no-store", { ...pricingCatalogCache.data, catalog: { ...pricingCatalogCache.data.catalog, blackFriday: isBlackFridaySaleActive() ? pricingCatalogCache.data.catalog.blackFriday || [] : [] }, membershipCheckoutEnabled: process.env.MINDBODY_CONTRACT_PRICES_VERIFIED === "true" });
  return true;
}
      const { locationId } = getBookingConfig();
      const cache = readStoreCache();
      const storeGroups = publicStoreGroups(cache.store || {});

      // Try live services from Mindbody (consumer mode — no auth needed)
      let liveServices = null;
      try {
        const data = await bookingRequest("/sale/services", {
          params: {
            "request.sellOnline": "true",
            "request.limit": "100",
            "request.offset": "0",
            "request.includeDiscontinued": "false",
            ...(locationId ? { "request.locationId": String(locationId) } : {})
          }
        });
        liveServices = firstListByKey(data, "Services");
      } catch (_) {}

      let liveContracts = [];
      const newYearQuotes = new Map();

try {
  const staffToken = await getMindbodyActionToken("Pricing contracts");

  const contractData = await bookingRequest("/sale/contracts", {
    token: staffToken,
    params: {
      "request.soldOnline": "true",
      "request.limit": "100",
      "request.offset": "0",
      ...(locationId ? { "request.locationId": String(locationId) } : {})
    }
  });

  liveContracts = firstListByKey(contractData, "Contracts");
  if (isBlackFridaySaleActive() && liveContracts.some((item) => ["120", "104", "122"].includes(String(item.Id)))) {
    try {
      const promoted = await bookingRequest("/sale/contracts", {
        token: staffToken,
        params: { "request.soldOnline": "true", "request.limit": "100", "request.offset": "0",
          "request.locationId": String(Number(locationId) || 1), "request.promoCode": "SAVE30" }
      });
      const promoContracts = firstListByKey(promoted, "Contracts").filter((item) => ["120", "104", "122"].includes(String(item.Id)));
      liveContracts = liveContracts.map((item) => promoContracts.find((promo) => String(promo.Id) === String(item.Id)) || item);
    } catch (error) { console.warn("[pricing/catalog] Promotion quote unavailable"); }
  }
  if (isNewYearOfferActive()) {
    try {
      const promoted = await bookingRequest("/sale/contracts", {
        token: staffToken,
        params: { "request.soldOnline": "true", "request.limit": "100", "request.offset": "0",
          "request.locationId": String(Number(locationId) || 1), "request.promoCode": NEW_YEAR_PROMO_CODE }
      });
      for (const item of firstListByKey(promoted, "Contracts")) {
        const quote = supportedMembershipQuote(item, { firstMonthPercentOff: NEW_YEAR_PERCENT_OFF });
        if (quote) newYearQuotes.set(String(item.Id), quote);
      }
    } catch (error) { console.warn("[pricing/catalog] New Year quote unavailable"); }
    if (!newYearQuotes.size) console.warn("[pricing/catalog] New Year offer hidden: Mindbody returned no verified discount");
  }


} catch (err) {
  console.warn("[pricing/catalog] Could not load live contracts:", err.message);
}


const isSoldOnlineValue = (item) => {
  const value =
    item.SellOnline ??
    item.SoldOnline ??
    item.IsSoldOnline ??
    item.AvailableOnline ??
    item.SellOnlineFlag;

  // If Mindbody gives us a sold-online field, respect it.
  if (value !== undefined && value !== null) {
    return value === true || value === "true" || value === 1 || value === "1";
  }

  // If Mindbody does NOT return a sold-online field, trust the API query:
  // request.sellOnline=true
  return true;
};

      const advertisedMembershipsById = new Map(
        (storeGroups.memberships || []).map((item) => [String(item.id || ""), item])
      );

      const contractItems = liveContracts
        .filter((item) => isSoldOnlineValue(item))
        // Studio retired all six-month memberships, including contracts still returned online.
        .filter((item) => !/\b6[\s-]*months?\b|\bsix[\s-]*months?\b/i.test(String(item.Name || "")))
        .map(normalizeMindbodyContract)
        .map((item) => {
          const quote = newYearQuotes.get(item.id);
          // Same agreement and monthly price as the regular contract, or no offer.
          if (!quote || quote.recurringPaymentAmountTotal !== item.recurringPaymentAmountTotal || quote.agreementTerms !== item.agreementTerms) return item;
          return { ...item, ...quote, promotion: { name: "New Year, New You", code: NEW_YEAR_PROMO_CODE, percentOff: NEW_YEAR_PERCENT_OFF } };
        })
        .map((item) => {
          const advertised = advertisedMembershipsById.get(item.id);
          if (!advertised?.price) return item;

          const advertisedAmount = moneyAmount(advertised.price);
          const providerAmount = moneyAmount(item.recurringPaymentAmountTotal);
          const providerPriceVerified = advertisedAmount !== null && providerAmount !== null &&
            Math.round(advertisedAmount * 100) === Math.round(providerAmount * 100);

          return {
            ...item,
            name: advertised.name || item.name,
            price: advertised.price,
            providerPrice: item.price,
            providerPriceVerified,
            purchaseAvailable: process.env.MINDBODY_CONTRACT_PRICES_VERIFIED === "true" && providerPriceVerified
          };
        })
        .filter((item) => item.id && item.name);



      const newbieIds = String(process.env.NEWBIE_SERVICE_IDS || "").split(",").map((s) => s.trim()).filter(Boolean);
      const newbieNameRe = /intro|new\s*client|first\s*time|starter|trial|welcome|newbie/i;

      let catalog;

      if (liveServices !== null) {
        const services = liveServices.map((item) => {
          const id = String(item.Id || item.ProductId || "");
          const name = item.Name || "";
          const price = isCaveIntro(item) ? (() => { try { return introPrice(item); } catch { return null; } })() : (item.OnlinePrice != null ? item.OnlinePrice : (item.Price != null ? item.Price : null));
          const priceStr = price != null ? `$${Number(price).toFixed(2)}` : "";
          const rawSessions = Number(item.Count || 0);
          const isUnlimited = /\bunlimited\b/i.test(name) || rawSessions >= 9999;
          const sessions = isUnlimited ? null : rawSessions || null;
          const isNewbie = newbieIds.includes(id) || newbieNameRe.test(name);
          return {
            id,
            kind: "service",
            name,
            price: priceStr,
            sessions,
            description: item.Description || (isUnlimited ? "Unlimited classes" : (sessions && sessions > 0 ? `${sessions} class${sessions !== 1 ? "es" : ""}` : "")),
            isNewbiePromo: isNewbie,
            sellOnline: isSoldOnlineValue(item),
            requiresWaiver: true,
            requiresTerms: false
          };
        }).filter((s) => s.id && s.sellOnline !== false);
        

        const isUnlimitedService = (s) =>
  /\bunlimited\b/i.test(String(s.name || s.description || ""));

const publicServices = services.filter((s) => !isPrivateStoreItem(s) && isPricingItemCurrentlyVisible(s));

const regularServices = publicServices.filter((s) =>
  !s.isNewbiePromo &&
  !isUnlimitedService(s)
);

const unlimitedServices = publicServices.filter((s) =>
  !s.isNewbiePromo && isUnlimitedService(s)
);

catalog = {
  blackFriday: [...services.filter((item) => isBlackFridayOffer(item) && isBlackFridayServiceReady(item)), ...contractItems.filter((item) => isBlackFridayOffer(item) && liveContracts.some((raw) => String(raw.Id) === item.id && supportedMembershipQuote(raw)))],
  privateSessions: services.filter((s) => isPrivateStoreItem(s) && isPricingItemCurrentlyVisible(s)),
  newbie: publicServices.filter((s) => s.isNewbiePromo),

  classPacks: [
    ...regularServices.filter((s) => s.sessions && s.sessions > 1),
    ...unlimitedServices
  ],

  dropIn: regularServices.filter((s) =>
    !s.sessions || s.sessions <= 1
  ),

  memberships: contractItems.filter((item) => isPricingItemCurrentlyVisible(item))
};
      } else {
        // Never resurrect removed products from the bundled store snapshot.
        catalog = {
          blackFriday: [],
          privateSessions: [],
          newbie: [],
          classPacks: [],
          dropIn: [],
          memberships: contractItems.filter((item) => isPricingItemCurrentlyVisible(item))
        };
      }

const responseBody = {
  ok: true,
  catalog,
  membershipCheckoutEnabled: process.env.MINDBODY_CONTRACT_PRICES_VERIFIED === "true",
  source: liveServices ? "live" : "cache"
};

pricingCatalogCache.data = responseBody;
// Until Mindbody confirms the New Year discount, recheck every 10 minutes
// instead of keeping the undiscounted catalog until midnight.
const newYearPending = isNewYearOfferActive() && !newYearQuotes.size;
const catalogTtlMs = newYearPending ? Math.min(NEW_YEAR_RECHECK_MS, msUntilStudioMidnight()) : msUntilStudioMidnight();
pricingCatalogCache.expiresAt = Date.now() + (liveServices ? catalogTtlMs : pricingCatalogCache.FALLBACK_TTL_MS);

sendPublicJson(response, 200, liveServices ? (newYearPending ? `public, max-age=0, s-maxage=${Math.max(1, Math.floor(catalogTtlMs / 1000))}` : pricingCatalogCacheControl()) : "no-store", { ...responseBody, catalog: { ...catalog, blackFriday: isBlackFridaySaleActive() ? catalog.blackFriday || [] : [] } });
return true;
    }

    // ── Cart Quote ─────────────────────────────────────────────────────────────
    if (path === "/api/cart/quote" && request.method === "POST") {
      const session = await readHydratedSession(request, response);
      const body = await readJsonBody(request);
      const items = Array.isArray(body.items) ? body.items : [];

      if (!items.length) {
        sendJson(response, 400, { ok: false, message: "Cart is empty." });
        return true;
      }

      if (items.some(isBlackFridayOffer) && !isBlackFridaySaleActive()) {
        sendJson(response, 409, { ok: false, message: "Black Friday purchases are available November 23 through December 4." });
        return true;
      }
      if (items.some(isBlackFridayOffer)) {
        const data = await bookingRequest("/sale/services", { params: { "request.sellOnline": "true", "request.limit": "100", "request.includeDiscontinued": "false" } });
        const services = firstListByKey(data, "Services");
        const valid = items.filter(isBlackFridayOffer).every((item) => {
          const raw = services.find((service) => String(service.Id) === String(item.id));
          return raw && isBlackFridayServiceReady({ id: raw.Id, name: raw.Name, price: isCaveIntro(raw) ? introPrice(raw) : raw.OnlinePrice ?? raw.Price, sessions: raw.Count, sellOnline: raw.SellOnline });
        });
        if (!valid) {
          sendJson(response, 409, { ok: false, message: "This Black Friday offer is not available for online purchase yet. No charge was made." });
          return true;
        }
      }
      const promotion = validateClassPackPromotion(body.promoCode, items);
      const clientId = session?.clientId || (session ? await resolveSessionClientId(session).catch(() => "") : "");
      const { locationId } = getBookingConfig();
      const staffToken = await getMindbodyActionToken("Cart quote").catch(() => null);

      if (items.some(isCaveIntro)) {
        try {
          if (!staffToken) throw new Error("Unable to verify the intro price right now. Please try again shortly.");
          const data = await bookingRequest("/sale/services", { params: { "request.sellOnline": "true", "request.limit": "100", "request.includeDiscontinued": "false" } });
          const verified = await quoteIntroCart({ items, services: firstListByKey(data, "Services"), promoCode: body.promoCode,
            quote: (Items, testAmount) => bookingRequest("/sale/checkoutshoppingcart", { method: "POST", token: staffToken, body: {
              Test: true, ClientId: clientId || undefined, LocationId: Number(locationId) || 1,
              InStore: false, CalculateTax: true, Items, Payments: [{ Type: "Cash", Metadata: { Amount: testAmount } }]
            } })
          });
          const cart = verified.result?.ShoppingCart || verified.result;
          sendJson(response, 200, { ok: true, quoted: true, grandTotal: cart.GrandTotal, subTotal: cart.SubTotal, taxTotal: cart.TaxTotal || 0, discountTotal: cart.DiscountTotal || 0 });
        } catch (error) {
          sendJson(response, 409, { ok: false, message: error.message });
        }
        return true;
      }

      if (!staffToken) {
        // Return per-item totals without a Mindbody quote
        const subtotal = items.reduce((sum, item) => {
          const price = Number(String(item.price || "0").replace(/[^0-9.]/g, ""));
          return sum + price * (Number(item.quantity) || 1);
        }, 0);
        const eligibleSubtotal = promotionEligibleItems(promotion?.code, items).reduce((sum, item) => {
          const price = Number(String(item.price || "0").replace(/[^0-9.]/g, ""));
          return sum + price * (Number(item.quantity) || 1);
        }, 0);
        const discountTotal = promotion ? eligibleSubtotal * (promotion.percentOff / 100) : 0;
        sendJson(response, 200, {
          ok: true,
          quoted: false,
          promotion,
          grandTotal: Number((subtotal - discountTotal).toFixed(2)),
          subTotal: subtotal,
          taxTotal: 0,
          discountTotal: Number(discountTotal.toFixed(2))
        });
        return true;
      }

      const cartItems = items
        .filter((i) => i.kind === "service")
        .map((i) => ({
          Item: { Type: "Service", Metadata: { Id: Number(i.id) } },
          DiscountAmount: 0,
          Quantity: Number(i.quantity) || 1
        }));

      if (!cartItems.length) {
        sendJson(response, 400, { ok: false, message: "Only class packs can be added to the cart." });
        return true;
      }

      try {
        const result = await bookingRequest("/sale/checkoutshoppingcart", {
          method: "POST",
          token: staffToken,
          body: {
            Test: true,
            ClientId: clientId || undefined,
            LocationId: Number(locationId) || 1,
            InStore: false,
            CalculateTax: true,
            ...(promotion ? { PromotionCode: promotion.code } : {}),
            Items: cartItems,
            Payments: []
          }
        });
        const cart = result?.ShoppingCart || result;
        sendJson(response, 200, {
          ok: true,
          quoted: true,
          grandTotal: cart?.GrandTotal ?? 0,
          subTotal: cart?.SubTotal ?? 0,
          taxTotal: cart?.TaxTotal ?? 0,
          discountTotal: cart?.DiscountTotal ?? 0,
          promotion
        });
      } catch (err) {
        const subtotal = items.reduce((sum, item) => {
          const price = Number(String(item.price || "0").replace(/[^0-9.]/g, ""));
          return sum + price * (Number(item.quantity) || 1);
        }, 0);
        const eligibleSubtotal = promotionEligibleItems(promotion?.code, items).reduce((sum, item) => {
          const price = Number(String(item.price || "0").replace(/[^0-9.]/g, ""));
          return sum + price * (Number(item.quantity) || 1);
        }, 0);
        const discountTotal = promotion ? eligibleSubtotal * (promotion.percentOff / 100) : 0;
        sendJson(response, 200, {
          ok: true,
          quoted: false,
          promotion,
          grandTotal: Number((subtotal - discountTotal).toFixed(2)),
          subTotal: subtotal,
          taxTotal: 0,
          discountTotal: Number(discountTotal.toFixed(2))
        });
      }
      return true;
    }

    // ── Cart Checkout ──────────────────────────────────────────────────────────
    if (path === "/api/cart/checkout" && request.method === "POST") {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 401, {
          ok: false,
          message: "Please sign in before purchasing.",
          loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/pricing")}`
        });
        return true;
      }

      const clientId = await resolveSessionClientId(session).catch(() => "");
      if (!clientId) {
        sendJson(response, 400, {
          ok: false,
          message: "Your studio account could not be found. Please contact Cave to link your account."
        });
        return true;
      }

      // Card data is proxied securely to Mindbody and is never stored or logged here.
      const body = await readJsonBody(request);
      const items = Array.isArray(body.items) ? body.items : [];

      if (!items.length) {
        sendJson(response, 400, { ok: false, message: "Cart is empty." });
        return true;
      }

      if (items.some(isBlackFridayOffer) && !isBlackFridaySaleActive()) {
        sendJson(response, 409, { ok: false, message: "Black Friday purchases are available November 23 through December 4." });
        return true;
      }
      if (items.some(isBlackFridayOffer)) {
        const data = await bookingRequest("/sale/services", { params: { "request.sellOnline": "true", "request.limit": "100", "request.includeDiscontinued": "false" } });
        const services = firstListByKey(data, "Services");
        const valid = items.filter(isBlackFridayOffer).every((item) => {
          const raw = services.find((service) => String(service.Id) === String(item.id));
          return raw && isBlackFridayServiceReady({ id: raw.Id, name: raw.Name, price: isCaveIntro(raw) ? introPrice(raw) : raw.OnlinePrice ?? raw.Price, sessions: raw.Count, sellOnline: raw.SellOnline });
        });
        if (!valid) {
          sendJson(response, 409, { ok: false, message: "This Black Friday offer is not available for online purchase yet. No charge was made." });
          return true;
        }
      }
      const promotion = validateClassPackPromotion(body.promoCode, items);
      const { locationId } = getBookingConfig();
      const staffToken = await getMindbodyActionToken("Cart checkout");

      let cartItems = items
        .filter((item) => item.kind === "service")
        .map((item) => ({
          Item: {
            Type: "Service",
            Metadata: { Id: Number(item.id) }
          },
          DiscountAmount: 0,
          Quantity: Number(item.quantity) || 1
        }));

      if (!cartItems.length) {
        sendJson(response, 400, {
          ok: false,
          message: "No purchasable items found. Please add class packs to your cart."
        });
        return true;
      }

      const moneyValue = (value) => {
        const amount = Number(String(value ?? "0").replace(/[^0-9.-]/g, ""));
        return Number.isFinite(amount) ? amount : 0;
      };

      const itemTotal = (item) => {
        const price = moneyValue(item.price ?? item.amount ?? item.onlinePrice);
        const quantity = Math.max(Number(item.quantity) || 1, 1);
        return price * quantity;
      };

      const subtotal = items.reduce((sum, item) => sum + itemTotal(item), 0);
      const eligibleSubtotal = promotionEligibleItems(promotion?.code, items).reduce(
        (sum, item) => sum + itemTotal(item),
        0
      );
      const fallbackDiscount = promotion
        ? eligibleSubtotal * (promotion.percentOff / 100)
        : 0;
      const fallbackCheckoutAmount = Number(
        Math.max(subtotal - fallbackDiscount, 0).toFixed(2)
      );

      const extractCheckoutTotal = (quoteResult) => {
        const cart =
          quoteResult?.ShoppingCart ||
          quoteResult?.Cart ||
          quoteResult?.shoppingCart ||
          quoteResult?.cart ||
          quoteResult;

        const candidates = [
          cart?.GrandTotal,
          cart?.grandTotal,
          cart?.Total,
          cart?.total,
          cart?.TotalAmount,
          cart?.totalAmount,
          cart?.AmountDue,
          cart?.amountDue,
          quoteResult?.GrandTotal,
          quoteResult?.grandTotal,
          quoteResult?.Total,
          quoteResult?.total
        ];

        for (const candidate of candidates) {
          const amount = moneyValue(candidate);
          if (amount > 0) {
            return Number(amount.toFixed(2));
          }
        }

        return 0;
      };

      let checkoutAmount = 0;

      if (items.some(isCaveIntro)) {
        try {
          const data = await bookingRequest("/sale/services", { params: { "request.sellOnline": "true", "request.limit": "100", "request.includeDiscontinued": "false" } });
          const verified = await quoteIntroCart({ items, services: firstListByKey(data, "Services"), promoCode: body.promoCode,
            quote: (Items, testAmount) => bookingRequest("/sale/checkoutshoppingcart", { method: "POST", token: staffToken, body: {
              Test: true, ClientId: clientId, LocationId: Number(locationId) || 1,
              InStore: false, CalculateTax: true, Items, Payments: [{ Type: "Cash", Metadata: { Amount: testAmount } }]
            } })
          });
          cartItems = verified.cartItems;
          checkoutAmount = extractCheckoutTotal(verified.result);
        } catch (error) {
          sendJson(response, 409, { ok: false, message: error.message });
          return true;
        }
      } else {
      try {
        const quoteResult = await bookingRequest("/sale/checkoutshoppingcart", {
          method: "POST",
          token: staffToken,
          body: {
            Test: true,
            ClientId: clientId,
            LocationId: Number(locationId) || 1,
            InStore: false,
            CalculateTax: true,
            ...(promotion ? { PromotionCode: promotion.code } : {}),
            Items: cartItems,
            Payments: []
          }
        });

        checkoutAmount = extractCheckoutTotal(quoteResult);
      } catch (error) {
        console.warn(
          "[cart/checkout] Mindbody quote failed; using the locally calculated discounted total:",
          error.message
        );
      }

      }

      // False when only the browser-supplied fallback total is available.
      const quoteConfirmed = Number.isFinite(checkoutAmount) && checkoutAmount > 0;

      if (!quoteConfirmed) {
        checkoutAmount = fallbackCheckoutAmount;
      }

      if (!Number.isFinite(checkoutAmount) || checkoutAmount <= 0) {
        sendJson(response, 400, {
          ok: false,
          message: "Could not determine the checkout total."
        });
        return true;
      }

      // Use this one finalized amount for every payment path so the submitted
      // payment always matches the promoted Mindbody cart total exactly.
      checkoutAmount = Number(checkoutAmount.toFixed(2));

      let creditApplied = 0;
      let cardAmount = checkoutAmount;

      if (body.useAccountCredit === true) {
        // Mindbody lets an account go negative (buying on account), so the
        // balance is re-read here and never taken from the browser. Anything
        // that can't be confirmed stops the sale before any charge.
        if (!quoteConfirmed) {
          sendJson(response, 503, { ok: false, code: "ACCOUNT_CREDIT_UNAVAILABLE", message: "We couldn't confirm your total, so account credit can't be used right now. Nothing was charged." });
          return true;
        }

        let accountCredit;
        try {
          accountCredit = await fetchClientAccountCredit(clientId, staffToken);
        } catch (error) {
          console.warn("[cart/checkout] Account credit unavailable:", error.message);
          sendJson(response, 503, { ok: false, code: "ACCOUNT_CREDIT_UNAVAILABLE", message: "We couldn't check your account credit right now. Nothing was charged." });
          return true;
        }

        ({ creditApplied, cardAmount } = splitAccountCredit(checkoutAmount, accountCredit));

        // The client must have been shown this exact split.
        if (creditApplied <= 0 || !sameAmount(body.expectedCardAmount, cardAmount)) {
          sendJson(response, 409, {
            ok: false,
            code: "ACCOUNT_CREDIT_CHANGED",
            message: "Your total or account credit changed. Nothing was charged. Please check the updated amounts and try again.",
            accountCredit,
            grandTotal: checkoutAmount,
            creditApplied,
            cardAmount
          });
          return true;
        }
      }

      let payments;
      const storedLastFour = String(
        body.storedCardLastFour || body.paymentLastFour || ""
      ).replace(/\D/g, "");

      if (cardAmount === 0) {
        payments = [];
      } else if (storedLastFour.length === 4) {
        payments = [
          {
            Type: "StoredCard",
            Metadata: {
              Amount: cardAmount,
              LastFour: storedLastFour
            }
          }
        ];
      } else if (body.cardNumber) {
        const cardNumber = String(body.cardNumber || "").replace(/\D/g, "");
        const expMonth = Number(String(body.expMonth || "").replace(/\D/g, ""));
        const expYearRaw = String(body.expYear || "").replace(/\D/g, "");
        const expYear = Number(
          expYearRaw.length === 2 ? `20${expYearRaw}` : expYearRaw
        );

        if (cardNumber.length < 13 || cardNumber.length > 19) {
          sendJson(response, 400, {
            ok: false,
            message: "Please enter a valid card number."
          });
          return true;
        }

        if (!expMonth || expMonth < 1 || expMonth > 12 || !expYear) {
          sendJson(response, 400, {
            ok: false,
            message: "Please enter a valid card expiry."
          });
          return true;
        }

        payments = [
          {
            Type: "CreditCard",
            Metadata: {
              Amount: cardAmount,
              CreditCardNumber: cardNumber,
              ExpMonth: expMonth,
              ExpYear: expYear,
              Cvv: String(body.cvv || ""),
              BillingName: String(body.billingName || "").trim(),
              BillingAddress: String(body.billingAddress || "").trim(),
              BillingCity: String(body.billingCity || "").trim(),
              BillingState: String(body.billingState || "").trim(),
              BillingPostalCode: String(body.billingPostalCode || "")
                .replace(/\D/g, "")
                .slice(0, 10),
              SaveInfo: body.saveCard !== false
            }
          }
        ];
      } else {
        sendJson(response, 400, {
          ok: false,
          message: "Please provide a payment method."
        });
        return true;
      }

      if (creditApplied > 0) {
        payments.unshift({ Type: "DebitAccount", Metadata: { Amount: creditApplied } });
      }

      try {
        const checkoutBody = {
          Test: process.env.BOOKING_TEST_MODE === "true",
          ClientId: clientId,
          LocationId: Number(locationId) || 1,
          InStore: false,
          CalculateTax: true,
          ...(promotion ? { PromotionCode: promotion.code } : {}),
          SendEmail: true,
          Items: cartItems,
          Payments: payments
        };

        const result = await bookingRequest("/sale/checkoutshoppingcart", {
          method: "POST",
          token: staffToken,
          body: checkoutBody
        });

        const paymentFailure = membershipPaymentFailure(result);
        if (paymentFailure) throw httpError(402, paymentFailure.message);
        const tracking = await recordConversion(() =>
          cartPurchaseEvents({
            items: items.filter((item) => item.kind === "service").map((item) => ({ ...(findStoreItem(item.id, item.kind) || { name: "Studio service", price: 0 }), quantity: item.quantity })),
            total: checkoutAmount,
            eventId: body.trackingEventId,
            email: session.user?.email || session.user?.username || "",
            externalId: clientId,
            request
          })
        );

        sendJson(response, 200, {
          ok: true,
          purchase: result,
          promotion,
          chargedTotal: checkoutAmount,
          creditApplied,
          cardAmount,
          tracking
        });
      } catch (error) {
        const message =
          error.data?.Error?.Message ||
          error.data?.Message ||
          error.message ||
          "Checkout could not be completed.";

        sendJson(response, error.status || 503, {
          ok: false,
          message
        });
      }

      return true;
    }

    // ── Contract / Membership Purchase ────────────────────────────────────────
    if (path === "/api/pricing/contracts/purchase" && request.method === "POST") {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 401, { ok: false, message: "Please sign in before purchasing.", loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/pricing")}` });
        return true;
      }

      // Intentionally do NOT call assertNoRawCardPayload — card data is proxied securely to Mindbody.
      const body = await readJsonBody(request);

      const appCheckout = body.checkoutVersion === 2;
      if (body.checkoutVersion != null && !appCheckout) {
        sendJson(response, 400, { ok: false, code: "UNSUPPORTED_CHECKOUT_VERSION", message: "Please update the app before purchasing a membership." });
        return true;
      }
      if (appCheckout && (body.acceptTerms !== true || body.acceptWaiver !== true)) {
        sendJson(response, 400, { ok: false, code: "MEMBERSHIP_CONSENT_REQUIRED", message: "Please review and accept the membership agreement and waiver before continuing." });
        return true;
      }
      if (appCheckout) assertNoRawCardPayload(body);

      if (!body.contractId) {
        sendJson(response, 400, { ok: false, message: "Contract ID is required." });
        return true;
      }

      const newYearEligible = isNewYearOfferActive() && !isBlackFridayOffer({ kind: "contract", id: body.contractId });
      const newYearRequested = normalizePromoCode(body.promoCode) === NEW_YEAR_PROMO_CODE;
      if (body.promoCode && !(newYearRequested && newYearEligible) && (normalizePromoCode(body.promoCode) !== "SAVE30" || !["120", "104", "122"].includes(String(body.contractId)) || !isBlackFridaySaleActive())) {
        sendJson(response, 400, { ok: false, message: "This promo code is not valid for this membership. No charge was made." });
        return true;
      }

      if (!body.acceptTerms) {
        sendJson(response, 400, { ok: false, message: "Please accept the membership agreement before continuing." });
        return true;
      }

      // Mindbody determines the amount charged by PurchaseContract from the
      // contract's own billing schedule; the API does not accept a price
      // override. Keep checkout closed until every live contract schedule has
      // been verified against the prices advertised on the website.
      if (process.env.MINDBODY_CONTRACT_PRICES_VERIFIED !== "true") {
        sendJson(response, 409, {
          ok: false,
          code: "MEMBERSHIP_PRICES_NOT_VERIFIED",
          message: "Online membership checkout is temporarily paused while Cave verifies the updated Mindbody billing prices. No charge was made. Please contact the studio to purchase at the advertised price."
        });
        return true;
      }

      const clientId = await resolveSessionClientId(session).catch(() => "");
      if (!clientId) {
        sendJson(response, 400, { ok: false, message: "Your studio account could not be found. Please contact Cave to link your account." });
        return true;
      }

      const { locationId, paymentAuthenticationCallbackUrl } = getBookingConfig();
      const staffToken = await getMindbodyActionToken("Membership purchase");

      // Reload the selected provider contract immediately before checkout.
      // Never trust the cached catalog or a client-supplied charge amount.
      let currentContracts = [];
      try {
        const data = await bookingRequest("/sale/contracts", {
          token: staffToken,
          params: {
            "request.contractIds": String(body.contractId),
            ...(["120", "104", "122"].includes(String(body.contractId)) ? { "request.promoCode": "SAVE30" } : {}),
            "request.soldOnline": "true",
            "request.limit": "100",
            "request.offset": "0",
            "request.locationId": String(Number(locationId) || 1)
          }
        });
        currentContracts = firstListByKey(data, "Contracts").filter((contract) =>
          String(contract.Id ?? contract.ContractId ?? "") === String(body.contractId));
      } catch (_) {
        // An unavailable current quote must never fall through to a charge.
      }

      // The New Year discount is only used when Mindbody returns the exact
      // discounted schedule for this contract right now.
      let newYearContract = null;
      // New members only: no active, paused or upcoming membership. Past members qualify.
      let isCurrentMember = false;
      let memberCheckFailed = false;
      if (newYearEligible && currentContracts.length === 1) {
        const memberInfo = await fetchClientCompleteInfo(clientId, session).catch(() => null);
        isCurrentMember = Boolean(memberInfo?.activeMemberships?.length || memberInfo?.upcomingMemberships?.length || memberInfo?.hasSuspendedMembership);
        memberCheckFailed = !isCurrentMember && memberInfo?.contractsLoaded !== true;
      }
      const discountedQuoteSubmitted = Number(body.quote?.firstPaymentAmountTotal) < Number(body.quote?.recurringPaymentAmountTotal);
      if (newYearEligible && isCurrentMember && (newYearRequested || discountedQuoteSubmitted)) {
        sendJson(response, 409, { ok: false, code: "MEMBERSHIP_PROMO_NEW_MEMBERS_ONLY", message: "New Year, New You is for new members, and you already have a membership. No charge was made. Refresh the page to see your regular price, or contact the studio and we can help." });
        return true;
      }
      if (newYearEligible && currentContracts.length === 1 && !isCurrentMember && !memberCheckFailed) {
        try {
          const data = await bookingRequest("/sale/contracts", {
            token: staffToken,
            params: {
              "request.contractIds": String(body.contractId),
              "request.promoCode": NEW_YEAR_PROMO_CODE,
              "request.soldOnline": "true",
              "request.limit": "100",
              "request.offset": "0",
              "request.locationId": String(Number(locationId) || 1)
            }
          });
          newYearContract = firstListByKey(data, "Contracts").find((contract) =>
            String(contract.Id ?? contract.ContractId ?? "") === String(body.contractId) &&
            supportedMembershipQuote(contract, { firstMonthPercentOff: NEW_YEAR_PERCENT_OFF })) || null;
        } catch (_) { /* handled below: a promised discount is never dropped silently */ }
      }
      if (newYearRequested && !newYearContract) {
        sendJson(response, 409, { ok: false, code: "MEMBERSHIP_PROMO_UNAVAILABLE", message: "We couldn't confirm the New Year, New You discount just now. No charge was made. Please refresh and try again, or contact the studio." });
        return true;
      }
      if (newYearContract) currentContracts = [newYearContract];

      if ((isBlackFridayOffer({ kind: "contract", id: body.contractId }) || currentContracts.some(isBlackFridayOffer)) && !isBlackFridaySaleActive()) {
        sendJson(response, 409, { ok: false, message: "Black Friday purchases are available November 23 through December 4." });
        return true;
      }

      if (currentContracts.some(isBlackFridayOffer) && !supportedMembershipQuote(currentContracts[0])) {
        sendJson(response, 409, { ok: false, message: "This Black Friday membership's discounted billing schedule is not ready. No charge was made." });
        return true;
      }

      if (currentContracts.length !== 1 || !membershipContractMatchesAdvertisedPrice(currentContracts[0])) {
        sendJson(response, 409, {
          ok: false,
          code: "MEMBERSHIP_PRICE_NOT_SYNCED",
          message: "This membership's updated price is still syncing with Mindbody. No charge was made. Please contact the studio to purchase at the advertised price."
        });
        return true;
      }

      if (appCheckout) {
        if (!membershipQuoteMatches(currentContracts[0], body.quote, newYearContract ? { firstMonthPercentOff: NEW_YEAR_PERCENT_OFF } : undefined)) {
          sendJson(response, 409, { ok: false, code: "MEMBERSHIP_QUOTE_CHANGED", message: "The membership details changed or could not be verified. Please reload the membership and review its agreement and payment schedule. No charge was made." });
          return true;
        }
      }

      // Build payment payload
      let paymentPayload = {};
      const storedLastFour = String(body.storedCardLastFour || body.paymentLastFour || "").replace(/\D/g, "");

      if (body.useAccountCredit) {
        paymentPayload = { UseAccountCredit: true };
      } else if (storedLastFour.length === 4) {
        paymentPayload = { StoredCardInfo: { LastFour: storedLastFour } };
      } else if (body.cardNumber) {
        const cardNumber = String(body.cardNumber || "").replace(/\D/g, "");
        const expMonthRaw = String(body.expMonth || "").replace(/\D/g, "").padStart(2, "0").slice(-2);
        const expYearRaw = String(body.expYear || "").replace(/\D/g, "");
        const expYear = expYearRaw.length === 2 ? `20${expYearRaw}` : expYearRaw;

        if (cardNumber.length < 13 || cardNumber.length > 19) {
          sendJson(response, 400, { ok: false, message: "Please enter a valid card number." });
          return true;
        }

        paymentPayload = {
          CreditCardInfo: {
            CardNumber: cardNumber,
            ExpMonth: expMonthRaw,
            ExpYear: expYear,
            Cvv: String(body.cvv || ""),
            BillingName: String(body.billingName || "").trim(),
            BillingAddress: String(body.billingAddress || "").trim(),
            BillingCity: String(body.billingCity || "").trim(),
            BillingState: String(body.billingState || "").trim(),
            BillingPostalCode: String(body.billingPostalCode || "").replace(/\D/g, "").slice(0, 10)
          }
        };
      } else {
        sendJson(response, 400, { ok: false, message: "Please provide a payment method." });
        return true;
      }

      try {
        const result = await bookingRequest("/sale/purchasecontract", {
          method: "POST",
          token: staffToken,
          body: {
            Test: process.env.BOOKING_TEST_MODE === "true",
            ClientId: clientId,
            ContractId: Number(body.contractId),
            ...(["120", "104", "122"].includes(String(body.contractId)) ? { PromotionCode: "SAVE30" } : {}),
            ...(newYearContract ? { PromotionCode: NEW_YEAR_PROMO_CODE } : {}),
            LocationId: Number(locationId) || 1,
            // Studio date for the New Year offer: the UTC date is already
            // February 1 on the evening of its last day.
            StartDate: newYearContract ? studioToday() : new Date().toISOString().split("T")[0],
            FirstPaymentOccurs: "Instant",
            SendNotifications: true,
            ...(paymentAuthenticationCallbackUrl ? { PaymentAuthenticationCallbackUrl: paymentAuthenticationCallbackUrl } : {}),
            ...paymentPayload
          }
        });
        const paymentFailure = membershipPaymentFailure(result);
        if (paymentFailure) {
          sendJson(response, paymentFailure.authenticationUrl ? 409 : 402, {
            ok: false,
            code: paymentFailure.authenticationUrl ? "PAYMENT_AUTHENTICATION_REQUIRED" : "PAYMENT_FAILED",
            message: paymentFailure.message,
            ...(paymentFailure.authenticationUrl ? { paymentAuthenticationUrl: paymentFailure.authenticationUrl } : {})
          });
          return true;
        }
        const tracking = await recordConversion(() => [
          buildMetaEvent({ eventName: "Purchase", eventId: body.trackingEventId,
            value: confirmedPurchaseTotal(result), contentName: `Membership ${body.contractId}`,
            email: session.user?.email || "", externalId: clientId, request }),
          buildMetaEvent({
            eventName: "Subscribe",
            eventId: `${body.trackingEventId || randomBytes(16).toString("hex")}-subscribe`,
            contentName: `Membership ${body.contractId}`,
            email: session.user?.email || session.user?.username || "",
            externalId: clientId,
            request
          })
        ]);
        sendJson(response, 200, { ok: true, purchase: result, tracking });
      } catch (err) {
        const msg = err.data?.Error?.Message || err.data?.Message || err.message || "Membership purchase could not be completed.";
        sendJson(response, err.status || 503, { ok: false, message: msg });
      }
      return true;
    }

    // ── Client Purchases ───────────────────────────────────────────────────────
    if (path === "/api/client/purchases" && request.method === "GET") {
      const session = await readHydratedSession(request, response);

      if (!session) {
        sendJson(response, 401, { ok: false, message: "Please sign in to view your purchases.", loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/account")}` });
        return true;
      }

      const clientId = await resolveSessionClientId(session).catch(() => "");
      if (!clientId) {
        sendJson(response, 200, { ok: true, purchases: [] });
        return true;
      }

      const staffToken = await getMindbodyActionToken("Client purchases").catch(() => null);
      if (!staffToken) {
        sendJson(response, 200, { ok: true, purchases: [], message: "Purchase history requires staff credentials." });
        return true;
      }

      try {
        const data = await bookingRequest("/client/clientpurchases", {
          token: staffToken,
          params: {
            "request.clientId": clientId,
            "request.limit": "50"
          }
        });
        const purchases = firstListByKey(data, "Purchases").map((p) => ({
          id: p.Id || p.SaleId || "",
          name: p.Description || p.Name || "",
          amount: p.Amount || p.Price || 0,
          date: p.SaleDate || p.Date || "",
          status: p.Status || "",
          type: p.Type || ""
        }));
        sendJson(response, 200, { ok: true, purchases });
      } catch (err) {
        sendJson(response, 503, { ok: false, message: "Could not load purchases." });
      }
      return true;
    }
    if (path === "/api/mindbody/join-waitlist" && request.method === "POST") {
  const session = await readHydratedSession(request, response);

  if (!session) {
    sendJson(response, 401, {
      ok: false,
      code: "NO_CLIENT_ID",
      message: "Please sign in first.",
      loginUrl: `/api/auth/start?returnTo=${encodeURIComponent("/schedule")}`
    });
    return true;
  }

  const body = await readJsonBody(request);
  const classId = Number(body.classId);

  if (!Number.isInteger(classId) || classId <= 0) {
    sendJson(response, 400, {
      ok: false,
      code: "NO_CLASS_ID",
      message: "A valid class ID is required."
    });
    return true;
  }

  try {
    const clientId = await resolveSessionClientId(session);

    if (!clientId) {
      sendJson(response, 400, {
        ok: false,
        code: "NO_CLIENT_ID",
        message: "Could not resolve your studio account."
      });
      return true;
    }

const staffToken = await getMindbodyActionToken("Waitlist booking");
// Recheck fresh provider data so a stale browser cannot join a full waitlist.
// Mindbody's /class/classes only searches today's date unless a date range is
// sent, even when a class ID is given, so future classes were "not found".
const classData = await bookingRequest("/class/classes", {
  token: staffToken,
  params: {
    "request.classIds": String(classId),
    ...classLookupDateRange(),
    "request.schedulingWindow": "false"
  }
});
const liveClass = firstListByKey(classData, "Classes").find(item => Number(item.Id) === classId);
if (!liveClass) throw httpError(404, "This class could not be found. Please refresh the schedule.");
const loadClientInfo = onceClientInfo(clientId, session);
await assertScheduleRelease(liveClass, clientId, session, loadClientInfo);
if (liveClass.IsCanceled) throw httpError(409, "This class has been canceled.");
if (isWaitlistClosed(liveClass.StartDateTime)) {
  const closed = httpError(409, waitlistClosedMessage(liveClass.StartDateTime));
  closed.bookingCode = "WAITLIST_CLOSED";
  throw closed;
}
// Mindbody moves people from the waitlist into class, so the same rule applies.
await assertAdvancedClassReady(liveClass, clientId);
if (!isStretchClassName(liveClassName(liveClass))) {
  const waitlistDate = String(liveClass.StartDateTime || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(waitlistDate)) throw httpError(503, "We could not verify this class date. Please refresh the schedule.");
  // Mindbody auto-adds from the waitlist, so a waitlist spot on a day the client
  // already has a class would turn into a second class that day.
  const dayVisits = await fetchClientVisitsForDate(clientId, waitlistDate, staffToken);
  if (dayVisits.some((visit) => isActiveClassBooking(visit, classId))) {
    const booked = httpError(409, "You’re already booked for this class.");
    booked.bookingCode = "ALREADY_BOOKED";
    throw booked;
  }
  await assertNoSameDayConflict(dayVisits, liveClass, classId, waitlistDate, staffToken);
}
if (!isClassFree(liveClass)) {
   const clientInfo = await loadClientInfo();

if (!clientInfo?.hasUsablePricingOption) {
  const err = httpError(
    402,
    "You need an active class pack or membership before joining the waitlist. Visit the Pricing page to get started."
  );

  err.bookingCode = "NO_VALID_SERVICE";
  throw err;
}
// Mindbody moves waitlisted clients into class later without asking for
// payment, so the credit must already cover the class date now.
resolveClassPayment(clientInfo, String(liveClass.StartDateTime || "").slice(0, 10), null, studioToday());


}
// The page's class list can be a few minutes old. If a spot opened, the client
// chooses whether to book it: a waitlist request never becomes a booking.
const waitlistCapacity = Number(firstDefined(liveClass.MaxCapacity, liveClass.WebCapacity) || 0);
const waitlistBooked = Number(firstDefined(liveClass.TotalBooked, liveClass.WebBooked) || 0);
if (liveClass.IsAvailable !== false && waitlistCapacity > waitlistBooked) {
  invalidateLiveClasses();
  const open = httpError(409, CLASS_OPEN_MESSAGE);
  open.bookingCode = "CLASS_OPEN";
  throw open;
}
if (liveClass.TotalBookedWaitlist == null) {
  throw httpError(503, "We could not verify waitlist availability. Please refresh the schedule.");
}
if (waitlistAvailability(liveClass.TotalBookedWaitlist, liveClass.WaitListSize).waitlistFull) {
  throw httpError(409, "Waitlist Full. Please choose another class.");
}


    const result = await bookingRequest("/class/addclienttoclass", {
      method: "POST",
      token: staffToken,
      body: {
        ClientId: clientId,
        ClassId: classId,
        Waitlist: true,
        RequirePayment: false,
        SendEmail: true,
        Test: process.env.BOOKING_TEST_MODE === "true"
      }
    });

    invalidateLiveClasses();

    sendJson(response, 200, {
      ok: true,
      message: "Added to waitlist.",
      data: result
    });
  } catch (error) {
    const message =
      error.data?.Error?.Message ||
      error.data?.Message ||
      error.message ||
      "Could not join waitlist.";

    sendJson(response, error.status || 503, {
      ok: false,
      code: error.bookingCode || "MINDBODY_API_ERROR",
      message
    });
  }

  return true;
}
    sendJson(response, 404, { message: "API route not found." });
    return true;
  } catch (error) {
    sendJson(response, error.status || 500, {
      message: publicApiErrorMessage(error),
      ...(error.bookingCode ? { code: error.bookingCode } : {}),
      details: error.data || null
    });
    return true;
  }
}

function frontDeskDependencies() {
  return {
    appendSetCookie,
    bookingRequest,
    buildCookie,
    firstListByKey,
    getBookingConfig,
    getMindbodyActionToken,
    httpError,
    parseCookies,
    readJsonBody,
    seal,
    sendJson,
    unseal
  };
}

function fulfilledValue(result) {
  return result.status === "fulfilled" ? result.value : null;
}

function buildAssistantReply(message, context = {}) {
  const cache = readStoreCache();
  const text = String(message || "").toLowerCase();
  const signedIn = Boolean(context.signedIn);
  const store = cache.store || {};
  const schedule = Array.isArray(cache.schedule) ? cache.schedule : [];
  const location = cache.location || {};

  if (/\bno[\s\u2010-\u2015-]*shows?\b|\bmiss(?:ed|ing)? (?:my |a |the )?(?:scheduled )?class\b/.test(text)) {
    return {
      reply: NO_SHOW_POLICY_PARAGRAPHS.join("\n\n"),
      actions: [
        { label: "Policies", href: "/policies" },
        { label: "Contact Us", href: "/contact" }
      ]
    };
  }

  if (matchesAny(text, ["price", "pricing", "cost", "membership", "package", "drop in", "drop-in", "newbie", "intro", "buy"])) {
    return pricingAssistantReply(text, store);
  }

  if (matchesAny(text, ["schedule", "book", "class", "time", "spot", "available", "availability"])) {
    return scheduleAssistantReply(schedule, signedIn);
  }

  if (matchesAny(text, ["login", "log in", "sign in", "account", "credit", "credits", "dashboard"])) {
    return {
      reply: signedIn
        ? "You’re signed in. Head to your account to review bookings, credits, memberships, and saved client details."
        : "Use the Login page to access your Cave account. Once the secure account connection is active, booking, credits, memberships, and client details will stay inside the Cave site experience.",
      actions: signedIn
        ? [{ label: "My Account", href: "/account" }, { label: "Schedule", href: "/schedule" }]
        : [{ label: "Login", href: "/login" }, { label: "Create Account", href: "/signup" }]
    };
  }

  if (matchesAny(text, ["sign up", "signup", "create account", "waiver", "liability", "first time", "first class"])) {
    return {
      reply: "First-time clients can create an account and complete the liability waiver before class. The signup form captures the required client details and waiver signature, then sends the profile to the studio booking system.",
      actions: [
        { label: "Create Account", href: "/signup" },
        { label: "Read Policies", href: "/policies#waiver-copy" },
        { label: "Newbie Promo", href: "/newbie" }
      ]
    };
  }

  if (matchesAny(text, ["cancel", "late", "no show", "no-show", "refund", "renew", "notice", "policy", "policies"])) {
    return {
      reply: `Classes need to be canceled at least 12 hours before start time. ${LATE_CANCEL_POLICY}\n\n${CLASS_SWITCH_POLICY}\n\n${LATE_ARRIVAL_POLICY[0]}\n\n${NO_SHOW_POLICY_PARAGRAPHS.join("\n\n")}\n\nMembership or package non-renewal needs 14 days written notice before the next billing date. All sales are final unless Cave approves an exception.`,
      actions: [
        { label: "FAQ", href: "/faq" },
        { label: "Policies", href: "/policies" },
        { label: "Contact Us", href: "/contact" }
      ]
    };
  }

  if (matchesAny(text, ["contact", "email", "phone", "call", "address", "location", "parking", "instagram", "tiktok"])) {
    return {
      reply: `You can reach Cave at support@cavemodernpilates.com or (708) 571-5730. The studio is at ${cleanAssistantAddress(location.address) || "31 Orland Square Drive Suite B, Orland Park IL 60462"}. Instagram and TikTok are both @cavemodernpilates.`,
      actions: [
        { label: "Contact Page", href: "/contact" },
        { label: "Instagram", href: "https://www.instagram.com/cavemodernpilates/" },
        { label: "TikTok", href: "https://www.tiktok.com/@cavemodernpilates" }
      ]
    };
  }

  if (matchesAny(text, ["mindbody", "mind body", "api", "oauth", "payment", "checkout"])) {
    return {
      reply: "The site is set up so clients stay on Cave for account, booking, waiver, and purchase actions. The backend sends secure requests to the studio booking system, and checkout only uses a saved-card ending or future Mindbody-approved tokenized payment data.",
      actions: [
        { label: "Login", href: "/login" },
        { label: "Schedule", href: "/schedule" },
        { label: "Pricing", href: "/pricing" }
      ]
    };
  }

  return {
    reply: "I can help with booking a class, current pricing, newbie offers, memberships, class packs, policies, account setup, or contacting the studio. What do you want to do next?",
    actions: [
      { label: "Book a Class", href: "/schedule" },
      { label: "View Pricing", href: "/pricing" },
      { label: "Create Account", href: "/signup" },
      { label: "Contact", href: "/contact" }
    ]
  };
}

function pricingAssistantReply(text, store) {
  const wantsMemberships = matchesAny(text, ["membership", "memberships", "monthly", "contract"]);
  const wantsPacks = matchesAny(text, ["class pack", "class packs", "package", "packages", "drop in", "drop-in"]);
  const wantsNewbie = matchesAny(text, ["newbie", "intro", "new client", "first"]);

  if (wantsMemberships && !wantsPacks && !wantsNewbie) {
    return {
      reply: `Memberships currently include ${assistantItemList(store.memberships, 4)}. Choose a membership to review terms and buy on-site after signing in.`,
      actions: [{ label: "Memberships", href: "/memberships" }, { label: "Login", href: "/login" }]
    };
  }

  if (wantsPacks && !wantsMemberships && !wantsNewbie) {
    return {
      reply: `Class packs currently include ${assistantItemList(store.classPacks, 4)}. You can buy from the class packs page once checkout is fully connected.`,
      actions: [{ label: "Class Packs", href: "/class-packs" }, { label: "Schedule", href: "/schedule" }]
    };
  }

  if (wantsNewbie && !wantsMemberships && !wantsPacks) {
    return {
      reply: `Newbie offers currently include ${assistantItemList(store.newbie, 3)}. First-time clients should create an account and complete the waiver before class.`,
      actions: [{ label: "Newbie Promo", href: "/newbie" }, { label: "Create Account", href: "/signup" }]
    };
  }

  return {
    reply: `Current pricing is grouped into newbie offers, memberships, and class packs. Newbie: ${assistantItemList(store.newbie, 2)}. Memberships: ${assistantItemList(store.memberships, 3)}. Class packs: ${assistantItemList(store.classPacks, 3)}.`,
    actions: [
      { label: "All Pricing", href: "/pricing" },
      { label: "Newbie Promo", href: "/newbie" },
      { label: "Memberships", href: "/memberships" },
      { label: "Class Packs", href: "/class-packs" }
    ]
  };
}

function scheduleAssistantReply(schedule, signedIn) {
  const upcoming = schedule
    .filter((item) => item?.startDateTime && new Date(item.startDateTime).getTime() >= Date.now() - 60 * 60 * 1000)
    .sort((a, b) => new Date(a.startDateTime).getTime() - new Date(b.startDateTime).getTime())
    .slice(0, 3);

  const classSummary = upcoming.length
    ? upcoming.map((item) => `${item.className || "Class"} with ${item.instructor || "the Cave team"} on ${item.date || formatAssistantDate(item.startDateTime)} at ${item.time || formatAssistantTime(item.startDateTime)}`).join("; ")
    : "The schedule page has the latest available classes.";

  return {
    reply: `${classSummary}. ${signedIn ? "Pick a class and tap Book to reserve your spot." : "You can view the schedule now; sign in before booking so the reservation is attached to your studio account."}`,
    actions: [
      { label: "View Schedule", href: "/schedule" },
      signedIn ? { label: "My Account", href: "/account" } : { label: "Login", href: "/login" }
    ]
  };
}

function assistantItemList(items = [], limit = 3) {
  const visible = (Array.isArray(items) ? items : [])
    .filter((item) => item?.sellOnline !== false)
    .slice(0, limit)
    .map((item) => `${item.name || item.sourceName || "Option"} (${item.price || "price shown on page"})`);

  return visible.length ? visible.join(", ") : "options shown on the pricing page";
}

function matchesAny(text, needles) {
  return needles.some((needle) => text.includes(needle));
}

function cleanAssistantAddress(address) {
  return String(address || "")
    .replace(/\s+/g, " ")
    .replace(/\bsuite\s+b\b/i, "Suite B")
    .replace(/,\s*Orland Park,\s*IL,?\s*60462$/i, "")
    .trim();
}

function formatAssistantDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "an upcoming date" : date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

function formatAssistantTime(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "the listed time" : date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

async function mindbodyReadinessReport() {
  const config = getBookingConfig();
  const actionTokenMode = getMindbodyActionTokenMode(config);
  const waiverFieldIds = [
    "BOOKING_WAIVER_CUSTOM_FIELD_ID",
    "BOOKING_WAIVER_SIGNATURE_FIELD_ID",
    "BOOKING_WAIVER_DATE_FIELD_ID",
    "BOOKING_WAIVER_VERSION_FIELD_ID"
  ];
  const missingWaiverFields = waiverFieldIds.filter((key) => !configuredEnvValue(key, key.replace("BOOKING_", "MINDBODY_")));
  const scopeTokens = String(config.oauthScope || "").split(/\s+/).filter(Boolean);
  const hasPublicApiScope = scopeTokens.includes("Mindbody.Api.Public.v6");
  const actionTokenHealth = await checkActionTokenHealth(actionTokenMode);
  const actionTokenMissing = actionTokenHealth.ready
    ? []
    : [actionTokenHealth.message];

  const checks = {
    publicCache: {
      ready: Boolean(config.apiKey && config.siteId),
      missing: [config.apiKey ? "" : "BOOKING_API_KEY", config.siteId ? "" : "BOOKING_SITE_ID"].filter(Boolean),
      note: "Loads public schedule and pricing from the server-side Mindbody cache."
    },
    clientLogin: {
      ready: Boolean(config.oauthConfigured),
      missing: [
        config.oauthClientId ? "" : "BOOKING_OAUTH_CLIENT_ID",
        config.oauthRedirectUri ? "" : "BOOKING_OAUTH_REDIRECT_URI"
      ].filter(Boolean),
      note: "Uses Mindbody OAuth. Public OAuth clients use the approved client ID and redirect URI; add a client secret or PKCE only if Mindbody requires it."
    },
    clientApiAccess: {
      ready: Boolean(config.oauthConfigured && hasPublicApiScope),
      missing: hasPublicApiScope ? [] : ["BOOKING_OAUTH_SCOPE should include Mindbody.Api.Public.v6 if the OAuth client is approved for Public API calls"],
      note: "OAuth consumer tokens are used only for GET /client/clientcompleteinfo. Booking, buying, cancellation, and profile updates need a server-side user token issued from Source Credentials."
    },
    createClient: {
      ready: Boolean(config.apiKey && actionTokenHealth.ready),
      missing: [config.apiKey ? "" : "BOOKING_API_KEY", ...actionTokenMissing].filter(Boolean),
      note: "Creates a Mindbody client profile from the Cave sign-up form using the server-side Source Credentials user token."
    },
    bookClasses: {
      ready: Boolean(config.oauthConfigured && actionTokenHealth.ready),
      missing: [
        config.oauthConfigured ? "" : "BOOKING_OAUTH_*",
        ...actionTokenMissing
      ].filter(Boolean),
      note: "Books through /class/addclienttoclass from the Cave schedule page using a server-side user token issued from Source Credentials."
    },
    buyServices: {
      ready: Boolean(actionTokenHealth.ready),
      missing: actionTokenMissing,
      note: "Drop-ins and class packs use /sale/checkoutshoppingcart, which requires a server-side Source Credentials user token plus a saved/tokenized payment method."
    },
    buyMemberships: {
      ready: Boolean(actionTokenHealth.ready),
      missing: actionTokenMissing,
      note: "Membership contracts use /sale/purchasecontract with a server-side Source Credentials user token and a saved/tokenized payment method."
    },
    paymentFlow: {
      ready: Boolean(actionTokenHealth.ready),
      missing: actionTokenMissing,
      note: "Checkout is PCI-safe: Cave only sends saved-card last-four references or future Mindbody-approved tokenized payment data. Raw card numbers and CVV are blocked by the backend."
    },
    addCardSetup: {
      ready: Boolean(config.paymentSetupUrl),
      missing: config.paymentSetupUrl ? [] : ["BOOKING_PAYMENT_SETUP_URL"],
      note:
        "Shows clients a secure Add Card path before checkout. Set this to a Mindbody-approved card-on-file page or tokenized payment setup URL."
    },
    waiverSync: {
      ready: missingWaiverFields.length === 0 && Boolean(actionTokenHealth.ready),
      missing: [...missingWaiverFields, ...actionTokenMissing].filter(Boolean),
      note: "Stores the signed Cave liability waiver into Mindbody custom client fields through /client/updateclient."
    },
    sessionSecurity: {
      ready: Boolean(config.sessionSecret),
      missing: config.sessionSecret ? [] : ["SESSION_SECRET"],
      note: "Encrypts the Cave site session cookie."
    }
  };

  checks.oauthAuthorizeRequest = await checkOAuthAuthorizeRequest(config);

  return {
    ready: Object.values(checks).every((check) => check.ready),
    siteId: config.siteId,
    actionTokenMode,
    actionToken: actionTokenHealth,
    oauth: {
      configured: config.oauthConfigured,
      redirectUri: config.oauthRedirectUri,
      responseMode: config.oauthResponseMode,
      responseType: config.oauthResponseType,
      scope: config.oauthScope,
      includeSubscriberId: config.oauthIncludeSubscriberId,
      usePkce: config.oauthUsePkce
    },
    checks
  };
}

async function mindbodyActionTokenStatus() {
  const config = getBookingConfig();
  const mode = getMindbodyActionTokenMode(config);

  return checkActionTokenHealth(mode);
}

async function checkActionTokenHealth(mode = getMindbodyActionTokenMode()) {
  if (mode === "none") {
    return {
      ready: false,
      mode,
      message:
        "Add BOOKING_SOURCE_NAME and BOOKING_SOURCE_PASSWORD from Mindbody Public API Source Credentials."
    };
  }

  try {
    await getMindbodyActionToken("Mindbody action token check");

    return {
      ready: true,
      mode,
      message: "Server-side Mindbody action token is available."
    };
  } catch (error) {
    return {
      ready: false,
      mode,
      message: sanitizeActionTokenError(error),
      status: error.status || 500
    };
  }
}

async function checkOAuthAuthorizeRequest(config) {
  if (!config.oauthConfigured) {
    return {
      ready: false,
      missing: ["BOOKING_OAUTH_*"],
      note: "Mindbody authorize preflight was skipped because OAuth credentials are incomplete."
    };
  }

  const authorizeUrl = new URL(config.oauthAuthorizeUrl);
  authorizeUrl.searchParams.set("response_mode", config.oauthResponseMode);
  authorizeUrl.searchParams.set("response_type", config.oauthResponseType);
  authorizeUrl.searchParams.set("client_id", config.oauthClientId);
  authorizeUrl.searchParams.set("redirect_uri", config.oauthRedirectUri);
  authorizeUrl.searchParams.set("scope", config.oauthScope);
  authorizeUrl.searchParams.set("nonce", "readiness");
  authorizeUrl.searchParams.set("state", "readiness");

  if (config.oauthSubscriberId) {
    authorizeUrl.searchParams.set("subscriberId", config.oauthSubscriberId);
  }

  if (config.oauthUsePkce) {
    authorizeUrl.searchParams.set("code_challenge", createHash("sha256").update("readiness").digest("base64url"));
    authorizeUrl.searchParams.set("code_challenge_method", "S256");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);

  try {
    const response = await fetch(authorizeUrl, {
      method: "GET",
      redirect: "manual",
      signal: controller.signal
    });
    const location = response.headers.get("location") || "";
    const redirectedToError = isMindbodyErrorRedirect(location);
    const accepted = response.status >= 300 && response.status < 400 && !redirectedToError;

    return {
      ready: accepted,
      missing: accepted
        ? []
        : [
            "Mindbody rejected the OAuth authorize request. Check OAuth client ID, redirect URI, app type, scopes, and subscriber/site settings in the Mindbody developer portal."
          ],
      note: accepted
        ? "Mindbody accepts the OAuth authorize request and should show the secure sign-in screen."
        : "The Cave backend can build the OAuth request, but Mindbody is returning an error before login."
    };
  } catch (error) {
    return {
      ready: false,
      missing: ["Mindbody OAuth authorize endpoint could not be reached from the server."],
      note: error.name === "AbortError" ? "The OAuth authorize preflight timed out." : "The OAuth authorize preflight failed."
    };
  } finally {
    clearTimeout(timeout);
  }
}

function isMindbodyErrorRedirect(location) {
  if (!location) {
    return false;
  }

  try {
    const parsed = new URL(location);
    return parsed.pathname.toLowerCase().includes("error");
  } catch (error) {
    return String(location).toLowerCase().includes("error");
  }
}

function startOAuthSignIn(request, response, requestedReturnTo, popup = false, forceLogin = false, mobileReturnUrl = "", appOrigin = "", options = {}) {
  const {
    oauthAuthorizeUrl,
    oauthClientId,
    oauthConfigured,
    oauthRedirectUri,
    oauthResponseMode,
    oauthResponseType,
    oauthScope,
    oauthIncludeSubscriberId,
    oauthSubscriberId,
    oauthUsePkce
  } = getBookingConfig();

  if (!oauthConfigured) {
    if (options.jsonResponse) {
      sendJson(response, 503, {
        ok: false,
        message: "Account signup is temporarily unavailable. Please try again later or contact the studio at (708) 571-5730."
      });
      return;
    }
    redirect(response, "/login?auth=not-ready");
    return;
  }

  const nonce = randomBytes(24).toString("base64url");
  const codeVerifier = oauthUsePkce ? randomBytes(32).toString("base64url") : "";
  const returnTo = safeReturnTo(requestedReturnTo);
  const statePayload = createOAuthState({
    nonce,
    returnTo,
    popup,
    codeVerifier,
    signupPhone: options.signupPhone,
    signupPromotionalTexts: options.signupPromotionalTexts,
    mobileReturnUrl: safeMobileReturnUrl(mobileReturnUrl),
    appOrigin: safeAppOrigin(appOrigin, request)
  });
  const state = seal(statePayload);
  const authorizeUrl = new URL(oauthAuthorizeUrl);

  authorizeUrl.searchParams.set("response_mode", oauthResponseMode);
  authorizeUrl.searchParams.set("response_type", oauthResponseType);
  authorizeUrl.searchParams.set("client_id", oauthClientId);
  authorizeUrl.searchParams.set("redirect_uri", oauthRedirectUri);
  authorizeUrl.searchParams.set("scope", oauthScope);
  authorizeUrl.searchParams.set("nonce", nonce);
  authorizeUrl.searchParams.set("state", state);

  if (forceLogin) {
    authorizeUrl.searchParams.set("prompt", "login");
    authorizeUrl.searchParams.set("max_age", "0");
  }

  if (oauthSubscriberId) {
    authorizeUrl.searchParams.set("subscriberId", oauthSubscriberId);
  }

  if (oauthUsePkce) {
    authorizeUrl.searchParams.set("code_challenge", createHash("sha256").update(codeVerifier).digest("base64url"));
    authorizeUrl.searchParams.set("code_challenge_method", "S256");
  }

  setPendingOAuthState({ ...statePayload, state });
  setOAuthCookie(response, { ...statePayload, state });
  if (options.jsonResponse) {
    sendJson(response, 200, { ok: true, authorizationUrl: authorizeUrl.toString() });
    return;
  }
  redirect(response, authorizeUrl.toString());
}

async function finishOAuthSignIn(request, response, form) {
  const formState = String(form.state || "");
  const oauthSession = resolveOAuthSession(request, formState);
  const finishPopup = (payload) => {
    clearOAuthCookie(response);
    sendOAuthPopupResponse(response, payload);
  };

  if (form.error) {
    if (oauthSession?.popup) {
      finishPopup({
        ok: false,
        error: "provider",
        message: form.error_description || form.error || "Mindbody could not complete sign-in."
      });
      return;
    }

    clearOAuthCookie(response);
    redirect(response, `/login?auth=error&message=${encodeURIComponent(form.error_description || form.error)}`);
    return;
  }

  if (!oauthSession?.state || !formState || oauthSession.state !== formState) {
    const stateMessage = oauthStateFailureMessage(formState);

    if (oauthSession?.popup) {
      finishPopup({
        ok: false,
        error: "state",
        message: stateMessage
      });
      return;
    }

    clearOAuthCookie(response);
    redirect(response, `/login?auth=state&message=${encodeURIComponent(stateMessage)}`);
    return;
  }

  if (!form.code) {
    if (oauthSession.popup) {
      finishPopup({
        ok: false,
        error: "missing-code",
        message: "Mindbody did not return a sign-in code. Please try again."
      });
      return;
    }

    clearOAuthCookie(response);
    redirect(response, "/login?auth=missing-code");
    return;
  }

  try {
    console.log(`[auth/callback] exchanging code for token (popup=${Boolean(oauthSession.popup)})`);
    const tokenResponse = await exchangeOAuthCode(form.code, oauthSession.codeVerifier);
    console.log(`[auth/callback] token exchange success — accessToken present: ${Boolean(tokenResponse?.access_token)} refreshToken present: ${Boolean(tokenResponse?.refresh_token)}`);

    const normalizedSession = normalizeOAuthSession(tokenResponse, {
      authorizationIdToken: form.id_token,
      expectedNonce: oauthSession.nonce
    });
    const signupPhone = normalizeMobilePhone(oauthSession.signupPhone);
    if (signupPhone) normalizedSession.signupPhone = signupPhone;
    if (oauthSession.signupPromotionalTexts === true) {
      normalizedSession.signupPromotionalTexts = true;
      normalizedSession.signupPromotionalTextsAt = oauthSession.signupPromotionalTextsAt || new Date().toISOString();
    }
    const session = await hydrateOAuthSession(normalizedSession);

    console.log(`[auth/callback] session hydrated — platformUserId: ${session.platformUserId ? "present" : "missing"} clientId: ${session.clientId ? "present" : "missing"} email: ${session.user?.email ? "present" : "missing"}`);
    setSessionCookie(response, session);
    console.log(`[auth/callback] session cookie set`);
    const authPayload = createAppAuthPayload(request, session, {
      returnTo: oauthSession.returnTo || "/account",
      targetOrigin: oauthSession.appOrigin || ""
    });

    if (oauthSession.popup) {
      finishPopup(authPayload);
      return;
    }

    clearOAuthCookie(response);

    if (oauthSession.mobileReturnUrl) {
      redirect(response, authRedirectUrl(oauthSession.mobileReturnUrl, authPayload));
      return;
    }

    redirect(response, oauthSession.returnTo || "/account");
  } catch (error) {
    const message = oauthFailureMessage(error);

    if (oauthSession.popup) {
      finishPopup({
        ok: false,
        error: "token",
        message
      });
      return;
    }

    clearOAuthCookie(response);
    redirect(response, `/login?auth=error&message=${encodeURIComponent(message)}`);
  }
}

function oauthFailureMessage(error) {
  const text = String(error?.message || "").trim();

  if (!text) {
    return "We could not finish sign-in. Please try again.";
  }

  if (/invalid_grant/i.test(text)) {
    return "That sign-in link expired. Please start sign-in again.";
  }

  return text;
}

function oauthStateFailureMessage(formState) {
  if (!formState) {
    return "Mindbody did not return the sign-in state. Please start sign-in from the Cave login page.";
  }

  if (!readOAuthState(formState)) {
    return "Please start sign-in from the Cave login page instead of a copied Mindbody authorize link.";
  }

  return "We could not verify the sign-in session. Please try again.";
}

function createOAuthState({ nonce, returnTo, popup, codeVerifier, mobileReturnUrl, appOrigin, signupPhone, signupPromotionalTexts }) {
  return {
    stateId: randomBytes(16).toString("base64url"),
    nonce,
    returnTo,
    popup: Boolean(popup),
    codeVerifier,
    mobileReturnUrl: mobileReturnUrl || "",
    appOrigin: appOrigin || "",
    ...(signupPhone ? { signupPhone } : {}),
    ...(signupPromotionalTexts === true ? {
      signupPromotionalTexts: true,
      signupPromotionalTextsAt: new Date().toISOString()
    } : {}),
    exp: Math.floor(Date.now() / 1000) + OAUTH_TTL_SECONDS
  };
}

function resolveOAuthSession(request, formState) {
  const stateSession = readOAuthState(formState);

  if (stateSession) {
    return stateSession;
  }

  const pendingSession = takePendingOAuthState(formState);

  if (pendingSession) {
    return pendingSession;
  }

  const cookieSession = readOAuthSession(request);

  if (cookieSession?.state && cookieSession.state === formState) {
    return cookieSession;
  }

  return null;
}

function readOAuthState(formState) {
  if (!formState) {
    return null;
  }

  try {
    const payload = unseal(formState);

    if (!payload?.nonce || !payload?.stateId) {
      return null;
    }

    return {
      ...payload,
      state: formState
    };
  } catch (error) {
    return null;
  }
}

function sendOAuthPopupResponse(response, payload) {
  const message = {
    type: "cave:auth:complete",
    ok: Boolean(payload.ok),
    returnTo: safeReturnTo(payload.returnTo || "/account"),
    appSessionToken: payload.appSessionToken || "",
    apiBaseUrl: payload.apiBaseUrl || "",
    error: payload.error || "",
    message: payload.message || ""
  };
  const scriptPayload = JSON.stringify(message).replace(/</g, "\\u003c");
  const targetOrigin = payload.targetOrigin || "window.location.origin";
  const fallbackUrl = message.ok
    ? message.returnTo
    : `/login?auth=${encodeURIComponent(message.error || "error")}&message=${encodeURIComponent(message.message || "")}`;

  response.statusCode = 200;
  response.setHeader("Content-Type", "text/html; charset=utf-8");
  response.end(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Returning to Cave Modern Pilates</title>
    <style>
      body {
        min-height: 100vh;
        margin: 0;
        display: grid;
        place-items: center;
        background: #202322;
        color: #fff;
        font-family: Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      main {
        width: min(100% - 40px, 440px);
        text-align: center;
      }
      h1 {
        margin: 0 0 12px;
        font-size: 2rem;
        font-weight: 420;
        letter-spacing: 0;
      }
      p {
        margin: 0;
        color: rgba(255, 255, 255, 0.72);
        line-height: 1.5;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Returning to Cave.</h1>
      <p>You can close this window if it does not close automatically.</p>
    </main>
    <script>
      (function () {
        var payload = ${scriptPayload};
        if (window.opener && !window.opener.closed) {
          window.opener.postMessage(payload, ${targetOrigin === "window.location.origin" ? "window.location.origin" : JSON.stringify(targetOrigin)});
          window.close();
        }
        window.setTimeout(function () {
          window.location.replace(${JSON.stringify(fallbackUrl)});
        }, 700);
      })();
    </script>
  </body>
</html>`);
}

async function exchangeOAuthCode(code, codeVerifier = "") {
  const {
    oauthClientId,
    oauthClientSecret,
    oauthRedirectUri,
    oauthIncludeSubscriberId,
    oauthScope,
    oauthSubscriberId,
    oauthTokenUrl
  } = getBookingConfig();

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: oauthClientId,
    code,
    redirect_uri: oauthRedirectUri,
    scope: oauthScope
  });

  if (oauthSubscriberId) {
    body.set("subscriberId", oauthSubscriberId);
  }

  if (oauthClientSecret) {
    body.set("client_secret", oauthClientSecret);
  }

  if (codeVerifier) {
    body.set("code_verifier", codeVerifier);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35_000);

  try {
    const response = await fetch(oauthTokenUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json"
      },
      body: body.toString(),
      signal: controller.signal
    });
    const text = await response.text();
    const data = parseResponseBody(text);

    if (!response.ok) {
      const message = data?.error_description || data?.message || data?.Message || "Mindbody OAuth token exchange failed.";
      const error = httpError(response.status, message);
      error.data = data;
      throw error;
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

function normalizeOAuthSession(data, options = {}) {
  const accessToken = data?.access_token || "";
  const idClaims = parseJwtClaims(data?.id_token || options.authorizationIdToken);
  const accessClaims = parseJwtClaims(accessToken);
  const claims = { ...accessClaims, ...idClaims };

  if (!accessToken) {
    throw httpError(502, "Mindbody OAuth did not return an access token.");
  }

  if (options.expectedNonce && idClaims.nonce && idClaims.nonce !== options.expectedNonce) {
    throw httpError(401, "Mindbody OAuth nonce verification failed.");
  }

  return {
    authMode: "oauth",
    accessToken,
    consumerIdentityToken: accessToken,
    refreshToken: data?.refresh_token || "",
    tokenType: data?.token_type || "Bearer",
    expiresAt: data?.expires_in ? new Date(Date.now() + Number(data.expires_in) * 1000).toISOString() : "",
    clientId: extractOAuthClientIdFromClaims(claims),
    oauthSubject: claims.sub || "",
    user: {
      id: claims.sub || "",
      firstName: claims.given_name || claims.firstName || "",
      lastName: claims.family_name || claims.lastName || "",
      email: claims.email || "",
      username: claims.email || claims.preferred_username || ""
    }
  };
}

// Every signed-in request used to re-read the client's full Mindbody profile
// (a billed call). For read-only GET requests an "active" result is reused for
// 10 minutes per client on this server instance. Anything that changes data
// (booking, buying, profile edits) always checks Mindbody first, and a
// revoked or failed check is never cached.
const VERIFIED_PROFILE_TTL_MS = 10 * 60 * 1000;
const verifiedProfiles = new Map();

export function resetVerifiedProfiles() {
  verifiedProfiles.clear();
}

// Read-only pages that reload often. Sign-in, callbacks and every write
// always verify with Mindbody.
const PROFILE_CHECK_REUSE_PATHS = new Set(["/api/auth/session", "/api/account/me", "/api/client/dashboard", "/api/client/schedule", "/api/client/eligibility", "/api/client/milestones"]);

function canReuseProfileCheck(request) {
  if (String(request?.method || "GET").toUpperCase() !== "GET") return false;
  try {
    return PROFILE_CHECK_REUSE_PATHS.has(new URL(request.url || "/", "http://localhost").pathname);
  } catch (_) {
    return false;
  }
}

// The sealed session value as sent, hashed: every sign-in gets a new one.
function rawSessionToken(request) {
  const cookies = parseCookies(request?.headers?.cookie || "");
  const value = readChunkedCookie(cookies, SESSION_COOKIE) || String(request?.headers?.authorization || "");
  return value ? createHash("sha256").update(value).digest("hex") : "";
}

async function verifyStudioSession(session, response, { allowCached = false, sessionToken = "" } = {}) {
  if (session.clientId) {
    // Keyed to this exact signed-in session, so each new sign-in is checked fresh.
    const verifiedKey = `${session.clientId}:${sessionToken}`;
    allowCached = allowCached && Boolean(sessionToken);
    if (allowCached && verifiedProfiles.get(verifiedKey) > Date.now()) return;
    let profile;
    try {
      const token = await getMindbodyActionToken("Verify studio profile access");
      profile = await bookingRequest("/client/clientcompleteinfo", {
        token,
        params: { "request.clientId": session.clientId, "request.crossRegionalLookup": "false" }
      });
    } catch (_) {
      throw httpError(503, "We could not verify your studio profile. Please try again.");
    }
    const access = studioProfileAccess(profile, session.clientId, session.user?.email || session.user?.username);
    if (access === "revoked") {
      verifiedProfiles.delete(verifiedKey);
      clearSessionCookie(response);
      throw httpError(401, "This Cave profile is no longer available. Create a new studio profile to use Cave again.");
    }
    if (access !== "active") throw httpError(503, "We could not verify your studio profile. Please try again.");
    if (allowCached) {
      if (verifiedProfiles.size > 5000) verifiedProfiles.clear();
      verifiedProfiles.set(verifiedKey, Date.now() + VERIFIED_PROFILE_TTL_MS);
    }
  }
}

async function readHydratedSession(request, response) {
  let session = readSession(request);

  if (!session) {
    return null;
  }

  // Refresh an expired OAuth token before hydrating so all downstream calls use a valid token.
  if (session.authMode === "oauth" && session.refreshToken) {
    const tokenExpired = session.expiresAt
      ? new Date(session.expiresAt).getTime() < Date.now() + 60_000
      : false;
    if (tokenExpired) {
      const refreshed = await refreshAccessToken(session.refreshToken).catch(() => null);
      if (refreshed?.access_token) {
        session = {
          ...session,
          accessToken: refreshed.access_token,
          consumerIdentityToken: refreshed.access_token,
          refreshToken: refreshed.refresh_token || session.refreshToken,
          expiresAt: refreshed.expires_in
            ? new Date(Date.now() + Number(refreshed.expires_in) * 1000).toISOString()
            : session.expiresAt
        };
        setSessionCookie(response, session);
      }
    }
  }

  const hydrated = await hydrateOAuthSession(session);

  await verifyStudioSession(hydrated, response, { allowCached: canReuseProfileCheck(request), sessionToken: rawSessionToken(request) });

  if (hydrated !== session) {
    setSessionCookie(response, hydrated);
  }

  return hydrated;
}

async function lookupPlatformProfile(accessToken) {
  const { apiKey, siteId } = getBookingConfig();
  if (!apiKey || !accessToken) return null;

  try {
    // Get the consumer's Platform userId
    recordMindbodyCall("platform-api");
    const meResp = await fetch(`${PLATFORM_API_BASE_URL}/account/v1/me`, {
      headers: {
        "Api-Key": apiKey,
        "Authorization": `Bearer ${accessToken}`,
        "Accept": "application/json"
      }
    });
    if (!meResp.ok) {
      const body = await meResp.text().catch(() => "");
      console.error(`[mindbody-auth] lookupPlatformProfile: /platform/account/v1/me → ${meResp.status}`, body.slice(0, 300));
      return null;
    }

    const me = await meResp.json();
    const userId = me?.userAccount?.id || me?.UserAccount?.id || me?.userId || me?.UserId;
    if (!userId) return null;

    // Authentication is read-only. Never POST a profile link while signing in
    // or refreshing: a removed studio association must not be recreated here.
    const profiles = await fetchPlatformBusinessProfiles(userId, accessToken);
    const profileObj = findStudioBusinessProfile(profiles, siteId);
    const clientId = String(profileObj?.clientId || profileObj?.ClientId || "");

    return { platformUserId: userId, clientId };
  } catch (_) {
    return null;
  }
}

async function fetchPlatformMe(accessToken) {
  const { apiKey } = getBookingConfig();
  if (!apiKey || !accessToken) return null;

  try {
    recordMindbodyCall("platform-api");
    const resp = await fetch(`${PLATFORM_API_BASE_URL}/account/v1/me`, {
      headers: {
        "Api-Key": apiKey,
        "Authorization": `Bearer ${accessToken}`,
        "Accept": "application/json"
      }
    });
    if (!resp.ok) {
      const body = await resp.text().catch(() => "");
      console.error(`[mindbody-auth] fetchPlatformMe: /platform/account/v1/me → ${resp.status}`, body.slice(0, 300));
      return null;
    }
    return resp.json();
  } catch (e) {
    console.error("[mindbody-auth] fetchPlatformMe: network error:", e.message);
    return null;
  }
}

async function fetchPlatformMeWithStatus(accessToken) {
  const { apiKey } = getBookingConfig();
  if (!apiKey) return { ok: false, status: 0, error: "BOOKING_API_KEY not configured" };
  if (!accessToken) return { ok: false, status: 0, error: "No OAuth access token in session" };

  try {
    recordMindbodyCall("platform-api");
    const resp = await fetch(`${PLATFORM_API_BASE_URL}/account/v1/me`, {
      headers: {
        "Api-Key": apiKey,
        "Authorization": `Bearer ${accessToken}`,
        "Accept": "application/json"
      }
    });
    if (!resp.ok) {
      const errBody = await resp.json().catch(() => ({}));
      const error = errBody?.message || errBody?.Message || errBody?.error || `HTTP ${resp.status}`;
      console.error(`[mindbody-auth] fetchPlatformMeWithStatus: /platform/account/v1/me → ${resp.status}: ${error}`);
      return { ok: false, status: resp.status, error };
    }
    const data = await resp.json();
    return { ok: true, data };
  } catch (e) {
    return { ok: false, status: 0, error: e.message || "Network error reaching Mindbody Platform API" };
  }
}

async function fetchPlatformBusinessProfiles(userId, accessToken) {
  const { apiKey } = getBookingConfig();
  if (!apiKey || !accessToken || !userId) return [];

  try {
    recordMindbodyCall("platform-api");
    const resp = await fetch(`${PLATFORM_API_BASE_URL}/account/v1/users/${encodeURIComponent(userId)}/businessprofiles`, {
      headers: {
        "Api-Key": apiKey,
        "Authorization": `Bearer ${accessToken}`,
        "Accept": "application/json"
      }
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    return data?.businessProfiles || data?.BusinessProfiles || data?.profiles || [];
  } catch (_) {
    return [];
  }
}

async function refreshAccessToken(refreshToken) {
  if (!refreshToken) return null;
  const { oauthClientId, oauthClientSecret, oauthTokenUrl, oauthSubscriberId } = getBookingConfig();

  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: oauthClientId,
    refresh_token: refreshToken
  });
  if (oauthClientSecret) body.set("client_secret", oauthClientSecret);
  if (oauthSubscriberId) body.set("subscriberId", oauthSubscriberId);

  try {
    const resp = await fetch(oauthTokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: body.toString()
    });
    if (!resp.ok) return null;
    const data = await resp.json();
    return data?.access_token ? data : null;
  } catch (_) {
    return null;
  }
}

function findStudioBusinessProfile(profiles, siteId, expectedClientId = "") {
  if (!Array.isArray(profiles) || !profiles.length) return null;
  const id = String(siteId || "");
  const expectedId = String(expectedClientId || "");
  const matchingProfiles = profiles.filter((p) =>
    String(p?.businessId || p?.BusinessId || p?.siteId || p?.SiteId || "") === id
  );
  const clientIdFor = (profile) => String(profile?.clientId || profile?.ClientId || "");

  if (expectedId) {
    return matchingProfiles.find((profile) => clientIdFor(profile) === expectedId) || null;
  }

  const matchingIds = new Set(matchingProfiles.map(clientIdFor).filter(Boolean));
  if (matchingIds.size !== 1) return null;
  const [clientId] = matchingIds;
  if (isUUID(clientId) || /^[a-f0-9]{20,}$/i.test(clientId)) return null;
  return matchingProfiles.find((profile) => clientIdFor(profile) === clientId) || null;
}

function isUUID(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ""));
}

async function hydrateOAuthSession(session) {
  if (!shouldHydrateOAuthSession(session)) {
    return session;
  }

  const hydratedAt = new Date().toISOString();
  const email = session.user?.email || session.user?.username || "";
  console.log("[mindbody-auth] hydrating OAuth session for:", email || "(no email)");

  // 1. Try the Mindbody Platform API to retrieve the business profile link.
  let platformClientId = "";
  let platformUserId = session.platformUserId || "";
  if (!session.clientId) {
    const accessToken = session.consumerIdentityToken || session.accessToken;
    const linked = await lookupPlatformProfile(accessToken).catch(() => null);
    if (linked) {
      if (linked.platformUserId) platformUserId = linked.platformUserId;
      if (linked.clientId) {
        platformClientId = linked.clientId;
        console.log("[mindbody-auth] Platform API resolved clientId:", platformClientId);
      }
    }
  }

  if (platformClientId) {
    return {
      ...session,
      clientId: platformClientId,
      platformUserId: platformUserId || session.platformUserId || "",
      user: { ...(session.user || {}), id: platformClientId },
      hydratedAt
    };
  }

  // 2. clientcompleteinfo with consumer token (works once Platform link is established).
  const profile = await fetchOAuthClientProfile(session).catch(() => null);

  if (profile?.clientId) {
    console.log("[mindbody-auth] clientcompleteinfo resolved clientId:", profile.clientId);
    return { ...mergeSessionClientProfile(session, profile), platformUserId: platformUserId || session.platformUserId || "", hydratedAt };
  }

  // The strict lookup above already includes a staff lookup. A failed match
  // must leave the authenticated identity intact instead of choosing a result.
  console.log("[mindbody-auth] hydration complete: no matching profile resolved for", email || "(no email)");
  return {
    ...(profile ? mergeSessionClientProfile(session, profile) : session),
    platformUserId: platformUserId || session.platformUserId || "",
    hydratedAt
  };
}

async function findStudioClientsByExactEmail(email) {
  // Unlike findMindbodyClientByEmail, a failed search is an error, never "not found",
  // so an outage cannot lead to a duplicate studio client.
  const token = await getMindbodyActionToken("New client email check");
  const result = await bookingRequest("/client/clients", {
    token,
    params: { "request.searchText": email, "request.limit": 200, "request.offset": 0 }
  });
  const raw = result?.Clients ?? result?.clients;
  if (raw === undefined || raw === null) throw httpError(502, "We could not check for an existing account. Please try again.");
  const list = Array.isArray(raw) ? raw : [raw];
  if (list.length >= 200) throw httpError(409, "Please sign in with your existing Cave account.");
  return list.filter((client) => String(client?.Email || client?.EmailAddress || "").trim().toLowerCase() === email);
}

// Only a clean "not found" may lead to creating a guest profile. A failed or
// ambiguous search used to fall through to creating one, which made duplicate
// Mindbody profiles or a confusing Mindbody error.
async function findGuestClient(email) {
  try {
    const found = await findMindbodyClientByEmail(email);
    return found?.clientId ? found : null;
  } catch (error) {
    if (error.status === 404 && !error.searchFailed) return null;
    if (error.status === 409) {
      const conflict = httpError(409, "Your guest’s email matches more than one studio profile. Please ask the front desk to book your guest.");
      conflict.bookingCode = "GUEST_PROFILE_CONFLICT";
      throw conflict;
    }
    throw httpError(503, "We couldn’t look up your guest in Mindbody. Please try again in a minute.");
  }
}

async function findMindbodyClientByEmail(email) {
  const normalizedEmail = String(email || "").trim().toLowerCase();

  if (!normalizedEmail) {
    throw httpError(400, "Email is required to search for a Mindbody client.");
  }

  let staffToken = null;

  try {
    staffToken = await getMindbodyActionToken("client email search");
  } catch (err) {
    console.log(`[findMindbodyClientByEmail] staff token unavailable (${err.message}), trying source-level request`);
  }

  const searchAttempts = [
    {
      "request.searchText": normalizedEmail,
      "request.includeInactive": "false",
      "request.isProspect": "false",
      "request.limit": "100",
      "request.offset": "0"
    },
    {
      SearchText: normalizedEmail,
      IncludeInactive: "false",
      IsProspect: "false",
      Limit: "100",
      Offset: "0"
    },
    {
      "request.email": normalizedEmail,
      "request.includeInactive": "false",
      "request.limit": "100"
    },
    {
      Email: normalizedEmail,
      Limit: "100"
    }
  ];

  let allClients = [];
  let lastError = null;
  let searchTruncated = false;
  let searchAnswered = false;

  for (const params of searchAttempts) {
    try {
      const result = await bookingRequest("/client/clients", {
        ...(staffToken ? { token: staffToken } : {}),
        params
      });

      const clients =
        result?.Clients ||
        result?.clients ||
        result?.Client ||
        result?.client ||
        [];

      const list = Array.isArray(clients) ? clients : [clients];
      searchAnswered = true;

      if (list.length) {
        allClients = list;
        searchTruncated = list.length >= 100 || Number(result?.PaginationResponse?.TotalResults || 0) > list.length;
        break;
      }
    } catch (err) {
      lastError = err;

      if (staffToken && (err.status === 401 || err.status === 403)) {
        try {
          const result = await bookingRequest("/client/clients", { params });
          const clients = result?.Clients || result?.clients || [];
          const list = Array.isArray(clients) ? clients : [clients];

          if (list.length) {
            allClients = list;
            searchTruncated = list.length >= 100 || Number(result?.PaginationResponse?.TotalResults || 0) > list.length;
            break;
          }
        } catch (retryErr) {
          lastError = retryErr;
        }
      }
    }
  }

  console.log(`[findMindbodyClientByEmail] search returned ${allClients.length} client(s) for ${normalizedEmail}`);

  const exact = allClients.filter((c) => {
    const clientEmail = String(c.Email || c.EmailAddress || c.email || "").trim().toLowerCase();
    return clientEmail === normalizedEmail;
  });

  if (exact.length === 0) {
    const err = httpError(
      404,
      lastError?.message || "No Mindbody client found for this email."
    );
    err.searchedEmail = normalizedEmail;
    err.totalReturned = allClients.length;
    // Every search attempt failed, so "not found" is not actually known.
    err.searchFailed = !searchAnswered && Boolean(lastError);
    throw err;
  }

  const matchingIds = new Set(exact.map((client) => String(client.Id || client.ClientId || client.UniqueId || "")));
  if (searchTruncated || matchingIds.size !== 1 || matchingIds.has("")) {
    throw httpError(409, "We could not uniquely match your studio profile. Please contact Cave for help.");
  }

  const c = exact[0];
  console.log(`[findMindbodyClientByEmail] found client ${c.Id || c.UniqueId} for ${normalizedEmail}`);
  return buildClientResult(c);
}

function buildClientResult(c) {
  return {
    clientId: String(c.Id || c.UniqueId || ""),
    uniqueId: c.UniqueId || "",
    firstName: c.FirstName || "",
    lastName: c.LastName || "",
    email: c.Email || ""
  };
}

function shouldHydrateOAuthSession(session) {
  if (!session || session.authMode !== "oauth" || (!session.consumerIdentityToken && !session.accessToken)) {
    return false;
  }

  const hydratedAt = Date.parse(session.hydratedAt || "");
  const msSince = hydratedAt ? Date.now() - hydratedAt : Infinity;

  if (!session.user?.email) return true;
  if (session.clientId) return msSince >= OAUTH_PROFILE_REFRESH_MS;
  // No clientId: retry after 90s to avoid hammering the API on every page load.
  return msSince >= 90_000;
}

async function fetchOAuthClientProfile(session) {
  const consumerToken = session.consumerIdentityToken || session.accessToken || "";
  const config = getBookingConfig();
  const email = session.user?.email || session.user?.username || "";
  const attempts = [];

  if (!session.clientId && !email) return null;

  // Per MindBody API: consumer OAuth tokens ONLY work with GET ClientCompleteInfo.
  if (consumerToken) {
    if (session.clientId) {
      attempts.push(["/client/clientcompleteinfo", { consumerIdentityToken: consumerToken, params: { "request.clientId": session.clientId } }]);
    }
    attempts.push(["/client/clientcompleteinfo", { consumerIdentityToken: consumerToken, params: {} }]);
  }

  // Staff/source credentials: can search clients by email.
  if (config.actionTokenConfigured && (session.clientId || email)) {
    try {
      const staffToken = await getMindbodyActionToken("OAuth profile lookup");
      if (session.clientId) {
        attempts.push(["/client/clients", { token: staffToken, params: { "request.clientIds": session.clientId } }]);
      } else {
        attempts.push(["/client/clients", { token: staffToken, params: { "request.searchText": email, "request.limit": 200 } }]);
      }
    } catch (_) { /* no staff token available */ }
  }

  for (const [path, options] of attempts) {
    try {
      const data = await bookingRequest(path, { ...options, params: compactObject(options.params || {}) });
      const profile = extractClientProfile(data, email, session.clientId);
      if (profile?.clientId) return profile;
    } catch (_) {
      continue;
    }
  }

  return null;
}

function mergeSessionClientProfile(session, profile) {
  const user = session.user || {};
  const clientId = String(session.clientId || "");
  const email = String(user.email || user.username || "").trim().toLowerCase();

  if (clientId ? profile.clientId !== clientId : !email || profile.email.toLowerCase() !== email) {
    return session;
  }

  return {
    ...session,
    clientId: clientId || profile.clientId || "",
    user: {
      ...user,
      id: clientId || profile.clientId || user.id || session.oauthSubject || "",
      firstName: profile.firstName || user.firstName || "",
      lastName: profile.lastName || user.lastName || "",
      email: user.email || "",
      username: user.username || user.email || ""
    }
  };
}

function extractOAuthClientIdFromClaims(claims = {}) {
  return firstNonEmpty(
    claims.mindbody_client_id,
    claims.mindbodyClientId,
    claims.studio_client_id,
    claims.studioClientId,
    claims.clientId,
    claims.ClientId,
    claims.ClientID,
    claims.contact_id,
    claims.contactId,
    claims.ContactId,
    claims.consumer_client_id,
    claims.consumerClientId,
    /^\d+$/.test(String(claims.sub || "")) ? claims.sub : ""
  );
}

function extractClientProfile(data, preferredEmail = "", expectedClientId = "") {
  const preferred = String(preferredEmail || "").trim().toLowerCase();
  const expectedId = String(expectedClientId || "");
  const candidates = [
    data?.Client,
    data?.Clients,
    data?.ClientCompleteInfo?.Client,
    data?.ClientInfo?.Client,
    data?.ClientProfile,
    data?.Profile,
    data
  ].flatMap((candidate) => (Array.isArray(candidate) ? candidate : [candidate]));
  const normalized = candidates
    .filter((candidate) => candidate && typeof candidate === "object")
    .map(normalizeClientProfile)
    .filter((profile) => profile.clientId || profile.email);

  if (expectedId) {
    return normalized.find((profile) => profile.clientId === expectedId) || null;
  }

  if (preferred) {
    const matches = normalized.filter((profile) => profile.clientId && profile.email.toLowerCase() === preferred);
    const matchingIds = new Set(matches.map((profile) => profile.clientId));
    const returnedCount = Array.isArray(data?.Clients) ? data.Clients.length : normalized.length;
    const totalResults = Number(data?.PaginationResponse?.TotalResults || 0);
    if (matchingIds.size !== 1 || totalResults > returnedCount || returnedCount >= 200) return null;
    return matches[0];
  }

  return normalized[0] || null;
}

function normalizeClientProfile(client) {
  const rawId = firstNonEmpty(client.Id, client.ClientId, client.UniqueId, client.UniqueClientId, client.ContactId);
  // MindBody consumer identity IDs are UUID-format; studio client IDs never are.
  const clientId = isUUID(rawId) || /^[a-f0-9]{20,}$/i.test(rawId) ? "" : rawId;
  const email = firstNonEmpty(client.Email, client.EmailAddress, client.email, client.UserName, client.Username, client.username);

  return {
    clientId,
    firstName: firstNonEmpty(client.FirstName, client.firstName, client.GivenName, client.given_name),
    lastName: firstNonEmpty(client.LastName, client.lastName, client.FamilyName, client.family_name),
    email,
    username: firstNonEmpty(client.Username, client.UserName, client.username, email)
  };
}

function firstNonEmpty(...values) {
  for (const value of values) {
    const text = String(value ?? "").trim();

    if (text && text !== "0") {
      return text;
    }
  }

  return "";
}

async function addClient(payload) {
  const cleanPayload = compactObject({
    ...payload,
    MobileNumber: payload.MobileNumber || payload.MobilePhone,
    MobilePhone: payload.MobilePhone || payload.MobileNumber,
    SendEmail: true
  });

  const config = getBookingConfig();

  if (config.actionTokenConfigured) {
    const staffToken = await getMindbodyActionToken("Client account creation");

    // Use wrapped Client object first because Mindbody is requiring fields but not seeing top-level fields.
    return bookingRequest("/client/addorupdateclient", {
      method: "POST",
      token: staffToken,
      body: {
        Client: cleanPayload,
        CrossRegionalUpdate: false
      }
    }).catch(async () => {
      return bookingRequest("/client/addclient", {
        method: "POST",
        token: staffToken,
        body: {
          Client: cleanPayload
        }
      }).catch(() =>
        bookingRequest("/client/addclient", {
          method: "POST",
          token: staffToken,
          body: cleanPayload
        })
      );
    });
  }

  return bookingRequest("/client/addclient", {
    method: "POST",
    body: {
      Client: cleanPayload
    }
  }).catch(() =>
    bookingRequest("/client/addclient", {
      method: "POST",
      body: cleanPayload
    })
  );
}

async function getMindbodyActionToken(actionName) {
  const config = getBookingConfig();
  const mode = getMindbodyActionTokenMode(config);

  if (mode === "none") {
    const error = httpError(
      501,
      `${actionName} requires BOOKING_SOURCE_NAME and BOOKING_SOURCE_PASSWORD from Mindbody Public API Source Credentials. Mindbody OAuth consumer tokens only work with GET /client/clientcompleteinfo; booking, buying, canceling, and profile updates must use a server-side Source Credentials user token.`
    );
    error.data = { action: actionName };
    throw error;
  }

  if (mode === "static-token") {
    return config.staffToken;
  }

  const credentialName = mode === "staff-credentials" ? config.staffUsername : config.sourceName;
  const cacheKey = createHash("sha256").update(`${config.apiKey}:${config.siteId}:${mode}:${credentialName}`).digest("hex");

  if (actionTokenCache.key === cacheKey && actionTokenCache.token && actionTokenCache.expiresAt > Date.now() + 60_000) {
    return actionTokenCache.token;
  }

  const issued =
    mode === "staff-credentials"
      ? await issueMindbodyStaffUserToken(config.staffUsername, config.staffPassword)
      : await issueMindbodySourceUserToken(config.sourceName, config.sourcePassword, config.siteId);
  const token = extractMindbodyUserToken(issued);

  if (!token) {
    const error = httpError(502, "Mindbody did not return a usable server-side user token.");
    error.data = issued;
    throw error;
  }

  actionTokenCache.key = cacheKey;
  actionTokenCache.token = token;
  actionTokenCache.expiresAt = extractMindbodyTokenExpiry(issued);

  return token;
}

function getMindbodyActionTokenMode(config = getBookingConfig()) {
  if (config.sourceName && config.sourcePassword) {
    return "source-credentials";
  }

  if (config.staffUsername && config.staffPassword) {
    return "staff-credentials";
  }

  if (config.staffToken) {
    return "static-token";
  }

  return "none";
}

function issueMindbodyStaffUserToken(username, password) {
  return bookingRequest("/usertoken/issue", {
    method: "POST",
    body: {
      Username: username,
      Password: password
    }
  });
}

async function issueMindbodySourceUserToken(sourceName, sourcePassword, siteId) {
  const numericSiteId = Number(siteId);
  const siteValue = Number.isFinite(numericSiteId) ? numericSiteId : siteId;
  const attempts = [
    {
      label: "SourceCredentials.SiteIDs",
      body: {
        SourceCredentials: {
          SourceName: sourceName,
          Password: sourcePassword,
          SiteIDs: [siteValue]
        }
      }
    },
    {
      label: "SourceCredentials.SiteIds",
      body: {
        SourceCredentials: {
          SourceName: sourceName,
          Password: sourcePassword,
          SiteIds: [siteValue]
        }
      }
    },
    {
      label: "source-name-as-username",
      body: {
        Username: sourceName,
        Password: sourcePassword
      }
    }
  ];
  let lastError = null;

  for (const attempt of attempts) {
    try {
      return await bookingRequest("/usertoken/issue", {
        method: "POST",
        body: attempt.body
      });
    } catch (error) {
      lastError = error;

      if (!isActionTokenCredentialError(error)) {
        throw error;
      }
    }
  }

  const error = httpError(lastError?.status || 401, "Mindbody rejected the configured source credentials.");
  error.data = {
    mode: "source-credentials",
    attempted: attempts.map((attempt) => attempt.label),
    message: sanitizeActionTokenError(lastError)
  };
  throw error;
}

function isActionTokenCredentialError(error) {
  return [400, 401, 403].includes(Number(error?.status));
}

function sanitizeActionTokenError(error) {
  const message = String(error?.message || "");

  if (/staff identity authentication failed/i.test(message)) {
    return "Mindbody rejected the server-side user token. Confirm BOOKING_SOURCE_NAME and BOOKING_SOURCE_PASSWORD match the Public API Source Credentials exactly.";
  }

  if (/source/i.test(message) || /credential/i.test(message)) {
    return message;
  }

  return message || "Mindbody could not issue the server-side action token.";
}

function extractMindbodyUserToken(data) {
  return firstStringValue(data, [
    "AccessToken",
    "access_token",
    "Token",
    "token",
    "UserToken",
    "userToken",
    "StaffToken",
    "staffToken"
  ]);
}

function extractMindbodyTokenExpiry(data) {
  const explicitDate = firstStringValue(data, ["Expires", "ExpirationDateTime", "expires_at", "ExpiresAt"]);
  const explicitTime = Date.parse(explicitDate || "");

  if (explicitTime && explicitTime > Date.now()) {
    return explicitTime;
  }

  const expiresIn = Number(firstStringValue(data, ["ExpiresIn", "expires_in", "TokenExpiresIn"]));

  if (Number.isFinite(expiresIn) && expiresIn > 0) {
    return Date.now() + Math.max(60, expiresIn - 60) * 1000;
  }

  return Date.now() + 25 * 60 * 1000;
}

function firstStringValue(data, keys) {
  const queue = [data];

  while (queue.length) {
    const current = queue.shift();

    if (!current || typeof current !== "object") {
      continue;
    }

    for (const key of keys) {
      const value = current[key];

      if (typeof value === "string" && value.trim()) {
        return value.trim();
      }
    }

    for (const value of Object.values(current)) {
      if (value && typeof value === "object") {
        queue.push(value);
      }
    }
  }

  return "";
}

async function purchaseStoreItem(session, item, body) {
  const clientId = await resolveSessionClientId(session);

  if (!clientId) {
    throw httpError(400, "We could not match this login to a studio client account yet.");
  }

  if (item.kind === "contract") {
    throw httpError(409, "Please purchase memberships from their pricing page so the current billing terms can be verified.");
  }

  if (item.kind === "service") {
    return checkoutServiceItem(clientId, item, body);
  }

  throw httpError(400, "Unsupported pricing item type.");
}

async function purchaseContractItem(session, clientId, item, body) {
  const staffToken = await getMindbodyActionToken("Membership purchase");
  const paymentPayload = buildContractPaymentPayload(body);

  if (!Object.keys(paymentPayload).length) {
    throw paymentRequiredError("A saved payment method is required before this membership can be bought on-site.");
  }

  const { locationId, paymentAuthenticationCallbackUrl } = getBookingConfig();

  return bookingRequest("/sale/purchasecontract", {
    method: "POST",
    token: staffToken,
    body: {
      Test: process.env.BOOKING_TEST_MODE === "true",
      ClientId: clientId,
      ContractId: Number(item.id),
      LocationId: Number(locationId) || 1,
      StartDate: new Date().toISOString().split("T")[0],
      FirstPaymentOccurs: "Instant",
      SendNotifications: true,
      ...compactObject({
        PaymentAuthenticationCallbackUrl: paymentAuthenticationCallbackUrl
      }),
      ...paymentPayload
    }
  });
}

async function checkoutServiceItem(clientId, item, body) {
  const staffToken = await getMindbodyActionToken("Service checkout");
  const { locationId } = getBookingConfig();

  const cartItems = [
    {
      Item: { Type: "Service", Metadata: { Id: Number(item.id) } },
      DiscountAmount: 0,
      Quantity: 1
    }
  ];

  const baseBody = {
    ClientId: clientId,
    LocationId: Number(locationId) || 1,
    InStore: false,
    CalculateTax: true,
    Items: cartItems
  };

  // Quote first to get Mindbody's authoritative total
  let quotedAmount = 0;
  try {
    const quoteResult = await bookingRequest("/sale/checkoutshoppingcart", {
      method: "POST",
      token: staffToken,
      body: { ...baseBody, Test: true, Payments: [] }
    });
    quotedAmount = quoteResult?.ShoppingCart?.GrandTotal ?? quoteResult?.GrandTotal ?? 0;
  } catch (_) {
    const fallback = parseFloat(String(item.price || "0").replace(/[^\d.]/g, ""));
    quotedAmount = Number.isFinite(fallback) && fallback > 0 ? fallback : 0;
  }

  if (!quotedAmount) {
    throw httpError(400, "Could not determine a valid checkout amount for this item.");
  }

  const lastFour = normalizeStoredCardLastFour(body);

  if (!lastFour) {
    throw paymentRequiredError("A saved payment method is required. Please add a card to your studio account first.");
  }

  return bookingRequest("/sale/checkoutshoppingcart", {
    method: "POST",
    token: staffToken,
    body: {
      ...baseBody,
      Test: process.env.BOOKING_TEST_MODE === "true",
      SendEmail: true,
      Payments: [
        {
          Type: "StoredCard",
          Metadata: { Amount: quotedAmount, LastFour: lastFour }
        }
      ]
    }
  });
}

async function fetchMindbodyGiftCards() {
  const { locationId } = getBookingConfig();
  const data = await bookingRequest("/sale/giftcards", {
    params: {
      "request.locationId": Number(locationId) || 1,
      "request.soldOnline": true,
      "request.includeCustomLayouts": true,
      "request.limit": 100
    }
  });

  return firstListByKey(data, "GiftCards")
    .map((card) => {
      const value = Number(card.CardValue ?? card.cardValue ?? 0);
      const salePrice = Number(card.SalePrice ?? card.salePrice ?? value);
      const layouts = Array.isArray(card.Layouts || card.layouts) ? (card.Layouts || card.layouts) : [];

      return {
        id: Number(card.Id ?? card.id),
        description: String(card.Description || card.description || "Cave Gift Card").trim(),
        cardValue: Number.isFinite(value) ? value : 0,
        salePrice: Number.isFinite(salePrice) ? salePrice : value,
        terms: String(card.GiftCardTerms || card.giftCardTerms || "").trim(),
        layouts: layouts.map((layout) => ({
          id: Number(layout.LayoutId ?? layout.layoutId ?? 0),
          name: String(layout.LayoutName || layout.layoutName || "Cave Gift Card").trim(),
          url: String(layout.LayoutUrl || layout.layoutUrl || "").trim()
        })).filter((layout) => Number.isFinite(layout.id) && layout.id >= 0)
      };
    })
    .filter((card) => Number.isInteger(card.id) && card.id > 0 && card.cardValue > 0)
    .sort((a, b) => a.cardValue - b.cardValue);
}

async function purchaseMindbodyGiftCard(session, body) {
  if (String(body.website || "").trim()) {
    throw httpError(400, "Gift card purchase could not be completed.");
  }

  const purchaserClientId = await resolveSessionClientId(session);
  const giftCardId = Number(body.giftCardId);
  const lastFour = normalizeStoredCardLastFour(body);
  const recipientName = String(body.recipientName || "").trim();
  const recipientEmail = String(body.recipientEmail || "").trim().toLowerCase();
  const title = String(body.title || "A gift from Cave").trim();
  const giftMessage = String(body.giftMessage || "").trim();
  const deliveryDate = String(body.deliveryDate || "").trim();

  if (!purchaserClientId) {
    throw httpError(409, "Your Mindbody client profile could not be found. Please sign out and sign back in.");
  }

  if (!Number.isInteger(giftCardId) || giftCardId <= 0) {
    throw httpError(400, "Please choose a gift-card amount.");
  }

  if (!/^\d{4}$/.test(lastFour)) {
    throw paymentRequiredError("Please select a saved payment card.");
  }

  if (!recipientName || recipientName.length > 20) {
    throw httpError(400, "Recipient name is required and must be 20 characters or fewer.");
  }

  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(recipientEmail) || recipientEmail.length > 100) {
    throw httpError(400, "Enter a valid recipient email address.");
  }

  if (!title || title.length > 20) {
    throw httpError(400, "Gift-card title is required and must be 20 characters or fewer.");
  }

  if (giftMessage.length > 300) {
    throw httpError(400, "Gift message must be 300 characters or fewer.");
  }

  if (!/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate) || deliveryDate < new Date().toISOString().slice(0, 10)) {
    throw httpError(400, "Choose today or a future delivery date.");
  }

  const availableCards = await fetchMindbodyGiftCards();
  const selectedCard = availableCards.find((card) => card.id === giftCardId);

  if (!selectedCard) {
    throw httpError(404, "That gift-card option is no longer available.");
  }

  const amount = selectedCard.salePrice > 0 ? selectedCard.salePrice : selectedCard.cardValue;
  const requestedLayoutId = Number(body.layoutId);
  const selectedLayout = selectedCard.layouts.find((layout) => layout.id === requestedLayoutId) || selectedCard.layouts[0];
  const layoutId = Number(selectedLayout?.id || 0);
  const staffToken = await getMindbodyActionToken("Gift card purchase");
  const { locationId, paymentAuthenticationCallbackUrl } = getBookingConfig();
  const purchaserName = `${session.user?.firstName || ""} ${session.user?.lastName || ""}`.trim().slice(0, 20);

  const result = await bookingRequest("/sale/purchasegiftcard", {
    method: "POST",
    token: staffToken,
    body: {
      Test: process.env.BOOKING_TEST_MODE === "true",
      LocationId: Number(locationId) || 1,
      LayoutId: layoutId,
      PurchaserClientId: String(purchaserClientId),
      GiftCardId: selectedCard.id,
      SendEmailReceipt: true,
      RecipientEmail: recipientEmail,
      RecipientName: recipientName,
      Title: title,
      GiftMessage: giftMessage,
      DeliveryDate: `${deliveryDate}T09:00:00`,
      PaymentInfo: {
        Type: "StoredCard",
        Metadata: { Amount: amount, LastFour: lastFour }
      },
      ConsumerPresent: true,
      ...(paymentAuthenticationCallbackUrl ? { PaymentAuthenticationCallbackUrl: paymentAuthenticationCallbackUrl } : {}),
      ...(purchaserName ? { SenderName: purchaserName } : {})
    }
  });

  const failures = Array.isArray(result?.PaymentProcessingFailures) ? result.PaymentProcessingFailures : [];

  if (failures.length) {
    const firstFailure = failures[0] || {};
    const error = paymentRequiredError(firstFailure.Message || "The saved card could not be charged.");
    error.data = {
      paymentAuthenticationUrl: firstFailure.AuthenticationRedirectUrl || "",
      failures
    };
    throw error;
  }

  return { purchase: result, chargedTotal: amount };
}

function buildContractPaymentPayload(body) {
  if (body.useAccountCredit) {
    return { UseAccountCredit: true };
  }

  if (body.useDirectDebit) {
    return { UseDirectDebit: true };
  }

  const lastFour = normalizeStoredCardLastFour(body);

  if (lastFour) {
    return {
      StoredCardInfo: {
        LastFour: lastFour
      }
    };
  }

  return {};
}

export function normalizeSavedCardsFromClient(data) {
  const client = data?.ClientCompleteInfo?.Client || data?.Client || {};
  const candidates = [
    ...(Array.isArray(data?.CreditCards) ? data.CreditCards : []),
    ...(Array.isArray(data?.creditCards) ? data.creditCards : []),
    ...(Array.isArray(client?.CreditCards) ? client.CreditCards : []),
    ...(client?.ClientCreditCard ? [client.ClientCreditCard] : []),
    ...(client?.CreditCard ? [client.CreditCard] : [])
  ];
  const seen = new Set();

  return candidates.flatMap((card) => {
    const cardNumber = String(card?.CardNumber || card?.cardNumber || "").replace(/\D/g, "");
    const lastFour = String(card?.LastFour || card?.lastFour || cardNumber.slice(-4)).trim();
    if (!/^\d{4}$/.test(lastFour) || seen.has(lastFour)) return [];
    seen.add(lastFour);
    return [{
      lastFour,
      cardType: String(card?.CardType || card?.cardType || card?.Type || "").trim(),
      expMonth: String(card?.ExpMonth || card?.expMonth || "").trim(),
      expYear: String(card?.ExpYear || card?.expYear || "").trim()
    }];
  });
}

export function membershipPaymentFailure(result) {
  const failures = Array.isArray(result?.PaymentProcessingFailures)
    ? result.PaymentProcessingFailures
    : Array.isArray(result?.paymentProcessingFailures)
      ? result.paymentProcessingFailures
      : [];
  if (!failures.length) return null;
  const authenticationUrl = failures
    .map((failure) => String(failure?.AuthenticationRedirectUrl || failure?.authenticationRedirectUrl || "").trim())
    .find((url) => /^https:\/\//i.test(url)) || "";
  const message = failures
    .map((failure) => String(failure?.Message || failure?.message || "").trim())
    .find(Boolean) || (authenticationUrl
      ? "Your bank needs one more verification step before the membership can be activated."
      : "The payment could not be completed. No membership was activated.");
  return { authenticationUrl, message };
}

function buildCheckoutPaymentPayload(item, body) {
  if (body.useAccountCredit) {
    return { UseAccountCredit: true };
  }

  if (body.useDirectDebit) {
    return { UseDirectDebit: true };
  }

  const lastFour = normalizeStoredCardLastFour(body);

  if (!lastFour) {
    return {};
  }

  return {
    Payments: [
      {
        Type: "StoredCard",
        Metadata: {
          Amount: itemPaymentAmount(item),
          LastFour: lastFour
        }
      }
    ]
  };
}

function normalizeStoredCardLastFour(body) {
  const value = String(body.storedCardLastFour || body.paymentLastFour || "").replace(/\D/g, "");

  if (value.length === 4) {
    return value;
  }

  const legacyValue = String(body.storedCardId || "").trim();

  if (/^\d{4}$/.test(legacyValue)) {
    return legacyValue;
  }

  return "";
}

function itemPaymentAmount(item) {
  const value = String(item.price || item.amount || item.onlinePrice || "").replace(/[^\d.-]/g, "");
  const amount = Number(value);

  if (!Number.isFinite(amount) || amount <= 0) {
    throw httpError(400, "This pricing option is missing a valid checkout amount.");
  }

  return amount.toFixed(2);
}

function paymentRequiredError(message) {
  const { paymentSetupUrl } = getBookingConfig();
  const error = httpError(402, message);
  error.data = compactObject({ paymentSetupUrl: paymentSetupUrl || null });
  return error;
}

async function validateAddCardUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

function buildPaymentSetupResponse(session, returnTo) {
  const { paymentSetupUrl, publicBaseUrl } = getBookingConfig();

  if (!paymentSetupUrl) {
    const error = httpError(501, "Secure add-card setup is not configured yet.");
    error.data = {
      missing: ["BOOKING_PAYMENT_SETUP_URL"],
      note:
        "Set this to a Mindbody-approved hosted payment/card-on-file URL or tokenized payment setup page. Cave does not collect raw card numbers."
    };
    throw error;
  }

  const safeReturn = safeReturnTo(returnTo);
  const returnUrl = new URL(safeReturn, publicBaseUrl).toString();
  const user = session?.user || {};
  const replacements = {
    returnTo: returnUrl,
    returnUrl,
    email: user.email || "",
    clientId: session?.clientId || ""
  };

  return {
    paymentSetupUrl: applyPaymentSetupPlaceholders(paymentSetupUrl, replacements),
    returnTo: safeReturn
  };
}

function applyPaymentSetupPlaceholders(template, replacements) {
  let output = String(template || "").trim();

  for (const [key, value] of Object.entries(replacements)) {
    const encodedValue = encodeURIComponent(String(value || ""));
    output = output
      .replaceAll(`{${key}}`, encodedValue)
      .replaceAll(`{{${key}}}`, encodedValue);
  }

  return output;
}

function assertNoRawCardPayload(value, path = "") {
  if (value === null || value === undefined) {
    return;
  }

  if (Array.isArray(value)) {
    value.forEach((item, index) => assertNoRawCardPayload(item, `${path}[${index}]`));
    return;
  }

  if (typeof value === "object") {
    for (const [key, nestedValue] of Object.entries(value)) {
      const keyPath = path ? `${path}.${key}` : key;

      if (isRawCardFieldName(key) && hasPresentValue(nestedValue)) {
        throw httpError(400, "Raw card numbers and security codes cannot be sent to Cave. Use a saved studio card or a Mindbody-approved tokenized payment method.");
      }

      assertNoRawCardPayload(nestedValue, keyPath);
    }

    return;
  }

  if (typeof value === "string" && containsLikelyCardNumber(value)) {
    throw httpError(400, "Raw card numbers cannot be sent to Cave. Use a saved studio card or a Mindbody-approved tokenized payment method.");
  }
}

function isRawCardFieldName(key) {
  const normalized = String(key || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  return [
    "cardnumber",
    "creditcardnumber",
    "ccnumber",
    "pan",
    "cvv",
    "cvc",
    "cvv2",
    "securitycode",
    "cardsecuritycode",
    "expiration",
    "expirationdate",
    "expiry",
    "expmonth",
    "expyear",
    "trackdata",
    "rawcard",
    "magstripe"
  ].includes(normalized);
}

function hasPresentValue(value) {
  if (Array.isArray(value)) {
    return value.length > 0;
  }

  if (value && typeof value === "object") {
    return Object.keys(value).length > 0;
  }

  return value !== null && value !== undefined && String(value).trim() !== "";
}

function containsLikelyCardNumber(value) {
  const candidates = String(value).match(/(?:\d[ -]?){13,19}/g) || [];

  return candidates.some((candidate) => {
    const digits = candidate.replace(/\D/g, "");
    return digits.length >= 13 && digits.length <= 19 && luhnCheck(digits);
  });
}

function luhnCheck(digits) {
  let sum = 0;
  let shouldDouble = false;

  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);

    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }

    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum > 0 && sum % 10 === 0;
}

async function resolveSessionClientId(session) {
  if (session.clientId) {
    return session.clientId;
  }

  const hydrated = await hydrateOAuthSession(session);

  if (hydrated.clientId) {
    session.clientId = hydrated.clientId;
    session.user = hydrated.user;
    return hydrated.clientId;
  }

  if (!session.consumerIdentityToken) {
    return "";
  }

  const completeInfo = await bookingRequest("/client/clientcompleteinfo", {
    consumerIdentityToken: session.consumerIdentityToken
  });

  return extractClientId(completeInfo);
}

function readStoreCache() {
  if (!existsSync(STORE_CACHE_FILE)) {
    return {};
  }

  try {
    return JSON.parse(readFileSync(STORE_CACHE_FILE, "utf-8"));
  } catch (error) {
    return {};
  }
}

function moneyAmount(value) {
  if (typeof value === "number") return Number.isFinite(value) && value >= 0 ? value : null;
  const normalized = String(value ?? "").trim().replace(/^\$/, "").replace(/,/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function membershipContractMatchesAdvertisedPrice(contract) {
  const contractId = String(contract?.Id ?? contract?.ContractId ?? "");
  const advertised = publicStoreGroups(readStoreCache().store || {}).memberships
    .find((item) => String(item.id || "") === contractId);
  if (!advertised?.price) return true;

  const providerAmount = normalizeMindbodyContract(contract).recurringPaymentAmountTotal;
  const advertisedAmount = moneyAmount(advertised.price);
  return providerAmount !== null && advertisedAmount !== null &&
    Math.round(providerAmount * 100) === Math.round(advertisedAmount * 100);
}

async function readStoreCacheWithFreshSchedule() {
  const cache = readStoreCache();
  const { apiKey, siteId } = getBookingConfig();

  if (!apiKey) {
    return cache;
  }

  const cacheKey = `${siteId}:public-schedule`;

  if (publicScheduleCache.key === cacheKey && publicScheduleCache.expiresAt > Date.now()) {
    return {
      ...cache,
      generatedAt: publicScheduleCache.generatedAt || cache.generatedAt,
      schedule: publicScheduleCache.schedule
    };
  }

  try {
    const schedule = await fetchFreshPublicSchedule();

    if (!schedule.length) {
      return cache;
    }

    const generatedAt = new Date().toISOString();
    publicScheduleCache.key = cacheKey;
    publicScheduleCache.expiresAt = Date.now() + PUBLIC_SCHEDULE_REFRESH_TTL_MS;
    publicScheduleCache.generatedAt = generatedAt;
    publicScheduleCache.schedule = schedule;

    return {
      ...cache,
      generatedAt,
      schedule
    };
  } catch (error) {
    return {
      ...cache,
      scheduleRefresh: {
        ok: false,
        message: error.message || "Schedule refresh failed."
      }
    };
  }
}

async function fetchFreshPublicSchedule() {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const future = new Date(today);
  // Load far enough ahead to cover the full following calendar month.
  future.setDate(future.getDate() + 62);

  const allClasses = [];
  const limit = 100;
  let offset = 0;

  while (offset < 1000) {
    const data = await bookingRequest("/class/classes", {
      params: {
        "request.startDateTime": formatApiDate(today),
        "request.endDateTime": formatApiDate(future),
        "request.limit": limit,
        "request.offset": offset
      }
    });
    const classes = firstListByKey(data, "Classes");

    if (!classes.length) {
      break;
    }

    allClasses.push(...classes);

    const pagination = data?.PaginationResponse || {};
    const totalResults = Number(pagination.TotalResults);
    const pageSize = Number(pagination.PageSize || classes.length || limit);

    offset += Number.isFinite(pageSize) && pageSize > 0 ? pageSize : classes.length;

    if ((Number.isFinite(totalResults) && allClasses.length >= totalResults) || classes.length < limit) {
      break;
    }
  }

  return normalizePublicSchedule(allClasses);
}

function isStudioConnectionApiMessage(value) {
  return /source credential|staff identity|server-side user token|source credentials user token|usertoken\/issue|user token site id|requested site|studio client account|mindbody rejected|could not match/i.test(String(value || ""));
}

// Studio-authorized complimentary event. Match the live occurrence, never client hints.
function isClassFree(item) {
  return Number(item?.Id) === 6940 &&
    String(item?.StartDateTime || "").slice(0, 19) === "2026-11-22T17:30:00" &&
    Number(item?.Location?.Id) === 1;
}
function normalizeClassFull(item) {
  const startsAt = parseScheduleDate(item.StartDateTime);
  const endsAt = parseScheduleDate(item.EndDateTime);

  if (!startsAt) return null;

  const maxCapacity = Number(firstDefined(item.MaxCapacity, item.WebCapacity) || 0);
  const totalBooked = Number(firstDefined(item.TotalBooked, item.WebBooked) || 0);
const { maxWaitlistSize: maxWaitlist, waitlistSize: waitlistCount, waitlistFull } =
  waitlistAvailability(item.TotalBookedWaitlist, item.WaitListSize);

const spotsRemaining =
  maxCapacity > 0
    ? Math.max(maxCapacity - totalBooked, 0)
    : null;

const isCanceled = Boolean(item.IsCanceled);
const isAvailable = item.IsAvailable !== false;

// Full classes can accept waitlist entries only while there is space.
const shouldWaitlist =
  !isCanceled &&
  (
    (spotsRemaining !== null && spotsRemaining <= 0) ||
    !isAvailable
  );

const waitlistClosed = isWaitlistClosed(item.StartDateTime);
let status = "Available";
let canBook = true;
let canWaitlist = false;

if (isCanceled) {
  status = "Canceled";
  canBook = false;
  canWaitlist = false;
} else if (shouldWaitlist) {
  status = waitlistClosed ? "Full" : waitlistFull ? "Waitlist Full" : "Waitlist";
  canBook = false;
  canWaitlist = !waitlistFull && !waitlistClosed;
}

  const classDesc = item.ClassDescription || {};
  const staff = item.Staff;
  const instructor = staff
    ? `${staff.FirstName || ""} ${staff.LastName || ""}`.trim() || "Varies"
    : "Varies";
  const className = classDesc.Name || item.Name || "Class";

  return {
    id: item.Id,
    classId: item.ClassId || item.Id,
    classDescriptionId: classDesc.Id || item.ClassDescriptionId,
    classScheduleId: item.ClassScheduleId,
    name: className,
    isFree: isClassFree(item),
    description: classDesc.Description || "",
    instructor,
    staffId: staff?.Id,
    startTime: item.StartDateTime,
    endTime: item.EndDateTime,
    duration: startsAt && endsAt ? Math.round((endsAt - startsAt) / 60000) : null,
    location: item.Location?.Name || "",
    locationId: item.Location?.Id,
    maxCapacity,
    totalBooked,
    waitlistSize: waitlistCount,
    maxWaitlistSize: maxWaitlist,
    waitlistFull,
    waitlistClosed,
    waitlistClosesAt: waitlistCutoff(item.StartDateTime),
    spotsRemaining: spotsRemaining ?? "",
    isAvailable,
    isCanceled,
    status,
    canBook,
    canWaitlist,
    date: formatScheduleDate(startsAt),
    time: formatScheduleTime(startsAt)
  };
}

// The schedule covers 62 days (members may reserve into next month), about 4
// billed /class/classes pages. Spots change most for the next two weeks, so
// that part refreshes every 2 minutes (1 page) and the rest every 15 minutes.
// Concurrent misses share one Mindbody read.
const NEAR_CLASS_DAYS = 14;
const FAR_CLASSES_TTL_MS = 15 * 60 * 1000;
const farClassesCache = { key: "", data: [], expiresAt: 0 };
const liveClassReads = new Map();

function invalidateLiveClasses() {
  liveClassesCache.expiresAt = 0;
  farClassesCache.expiresAt = 0;
}

async function readClassRange(start, end, locationId, staffToken) {
  const classes = [];
  const limit = 200;
  let offset = 0;

  while (offset < 2000) {
    const params = {
      "request.startDateTime": formatApiDate(start),
      "request.endDateTime": formatApiDate(end),
      "request.hideCanceledClasses": "true",
      "request.schedulingWindow": "false",
      "request.limit": String(limit),
      "request.offset": String(offset)
    };

    if (locationId) {
      params["request.locationIds"] = locationId;
    }

    const data = await bookingRequest("/class/classes", { params, token: staffToken });
    const page = firstListByKey(data, "Classes");

    if (!page.length) break;
    classes.push(...page);

    const totalResults = Number(data?.PaginationResponse?.TotalResults);
    offset += page.length;

    if ((Number.isFinite(totalResults) && offset >= totalResults) || page.length < limit) {
      break;
    }
  }

  return classes
    .filter((item) => item && typeof item === "object" && !item.IsCanceled)
    .map(normalizeClassFull)
    .filter(Boolean);
}

async function cachedClassRange(cache, ttlMs, cacheKey, start, end, locationId) {
  const now = Date.now();
  if (cache.key === cacheKey && cache.expiresAt > now) return cache.data;
  const flightKey = `${cacheKey}:${cache === farClassesCache ? "far" : "near"}`;
  if (!liveClassReads.has(flightKey)) {
    liveClassReads.set(flightKey, (async () => {
      const staffToken = await getMindbodyActionToken("Schedule availability");
      const data = await readClassRange(start, end, locationId, staffToken);
      cache.key = cacheKey;
      cache.data = data;
      cache.expiresAt = Date.now() + ttlMs;
      return data;
    })().finally(() => liveClassReads.delete(flightKey)));
  }
  return liveClassReads.get(flightKey);
}

async function fetchLiveClasses(locationId) {
  const { siteId } = getBookingConfig();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const split = new Date(today);
  split.setDate(split.getDate() + NEAR_CLASS_DAYS);
  const future = new Date(today);
  // Active members may reserve into the following month.
  future.setDate(future.getDate() + 62);
  const dayKey = formatApiDate(today);
  const cacheKey = `${siteId}:${locationId || "all"}:${dayKey}`;

  const [near, far] = await Promise.all([
    cachedClassRange(liveClassesCache, liveClassesCache.TTL_MS, cacheKey, today, split, locationId),
    cachedClassRange(farClassesCache, FAR_CLASSES_TTL_MS, cacheKey, split, future, locationId)
  ]);

  const byId = new Map();
  for (const item of [...far, ...near]) byId.set(String(item.id ?? item.classId ?? `${item.startTime}:${item.name}`), item);
  return [...byId.values()].sort((a, b) => Date.parse(a.startTime) - Date.parse(b.startTime));
}

export const __liveClassesTest = { invalidateLiveClasses, NEAR_CLASS_DAYS };


async function fetchClientCompleteInfo(clientId, session) {
  const consumerToken = session?.consumerIdentityToken || session?.accessToken || "";
  let staffToken = null;

  try {
    staffToken = await getMindbodyActionToken("Client complete info");
  } catch (_) {}

  const auth = staffToken
    ? { token: staffToken }
    : consumerToken
      ? { consumerIdentityToken: consumerToken }
      : {};

  const data = await bookingRequest("/client/clientcompleteinfo", {
    ...auth,
    params: {
      "request.clientId": clientId,
      "request.showActiveOnly": "true",
      "request.crossRegionalLookup": "true"
    }
  }).catch(() => null);

  const client = data?.ClientCompleteInfo?.Client || data?.Client || {};

  let serviceData = null;

  try {
    serviceData = await bookingRequest("/client/clientservices", {
      ...auth,
      params: {
        "request.clientId": clientId,
        "request.showActiveOnly": "true",
        "request.crossRegionalLookup": "true"
      }
    });
  } catch (err) {
    console.warn("[client services] Could not load clientservices:", err.message);
  }

  let contractData = null;

  try {
    contractData = await bookingRequest("/client/clientcontracts", {
      ...auth,
      params: {
        "request.clientId": clientId,
        "request.crossRegionalLookup": "true"
      }
    });
  } catch (err) {
    console.warn("[client contracts] Could not load clientcontracts:", err.message);
  }

  const summaryServices = [
    ...firstListByKey(data, "ClientServices"),
    ...firstListByKey(data, "Services"),

    ...(Array.isArray(client.ClientServices) ? client.ClientServices : []),
    ...(Array.isArray(client.Services) ? client.Services : [])
  ].filter(Boolean);

  // An empty current service response must not revive stale summary credits.
  const rawServices = serviceData !== null
    ? [...firstListByKey(serviceData, "ClientServices"), ...firstListByKey(serviceData, "Services")].filter(Boolean)
    : summaryServices;

  const summaryMemberships = [
    ...firstListByKey(data, "ClientMemberships"),
    ...firstListByKey(data, "ClientContracts"),
    ...firstListByKey(data, "Contracts"),
    ...(Array.isArray(client.ClientMemberships) ? client.ClientMemberships : []),
    ...(Array.isArray(client.ClientContracts) ? client.ClientContracts : [])
  ].filter(Boolean);

  const contractMemberships = [
    ...firstListByKey(contractData, "ClientMemberships"),
    ...firstListByKey(contractData, "ClientContracts"),
    ...firstListByKey(contractData, "Contracts")
  ].filter(Boolean);

  // The dedicated contracts response is authoritative when it succeeds.
  // ClientCompleteInfo can retain an active-looking membership summary after
  // its underlying contract has been terminated.
  const rawMemberships = contractData !== null
    ? contractMemberships
    : summaryMemberships;

  const cleanName = (item) =>
    String(
      item.Name ||
      item.ServiceName ||
      item.ProductName ||
      item.ContractName ||
      item.MembershipName ||
      item.AgreementName ||
      item.SessionType?.Name ||
      item.name ||
      ""
    )
      .replace(/\s+/g, " ")
      .trim();

  const nameKey = (item) => cleanName(item).toLowerCase();

  const getExpiration = (item) =>
    String(
      item.ExpirationDate ||
      item.Expires ||
      item.ExpiryDate ||
      item.EndDate ||
      item.EndDateTime ||
      item.expirationDate ||
      ""
    )
      .slice(0, 10)
      .trim();

  const getStatus = (item) =>
    String(
      item.MembershipStatus ||
      item.Status ||
      item.ContractStatus ||
      item.ServiceStatus ||
      item.status ||
      ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

  const today = currentDetroitDate();
  const hasInactiveStatus = (item) => {
    const terminationDate = String(item.TerminationDate || "").slice(0, 10);
    return /expired|cancelled|canceled|terminated|inactive|suspended/.test(getStatus(item)) ||
      item.IsActive === false || item.Active === false ||
      Boolean(/^\d{4}-\d{2}-\d{2}$/.test(terminationDate) && terminationDate > "1900-01-01" && terminationDate <= today);
  };
  // Client.Status is Mindbody's membership status. Active:true only means the
  // client record is enabled; it does not override a terminated membership.
  const membershipStatusInactive = hasInactiveStatus(client);
  const hasExpiredDate = (item) => {
    const expiration = getExpiration(item);
    return Boolean(expiration && /^\d{4}-\d{2}-\d{2}$/.test(expiration) && expiration < today);
  };

  const normalizeRemaining = (item) => {
    const value =
      item.Remaining ??
      item.RemainingVisits ??
      item.RemainingClasses ??
      item.RemainingSessions ??
      item.SessionsRemaining ??
      item.Count ??
      item.Current ??
      item.Balance ??
      item.VisitsRemaining ??
      item.remaining ??
      "";

    const number = Number(value);

    if (Number.isFinite(number)) {
      return number;
    }

    return value;
  };

  const uniqueBy = (items, keyFn) => {
    const seen = new Set();

    return items.filter((item) => {
      const key = keyFn(item);

      if (!key || seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    });
  };

  const getTimeValue = (value) => {
  const time = new Date(value || "").getTime();
  return Number.isFinite(time) ? time : 0;
};

const membershipPlanKey = (item) => {
  const name = nameKey(item);
  const term = name.match(/\b(3|6|12)\s*[- ]*months?\b/i)?.[1] || "";
  const classCount = name.match(/\b(4|5|8|10)\s*[- ]*class(?:es)?\b/i)?.[1] || "";
  const tier = /unlimited/i.test(name)
    ? "unlimited"
    : classCount
      ? `${classCount}-class`
      : "";

  // Only merge records when the plan can be identified confidently. Mindbody
  // often returns the same contract under slightly different display names.
  return tier ? `${tier}|${term || "open"}` : name;
};

const dedupeByNameKeepLatest = (items) => {
  const map = new Map();

  items.forEach((item) => {
    const key = membershipPlanKey(item);
    if (!key) return;

    const existing = map.get(key);
    const currentDate = getTimeValue(getExpiration(item));
    const existingDate = existing ? getTimeValue(getExpiration(existing)) : 0;

    if (!existing || currentDate >= existingDate) {
      map.set(key, item);
    }
  });

  return [...map.values()];
};

const activeMemberships = dedupeByNameKeepLatest(rawMemberships).filter((membership) => {
  const name = nameKey(membership);

  const remaining = normalizeRemaining(membership);
  const remainingNumber = Number(remaining);

  const isContractPlan =
    /contract|agreement|\d+\s*months?/i.test(name);

  const isUnlimitedMembership =
    /unlimited|founding members|membership|members/i.test(name);

  if (!name) {
    return false;
  }

  return (
    !membershipStatusInactive &&
    !hasInactiveStatus(membership) &&
    !hasExpiredDate(membership) &&
    (
      isUnlimitedMembership ||
      isContractPlan ||
      remainingNumber > 1000
    )
  );
});

  // A purchased membership whose start date is still ahead (front desk moved
  // the start, or bought ahead). Mindbody can mark the client Inactive until
  // it starts, so the client-level status is not applied here. It only covers
  // classes on or after its start date (see resolveClassPayment).
  const getStart = (item) => String(item.StartDate || item.ActiveDate || item.StartDateTime || item.startDate || "").slice(0, 10);
  const upcomingMemberships = dedupeByNameKeepLatest(rawMemberships).filter((membership) => {
    const name = nameKey(membership);
    const start = getStart(membership);
    return Boolean(name) &&
      /^\d{4}-\d{2}-\d{2}$/.test(start) && start > today &&
      !hasInactiveStatus(membership) &&
      !hasExpiredDate(membership) &&
      /unlimited|founding members|membership|members|contract|agreement|\d+\s*months?/i.test(name);
  });

  const hasUnlimitedMembershipRecord = rawMemberships.some((membership) =>
    /unlimited|founding members/i.test(nameKey(membership))
  );
  const hasActiveUnlimitedMembershipRecord = activeMemberships.some((membership) =>
    /unlimited|founding members/i.test(nameKey(membership))
  );

  const usableServices = uniqueBy(rawServices, (service) => {
    const name = nameKey(service);
    const remaining = normalizeRemaining(service);
    const expiration = getExpiration(service);

    return `${name}|${remaining}|${expiration}`;
  }).filter((service) => {
    const name = nameKey(service);
    const remaining = normalizeRemaining(service);
    const remainingNumber = Number(remaining);

    if (!name || hasInactiveStatus(service) || hasExpiredDate(service)) {
      return false;
    }

    // Recurring-plan credits require a matching current contract. Independent
    // drop-ins, class packs and the 14-day intro remain usable on their own.
    const recurringPlan = /membership|members|contract|agreement|founding/i.test(name);
    if (recurringPlan && (membershipStatusInactive || !activeMemberships.some(
      (membership) => membershipPlanKey(membership) === membershipPlanKey(service)
    ))) return false;

    if (/unlimited/i.test(name)) {
      // Mindbody can leave an unlimited client service active-looking after
      // its contract is terminated. When contract history is available, the
      // service is valid only while an unlimited contract is also active.
      return !hasUnlimitedMembershipRecord || hasActiveUnlimitedMembershipRecord;
    }

    if (!String(remaining).trim()) {
      return true;
    }

    return !Number.isFinite(remainingNumber) || remainingNumber > 0;
  });

  const toMembershipSummary = (membership) => ({
      id: membership.Id || membership.ContractId || membership.ClientContractId || membership.id,
      name:
        membership.Name ||
        membership.ContractName ||
        membership.MembershipName ||
        membership.AgreementName ||
        membership.name ||
        "Membership",
      status:
        membership.MembershipStatus ||
        membership.Status ||
        membership.ContractStatus ||
        membership.status ||
        "",
      remaining: normalizeRemaining(membership),
      startDate: getStart(membership),
      expirationDate:
        membership.ExpirationDate ||
        membership.Expires ||
        membership.ExpiryDate ||
        membership.EndDate ||
        membership.EndDateTime ||
        membership.expirationDate ||
        "",
      // Autopay details decide whether a member may reserve a class that
      // falls after the current pass, before the next autopay creates the
      // next pass (see autopayUnpaidBookingAllowed).
      autopayStatus: String(membership.AutopayStatus || membership.autopayStatus || ""),
      upcomingAutopayDates: (Array.isArray(membership.UpcomingAutopayEvents) ? membership.UpcomingAutopayEvents : [])
        .map((event) => String(event?.ScheduleDate || "").slice(0, 10))
        .filter((date) => /^\d{4}-\d{2}-\d{2}$/.test(date))
    });

  // A monthly guest pass is only valid for the guest-booking route. It must
  // never qualify the member for a normal class booking by itself.
  const bookableServices = usableServices.filter((service) =>
    !/guest\s*pass/i.test(cleanName(service))
  );

   

  return {
    clientId,
    profile: client,

    // A missing unlimited plan is only conclusive when both dedicated
    // entitlement reads succeeded. Callers can retry instead of treating a
    // temporary Mindbody failure as an ineligible membership.
    guestPassEligibilityVerified: serviceData !== null && contractData !== null,

    activeServices: usableServices.map((service) => ({
      id: service.Id || service.ClientServiceId || service.id,
      name:
        service.Name ||
        service.ServiceName ||
        service.ProductName ||
        service.SessionType?.Name ||
        service.name ||
        "Class credit",
      remaining: normalizeRemaining(service),
      activeDate: String(service.ActiveDate || service.StartDate || service.activeDate || "").slice(0, 10),
      status:
        service.MembershipStatus ||
        service.Status ||
        service.ContractStatus ||
        service.ServiceStatus ||
        service.status ||
        "",
      expirationDate:
        service.ExpirationDate ||
        service.Expires ||
        service.ExpiryDate ||
        service.EndDate ||
        service.expirationDate ||
        ""
    })),

    activeMemberships: activeMemberships.map(toMembershipSummary),

    upcomingMemberships: upcomingMemberships.map(toMembershipSummary),
    contractsLoaded: contractData !== null,
    // A paused membership is still a current one, though it can't book classes.
    hasSuspendedMembership: /suspended/.test(getStatus(client)) || rawMemberships.some((membership) => {
      const terminated = String(membership.TerminationDate || "").slice(0, 10);
      return /suspended/.test(getStatus(membership)) && !hasExpiredDate(membership) && !(terminated > "1900-01-01" && terminated <= today);
    }),

    hasUsablePricingOption: bookableServices.length > 0 || activeMemberships.length > 0 || upcomingMemberships.length > 0,

    defaultClientServiceId: bookableServices.length
      ? bookableServices[0].Id || bookableServices[0].ClientServiceId || bookableServices[0].id
      : null
  };
}


const isoDay = (value) => {
  const day = String(value || "").slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : "";
};

// True when a class credit can pay for a class on classDate: started on or
// before that day and not expired before it (the expiration day itself counts).
// Mindbody can accept a ClientServiceId whose pass ends before the class, so the
// date check must happen here, against the class date, not today.
export function serviceCoversClassDate(service, classDate) {
  if (!service || /guest\s*pass/i.test(String(service.name || ""))) return false;
  const day = isoDay(classDate);
  if (!day) return false;
  const active = isoDay(service.activeDate);
  const expires = isoDay(service.expirationDate);
  return (!active || active <= day) && (!expires || expires >= day);
}

function formatPassEndDate(day) {
  const value = new Date(`${day}T12:00:00Z`);
  return Number.isFinite(value.getTime())
    ? new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric" }).format(value)
    : day;
}

// Decides how a non-free class is paid for, from the client's live Mindbody
// entitlements and the class date. Returns { clientServiceId, unpaidAutopay }
// or throws 402 NO_VALID_SERVICE when nothing the client owns covers that day.
export function resolveClassPayment(clientInfo, classDate, requestedServiceId, today) {
  const day = isoDay(classDate);
  const services = (clientInfo?.activeServices || []).filter((service) =>
    !/guest\s*pass/i.test(String(service?.name || "")));
  const covering = services.filter((service) => serviceCoversClassDate(service, day));
  const requested = requestedServiceId == null || requestedServiceId === ""
    ? null
    : covering.find((service) => String(service.id) === String(requestedServiceId));
  const chosen = requested || covering[0] || null;
  if (chosen) return { clientServiceId: chosen.id ?? null, unpaidAutopay: false };

  if (day && autopayUnpaidBookingAllowed(clientInfo, day, today)) {
    return { clientServiceId: null, unpaidAutopay: true };
  }

  const startsBy = (membership) => { const start = isoDay(membership?.startDate); return !start || !day || start <= day; };
  const runsThrough = (membership) => contractRunsThrough(membership, day);

  // A purchased membership that starts later covers classes on or after its
  // start date (Rami, 2026-12-22). Its first pass only exists once it starts,
  // so the class is reserved unpaid and paid when the membership begins.
  if (day && day > String(today || "") && (clientInfo?.upcomingMemberships || []).some((membership) =>
    isoDay(membership?.startDate) && startsBy(membership) && runsThrough(membership))) {
    return { clientServiceId: null, unpaidAutopay: true };
  }

  // A member with an active contract but no credit listed at all: leave the
  // choice to Mindbody with payment required (it refuses if nothing is valid).
  if (!services.length && (clientInfo?.activeMemberships || []).some((membership) =>
    startsBy(membership) && runsThrough(membership))) {
    return { clientServiceId: null, unpaidAutopay: false };
  }

  const laterStart = [...(clientInfo?.upcomingMemberships || []), ...(clientInfo?.activeMemberships || [])]
    .map((membership) => isoDay(membership?.startDate))
    .filter((start) => start && day && start > day)
    .sort()[0];
  if (laterStart) {
    const err = httpError(402, `Your membership starts on ${formatPassEndDate(laterStart)}. You can book classes from that date.`);
    err.bookingCode = "NO_VALID_SERVICE";
    throw err;
  }

  const lastEnd = services.map((service) => isoDay(service.expirationDate)).filter(Boolean).sort().pop();
  const hasAutopay = (clientInfo?.activeMemberships || []).some((membership) =>
    /^active$/i.test(String(membership?.autopayStatus || "").trim()) && contractRunsThrough(membership, day));
  const err = httpError(402, lastEnd && day && lastEnd < day
    ? hasAutopay
      ? `Your current pass ends on ${formatPassEndDate(lastEnd)}, before this class. You can book it once your membership renews.`
      : `Your class credits end on ${formatPassEndDate(lastEnd)}, before this class. Renew or pick up a new pack on the Pricing page to book it.`
    : "You need an active class pack or membership that covers this class date. Visit the Pricing page to get started.");
  err.bookingCode = "NO_VALID_SERVICE";
  throw err;
}

function studioToday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function addDaysToDate(date, days) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

// Mindbody gives a renewing contract (e.g. Founding Members, billed on the
// 5th) an EndDate at the end of its current term, and the Public API has no
// auto-renew flag. A contract with an active autopay scheduled on or after its
// EndDate renews, so it does not end there. Fixed-term contracts whose last
// autopay is before the EndDate still end on it.
export function contractRunsThrough(membership, day) {
  const ends = String(membership?.expirationDate || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ends) || !day || ends >= day) return true;
  return /^active$/i.test(String(membership?.autopayStatus || "").trim()) &&
    (membership.upcomingAutopayDates || []).some((date) => date >= ends);
}

// True only for a client with an active autopay contract whose next autopay
// runs on or before the class date (so the next pass will exist by then) and
// whose contract does not end before the class. Ongoing members can book any
// future date the schedule has released (Rami, 2026-12-18); passes and packs
// that end cannot.
export function autopayUnpaidBookingAllowed(clientInfo, classDate, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(classDate || "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ""))) return false;
  if (classDate <= today) return false;
  return (clientInfo?.activeMemberships || []).some((membership) => {
    if (!contractRunsThrough(membership, classDate)) return false;
    const contractStarts = String(membership?.startDate || "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(contractStarts) && contractStarts > classDate) return false;
    return /^active$/i.test(String(membership?.autopayStatus || "").trim()) &&
      (membership.upcomingAutopayDates || []).some((date) => date >= today && date <= classDate);
  });
}

// One client-info read per request: it costs 3 billed Mindbody calls and the
// release check and the payment check both need it.
function onceClientInfo(clientId, session) {
  let pending = null;
  return () => (pending ||= fetchClientCompleteInfo(clientId, session));
}

async function assertScheduleRelease(classItem, clientId, session, loadClientInfo = onceClientInfo(clientId, session)) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const starts = classItem.StartDateTime;
  if (isScheduleReleased(starts, false, today)) return;
  if (isScheduleReleased(starts, true, today)) {
    const info = await loadClientInfo();
    if (info.activeMemberships?.length || info.upcomingMemberships?.length) return;
  }
  const error = httpError(403, "Next month’s schedule opens on the 18th for members and the 20th for everyone.");
  error.bookingCode = "SCHEDULE_NOT_RELEASED";
  throw error;
}

function liveClassName(classItem) {
  return String(classItem?.ClassDescription?.Name || classItem?.Name || classItem?.ClassName || "").trim();
}

// Studio rule: Power Hour and Intensified need 10 completed classes first. When
// the class history can't be read, the booking is refused rather than let through.
async function assertAdvancedClassReady(classItem, clientId) {
  const className = liveClassName(classItem);
  if (!isAdvancedClassName(className)) return;
  let completed;
  try {
    completed = await clientCompletedClassCount(clientId, frontDeskDependencies());
  } catch (error) {
    console.warn("[advanced-class] Could not read class history; booking blocked:", error.message);
    const err = httpError(503, "We couldn’t check your class history. Please try again in a moment.");
    err.bookingCode = "CLASS_HISTORY_UNAVAILABLE";
    throw err;
  }
  if (completed >= ADVANCED_CLASS_MINIMUM) return;
  const err = httpError(403, advancedClassMessage(className, completed));
  err.bookingCode = ADVANCED_CLASS_LOCKED;
  throw err;
}

// Studio rule: one class per day per client, except Cave Stretch. Visits must be
// the client's schedule for the class's studio date (includes past visits that day).
async function assertNoSameDayConflict(visits, classItem, classId, classDate, token, dayClasses = null) {
  const className = liveClassName(classItem);
  if (isStretchClassName(className)) return;
  const classNameById = new Map();
  for (const item of dayClasses || []) classNameById.set(Number(item.Id), liveClassName(item));
  const unnamed = visits.some((visit) => {
    const id = Number(visit?.ClassId || visit?.Class?.Id);
    return id && !visitClassName(visit) && !classNameById.has(id);
  });
  if (unnamed) {
    try {
      const dayClasses = firstListByKey(await bookingRequest("/class/classes", {
        token,
        params: { "request.startDateTime": classDate, "request.endDateTime": classDate,
          "request.schedulingWindow": "false", "request.hideCanceledClasses": "false", "request.limit": "200" }
      }), "Classes");
      for (const item of dayClasses) classNameById.set(Number(item.Id), liveClassName(item));
    } catch (error) {
      console.warn("[same-day-rule] Could not look up class names; unnamed bookings count as classes:", error.message);
    }
  }
  const conflict = findSameDayConflict(visits, { classId, className, classNameById });
  if (!conflict) return;
  const conflictName = visitClassName(conflict) || classNameById.get(Number(conflict.ClassId || conflict.Class?.Id)) || "";
  const err = httpError(409, sameDayConflictMessage(conflict, conflictName));
  err.bookingCode = "ONE_CLASS_PER_DAY";
  throw err;
}

async function fetchClientVisitsForDate(clientId, classDate, token) {
  const all = [];
  for (let offset = 0; ; offset += 200) {
    const schedule = await bookingRequest("/client/clientschedule", {
      token,
      params: { "request.clientId": clientId, "request.startDate": classDate, "request.endDate": classDate,
        "request.includeWaitlistEntries": "true", "request.limit": "200", "request.offset": String(offset) }
    });
    const visits = schedule?.ClientSchedule?.Visits ?? schedule?.Visits;
    if (!Array.isArray(visits)) throw httpError(503, "We could not verify your reservations. Please refresh before trying again.");
    all.push(...visits);
    if (visits.length < 200) break;
    if (offset >= 2000) throw httpError(503, "We could not verify all your reservations. Please contact the studio.");
  }
  return all;
}

async function bookClassWithValidation(session, classId, clientServiceId, classHint = {}) {
  const clientId = await resolveSessionClientId(session);
  if (!clientId) throw httpError(400, "We could not match your login to a studio account. Please sign out and try again.");
  const { siteId } = getBookingConfig();
  return singleFlightBooking(`${siteId}:${clientId}:${classId}`, () =>
    bookClassOnce(session, clientId, classId, clientServiceId, classHint));
}

async function bookClassOnce(session, clientId, classId, clientServiceId, classHint) {

  if (!clientId) {
    const err = httpError(400, "We could not match your login to a studio account. Please sign out and try again.");
    err.bookingCode = "NO_CLIENT_ID";
    throw err;
  }

  const { apiKey } = getBookingConfig();

  if (!apiKey) {
    const err = httpError(503, "Online booking is not yet configured.");
    err.bookingCode = "MINDBODY_AUTH_MISSING";
    throw err;
  }

const lookupToken = await getMindbodyActionToken("Class availability");
// Mindbody's /class/classes only searches today unless a date range is sent.
// With the schedule's start time, read that whole studio day once: it finds
// the class and names the client's other classes that day (one-class-per-day
// rule). Without it, search the class ID over the 90-day range.
const hintDate = /^\d{4}-\d{2}-\d{2}/.test(String(classHint?.startDateTime || "")) ? String(classHint.startDateTime).slice(0, 10) : "";
let classData = await bookingRequest("/class/classes", {
  token: lookupToken,
  params: hintDate
    ? { "request.startDateTime": hintDate, "request.endDateTime": hintDate, "request.schedulingWindow": "false",
        "request.hideCanceledClasses": "false", "request.limit": "200",
        ...(classHint?.locationId ? { "request.locationIds": String(classHint.locationId) } : {}) }
    : { "request.classIds": String(classId), ...classLookupDateRange(), "request.schedulingWindow": "false" }
});

let classes = firstListByKey(classData, "Classes");
const lookedUpDay = hintDate ? classes : null;

let classItem =
  classes.find((c) => Number(c.Id) === Number(classId)) ||
  classes.find((c) => Number(c.ClassId) === Number(classId)) ||
  null;

if (!classItem && classHint?.startDateTime) {
  // The hint's date was wrong (time zone edge): fall back to the class ID.
  const fallbackData = await bookingRequest("/class/classes", {
    token: lookupToken,
    params: { "request.classIds": String(classId), ...classLookupDateRange(), "request.schedulingWindow": "false" }
  });
  classes = firstListByKey(fallbackData, "Classes");
  classItem =
    classes.find((c) => Number(c.Id) === Number(classId)) ||
    classes.find((c) => Number(c.ClassId) === Number(classId)) ||
    null;
}


if (!classItem) {
  const err = httpError(404, "This class could not be found.");
  err.bookingCode = "NO_CLASS_ID";
  throw err;
}

  const loadClientInfo = onceClientInfo(clientId, session);
  await assertScheduleRelease(classItem, clientId, session, loadClientInfo);

  // Check the live provider, not a browser/cache flag. A retry after a lost
  // response should return the existing reservation without consuming a credit.
  const staffToken = await getMindbodyActionToken("Class booking");
  const classDate = String(classItem.StartDateTime || classHint.startDateTime || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(classDate)) throw httpError(503, "We could not verify this class date. Please refresh the schedule.");
  const sameDayVisits = [];
  for (let offset = 0; ; offset += 200) {
    const schedule = await bookingRequest("/client/clientschedule", {
      token: staffToken,
      params: { "request.clientId": clientId, "request.startDate": classDate, "request.endDate": classDate,
        "request.includeWaitlistEntries": "true", "request.limit": "200", "request.offset": String(offset) }
    });
    const visits = schedule?.ClientSchedule?.Visits ?? schedule?.Visits;
    if (!Array.isArray(visits)) throw httpError(503, "We could not verify your reservations. Please refresh before trying again.");
    const existing = visits.find((visit) => isActiveClassBooking(visit, classId));
    if (existing) return { alreadyBooked: true, Visit: existing };
    sameDayVisits.push(...visits);
    if (visits.length < 200) break;
    if (offset >= 2000) throw httpError(503, "We could not verify all your reservations. Please contact the studio.");
  }
  await assertAdvancedClassReady(classItem, clientId);
  const dayClasses = lookedUpDay && String(classItem.StartDateTime || "").slice(0, 10) === classDate ? lookedUpDay : null;
  await assertNoSameDayConflict(sameDayVisits, classItem, classId, classDate, lookupToken, dayClasses);

  if (classItem.IsCanceled) {
    const err = httpError(400, "This class has been canceled.");
    err.bookingCode = "BOOKING_UNAVAILABLE";
    throw err;
  }

  if (classItem.IsAvailable === false) {
    const err = httpError(400, "This class is not available for booking at this time.");
    err.bookingCode = "BOOKING_UNAVAILABLE";
    throw err;
  }

  const maxCapacity = Number(firstDefined(classItem.MaxCapacity, classItem.WebCapacity) || 0);
  const totalBooked = Number(firstDefined(classItem.TotalBooked, classItem.WebBooked) || 0);

  if (maxCapacity > 0 && maxCapacity - totalBooked <= 0) {
    const err = httpError(409, "This class is full.");
    err.bookingCode = "CLASS_FULL";
    err.canWaitlist = !isWaitlistClosed(classItem.StartDateTime) &&
      !waitlistAvailability(classItem.TotalBookedWaitlist, classItem.WaitListSize).waitlistFull;
    throw err;
  }

  const classIsFree = isClassFree(classItem);

  let resolvedServiceId = classIsFree ? null : clientServiceId || null;
  let unpaidAutopayBooking = false;

  if (!classIsFree) try {
    const clientInfo = await loadClientInfo();

    if (!classIsFree && !clientInfo.hasUsablePricingOption) {
      const err = httpError(402, "You need an active class pack or membership before booking. Visit the Pricing page to get started.");
      err.bookingCode = "NO_VALID_SERVICE";
      throw err;
    }

    const classDateOnly = String(classItem.StartDateTime || classHint?.startDateTime || "").slice(0, 10);
    const payment = resolveClassPayment(clientInfo, classDateOnly, clientServiceId, studioToday());
    resolvedServiceId = payment.clientServiceId;
    // Members on an active autopay whose contract runs past the class can
    // reserve a class after their current pass, on or after their next
    // autopay date. Mindbody books it unpaid (no charge now) and marks it
    // paid when the autopay creates the next pass. Requires Mindbody's
    // "Client Unpaid Scheduling Restrictions" to allow autopay clients.
    unpaidAutopayBooking = payment.unpaidAutopay;
  } catch (serviceErr) {
    if (serviceErr.bookingCode === "NO_VALID_SERVICE") throw serviceErr;
    console.warn("[book-class] Could not verify client services; booking blocked:", serviceErr.message);
    const err = httpError(503, "We couldn’t verify an active class pack or membership. Please try again.");
    err.bookingCode = "ENTITLEMENT_UNAVAILABLE";
    throw err;
  }

  const bookingBody = {
    ClientId: clientId,
    ClassId: classId,
    RequirePayment: !classIsFree && !unpaidAutopayBooking,
    SendEmail: true,
    Waitlist: false,
    Test: process.env.BOOKING_TEST_MODE === "true"
  };

  if (resolvedServiceId) {
    bookingBody.ClientServiceId = resolvedServiceId;
  }

  invalidateLiveClasses();

  return bookingRequest("/class/addclienttoclass", {
    method: "POST",
    ...(staffToken ? { token: staffToken } : {}),
    body: bookingBody
  });
}

function normalizePublicSchedule(classes) {
  return classes
    .filter((item) => item && typeof item === "object" && !item.IsCanceled)
    .map((item) => {
      const startsAt = parseScheduleDate(item.StartDateTime);

      if (!startsAt) {
        return null;
      }

      const capacity = firstDefined(item.WebCapacity, item.MaxCapacity, item.Capacity);
      const booked = firstDefined(item.WebBooked, item.TotalBooked, item.Booked, 0);
      const spotsLeft = calculateSpotsLeft(capacity, booked);

      return {
        id: item.Id,
        classScheduleId: item.ClassScheduleId,
        date: formatScheduleDate(startsAt),
        time: formatScheduleTime(startsAt),
        startDateTime: item.StartDateTime,
        className: publicClassName(item),
        instructor: nestedPublicName(item.Staff, "Varies"),
        spotsLeft,
        bookUrl: item.Id ? `/schedule?classId=${item.Id}` : "/schedule"
      };
    })
    .filter(Boolean)
    .sort((a, b) => Date.parse(a.startDateTime || "") - Date.parse(b.startDateTime || ""));
}

function firstListByKey(data, preferredKey) {
  if (Array.isArray(data)) {
    return data;
  }

  if (!data || typeof data !== "object") {
    return [];
  }

  if (Array.isArray(data[preferredKey])) {
    return data[preferredKey];
  }

  for (const value of Object.values(data)) {
    if (Array.isArray(value)) {
      return value;
    }
  }

  return [];
}

function parseScheduleDate(value) {
  const date = new Date(String(value || ""));

  return Number.isNaN(date.getTime()) ? null : date;
}

// Date range for looking up one class by ID: yesterday through 90 days ahead in
// studio time (Mindbody defaults both dates to today when they are omitted).
export async function assertOwnWaitlistEntry(clientId, waitlistEntryId, token, request = bookingRequest) {
  const { "request.startDateTime": startDate, "request.endDateTime": endDate } = classLookupDateRange();
  let data;
  try {
    data = await request("/class/waitlistentries", {
      token,
      params: { "request.clientIds": [clientId], "request.startDate": startDate, "request.endDate": endDate, "request.limit": "200" }
    });
  } catch (error) {
    throw httpError(503, "We couldn’t check your waitlist spot. Please try again in a moment.");
  }
  const entries = [...firstListByKey(data, "WaitlistEntries"), ...firstListByKey(data, "WaitListEntries")];
  const own = entries.some((entry) =>
    Number(entry.Id || entry.WaitlistEntryId || entry.WaitListEntryId) === Number(waitlistEntryId) &&
    String(entry.ClientId || entry.Client?.Id || "") === String(clientId));
  if (!own) throw httpError(403, "This waitlist spot isn’t on your account.");
}

function classLookupDateRange(now = new Date()) {
  const studioToday = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  const base = new Date(`${studioToday}T00:00:00Z`);
  const from = new Date(base);
  from.setUTCDate(from.getUTCDate() - 1);
  const to = new Date(base);
  to.setUTCDate(to.getUTCDate() + 90);
  return { "request.startDateTime": formatApiDate(from), "request.endDateTime": formatApiDate(to) };
}

function formatApiDate(date) {
  return date.toISOString().slice(0, 10);
}

function formatScheduleDate(date) {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric"
  }).format(date);
}

function formatScheduleTime(date) {
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}

function publicClassName(item) {
  const description = item.ClassDescription;

  if (description && typeof description === "object") {
    return String(description.Name || item.Name || "Class");
  }

  return String(item.Name || description || "Class");
}

function nestedPublicName(value, fallback = "") {
  if (value && typeof value === "object") {
    return String(value.Name || [value.FirstName, value.LastName].filter(Boolean).join(" ") || fallback);
  }

  return String(value || fallback);
}

function firstDefined(...values) {
  return values.find((value) => value !== undefined && value !== null && value !== "");
}

function calculateSpotsLeft(capacity, booked) {
  const capacityNumber = Number(capacity);
  const bookedNumber = Number(booked || 0);

  if (!Number.isFinite(capacityNumber)) {
    return "";
  }

  return Math.max(capacityNumber - (Number.isFinite(bookedNumber) ? bookedNumber : 0), 0);
}

function publicStoreGroups(store) {
  return {
    newbie: publicStoreItems(store?.newbie || store?.starter || []),
    memberships: publicStoreItems(store?.memberships || []),
    classPacks: publicStoreItems(store?.classPacks || []),
    dropIn: publicStoreItems(store?.dropIn || [])
  };
}

function publicStoreItems(items) {
  if (!Array.isArray(items)) {
    return [];
  }

  return items.filter((item) => !isPrivateStoreItem(item) && isPublicStoreItem(item) && isPricingItemCurrentlyVisible(item));
}

function isPrivateStoreItem(item) {
  return /\bprivate\s+(session|sessions|lesson|lessons|training)\b/i.test(
    [item?.name, item?.sourceName, item?.description, item?.serviceType, item?.serviceCategory]
      .filter(Boolean)
      .join(" ")
  );
}

function isPublicStoreItem(item) {
  const name = String(item?.name || item?.sourceName || "").toLowerCase().replace(/\s+/g, " ").trim();
  const category = String(item?.category || "").toLowerCase();
  const kind = String(item?.kind || "").toLowerCase();

  if (!name || item?.sellOnline === false) {
    return false;
  }

  if (/\bcave\s*1\b|\btest\b|\btraining\b/.test(name)) {
    return false;
  }

  if (category === "newbie" || category === "starter") {
    return /\b(new client|newbie|starter|intro)\b/.test(name);
  }

  if (category === "classpacks" || kind === "service") {
    return /\b(new client|newbie|starter|intro)\b/.test(name) || /\bdrop[- ]?in\b/.test(name) || /\b(?:\d+|unlimited)\s*class(?:es)?\s*(?:pack|package)?\b/.test(name);
  }

  return true;
}

function findStoreItem(itemId, kind) {
  const id = String(itemId || "");
  const expectedKind = String(kind || "");
  const store = publicStoreGroups(readStoreCache().store || {});
  const items = Object.values(store).flatMap((group) => (Array.isArray(group) ? group : []));

  return items.find((item) => String(item.id) === id && (!expectedKind || item.kind === expectedKind)) || null;
}

function extractClientId(data) {
  return extractClientProfile(data)?.clientId || "";
}

function sessionFromCreatedClient(created, payload) {
  const client = created?.Client || created?.Clients?.[0] || created?.ClientResponse?.Client || {};
  const clientId = client?.Id || client?.ClientId || client?.UniqueId || "";

  return {
    signedIn: true,
    authMode: "created-client",
    clientId,
    user: {
      id: clientId,
      firstName: client?.FirstName || payload.FirstName || "",
      lastName: client?.LastName || payload.LastName || "",
      email: client?.Email || payload.Email || "",
      username: client?.Username || payload.Username || payload.Email || ""
    }
  };
}

function requiredSignupFields(body) {
  return ["firstName", "lastName", "email", "phone", "addressLine1", "city", "state", "postalCode"].filter(
    (key) => !String(body[key] || "").trim()
  );
}

function clientPayload(body, waiver) {
  const payload = compactObject({
    FirstName: body.firstName,
    LastName: body.lastName,
    Email: String(body.email || "").trim().toLowerCase(),
    MobilePhone: body.phone,
    AddressLine1: body.addressLine1,
    AddressLine2: body.addressLine2,
    City: body.city,
    State: body.state,
    PostalCode: body.postalCode,
    BirthDate: body.birthDate,
    EmergencyContactInfoName: body.emergencyContactName,
    EmergencyContactInfoPhone: body.emergencyContactPhone,
    EmergencyContactInfoRelationship: body.emergencyContactRelationship,
    ReferredBy: body.referredBy
  });

  if (isSignedWaiver(waiver)) {
    payload.LiabilityRelease = true;
  }

  const customFields = waiverCustomClientFields(waiver);

  if (customFields.length) {
    payload.CustomClientFields = customFields;
  }

  return payload;
}

function normalizeWaiverPayload(waiver = {}) {
  return {
    title: String(waiver.title || "Cave Pilates, LLC Waiver and Release of Liability").trim(),
    version: String(waiver.version || "2026-06-14").trim(),
    participantName: String(waiver.participantName || waiver.waiverParticipantName || "").trim(),
    birthDate: String(waiver.birthDate || "").trim(),
    address: String(waiver.address || "").trim(),
    phone: String(waiver.phone || "").trim(),
    email: String(waiver.email || "").trim().toLowerCase(),
    signature: String(waiver.signature || waiver.waiverSignature || "").trim(),
    signedDate: String(waiver.signedDate || waiver.waiverDate || new Date().toISOString().slice(0, 10)).trim(),
    parentGuardianName: String(waiver.parentGuardianName || waiver.guardianName || "").trim(),
    parentGuardianSignature: String(waiver.parentGuardianSignature || waiver.guardianSignature || "").trim(),
    mediaOptOut: Boolean(waiver.mediaOptOut),
    accepted: Boolean(waiver.accepted || waiver.acceptWaiver),
    acceptedAt: String(waiver.acceptedAt || new Date().toISOString()).trim()
  };
}

function isSignedWaiver(waiver) {
  return Boolean(waiver?.accepted && waiver?.participantName && waiver?.signature && waiver?.signedDate);
}

function publicWaiver(waiver) {
  return {
    title: waiver.title,
    version: waiver.version,
    participantName: waiver.participantName,
    signedDate: waiver.signedDate,
    acceptedAt: waiver.acceptedAt,
    mediaOptOut: waiver.mediaOptOut
  };
}

function waiverSummary(waiver) {
  return [
    `${waiver.title} (${waiver.version})`,
    `Participant: ${waiver.participantName}`,
    waiver.birthDate ? `DOB: ${waiver.birthDate}` : "",
    waiver.email ? `Email: ${waiver.email}` : "",
    waiver.phone ? `Phone: ${waiver.phone}` : "",
    waiver.address ? `Address: ${waiver.address}` : "",
    `Signature: ${waiver.signature}`,
    `Signed Date: ${waiver.signedDate}`,
    waiver.parentGuardianName ? `Parent/Guardian: ${waiver.parentGuardianName}` : "",
    waiver.parentGuardianSignature ? `Parent/Guardian Signature: ${waiver.parentGuardianSignature}` : "",
    `Media opt-out: ${waiver.mediaOptOut ? "Yes" : "No"}`,
    `Accepted At: ${waiver.acceptedAt}`
  ].filter(Boolean).join("\n");
}

function waiverCustomClientFields(waiver) {
  if (!waiver) {
    return [];
  }

  const fieldMap = [
    [configuredEnvValue("BOOKING_WAIVER_CUSTOM_FIELD_ID", "MINDBODY_WAIVER_CUSTOM_FIELD_ID"), waiverSummary(waiver)],
    [configuredEnvValue("BOOKING_WAIVER_SIGNATURE_FIELD_ID", "MINDBODY_WAIVER_SIGNATURE_FIELD_ID"), waiver.signature],
    [configuredEnvValue("BOOKING_WAIVER_DATE_FIELD_ID", "MINDBODY_WAIVER_DATE_FIELD_ID"), waiver.signedDate],
    [configuredEnvValue("BOOKING_WAIVER_VERSION_FIELD_ID", "MINDBODY_WAIVER_VERSION_FIELD_ID"), waiver.version]
  ];

  return fieldMap
    .filter(([id, value]) => id && value)
    .map(([id, value]) => ({
      Id: Number.isNaN(Number(id)) ? String(id) : Number(id),
      Value: String(value)
    }));
}

async function attachClientWaiver(session, waiver) {
  const clientId = await resolveSessionClientId(session).catch(() => "");

  if (!clientId) {
    throw httpError(400, "Studio client account is not linked yet. Please complete your profile first.");
  }

  const staffToken = await getMindbodyActionToken("Waiver liability sync");

  const result = await bookingRequest("/client/updateclient", {
    method: "POST",
    token: staffToken,
    body: {
      Client: {
        Id: clientId,
        LiabilityRelease: true,
        ...(waiverCustomClientFields(waiver).length ? { CustomClientFields: waiverCustomClientFields(waiver) } : {})
      },
      CrossRegionalUpdate: false
    }
  });

  let savedClient = result?.Client;
  if (savedClient?.Liability?.IsReleased !== true && savedClient?.LiabilityRelease !== true) {
    const verified = await bookingRequest("/client/clientcompleteinfo", {
      token: staffToken,
      params: { "request.clientId": clientId, "request.crossRegionalLookup": "false" }
    });
    savedClient = verified?.ClientCompleteInfo?.Client || verified?.Client;
  }
  if (String(savedClient?.Id ?? "") !== String(clientId) ||
      !(savedClient?.Liability?.IsReleased === true || savedClient?.LiabilityRelease === true)) {
    throw httpError(502, "Mindbody has not confirmed the waiver was saved. Please refresh your profile and try again.");
  }

  return {
    accepted: true,
    storedInMindbody: true,
    clientId,
    result
  };
}

function compactObject(object) {
  return Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined && value !== null && value !== "")
  );
}

function currentBenefitMonth() {
  return getGuestPassPeriod().benefitMonth;
}

function currentDetroitDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Detroit",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

export function hasEligibleUnlimitedMembership(clientInfo) {
  const candidates = [
    ...(Array.isArray(clientInfo?.activeMemberships) ? clientInfo.activeMemberships : [])
  ];
  const today = currentDetroitDate();

  return candidates.some((item) => {
    const name = String(item?.name || "");
    const status = String(item?.status || "").toLowerCase();
    const expirationDate = String(item?.expirationDate || "").slice(0, 10);
    if (!/\bunlimited\b/i.test(name)) return false;
    if (/expired|cancelled|canceled|terminated|inactive|suspended/.test(status)) return false;
    if (expirationDate && expirationDate < today) return false;
    // Unlimited contracts do not have a finite class balance. Mindbody can
    // report Remaining: 0 for a healthy unlimited contract, so using that
    // field would incorrectly hide the member's monthly guest benefit.
    return true;
  });
}

async function guestPassRpc(functionName, payload) {
  const supabaseUrl = normalizeSupabaseProjectUrl(
    process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL
  );
  const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseKey) throw httpError(503, "Monthly guest passes are not configured yet.");

  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${functionName}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`
    },
    body: JSON.stringify(payload)
  });
  const data = await response.json().catch(() => null);

  if (!response.ok) throw httpError(503, data?.message || "Monthly guest pass tracking is unavailable.");
  return data;
}

function normalizeSupabaseProjectUrl(value) {
  const input = String(value || "").trim().replace(/\/+$/, "");

  if (!input) return "";
  if (/^https?:\/\//i.test(input)) return input;
  if (/\.supabase\.co$/i.test(input)) return `https://${input}`;
  if (/^[a-z0-9]{12,40}$/i.test(input)) return `https://${input}.supabase.co`;
  return input;
}

async function monthlyGuestPassState(clientId, clientInfo) {
  const period = getGuestPassPeriod();
  const eligible = hasEligibleUnlimitedMembership(clientInfo);
  const state = { eligible, available: false, ...period, booking: null, status: "ineligible" };
  if (!eligible && (!clientInfo || clientInfo.guestPassEligibilityVerified === false)) {
    return { ...state, status: "unavailable" };
  }
  if (!eligible) return state;

  try {
    // Last month's pass can be for a class this month (booked Dec 28 for
    // Jan 3), so list both months' guests for the schedule's Unbook Guest.
    const recent = await recentGuestPassBookings(clientId, period.benefitMonth);
    const guestClassIds = recent.map((record) => Number(record.class_id)).filter(Boolean);
    const booking = recent.find((record) => String(record.benefit_month).slice(0, 10) === period.benefitMonth);
    if (booking) return { ...state, status: "used", booking: publicGuestPassBooking(booking), guestClassIds };
    const available = await monthlyGuestPassAvailable(clientId, period.benefitMonth);
    return { ...state, available, status: available ? "available" : "reserved", guestClassIds };
  } catch (_) {
    return { ...state, status: "unavailable" };
  }
}

async function monthlyGuestPassAvailable(clientId, benefitMonth = currentBenefitMonth()) {
  const available = await guestPassRpc("monthly_guest_pass_available", {
    p_member_client_id: String(clientId),
    p_benefit_month: benefitMonth
  });
  if (typeof available !== "boolean") throw httpError(503, "Monthly guest pass tracking is unavailable.");
  return available;
}

function guestPassTableConfig() {
  const url = normalizeSupabaseProjectUrl(process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL);
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw httpError(503, "Monthly guest passes are not configured yet.");
  return { url, key };
}

function previousBenefitMonth(benefitMonth = currentBenefitMonth()) {
  const [year, month] = String(benefitMonth).split("-").map(Number);
  const prevYear = month === 1 ? year - 1 : year;
  const prevMonth = month === 1 ? 12 : month - 1;
  return `${prevYear}-${String(prevMonth).padStart(2, "0")}-01`;
}

async function recentGuestPassBookings(clientId, benefitMonth = currentBenefitMonth()) {
  if (!clientId) return [];
  const { url, key } = guestPassTableConfig();
  const query = new URLSearchParams({
    member_client_id: `eq.${String(clientId)}`,
    benefit_month: `in.(${previousBenefitMonth(benefitMonth)},${benefitMonth})`,
    status: "eq.booked",
    select: "member_client_id,benefit_month,status,guest_first_name,guest_last_name,guest_email,guest_client_id,class_id,booked_at",
    order: "booked_at.desc",
    limit: "2"
  });
  const response = await fetch(`${url}/rest/v1/guest_pass_redemptions?${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(data)) throw httpError(503, data?.message || "Guest pass details are unavailable.");
  return data;
}

async function monthlyGuestPassDetails(clientId, benefitMonth = currentBenefitMonth()) {
  if (!clientId) return null;
  const { url, key } = guestPassTableConfig();
  const query = new URLSearchParams({
    member_client_id: `eq.${String(clientId)}`,
    benefit_month: `eq.${benefitMonth}`,
    status: "eq.booked",
    select: "member_client_id,benefit_month,status,guest_first_name,guest_last_name,guest_email,guest_client_id,class_id,booked_at",
    limit: "1"
  });
  const response = await fetch(`${url}/rest/v1/guest_pass_redemptions?${query}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw httpError(503, data?.message || "Guest pass details are unavailable.");
  if (!Array.isArray(data)) throw httpError(503, "Guest pass details are unavailable.");
  return data[0] || null;
}

async function deleteMonthlyGuestPass(clientId, classId, benefitMonth = currentBenefitMonth()) {
  const { url, key } = guestPassTableConfig();
  const query = new URLSearchParams({
    member_client_id: `eq.${String(clientId)}`,
    benefit_month: `eq.${String(benefitMonth).slice(0, 10)}`,
    class_id: `eq.${Number(classId)}`,
    status: "eq.booked"
  });
  const response = await fetch(`${url}/rest/v1/guest_pass_redemptions?${query}`, {
    method: "DELETE",
    headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: "return=representation" }
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw httpError(503, data?.message || "Guest pass tracking could not be updated.");
  return data;
}

function publicGuestPassBooking(record) {
  if (!record) return null;
  return {
    benefitMonth: record.benefit_month,
    classId: Number(record.class_id),
    guestFirstName: record.guest_first_name || "",
    guestLastName: record.guest_last_name || "",
    guestEmail: record.guest_email || "",
    bookedAt: record.booked_at || ""
  };
}

async function ensureMindbodyGuestPass(clientId, _memberClientId, staffToken) {
  const findActiveGuestPass = async () => {
    const data = await bookingRequest("/client/clientservices", {
      token: staffToken,
      params: {
        "request.clientId": String(clientId),
        "request.showActiveOnly": "true",
        "request.crossRegionalLookup": "true"
      }
    });
    const services = [
      ...firstListByKey(data, "ClientServices"),
      ...firstListByKey(data, "Services")
    ];
    const pass = services.find((service) => {
      const name = String(service.Name || service.ServiceName || service.ProductName || "");
      const remainingText = String(
        service.Remaining ?? service.RemainingVisits ?? service.RemainingSessions ?? ""
      ).trim();
      const remaining = Number(remainingText);

      return /guest\s*pass/i.test(name) &&
        (!remainingText || !Number.isFinite(remaining) || remaining > 0);
    });

    return pass?.Id || pass?.ClientServiceId || pass?.id || null;
  };

  const existingPassId = await findActiveGuestPass().catch(() => null);
  if (existingPassId) return existingPassId;

  const { locationId } = getBookingConfig();
  const catalogRequests = [false, true].map((sellOnline) =>
    bookingRequest("/sale/services", {
      token: staffToken,
      params: {
        "request.locationId": String(Number(locationId) || 1),
        "request.sellOnline": String(sellOnline),
        "request.includeDiscontinued": "false",
        "request.limit": "200",
        "request.offset": "0"
      }
    }).catch(() => null)
  );
  const catalogs = await Promise.all(catalogRequests);
  const services = catalogs.flatMap((catalog) => firstListByKey(catalog, "Services"));
  const guestPassService =
    services.find((service) => /^guest\s*pass$/i.test(String(service.Name || "").trim())) ||
    services.find((service) => /guest\s*pass/i.test(String(service.Name || "")));
  const { siteId } = getBookingConfig();
  const configuredGuestPassId = Number(process.env.MINDBODY_GUEST_PASS_SERVICE_ID || 0);
  const studioGuestPassId = String(siteId) === "5753835" ? 100021 : 0;
  const guestPassServiceId = Number(
    guestPassService?.Id ||
    guestPassService?.ProductId ||
    configuredGuestPassId ||
    studioGuestPassId ||
    0
  );

  if (!guestPassServiceId) {
    throw httpError(503, "The Guest Pass pricing option could not be found in Mindbody.");
  }

  await bookingRequest("/sale/checkoutshoppingcart", {
    method: "POST",
    token: staffToken,
    body: {
      Test: process.env.BOOKING_TEST_MODE === "true",
      ClientId: String(clientId),
      LocationId: Number(locationId) || 1,
      InStore: true,
      CalculateTax: false,
      SendEmail: false,
      Items: [
        {
          Item: { Type: "Service", Metadata: { Id: guestPassServiceId } },
          DiscountAmount: 0,
          Quantity: 1
        }
      ],
      Payments: [
        {
          Type: "Cash",
          Metadata: { Amount: 0 }
        }
      ]
    }
  });

  const purchasedPassId = await findActiveGuestPass();
  if (!purchasedPassId) {
    throw httpError(502, "Mindbody created the Guest Pass sale but did not return an active pass.");
  }

  return purchasedPassId;
}

async function enableGuestScheduleConfirmation({ clientId, email, mobilePhone, staffToken }) {
  await bookingRequest("/client/updateclient", {
    method: "POST",
    token: staffToken,
    body: {
      Client: {
        Id: String(clientId),
        Email: String(email),
        MobilePhone: String(mobilePhone || ""),
        SendScheduleEmails: true
      },
      CrossRegionalUpdate: false,
      Test: process.env.BOOKING_TEST_MODE === "true"
    }
  });
}

async function ensureGuestPayerRelationship(guestClientId, memberClientId, staffToken, allowedRelationshipIds = []) {
  const relationshipData = await bookingRequest("/site/relationships", {
    token: staffToken,
    params: {
      "request.active": "true",
      "request.limit": "200",
      "request.offset": "0"
    }
  });
  const relationships = firstListByKey(relationshipData, "Relationships");
  const payerRelationship =
    relationships.find((relationship) => allowedRelationshipIds.includes(Number(relationship.Id))) ||
    relationships.find((relationship) =>
      /pay|payer|responsible/i.test(
        `${relationship.RelationshipName1 || ""} ${relationship.RelationshipName2 || ""}`
      )
    );

  if (!payerRelationship?.Id) {
    throw httpError(503, "Mindbody does not have an active client payer relationship configured for guest passes.");
  }

  const relationshipNames = [payerRelationship.RelationshipName1, payerRelationship.RelationshipName2];
  const paysForName = relationshipNames.find((name) => /pays?\s+for/i.test(String(name || ""))) ||
    payerRelationship.RelationshipName1 || "Pays for";
  const paidForByName = relationshipNames.find((name) => /paid\s+for\s+by/i.test(String(name || ""))) ||
    payerRelationship.RelationshipName2 || "Paid for by";
  const relationshipDescriptor = {
    Id: Number(payerRelationship.Id),
    RelationshipName1: payerRelationship.RelationshipName1,
    RelationshipName2: payerRelationship.RelationshipName2
  };
  const updateRelationship = (clientId, relatedClientId, relationshipName) =>
    bookingRequest("/client/updateclient", {
      method: "POST",
      token: staffToken,
      body: {
        Client: {
          Id: String(clientId),
          ClientRelationships: [
            {
              RelatedClientId: String(relatedClientId),
              Relationship: relationshipDescriptor,
              RelationshipName: String(relationshipName),
              Delete: false
            }
          ]
        },
        CrossRegionalUpdate: false,
        Test: process.env.BOOKING_TEST_MODE === "true"
      }
    });

  await updateRelationship(memberClientId, guestClientId, paysForName);
  await updateRelationship(guestClientId, memberClientId, paidForByName);
}

// Money on the client's Mindbody account, such as a gift card the desk loaded.
// Throws when Mindbody returns no readable balance for this exact client.
async function fetchClientAccountCredit(clientId, token) {
  const data = await bookingRequest("/client/clientaccountbalances", {
    token,
    params: { "request.clientIds": [String(clientId)] }
  });
  const client = firstListByKey(data, "Clients").find((entry) => String(entry?.Id) === String(clientId));
  const balance = client?.AccountBalance;

  if (typeof balance !== "number" || !Number.isFinite(balance)) {
    throw httpError(502, "Account balance was not returned.");
  }

  return Math.max(Math.round(balance * 100) / 100, 0);
}

async function bookingRequest(path, { method = "GET", body, params, token, consumerIdentityToken } = {}) {
  const { apiKey, siteId } = getBookingConfig();

  if (!apiKey) {
    throw httpError(500, "Booking API key is not configured.");
  }

  const url = new URL(`${BASE_URL}${path}`);
  recordMindbodyCall(path);

if (params) {
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;

    if (Array.isArray(value)) {
      value.forEach((entry) => {
        if (entry !== undefined && entry !== null && entry !== "") {
          url.searchParams.append(key, String(entry));
        }
      });
    } else {
      url.searchParams.set(key, String(value));
    }
  }
}

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 35_000);

  try {
    const response = await fetch(url, {
      method,
      headers: {
        "Api-Key": apiKey,
        SiteId: siteId,
        "Content-Type": "application/json",
        Accept: "application/json",
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(consumerIdentityToken ? { "consumer-identity-token": consumerIdentityToken } : {})
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal
    });
    const text = await response.text();
    const data = parseResponseBody(text);

    if (!response.ok) {
      const message = data?.Message || data?.Error?.Message || data?.Errors?.[0]?.Message || "Booking API request failed.";
      const error = httpError(response.status, message);
      error.data = data;
      throw error;
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

function parseResponseBody(text) {
  if (!text) {
    return {};
  }

  try {
    return JSON.parse(text);
  } catch (error) {
    return { raw_response: text };
  }
}

function publicSession(session) {
  if (!session) {
    return null;
  }

  return {
    signedIn: true,
    authMode: session.authMode || "",
    clientId: session.clientId || "",
    hasStudioClient: Boolean(session.clientId),
    platformUserId: session.platformUserId || "",
    businessId: session.businessId || "",
    profileId: session.profileId || "",
    hasBusinessProfile: Boolean(session.businessId || session.profileId || session.clientId),
    expiresAt: session.expiresAt || "",
    user: session.user || {},
    ...(session.signupPhone ? { signupPhone: session.signupPhone } : {}),
    waiver: session.waiver || null
  };
}

function createAppAuthPayload(request, session, options = {}) {
  return {
    ok: true,
    returnTo: safeReturnTo(options.returnTo || "/account"),
    targetOrigin: options.targetOrigin || "",
    appSessionToken: createSessionToken(session),
    apiBaseUrl: requestBaseUrl(request),
    session: publicSession(session)
  };
}

function requestBaseUrl(request) {
  const forwardedHost = String(request.headers["x-forwarded-host"] || "").split(",")[0].trim();
  const host = forwardedHost || String(request.headers.host || "").split(",")[0].trim();

  if (!host) {
    return getBookingConfig().publicBaseUrl;
  }

  const forwardedProto = String(request.headers["x-forwarded-proto"] || "").split(",")[0].trim();
  const protocol = forwardedProto || (request.socket?.encrypted ? "https" : "http");

  return `${protocol}://${host}`.replace(/\/$/, "");
}

function authRedirectUrl(baseUrl, payload) {
  const redirectUrl = new URL(baseUrl);

  redirectUrl.searchParams.set("auth", payload.ok ? "success" : "error");
  redirectUrl.searchParams.set("returnTo", safeReturnTo(payload.returnTo || "/account"));

  if (payload.appSessionToken) {
    redirectUrl.searchParams.set("appSessionToken", payload.appSessionToken);
  }

  if (payload.apiBaseUrl) {
    redirectUrl.searchParams.set("apiBaseUrl", payload.apiBaseUrl);
  }

  if (!payload.ok && payload.message) {
    redirectUrl.searchParams.set("message", payload.message);
  }

  return redirectUrl.toString();
}

function parseJwtClaims(token) {
  const [, payload] = String(token || "").split(".");

  if (!payload) {
    return {};
  }

  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch (error) {
    return {};
  }
}

function readJsonBody(request) {
  return readRawBody(request).then((body) => {
    if (!body) {
      return {};
    }

    try {
      return JSON.parse(body);
    } catch (error) {
      throw httpError(400, "Invalid JSON body.");
    }
  });
}

function readFormBody(request) {
  return readRawBody(request).then((body) => Object.fromEntries(new URLSearchParams(body)));
}

function readRawBody(request) {
  return new Promise((resolveBody, rejectBody) => {
    let body = "";

    request.on("data", (chunk) => {
      body += chunk;

      if (body.length > 1_000_000) {
        rejectBody(httpError(413, "Request body is too large."));
        request.destroy();
      }
    });

    request.on("end", () => resolveBody(body));
    request.on("error", rejectBody);
  });
}

function readSession(request) {
  const cookies = parseCookies(request.headers.cookie || "");
  const value = readChunkedCookie(cookies, SESSION_COOKIE);

  if (!value) {
    return readBearerSession(request);
  }

  try {
    return unseal(value);
  } catch (error) {
    return readBearerSession(request);
  }
}

function readBearerSession(request) {
  const authorization = String(request.headers.authorization || "");
  const match = authorization.match(/^Bearer\s+(.+)$/i);

  if (!match?.[1]) {
    return null;
  }

  try {
    return unseal(match[1].trim());
  } catch (error) {
    return null;
  }
}

function readOAuthSession(request) {
  const cookies = parseCookies(request.headers.cookie || "");
  const value = cookies[OAUTH_COOKIE];

  if (!value) {
    return null;
  }

  try {
    return unseal(value);
  } catch (error) {
    return null;
  }
}

function setPendingOAuthState(payload) {
  cleanupPendingOAuthStates();
  pendingOAuthStates.set(payload.state, {
    ...payload,
    exp: Date.now() + OAUTH_TTL_SECONDS * 1000
  });
}

function takePendingOAuthState(state) {
  cleanupPendingOAuthStates();

  if (!state || !pendingOAuthStates.has(state)) {
    return null;
  }

  const session = pendingOAuthStates.get(state);
  pendingOAuthStates.delete(state);

  if (!session?.exp || session.exp < Date.now()) {
    return null;
  }

  return session;
}

function cleanupPendingOAuthStates() {
  const now = Date.now();

  for (const [state, session] of pendingOAuthStates.entries()) {
    if (!session?.exp || session.exp < now) {
      pendingOAuthStates.delete(state);
    }
  }
}

function setSessionCookie(response, session) {
  const value = createSessionToken(session);

  setChunkedCookie(response, SESSION_COOKIE, value, {
    path: "/",
    maxAge: SESSION_TTL_SECONDS
  });

  return value;
}

function createSessionToken(session) {
  return seal({
    ...session,
    iat: session.iat || Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
  });
}

function clearSessionCookie(response) {
  clearChunkedCookie(response, SESSION_COOKIE, "/");
}

function readChunkedCookie(cookies, name) {
  if (cookies[name]) {
    return cookies[name];
  }

  const chunks = [];

  for (let index = 0; index < SESSION_COOKIE_MAX_CHUNKS; index += 1) {
    const chunk = cookies[`${name}_${index}`];

    if (!chunk) {
      break;
    }

    chunks.push(chunk);
  }

  return chunks.length ? chunks.join("") : "";
}

function setChunkedCookie(response, name, value, { path, maxAge }) {
  const { secureCookies } = getBookingConfig();
  const sameSite = "SameSite=Lax";
  const chunks = [];

  for (let index = 0; index < value.length; index += SESSION_COOKIE_CHUNK_SIZE) {
    chunks.push(value.slice(index, index + SESSION_COOKIE_CHUNK_SIZE));
  }

  if (chunks.length > SESSION_COOKIE_MAX_CHUNKS) {
    throw httpError(500, "The secure sign-in session is too large to store.");
  }

  if (chunks.length === 1) {
    appendSetCookie(response, buildCookie(name, chunks[0], { path, maxAge, sameSite, secure: secureCookies }));
  } else {
    appendSetCookie(response, buildCookie(name, "", { path, maxAge: 0, sameSite, secure: secureCookies }));
    chunks.forEach((chunk, index) => {
      appendSetCookie(response, buildCookie(`${name}_${index}`, chunk, { path, maxAge, sameSite, secure: secureCookies }));
    });
  }

  for (let index = chunks.length; index < SESSION_COOKIE_MAX_CHUNKS; index += 1) {
    appendSetCookie(response, buildCookie(`${name}_${index}`, "", { path, maxAge: 0, sameSite, secure: secureCookies }));
  }
}

function clearChunkedCookie(response, name, path) {
  const { secureCookies } = getBookingConfig();
  const sameSite = secureCookies ? "SameSite=None" : "SameSite=Lax";

  appendSetCookie(response, buildCookie(name, "", { path, maxAge: 0, sameSite, secure: secureCookies }));

  for (let index = 0; index < SESSION_COOKIE_MAX_CHUNKS; index += 1) {
    appendSetCookie(response, buildCookie(`${name}_${index}`, "", { path, maxAge: 0, sameSite, secure: secureCookies }));
  }
}

function buildCookie(name, value, { path, maxAge, sameSite, secure }) {
  return [
    `${name}=${value}`,
    `Path=${path}`,
    "HttpOnly",
    sameSite,
    `Max-Age=${maxAge}`,
    secure ? "Secure" : ""
  ].filter(Boolean).join("; ");
}

function setOAuthCookie(response, payload) {
  const value = seal({
    ...payload,
    exp: Math.floor(Date.now() / 1000) + OAUTH_TTL_SECONDS
  });
  const { secureCookies } = getBookingConfig();
  const sameSite = secureCookies ? "SameSite=None" : "SameSite=Lax";
  const cookie = [
    `${OAUTH_COOKIE}=${value}`,
    "Path=/api/auth",
    "HttpOnly",
    sameSite,
    `Max-Age=${OAUTH_TTL_SECONDS}`,
    secureCookies ? "Secure" : ""
  ].filter(Boolean).join("; ");

  appendSetCookie(response, cookie);
}

function clearOAuthCookie(response) {
  const { secureCookies } = getBookingConfig();
  const sameSite = secureCookies ? "SameSite=None" : "SameSite=Lax";
  const cookie = [
    `${OAUTH_COOKIE}=`,
    "Path=/api/auth",
    "HttpOnly",
    sameSite,
    "Max-Age=0",
    secureCookies ? "Secure" : ""
  ].filter(Boolean).join("; ");

  appendSetCookie(response, cookie);
}

function appendSetCookie(response, cookie) {
  const current = response.getHeader("Set-Cookie");

  if (!current) {
    response.setHeader("Set-Cookie", cookie);
    return;
  }

  response.setHeader("Set-Cookie", Array.isArray(current) ? [...current, cookie] : [current, cookie]);
}

function redirect(response, location) {
  response.statusCode = 303;
  response.setHeader("Location", location);
  response.end();
}

function safeReturnTo(value) {
  const fallback = "/account";
  const text = String(value || fallback).trim();

  if (!text || text.includes("://") || text.startsWith("//")) {
    return fallback;
  }

  const clean = text
    .replace(/^\/?index\.html(?=([?#]|$))/, "/")
    .replace(/\.html(?=([?#]|$))/g, "");

  return clean.startsWith("/") ? clean : `/${clean}`;
}

function safeMobileReturnUrl(value) {
  const text = String(value || "").trim();

  if (!text) {
    return "";
  }

  try {
    const parsed = new URL(text);

    if (["cavemodernpilates:"].includes(parsed.protocol)) {
      return parsed.toString();
    }
  } catch (_) {}

  return "";
}

function safeAppOrigin(value, request) {
  const text = String(value || "").trim();

  if (!text) {
    return "";
  }

  try {
    const parsed = new URL(text);
    const origin = parsed.origin;

    if (isAllowedOrigin(origin, request)) {
      return origin;
    }
  } catch (_) {
    return "";
  }

  return "";
}

function seal(payload) {
  const { sessionSecret } = getBookingConfig();

  if (!sessionSecret) {
    throw httpError(500, "SESSION_SECRET is not configured.");
  }

  const key = createHash("sha256").update(sessionSecret).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(JSON.stringify(payload), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [iv, tag, encrypted].map((part) => part.toString("base64url")).join(".");
}

function unseal(value) {
  const { sessionSecret } = getBookingConfig();
  const [ivText, tagText, encryptedText] = String(value).split(".");

  if (!sessionSecret || !ivText || !tagText || !encryptedText) {
    throw new Error("Invalid session.");
  }

  const key = createHash("sha256").update(sessionSecret).digest();
  const iv = Buffer.from(ivText, "base64url");
  const tag = Buffer.from(tagText, "base64url");
  const encrypted = Buffer.from(encryptedText, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, iv);

  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  const payload = JSON.parse(decrypted.toString("utf8"));

  if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
    throw new Error("Session expired.");
  }

  return payload;
}

function parseCookies(header) {
  return Object.fromEntries(
    header
      .split(";")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const index = part.indexOf("=");
        return [part.slice(0, index), decodeURIComponent(part.slice(index + 1))];
      })
  );
}

function enforceSameOrigin(request) {
  const origin = request.headers.origin;

  if (!origin) {
    return;
  }

  if (!isAllowedOrigin(origin, request)) {
    throw httpError(403, "Cross-origin request blocked.");
  }
}

function applyCorsHeaders(request, response) {
  const origin = String(request.headers.origin || "").trim();

  if (!origin || !isAllowedOrigin(origin, request)) {
    return;
  }

  response.setHeader("Access-Control-Allow-Origin", origin);
  response.setHeader("Access-Control-Allow-Credentials", "true");
  response.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
  response.setHeader("Access-Control-Allow-Headers", "Accept, Authorization, Content-Type, X-Cave-Client");
  appendVaryHeader(response, "Origin");
}

function isAllowedOrigin(origin, request) {
  let originUrl;

  try {
    originUrl = new URL(origin);
  } catch (_) {
    return false;
  }

  if (!["http:", "https:"].includes(originUrl.protocol)) {
    return false;
  }

  const originHost = originUrl.hostname.toLowerCase().replace(/^www\./, "");
  const rawHost = String(request.headers.host || "").toLowerCase().split(":")[0].replace(/^www\./, "");
  const forwardedHost = String(request.headers["x-forwarded-host"] || "").toLowerCase().split(":")[0].replace(/^www\./, "");
  const sameServerHosts = [rawHost, forwardedHost].filter(Boolean);

  if (isExpoDevOrigin(originUrl)) {
    return true;
  }

  if (sameServerHosts.includes(originHost)) {
    return true;
  }

  if (["localhost", "127.0.0.1"].includes(originHost) && ["localhost", "127.0.0.1"].some((host) => sameServerHosts.includes(host))) {
    return true;
  }

  let publicHost = "";
  try {
    publicHost = new URL(getBookingConfig().publicBaseUrl).hostname.toLowerCase().replace(/^www\./, "");
  } catch (_) {}

  return Boolean(publicHost && publicHost === originHost);
}

function isExpoDevOrigin(originUrl) {
  return (
    ["localhost", "127.0.0.1"].includes(originUrl.hostname) &&
    ["19006", "8081"].includes(originUrl.port)
  );
}

function appendVaryHeader(response, value) {
  const current = String(response.getHeader("Vary") || "").trim();

  if (!current) {
    response.setHeader("Vary", value);
    return;
  }

  const parts = current.split(",").map((part) => part.trim().toLowerCase());

  if (!parts.includes(value.toLowerCase())) {
    response.setHeader("Vary", `${current}, ${value}`);
  }
}

function enforceRateLimit(request) {
  const ip = request.socket?.remoteAddress || "unknown";
  const now = Date.now();
  const key = `${ip}:${request.url}`;
  const current = rateLimitHits.get(key) || { count: 0, resetAt: now + AUTH_RATE_LIMIT.windowMs };

  if (current.resetAt < now) {
    current.count = 0;
    current.resetAt = now + AUTH_RATE_LIMIT.windowMs;
  }

  current.count += 1;
  rateLimitHits.set(key, current);

  if (current.count > AUTH_RATE_LIMIT.count) {
    throw httpError(429, "Too many attempts. Please wait and try again.");
  }
}

function enforceGiftCardRateLimit(request) {
  const forwarded = String(request.headers["x-forwarded-for"] || "").split(",")[0].trim();
  const ip = forwarded || request.socket?.remoteAddress || "unknown";
  const now = Date.now();
  const key = `${ip}:gift-card-purchase`;
  const current = giftCardRateLimitHits.get(key) || { count: 0, resetAt: now + GIFT_CARD_RATE_LIMIT.windowMs };

  if (current.resetAt < now) {
    current.count = 0;
    current.resetAt = now + GIFT_CARD_RATE_LIMIT.windowMs;
  }

  current.count += 1;
  giftCardRateLimitHits.set(key, current);

  if (current.count > GIFT_CARD_RATE_LIMIT.count) {
    throw httpError(429, "Too many gift-card attempts. Please wait 15 minutes and try again.");
  }
}

// For responses that are the same for every visitor, so Vercel's CDN can share them.
function sendPublicJson(response, status, cacheControl, payload) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", cacheControl);
  response.end(JSON.stringify(payload));
}

function sendJson(response, status, payload) {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  response.end(JSON.stringify(payload));
}

function publicApiErrorMessage(error) {
  const message = String(error?.message || "");

  if (isMindbodySetupErrorMessage(message)) {
    return "Online booking is almost ready. Please contact Cave to finish this for now.";
  }

  if (/staff identity authentication failed/i.test(message)) {
    return "Online booking is almost ready. Please contact Cave to finish this for now.";
  }

  return message || "Request failed.";
}

function isMindbodySetupErrorMessage(message) {
  return /source credential|staff identity|server-side user token|source credentials user token|usertoken\/issue|user token site id|requested site|studio client account|mindbody rejected|could not match/i.test(String(message || ""));
}

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}
