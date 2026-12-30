// Website activity for Klaviyo's automatic emails and texts. klaviyo.js is
// loaded in index.html. These calls never change email or text consent, and a
// blocked or missing script must never affect the page or a checkout.

let viewedKey = "";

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

// Once per page visit, and again only if the client signs in on the page.
export function trackViewedMemberships(email) {
  const key = String(email || "").trim().toLowerCase() || "signed-out";
  if (viewedKey === key) return;
  viewedKey = key;
  send("Viewed Memberships", { Page: "/memberships" }, email);
}

export function trackStartedMembershipCheckout(item, email) {
  if (item?.kind !== "contract") return;
  send("Started Membership Checkout", { Membership: String(item.name || "Membership") }, email);
}
