// Website activity for Klaviyo's automatic emails and texts. klaviyo.js is
// loaded in index.html and memberships.html, the only pages that need it.
// These calls never change email or text consent, and a blocked or missing
// script must never affect the page or a checkout.

const viewedBy = new Set();

function identify(klaviyo, email) {
  const address = String(email || "").trim().toLowerCase();
  if (!address.includes("@")) return Promise.resolve();
  return Promise.resolve(klaviyo.identify({ email: address }));
}

function send(name, properties, email) {
  try {
    const klaviyo = globalThis.window?.klaviyo;
    if (typeof klaviyo?.identify !== "function" || typeof klaviyo?.track !== "function") return;
    // Wait for identify, so the activity lands on the signed-in client. If it
    // fails, skip the activity rather than risk recording it on someone else.
    identify(klaviyo, email).then(() => klaviyo.track(name, properties)).catch(() => {});
  } catch { /* Marketing activity must never disrupt the site. */ }
}

// Takes the client session. A signed-in client without an email is skipped:
// the browser may still be remembered as someone else.
function sessionEmail(session) {
  return String(session?.user?.email || "").trim().toLowerCase();
}

// Once per page visit, and again only if the client signs in on the page. A
// failed session refresh looks like a sign-out, so it never sends again.
export function trackViewedMemberships(session) {
  const email = sessionEmail(session);
  if ((session?.signedIn && !email) || viewedBy.has(email) || (!email && viewedBy.size)) return;
  viewedBy.add(email);
  send("Viewed Memberships", { Page: "/memberships" }, email);
}

// Sent when the checkout opens, which needs a signed-in client.
export function trackStartedMembershipCheckout(item, session) {
  const email = sessionEmail(session);
  if (item?.kind !== "contract" || !email) return;
  send("Started Membership Checkout", { Membership: String(item.name || "Membership") }, email);
}
