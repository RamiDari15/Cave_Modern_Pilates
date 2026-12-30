import blackFridayBubble from "../assets/black-friday-bubble-source.png";
import blackFridayImage from "../assets/black-friday-sale.png";
import BlackFridayPage from "./BlackFridayPage.jsx";
import { splitAccountCredit } from "./accountCredit.js";
import { BlackFridayCategoryCallout, BlackFridayCompactBand, BlackFridayHomeBand } from "./BlackFridayPromo.jsx";
import { isClassVisible } from "./scheduleVisibility.js";
import { cancelConfirmCopy } from "./cancelConfirm.js";
import { detectInAppBrowser, externalBrowserUrl, mindbodyPricingOptionUrl } from "./inAppBrowser.js";
import newbieSquare from "../assets/category-newbie-square.png";
import membershipSquare from "../assets/category-memberships-square.png";
import packsSquare from "../assets/category-class-packs-square.png";
import dropInSquare from "../assets/category-drop-in-square.png";
import caveAppHome from "../assets/cave-app-home-current.jpg";
import { ClassTypes, PrenatalPostnatal } from "./MethodPages.jsx";
import CaveMethod from "./CaveMethod.jsx";
import { ADVANCED_CLASS_LABEL, ADVANCED_CLASS_LOCKED, isAdvancedClassName } from "./advancedClass.js";
import { isTwoWeekUnlimitedIntro, selectNewClientIntro } from "./newClientOffer.js";
import { isEarlyClass, isWaitlistClosed, waitlistAvailability } from "./waitlist.js";
import { createBookingGuard } from "./bookingGuard";
import { readScheduleRequest, scheduleSignInHref, waitlistReturnStep } from "./scheduleSignIn.js";
import React, { useEffect, useId, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { createPortal } from "react-dom";
import { Clock, UserRound, Bot, CalendarDays, ChevronLeft, ChevronRight, Gift, Instagram, Menu, MessageCircle, Minus, Plus, Search, Send, X } from "lucide-react";
import { FALLBACK_CACHE } from "./studioCache";
import { CLASS_SWITCH_POLICY, LATE_ARRIVAL_POLICY, LATE_CANCEL_POLICY, NO_SHOW_POLICY, NO_SHOW_POLICY_PARAGRAPHS } from "./studioPolicies";
import { MOBILE_PHONE_ERROR, normalizeMobilePhone } from "./phone";
import { getGuestPassPeriod, guestBookingBlockReason } from "./guestPass";
import { watchGuestPassRenewal } from "./guestPassRefresh";
import { isMemberEarlyReleaseWindow } from "./scheduleRelease.js";
import { NewYearAnnouncement, NewYearHomeBand, NewYearMembershipIntro, money, newYearBilling, newYearOffers, withoutNewYearOffer } from "./NewYearPromo.jsx";
import { NEW_YEAR_PERCENT_OFF, NEW_YEAR_WINDOW, hasNewYearOffer, isNewYearOfferActive, BLACK_FRIDAY_WINDOW, isBlackFridayOffer, isBlackFridaySaleActive, isBlackFridayVisible, isBackToSchoolPromotionActive, isPricingItemCurrentlyVisible, isOctoberBuyThreeGetOnePackage, withoutOctoberBuyThreeGetOnePackage } from "./promotionWindows";
import {
  getCaveUpdatesPreferences,
  normalizeKlaviyoPhone,
  rememberCaveUpdatesPrompt,
  rememberCaveUpdatesSubscription,
  shouldShowCaveUpdatesPrompt,
  subscribeToCaveUpdates,
  subscribeToCaveTexts
} from "./klaviyoSignup";
import {
  initTracking,
  newTrackingEventId,
  trackContact,
  trackInitiateCheckout,
  trackLead,
  trackConversionReceipt,
  trackPageView,
} from "./tracking";
import { trackStartedMembershipCheckout, trackViewedMemberships } from "./klaviyoEvents.js";
import { startVercelAnalytics } from "./vercelAnalytics.js";
import octoberOfferImage from "../assets/cave-october-buy3-get1.png";
import homeHeroPoster from "../assets/cave-home-hero.jpeg";
import homeHeroVideo from "../assets/cave-home-hero-video.mp4";
import cozyCarePartnerLogo from "../assets/local-partner-cozycare.svg";
import oxygenPartnerLogo from "../assets/local-partner-oxygen.png";
import stretchLabPartnerLogo from "../assets/local-partner-stretchlab.png";
import qahwaPartnerLogo from "../assets/local-partner-the-qahwa.png";
import houseOfLalaPartnerLogo from "../assets/local-partner-house-of-lala.png";
import "./styles.css";
import { ChallengePage, isChallengeRetired } from "./leaderboard.jsx";
import ClassMilestones from "./ClassMilestones.jsx";

const ROUTES = {
  home: "/",
  meetYourReformer: "/meet-your-reformer",
  challenge: "/challenge",
  pricing: "/pricing",
  newbie: "/newbie",
  memberships: "/memberships",
  classPacks: "/class-packs",
  dropIn: "/drop-in",
  schedule: "/schedule",
  about: "/about",
  contact: "/contact",
  faq: "/faq",
  login: "/login",
  signup: "/signup",
  sms: "/sms",
  join: "/join",
  account: "/account",
  terms: "/terms",
  policies: "/policies"
};

const NAV_ITEMS = [
  { label: "Home", href: ROUTES.home, page: "home" },
  { label: "The Cave Method", href: ROUTES.meetYourReformer, page: "meet-your-reformer" },
  { label: "Cave Countdown", href: ROUTES.challenge, page: "challenge" },
  { label: "Pricing", href: ROUTES.pricing, page: "pricing" },
  { label: "Schedule", href: ROUTES.schedule, page: "schedule" },
  { label: "About Us", href: ROUTES.about, page: "about" },
  { label: "Contact Us", href: ROUTES.contact, page: "contact" },
  { label: "FAQ", href: ROUTES.faq, page: "faq" }
];

const BLACK_FRIDAY_NAV_ITEM = { label: "Black Friday", href: "/black-friday", page: "black-friday", className: "bf-nav-link" };

const FOOTER_LINKS = [
  { label: "About Us", href: ROUTES.about, page: "about" },
  { label: "Contact Us", href: ROUTES.contact, page: "contact" },
  { label: "FAQ", href: ROUTES.faq, page: "faq" },
  { label: "TOS", href: ROUTES.terms, page: "terms" },
  { label: "Policies", href: ROUTES.policies, page: "policies" }
];

const PAGE_TITLES = {
  "black-friday": "Black Friday Deals | Cave Modern Pilates",
  "class-types": "Class Types | Cave Modern Pilates",
  "prenatal-postnatal": "Prenatal & Postnatal | Cave Modern Pilates",
  "meet-your-reformer": "The Cave Method — Meet Your Reformer | Cave Modern Pilates",
  challenge: "The Cave Countdown | Cave Modern Pilates",
  home: "Women's Reformer Pilates in Orland Park | Cave Modern Pilates",
  pricing: "Pilates Pricing in Orland Park | Cave Modern Pilates",
  newbie: "New Client Pilates Offer in Orland Park | Cave Modern Pilates",
  memberships: "Pilates Memberships in Orland Park | Cave Modern Pilates",
  "class-packs": "Pilates Class Packs in Orland Park | Cave Modern Pilates",
  "drop-in": "Drop-In Pilates Class in Orland Park | Cave Modern Pilates",
  schedule: "Orland Park Reformer Pilates Class Schedule | Cave Modern Pilates",
  about: "Women's Pilates Studio in Orland Park | Cave Modern Pilates",
  contact: "Contact Our Orland Park Pilates Studio | Cave Modern Pilates",
  faq: "Pilates Membership & Booking FAQ | Cave Modern Pilates",
  login: "Login | Cave Modern Pilates",
  signup: "Sign Up | Cave Modern Pilates",
  sms: "Cave Text Updates | Cave Modern Pilates",
  join: "Join the Cave List | Cave Modern Pilates",
  account: "Account | Cave Modern Pilates",
  terms: "Terms of Service | Cave Modern Pilates",
  policies: "Studio Policies | Cave Modern Pilates"
};

const PAGE_DESCRIPTIONS = {
  "meet-your-reformer": "Get to know your Cave reformer before your first class.",
  challenge: "Complete 10 reformer classes December 6–20 for the Cave Countdown. Explore the separate members-only leaderboard and prizes.",
  home: "Cave Modern Pilates is a women's Pilates and high-intensity, low-impact fitness studio in Orland Park, near Tinley Park, Palos, Mokena, Homer Glen, and Frankfort.",
  pricing: "Compare Cave Modern Pilates memberships, class packs, drop-ins, and new-client offers at our women's Pilates studio in Orland Park, Illinois.",
  newbie: "Start Pilates in Orland Park with a Cave Modern Pilates new-client offer. Welcoming women from Tinley Park, Palos Hills, Mokena, Homer Glen, and Frankfort.",
  memberships: "Explore women's Pilates memberships at Cave Modern Pilates in Orland Park, including monthly class plans and unlimited membership options.",
  "class-packs": "Buy flexible Pilates class packs at Cave Modern Pilates in Orland Park, serving Tinley Park, Palos, Mokena, Homer Glen, and Frankfort.",
  "drop-in": "Book one drop-in reformer Pilates class at Cave Modern Pilates in Orland Park. No membership or long-term commitment required.",
  schedule: "View and book the Cave Modern Pilates class schedule in Orland Park for modern reformer Pilates and high-intensity, low-impact workouts.",
  about: "Meet Cave Modern Pilates, a women-focused Pilates studio in Orland Park created to build strength, confidence, and community through movement.",
  contact: "Contact Cave Modern Pilates at 31 Orland Square Drive in Orland Park for classes, memberships, private sessions, and studio questions.",
  faq: "Get answers about Cave Modern Pilates classes, memberships, booking, cancellations, guest passes, refunds, and women's studio policies.",
  login: "Sign in to your Cave Modern Pilates account.",
  signup: "Create your Cave Modern Pilates client account and complete the first-class liability waiver.",
  sms: "Sign up for Cave Modern Pilates text updates, class openings, studio news, and occasional offers.",
  join: "Get Cave Modern Pilates class openings, studio news, and special offers by email and text.",
  account: "View your Cave Modern Pilates account, bookings, credits, and memberships.",
  terms: "Read the Cave Modern Pilates terms of service, membership agreement, recurring billing terms, cancellation requirements, and purchase conditions.",
  policies: "Review Cave Modern Pilates studio policies for booking, late cancellations, no-shows, safety, privacy, refunds, and the participant liability waiver."
};

const SITE_URL = "https://www.cavemodernpilates.com";
const SOCIAL_IMAGE_URL = `${SITE_URL}/og-image.jpg`;
const PRIVATE_PAGES = new Set(["login", "signup", "sms", "join", "account"]);
const STUDIO_CACHE_POLL_MS = 60 * 60 * 1000;
const CONTACT_EMAIL = "support@cavemodernpilates.com";
const CONTACT_PHONE = "7085715730";
const CONTACT_PHONE_DISPLAY = "(708) 571-5730";
const INSTAGRAM_URL = "https://www.instagram.com/cavemodernpilates/";
const TIKTOK_URL = "https://www.tiktok.com/@cavemodernpilates";
const SOCIAL_HANDLE = "@cavemodernpilates";
const CAVE_UPDATES_SIGNUP_EVENT = "cave:open-updates-signup";
const CAVE_UPDATES_PREFERENCES_EVENT = "cave:updates-preferences-changed";
const CAVE_UPDATES_NUDGE_DELAY_MS = 15 * 1000;
const CAVE_UPDATES_INITIAL_POPUP_KEY = "cave-updates-initial-popup-shown-at";
const CAVE_UPDATES_INITIAL_POPUP_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
const CAVE_UPDATES_NUDGE_PAGES = new Set([
  "home",
  "pricing",
  "memberships",
  "class-packs",
  "drop-in",
  "schedule",
  "about",
  "contact",
  "faq"
]);
const PRICING_CATEGORIES = [
  {
    key: "newbie",
    page: "newbie",
    href: ROUTES.newbie,
    title: "New Client Offers",
    eyebrow: "First visit"
  },
  {
    key: "dropIn",
    page: "drop-in",
    href: ROUTES.dropIn,
    title: "Drop In",
    eyebrow: "No commitment"
  },
  {
    key: "memberships",
    page: "memberships",
    href: ROUTES.memberships,
    title: "Memberships",
    eyebrow: "Monthly rhythm"
  },
  {
    key: "classPacks",
    page: "class-packs",
    href: ROUTES.classPacks,
    title: "Class Packs",
    eyebrow: "Flexible credits"
  }
];

const PRIVATE_PRICING_OPTIONS = [
  {
    key: "privateSessions",
    title: "Private Sessions",
    description: "Personalized one-on-one Pilates instruction at Cave, with a session shaped around your goals and experience level."
  },
  {
    key: "privateEvents",
    title: "Private Events",
    description: "Celebrate your special occasion the CAVE way. From birthdays and bridal celebrations to corporate wellness events and intimate gatherings, we’ll create a private Pilates experience tailored to you and your guests."
  }
];

const LOCAL_PARTNERS = [
  { name: "CozyCare", logo: cozyCarePartnerLogo, className: "cozycare" },
  { name: "Oxygen Spa and Boutique", logo: oxygenPartnerLogo, className: "oxygen" },
  { name: "StretchLab Orland Park", logo: stretchLabPartnerLogo, className: "stretchlab" },
  { name: "The Qahwa", logo: qahwaPartnerLogo, className: "qahwa" },
  { name: "House of Lala", logo: houseOfLalaPartnerLogo, className: "house-of-lala" }
];

const FAQ_CATEGORIES = ["All", "Getting Started", "Booking", "Memberships", "Purchases", "Studio Policy", "Privacy"];

const FAQ_ITEMS = [
  {
    id: "welcome",
    category: "Getting Started",
    question: "What is Cave Modern Pilates?",
    answer: [
      "Cave Modern Pilates was created to provide a modern, empowering, results-driven fitness experience where movement, strength, and community come together.",
      "Classes are designed to challenge and support all fitness levels through intentional programming, expert instruction, and a focused studio environment."
    ]
  },
  {
    id: "first-class",
    category: "Getting Started",
    question: "Do I need Pilates experience before my first class?",
    answer: [
      "No. Our classes are built to meet you where you are. If you are new, arrive early so the instructor can help you get comfortable with the reformer and studio flow.",
      "If you want extra setup time, a private session can be a good first step."
    ]
  },
  {
    id: "grip-socks",
    category: "Studio Policy",
    question: "Are grip socks required?",
    answer: [
      "Yes. Grip socks are required for the safety and hygiene of everyone in the studio. Barefoot participation is not permitted."
    ]
  },
  {
    id: "cancel-class",
    category: "Booking",
    question: "What is the class cancellation window?",
    answer: [
      "Classes must be canceled at least 12 hours before the scheduled class start time.",
      "Reservations canceled within 12 hours of class start time are considered late cancellations."
    ]
  },
  {
    id: "late-cancel",
    category: "Booking",
    question: "What happens if I late cancel?",
    answer: [
      LATE_CANCEL_POLICY,
      CLASS_SWITCH_POLICY,
      "Unlimited members receive 1 complimentary late-cancellation waiver each month. Unlimited members on a 12-month commitment receive 2 complimentary late-cancellation waivers each month.",
      "Once the monthly waivers have been used, each additional late cancellation will result in a $20 late cancellation fee."
    ]
  },
  {
    id: "no-show",
    category: "Booking",
    question: "What happens if I no-show a class?",
    answer: NO_SHOW_POLICY_PARAGRAPHS
  },
  {
    id: "switch-class",
    category: "Booking",
    question: "Can I switch class times or cancel my original reservation if I get off the waitlist for another class without being charged a late cancellation fee?",
    answer: [
      "No. Switching to a different class time within the 12-hour cancellation window will still result in a $20 late cancellation fee, regardless of whether you booked the new class directly or were moved off a waitlist. Attending another class on the same day does not exempt you from this fee, as your original reservation held a spot that could have been available to another client.",
      "We strongly recommend avoiding joining another class waitlist if you already have a reservation within the 12-hour cancellation window. Any applicable membership fee waivers will still be honored."
    ]
  },
  {
    id: "waitlist",
    category: "Booking",
    question: "How does the waitlist work, and when does it stop adding clients?",
    answer: [
      "If a spot becomes available in a fully booked class, clients on the waitlist will automatically be moved into the class in the order they joined. The waitlist will continue moving until one hour before the scheduled class start time.",
      "Early Morning Exception: For all classes that start before 8:00 AM, the waitlist will stop automatically adding clients at 11:00 PM the night before.",
      "It is your responsibility to monitor your reservations and waitlist status. Once you are moved off the waitlist and into a class, all standard late cancellation and no-show policies apply. If you are no longer able to attend a class, please remove yourself from the waitlist to avoid any applicable fees."
    ]
  },
  {
    id: "late-arrival",
    category: "Studio Policy",
    question: "What happens if I arrive late to class?",
    answer: LATE_ARRIVAL_POLICY
  },
  {
    id: "response-time",
    category: "Studio Policy",
    question: "How long does it take to receive a response from Cave Modern Pilates?",
    answer: [
      "Please allow 24–48 hours for our team to respond to missed calls, text messages, and emails. We appreciate your patience as we work to assist each client.",
      "If you have any questions or concerns regarding your membership, account, or studio policies, please email us at support@cavemodernpilates.com, and a member of our team will be happy to assist you."
    ]
  },
  {
    id: "membership-classes",
    category: "Memberships",
    question: "How do 4-class and 8-class memberships work?",
    answer: [
      "A 4-Class Membership includes four classes per month. An 8-Class Membership includes eight classes per month.",
      "Unused classes expire at the end of each billing cycle and do not roll over into future months.",
      "Memberships are set to auto-renew each month for the duration of your commitment term."
    ]
  },
  {
    id: "unlimited",
    category: "Memberships",
    question: "How does unlimited membership work?",
    answer: [
      "Unlimited Membership holders may attend one class per day.",
      "Multiple classes in the same calendar day are not permitted unless approved by management.",
      "Unlimited memberships are set to auto-renew monthly for the duration of the commitment term."
    ]
  },
  {
    id: "unlimited-perks",
    category: "Memberships",
    question: "What perks are included with an unlimited membership?",
    answer: [
      "All unlimited members receive one complimentary late-cancellation waiver, one complimentary no-show waiver, and one complimentary guest pass each month. Unlimited members on a 12-month commitment receive two complimentary late-cancellation waivers and two complimentary no-show waivers each month.",
      "Unlimited members receive priority access to exclusive CAVE events, specialty classes, workshops, collaborations, and other limited-capacity experiences before they are released to the public.",
      "Local partner benefits include 15% off CozyCare services, 15% off at Oxygen Med Spa, 10% off at StretchLab, 10% off at Al Qahwah, and 10% off Cave retail.",
      "Members also enjoy access to curated members-only CAVE events, specialty classes, workshops, and community experiences."
    ]
  },
  {
    id: "auto-renewal",
    category: "Memberships",
    question: "Do memberships auto-renew?",
    answer: [
      "Yes. All memberships are set to auto-renew. Membership fees are automatically billed each month for the duration of your agreement.",
      "To stop renewal after your commitment term ends, you must provide written notice at least 30 days before your next billing date."
    ]
  },
  {
    id: "cancel-membership",
    category: "Memberships",
    question: "How do I cancel my membership?",
    answer: [
      "After completing the selected commitment term, members must provide written notice at least 30 days before the next billing date.",
      "Members who cancel before completing their commitment term remain responsible for the remaining payments due under the agreement."
    ]
  },
  {
    id: "renewal-notice",
    category: "Memberships",
    question: "What if I do not want to renew?",
    answer: [
      "Please send written notice at least 30 days before your next billing date if you do not plan to renew a membership or package.",
      "If notice is not received in time, the next scheduled renewal may still process."
    ]
  },
  {
    id: "purchase-policy",
    category: "Purchases",
    question: "Can memberships or class packages be shared or transferred?",
    answer: [
      "No. Memberships and class packages are personal to the purchaser and may not be transferred, shared, exchanged, or assigned to another individual.",
      "Purchases become active on the purchase date unless otherwise specified."
    ]
  },
  {
    id: "refunds",
    category: "Purchases",
    question: "What is the return and refund policy?",
    answer: [
      "All sales are final. Membership fees, class packages, workshops, events, retail purchases, enrollment fees, and promotional purchases are non-refundable and non-transferable.",
      "No refunds or credits are issued for unused classes, missed appointments, schedule conflicts, change of residence, change of employment, personal preference, or failure to use purchased services."
    ]
  },
  {
    id: "medical-freeze",
    category: "Purchases",
    question: "Can my membership be frozen for medical reasons?",
    answer: [
      "In the event of a documented medical condition that prevents participation, Cave may, at its sole discretion, consider a temporary membership freeze or account credit.",
      "Supporting documentation may be required."
    ]
  },
  {
    id: "payment-method",
    category: "Purchases",
    question: "Do I need a payment method on file?",
    answer: [
      "Members are responsible for maintaining a valid payment method on file.",
      "By enrolling in a membership, members authorize Cave to charge the payment method provided for recurring membership fees, late cancellation fees, no-show fees, and other authorized account charges."
    ]
  },
  {
    id: "conduct",
    category: "Studio Policy",
    question: "What conduct is expected in the studio?",
    answer: [
      "Members and guests are expected to act respectfully toward instructors, staff, and fellow clients at all times.",
      "Cave reserves the right to refuse service or terminate memberships without refund for behavior deemed disruptive, inappropriate, unsafe, or in violation of studio policies."
    ]
  },
  {
    id: "schedule-changes",
    category: "Studio Policy",
    question: "Can schedules, instructors, or policies change?",
    answer: [
      "Yes. Cave Modern Pilates may modify schedules, instructors, class offerings, operating hours, services, and studio policies at any time.",
      "While every effort is made to maintain consistency, Cave does not guarantee the availability of any specific instructor, class format, or class time."
    ]
  },
  {
    id: "fitness-risk",
    category: "Studio Policy",
    question: "What should I know about fitness risk and medical conditions?",
    answer: [
      "All participants acknowledge that fitness activities involve inherent risks, including muscle strain, injury, illness, or other physical complications.",
      "Members are encouraged to consult a physician before beginning any fitness program and to stop immediately if they experience pain, dizziness, shortness of breath, or any concerning symptoms."
    ]
  },
  {
    id: "privacy",
    category: "Privacy",
    question: "How does Cave use my personal information?",
    answer: [
      "Cave may collect information such as your name, address, phone number, email address, payment information, emergency contact information, and health-related information voluntarily provided by you.",
      "This information is used to manage memberships, process payments, communicate studio updates, schedule classes, improve customer experience, and comply with legal obligations."
    ]
  },
  {
    id: "privacy-share",
    category: "Privacy",
    question: "Does Cave sell or share my personal information?",
    answer: [
      "Cave does not sell or rent personal information.",
      "Information may be shared with trusted service providers necessary for payment processing, scheduling, customer support, or legal compliance.",
      "The website uses advertising and analytics tools from Meta and Google, including cookies, the Meta Pixel, and the Google tag, to measure visits and purchases and to show Cave ads. When you make a purchase, a hashed (scrambled) version of your email address and studio customer ID, along with details about the purchase, may be shared with Meta and Google for ad measurement. You can limit this in your browser's cookie settings, Meta's Ad Preferences, and Google's My Ad Center.",
      "Text-message consent and phone numbers collected for texts are never shared with advertising tools."
    ]
  }
];

const LIABILITY_WAIVER_SECTIONS = [
  {
    title: "Acknowledgment of Risks",
    paragraphs: [
      "Participant understands and acknowledges that participation in Pilates classes, fitness instruction, stretching, exercise activities, use of exercise equipment, and related activities at Cave Pilates involves inherent risks, including but not limited to:",
      "Participant acknowledges that these risks may result from Participant's own actions, the actions of others, the condition of the premises or equipment, or the negligence of Cave Pilates and its owners, employees, contractors, instructors, agents, or affiliates."
    ],
    bullets: [
      "Muscle strains, sprains, tears, and soreness",
      "Slips, falls, and other accidents",
      "Aggravation of pre-existing medical conditions",
      "Cardiovascular events, including heart attack or stroke",
      "Serious bodily injury, disability, paralysis, or death"
    ]
  },
  {
    title: "Assumption of Risk",
    paragraphs: [
      "Participant voluntarily assumes all risks associated with participation in any activities at Cave Pilates, whether known or unknown, foreseeable or unforeseeable, including risks arising from ordinary negligence.",
      "Participant certifies that they are physically capable of participating in fitness activities and have no medical condition that would prevent safe participation. Participant understands that Cave Pilates does not provide medical advice and recommends consulting a physician before beginning any exercise program."
    ]
  },
  {
    title: "Waiver and Release",
    paragraphs: [
      "To the fullest extent permitted by Illinois law, Participant hereby waives, releases, discharges, and covenants not to sue Cave Pilates, LLC, its owners, members, managers, employees, instructors, contractors, agents, affiliates, successors, landlords, and assigns (collectively, the Released Parties) from any and all claims, liabilities, demands, actions, damages, costs, or expenses arising out of or related to:"
    ],
    bullets: [
      "Personal injury",
      "Illness or medical complications",
      "Property damage",
      "Disability",
      "Death",
      "Any other loss or harm arising from or connected with Participant's use of the facilities, participation in classes or activities, or presence on the premises, including claims arising from the ordinary negligence of the Released Parties."
    ]
  },
  {
    title: "Indemnification",
    paragraphs: [
      "Participant agrees to indemnify and hold harmless the Released Parties from and against any claims, damages, liabilities, costs, or attorney's fees arising out of Participant's actions, conduct, or participation in activities at Cave Pilates."
    ]
  },
  {
    title: "Medical Treatment Authorization",
    paragraphs: [
      "Participant authorizes Cave Pilates to obtain emergency medical treatment on Participant's behalf if deemed necessary. Participant understands and agrees that they are solely responsible for any medical expenses incurred."
    ]
  },
  {
    title: "Pregnancy and Medical Conditions",
    paragraphs: [
      "Participant acknowledges that if pregnant, recently postpartum, injured, or suffering from any medical condition, Participant has consulted with a healthcare provider before participating and assumes all associated risks."
    ]
  },
  {
    title: "Photography and Media Release",
    paragraphs: [
      "Participant grants Cave Pilates permission to photograph or record Participant during classes or events and to use such images or recordings for promotional, advertising, and social media purposes without compensation, unless Participant provides written notice opting out."
    ]
  },
  {
    title: "Governing Law",
    paragraphs: [
      "This Agreement shall be governed by and construed in accordance with the laws of the State of Illinois."
    ]
  },
  {
    title: "Severability",
    paragraphs: [
      "If any provision of this Agreement is held invalid or unenforceable, the remaining provisions shall remain in full force and effect."
    ]
  },
  {
    title: "Entire Agreement",
    paragraphs: [
      "This Agreement constitutes the entire agreement between the parties relating to the subject matter herein and supersedes all prior discussions or understandings."
    ]
  },
  {
    title: "Acknowledgment and Voluntary Execution",
    paragraphs: [
      "Participant acknowledges that they have carefully read this Agreement, fully understand its contents, understand that they are waiving substantial legal rights, and sign it voluntarily and without inducement."
    ]
  }
];

function getPageFromPath() {
  const leaf = window.location.pathname.split("/").filter(Boolean).pop() || "index";
  const name = leaf.replace(".html", "");

  if (name === "index") {
    return "home";
  }

  if (name === "starter") {
    return "newbie";
  }

  if (name === "leaderboard" || name === "challenge") {
    // 24 hours after the challenge ends its page is gone; old links land on home.
    if (isChallengeRetired()) {
      window.history.replaceState(null, "", ROUTES.home);
      return "home";
    }
    return "challenge";
  }

  return ["black-friday", "class-types", "prenatal-postnatal", "meet-your-reformer", "challenge", "pricing", "newbie", "memberships", "class-packs", "drop-in", "schedule", "about", "contact", "faq", "login", "signup", "sms", "join", "account", "terms", "policies"].includes(name) ? name : "home";
}

function cleanInternalUrl(value, fallback = ROUTES.home) {
  const text = String(value || fallback).trim();

  if (!text || text.includes("://") || text.startsWith("//") || text.startsWith("mailto:") || text.startsWith("tel:") || text.startsWith("#")) {
    return text;
  }

  let clean = text
    .replace(/^\/?index\.html(?=([?#]|$))/, "/")
    .replace(/\.html(?=([?#]|$))/g, "");

  if (!clean.startsWith("/") && !clean.startsWith("/api/")) {
    clean = `/${clean}`;
  }

  return clean;
}

function normalizeStudioCache(rawCache) {
  const source = rawCache && typeof rawCache === "object" ? rawCache : FALLBACK_CACHE;
  const booking = source.booking || {};
  const waiver = source.waiver || FALLBACK_CACHE.waiver || {};
  const location = source.location || FALLBACK_CACHE.location || {};
  const schedule = Array.isArray(source.schedule) ? source.schedule : [];
  const memberships = Array.isArray(source.memberships) ? source.memberships : [];

  return {
    ...source,
    booking: {
      ...booking,
      scheduleUrl: cleanInternalUrl(booking.scheduleUrl || ROUTES.schedule, ROUTES.schedule)
    },
    memberships: filterPublicPricingItems(memberships),
    store: normalizeStoreGroups(source.store || {}),
    waiver: {
      ...waiver,
      url: cleanInternalUrl(waiver.url || `${ROUTES.policies}#liability-waiver`, `${ROUTES.policies}#liability-waiver`)
    },
    schedule: schedule.map((item) => ({
      ...item,
      bookUrl: cleanInternalUrl(item.bookUrl || (item.id ? `${ROUTES.schedule}?classId=${item.id}` : ROUTES.schedule), ROUTES.schedule)
    })),
    location: {
      ...location,
      email: CONTACT_EMAIL,
      phone: CONTACT_PHONE,
      phoneDisplay: CONTACT_PHONE_DISPLAY
    }
  };
}

function normalizeStoreGroups(store) {
  const allClassPacks = filterPublicPricingItems(store.classPacks || []);
  return {
    ...store,
    newbie: filterPublicPricingItems(store.newbie || store.starter || []),
    memberships: filterPublicPricingItems(store.memberships || []),
    classPacks: allClassPacks.filter((item) => !isDropInItem(item)),
    dropIn: allClassPacks.filter((item) => isDropInItem(item))
  };
}

function isDropInItem(item) {
  return /\bdrop[- ]?in\b/.test(String(item?.name || item?.sourceName || "").toLowerCase());
}

function isPrivateSessionItem(item) {
  return /\bprivate\s+(session|sessions|lesson|lessons|training)\b/i.test(
    [item?.name, item?.sourceName, item?.description, item?.serviceType, item?.serviceCategory]
      .filter(Boolean)
      .join(" ")
  );
}

function filterPublicPricingItems(items) {
  if (!Array.isArray(items)) {
    return [];
  }

  return items.filter((item) => !isPrivateSessionItem(item) && isPublicPricingItem(item) && isPricingItemCurrentlyVisible(item)).map((item) => ({
    ...item,
    category: item.category === "starter" ? "newbie" : item.category,
    requiresWaiver: item.requiresWaiver !== false,
    sellOnline: item.sellOnline !== false
  }));
}

function isPublicPricingItem(item) {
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

async function apiRequest(path, { method = "GET", body, token } = {}) {
  const response = await fetch(path, {
    method,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(data.message || "Request failed.");
    error.status = response.status;
    error.loginUrl = data.loginUrl;
    error.details = data.details;
    error.data = data;
    throw error;
  }

  return data;
}

function friendlyApiErrorMessage(error, fallback = "That request could not be completed.") {
  const message = error?.message || "";

  if (isStudioConnectionMessage(message)) {
    return "Online booking is almost ready. Please contact Cave to finish this for now.";
  }

  if (error?.status === 402) {
    const setupUrl = paymentSetupUrlFromError(error);
    return `${genericRequestFailed(message) ? "A saved payment method is required." : message || "A saved payment method is required."} Use a saved studio card${setupUrl ? " or open Add Card first" : ""}.`;
  }

  if (error?.status === 501) {
    return "This secure step is almost ready. Please contact Cave to finish this for now.";
  }

  if (error?.status === 401) {
    return message || "Please sign in first.";
  }

  return genericRequestFailed(message) ? fallback : message || fallback;
}

function friendlyAddCardErrorMessage(error) {
  if (error?.status === 501) {
    return "Add Card is almost ready. Please contact Cave to save a card for now.";
  }

  if (error?.status === 401) {
    return "Please sign in before adding a card.";
  }

  return friendlyApiErrorMessage(error, "The secure add-card page could not be opened.");
}

function paymentSetupUrlFromError(error) {
  return error?.details?.paymentSetupUrl || error?.data?.details?.paymentSetupUrl || error?.data?.paymentSetupUrl || "";
}

function genericRequestFailed(value) {
  return /^request failed\.?$/i.test(String(value || "").trim());
}

function isStudioConnectionMessage(value) {
  return /source credential|staff identity|server-side user token|source credentials user token|usertoken\/issue|user token site id|requested site|studio client account|mindbody rejected|could not match/i.test(String(value || ""));
}

function normalizeLiveClassForDisplay(item) {
  return {
    id: item.id,
    classScheduleId: item.classScheduleId,
    date: item.date,
    time: item.time,
    startDateTime: item.startTime,
    className: item.name || "Class",
    instructor: item.instructor || "Varies",
    spotsLeft: typeof item.spotsRemaining === "number" ? item.spotsRemaining : "",
    status: item.status || "",
    canBook: Boolean(item.canBook),
    canWaitlist: Boolean(item.canWaitlist),
    ...waitlistAvailability(item.waitlistSize, item.maxWaitlistSize),
    duration: item.duration,
    location: item.location || "",
    isFree: Boolean(item.isFree)
  };
}

function useStudioCache(activePage) {
  const [cache, setCache] = useState(() => normalizeStudioCache(FALLBACK_CACHE));
  const [cacheLoading, setCacheLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;
    let pollTimer;

    async function loadCache() {
      if (window.location.protocol === "file:") {
        if (isMounted) setCacheLoading(false);
        return;
      }

      try {
        // The schedule page reads live classes from /api/mindbody/classes, so
        // this snapshot is only its fallback. It used to fetch a second fresh
        // 2-month class list from Mindbody (/api/studio-cache?fresh=schedule)
        // on every schedule visit, doubling billed calls (Rami, 2026-12-08).
        const response = await fetch("/data/studio-cache.json", { cache: "no-store" });

        if (!response.ok) {
          if (isMounted) setCacheLoading(false);
          return;
        }

        const freshCache = await response.json();

        if (isMounted) {
          setCache(normalizeStudioCache(freshCache));
          setCacheLoading(false);
        }
      } catch (error) {
        console.info("Using embedded studio cache snapshot.", error);
        if (isMounted) setCacheLoading(false);
      }
    }

    loadCache();
    pollTimer = window.setInterval(loadCache, STUDIO_CACHE_POLL_MS);

    return () => {
      isMounted = false;
      window.clearInterval(pollTimer);
    };
  }, [activePage]);

  return { cache, cacheLoading };
}

const SESSION_REFRESH_COOLDOWN_MS = 60 * 1000;

function useClientSession() {
  const [clientSession, setClientSessionState] = useState(null);
  const [isSessionLoading, setIsSessionLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const loadSession = (showLoading = false) => {
      if (showLoading) {
        setIsSessionLoading(true);
      }

      apiRequest("/api/auth/session")
        .then((data) => {
          if (isMounted) {
            // Keep the same object when nothing changed, so pages that reload
            // data on a session change (saved cards, etc.) don't refetch.
            const next = data.session || null;
            setClientSessionState((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
          }
        })
        .catch(() => {
          if (isMounted) {
            setClientSessionState(null);
          }
        })
        .finally(() => {
          if (isMounted) {
            setIsSessionLoading(false);
          }
        });
    };
    // Returning to the tab fires both focus and visibilitychange, and each
    // session read re-checks the profile with Mindbody, so returns share one
    // read per minute.
    let lastLoadedAt = 0;
    const loadSoon = () => {
      if (Date.now() - lastLoadedAt < SESSION_REFRESH_COOLDOWN_MS) return;
      lastLoadedAt = Date.now();
      loadSession(false);
    };
    const refreshOnFocus = () => loadSoon();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") {
        loadSoon();
      }
    };

    lastLoadedAt = Date.now();
    loadSession(true);
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    const interval = setInterval(() => loadSession(false), 30 * 60 * 1000);
    return () => {
      isMounted = false;
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
      clearInterval(interval);
    };
  }, []);

  const setClientSession = (session) => {
    setIsSessionLoading(false);
    setClientSessionState(session);
  };

  return [clientSession, setClientSession, isSessionLoading];
}

function App() {
  const [, refreshSaleWindow] = useState(0);
  useEffect(() => {
    const timers = [...Object.values(BLACK_FRIDAY_WINDOW), ...Object.values(NEW_YEAR_WINDOW)].map(at => { const delay = at - Date.now(); return delay > 0 && delay < 2147483647 ? window.setTimeout(() => refreshSaleWindow(value => value + 1), delay + 20) : null; });
    const refresh = () => refreshSaleWindow(value => value + 1);
    window.addEventListener("focus", refresh);
    return () => { timers.forEach(clearTimeout); window.removeEventListener("focus", refresh); };
  }, []);
  const [page, setPage] = useState(getPageFromPath);
  const [menuOpen, setMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [clientSession, setClientSession, isSessionLoading] = useClientSession();
  const { cache, cacheLoading } = useStudioCache(page);
  const isInterior = page !== "home";
  const promoCatalog = usePricingCatalog(cache.store || {}, cache.memberships || []);
  const introOffer = !promoCatalog.loading ? promoCatalog.newbie.find(item => isTwoWeekUnlimitedIntro(item) && item.sellOnline !== false && item.id && item.price) : null;
  const promoHiddenPage = ["login", "signup", "sms", "join", "terms", "policies", "black-friday"].includes(page);
  const blackFridayLive = isBlackFridaySaleActive();
  const showBlackFridayPromo = blackFridayLive && !promoHiddenPage;
  const newYearItems = isNewYearOfferActive() ? newYearOffers(promoCatalog.memberships) : [];
  // The $65 intro keeps the bar on /newbie, where its ads land.
  const showNewYearBar = newYearItems.length > 0 && !promoHiddenPage && !["newbie", "memberships"].includes(page);
  const showIntroPromo = !blackFridayLive && Boolean(introOffer) && !promoHiddenPage;

  useEffect(() => {
    const onPopState = () => {
      setPage(getPageFromPath());
      window.scrollTo({ top: 0 });
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  useEffect(() => {
    document.title = PAGE_TITLES[page] || PAGE_TITLES.home;
    updatePageMeta(page);
    document.body.classList.toggle("interior", isInterior);
    document.body.classList.toggle("menu-open", menuOpen);

    return () => {
      document.body.classList.remove("interior", "menu-open");
    };
  }, [isInterior, menuOpen, page]);

  useEffect(() => {
    initTracking();
    startVercelAnalytics();
    const onClick = (event) => {
      const link = event.target?.closest?.("a[href^='tel:']");
      if (link) trackContact("phone");
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  useEffect(() => {
    trackPageView(page);
  }, [page]);

  useEffect(() => {
    if (page === "memberships" && !isSessionLoading) trackViewedMemberships(clientSession);
  }, [page, isSessionLoading, clientSession]);

  useEffect(() => {
    const updateHeader = () => setIsScrolled(window.scrollY > 16);

    updateHeader();
    window.addEventListener("scroll", updateHeader, { passive: true });
    return () => window.removeEventListener("scroll", updateHeader);
  }, []);

  const bookingUrl = cleanInternalUrl(cache.booking?.scheduleUrl, ROUTES.schedule);
  const shellClass = `app-shell${isInterior ? " interior" : ""}${(showIntroPromo && !(newYearItems.length && page === "memberships")) || showBlackFridayPromo || showNewYearBar ? " has-intro-promo" : ""}${blackFridayLive ? " black-friday-live" : ""}`;

  return (
    <div className={shellClass}>
      {showBlackFridayPromo ? <a className="intro-announcement black-friday-announcement" href="/black-friday" aria-label="Black Friday: The Cave Intro $59 for 14 days unlimited. Ends December 4. Shop the sale.">
        <span className="black-friday-announcement-badge">Black Friday</span>
        <span className="black-friday-announcement-copy"><strong>The Cave Intro $59 · 14 days unlimited</strong><span className="black-friday-announcement-detail"> · pack &amp; membership deals · ends Dec 4</span></span>
        <span className="intro-announcement-link">Shop the sale <span aria-hidden="true">↗</span></span>
      </a> : showNewYearBar ? <NewYearAnnouncement href={ROUTES.memberships} /> : showIntroPromo && !(newYearItems.length && page === "memberships") ? <a className="intro-announcement" href={`${ROUTES.newbie}?offer=intro`}><span>New here? <strong>14 days unlimited · {compactPrice(introOffer.price)}</strong></span><span className="intro-announcement-link">Get the intro <span aria-hidden="true">↗</span></span></a> : null}
      <Header
        activePage={page}
        bookingUrl={bookingUrl}
        clientSession={clientSession}
        isScrolled={isScrolled || isInterior}
        menuOpen={menuOpen}
        onMenuToggle={() => setMenuOpen((value) => !value)}
        onCloseMenu={() => setMenuOpen(false)}
      />
      <main className={isInterior ? `page-main page-${page}` : undefined}>
        <Page
          page={page}
          cache={cache}
          bookingUrl={bookingUrl}
          clientSession={clientSession}
          setClientSession={setClientSession}
          isSessionLoading={isSessionLoading}
          cacheLoading={cacheLoading}
          introOffer={introOffer}
          newYearItems={newYearItems}
        />
      </main>
      {showIntroPromo && !["home", "newbie"].includes(page) ? <IntroPromoFeature offer={introOffer} compact /> : null}
      {showBlackFridayPromo && !["home", "newbie", "class-packs", "memberships", "pricing", "account"].includes(page) ? <BlackFridayCompactBand /> : null}
      <Footer location={cache.location} />
      <AiAssistant page={page} bookingUrl={bookingUrl} clientSession={clientSession} />
      <CaveUpdatesInitialPopup page={page} clientSession={clientSession} />
      <CaveUpdatesNudge page={page} />
      <CaveUpdatesSignupModal />
    </div>
  );
}


function CaveUpdatesInitialPopup({ page, clientSession }) {
  useEffect(() => {
    if (clientSession?.signedIn || !["home", "pricing"].includes(page)) return undefined;
    if (getCaveUpdatesPreferences().emailSubscribed) return undefined;
    const lastShownAt = Number(window.localStorage.getItem(CAVE_UPDATES_INITIAL_POPUP_KEY)) || 0;
    if (Date.now() - lastShownAt < CAVE_UPDATES_INITIAL_POPUP_COOLDOWN_MS) return undefined;
    const timer = window.setTimeout(() => {
      if (getCaveUpdatesPreferences().emailSubscribed) return;
      window.localStorage.setItem(CAVE_UPDATES_INITIAL_POPUP_KEY, String(Date.now()));
      rememberCaveUpdatesPrompt();
      openCaveUpdatesSignup();
    }, 1400);
    return () => window.clearTimeout(timer);
  }, [clientSession?.signedIn, page]);
  return null;
}

function updatePageMeta(page) {
  const title = PAGE_TITLES[page] || PAGE_TITLES.home;
  const description = PAGE_DESCRIPTIONS[page] || PAGE_DESCRIPTIONS.home;
  const canonicalPath = page === "home" ? "/" : `/${page}`;
  const canonicalUrl = `${SITE_URL}${canonicalPath}`;

  setMetaTag("description", description);
  setMetaTag("og:title", title, "property");
  setMetaTag("og:description", description, "property");
  setMetaTag("og:type", "website", "property");
  setMetaTag("og:url", canonicalUrl, "property");
  setMetaTag("og:site_name", "Cave Modern Pilates", "property");
  setMetaTag("og:locale", "en_US", "property");
  setMetaTag("og:image", SOCIAL_IMAGE_URL, "property");
  setMetaTag("og:image:alt", "Cave Modern Pilates studio in Orland Park, Illinois", "property");
  setMetaTag("twitter:card", "summary_large_image", "name");
  setMetaTag("twitter:title", title, "name");
  setMetaTag("twitter:description", description, "name");
  setMetaTag("twitter:image", SOCIAL_IMAGE_URL, "name");
  // The challenge practice and preview boards are for staff checks, not search.
  const testBoard = page === "challenge" && /[?&](practice|preview)=1\b/.test(window.location.search);
  setMetaTag("robots", PRIVATE_PAGES.has(page) || testBoard ? "noindex, nofollow" : "index, follow, max-image-preview:large");
  setCanonical(canonicalUrl);
  setStructuredData(page);
}

function setMetaTag(key, content, attribute = "name") {
  if (!content) {
    return;
  }

  let tag = document.head.querySelector(`meta[${attribute}="${key}"]`);

  if (!tag) {
    tag = document.createElement("meta");
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }

  tag.setAttribute("content", content);
}

function setCanonical(href) {
  let tag = document.head.querySelector('link[rel="canonical"]');

  if (!tag) {
    tag = document.createElement("link");
    tag.setAttribute("rel", "canonical");
    document.head.appendChild(tag);
  }

  tag.setAttribute("href", href);
}

function setStructuredData(page) {
  const id = "cave-modern-pilates-jsonld";
  let tag = document.getElementById(id);

  if (!tag) {
    tag = document.createElement("script");
    tag.type = "application/ld+json";
    tag.id = id;
    document.head.appendChild(tag);
  }

  const localBusiness = {
    "@type": ["HealthClub", "SportsActivityLocation", "LocalBusiness"],
    "@id": `${SITE_URL}/#studio`,
    name: "Cave Modern Pilates",
    alternateName: ["Cave Pilates", "Cave Modern Pilates Orland Park"],
    url: SITE_URL,
    image: SOCIAL_IMAGE_URL,
    logo: SOCIAL_IMAGE_URL,
    description: PAGE_DESCRIPTIONS.home,
    email: CONTACT_EMAIL,
    telephone: CONTACT_PHONE,
    priceRange: "$$",
    address: {
      "@type": "PostalAddress",
      streetAddress: "31 Orland Square Drive, Suite B",
      addressLocality: "Orland Park",
      addressRegion: "IL",
      postalCode: "60462",
      addressCountry: "US"
    },
    areaServed: ["Orland Park", "Tinley Park", "Palos", "Palos Hills", "Mokena", "Homer Glen", "Frankfort"].map((name) => ({
      "@type": "City",
      name
    })),
    knowsAbout: ["Pilates", "Reformer Pilates", "Modern Pilates", "Women's fitness", "Low-impact strength training"],
    sameAs: [INSTAGRAM_URL, TIKTOK_URL],
    mainEntityOfPage: page === "home" ? SITE_URL : `${SITE_URL}/${page}`
  };
  const graph = [localBusiness, {
    "@type": "WebSite",
    "@id": `${SITE_URL}/#website`,
    name: "Cave Modern Pilates",
    url: SITE_URL,
    inLanguage: "en-US",
    publisher: { "@id": `${SITE_URL}/#studio` }
  }];

  if (page !== "home") {
    const pageLabel = PAGE_TITLES[page]?.split(" | ")[0] || page;
    graph.push({
      "@type": "BreadcrumbList",
      "@id": `${SITE_URL}/${page}#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: pageLabel, item: `${SITE_URL}/${page}` }
      ]
    });
  }

  if (["home", "schedule", "pricing", "newbie", "memberships", "class-packs", "drop-in"].includes(page)) {
    graph.push({
      "@type": "Service",
      "@id": `${SITE_URL}/#pilates-service`,
      name: "Women's Reformer Pilates and High-Intensity, Low-Impact Classes",
      serviceType: "Reformer Pilates and high-intensity, low-impact group fitness classes",
      provider: { "@id": `${SITE_URL}/#studio` },
      areaServed: ["Orland Park", "Tinley Park", "Palos", "Palos Hills", "Mokena", "Homer Glen", "Frankfort"].map((name) => ({
        "@type": "City",
        name
      })),
      url: `${SITE_URL}${page === "home" ? "/" : `/${page}`}`
    });
  }

  if (page === "faq") {
    graph.push({
      "@type": "FAQPage",
      mainEntity: FAQ_ITEMS.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer.join(" ") }
      }))
    });
  }

  tag.textContent = JSON.stringify({ "@context": "https://schema.org", "@graph": graph });
}

function Header({ activePage, clientSession, isScrolled, menuOpen, onMenuToggle, onCloseMenu }) {
  const accountHref = clientSession?.signedIn ? ROUTES.account : authStartHref(ROUTES.account, { force: true });
  const accountLabel = clientSession?.signedIn ? "Account" : "Login";
  const baseNavItems = isChallengeRetired() ? NAV_ITEMS.filter((item) => item.page !== "challenge") : NAV_ITEMS;
  const navItems = isBlackFridaySaleActive() ? [baseNavItems[0], BLACK_FRIDAY_NAV_ITEM, ...baseNavItems.slice(1)] : baseNavItems;

  return (
    <>
      <header className={`site-header${isScrolled ? " is-scrolled" : ""}${menuOpen ? " menu-active" : ""}`}>
        <a className="wordmark" href={ROUTES.home} aria-label="Cave Modern Pilates home">
          Cave Modern Pilates
        </a>

        <nav className="desktop-nav" aria-label="Primary navigation">
          {navItems.map((item) => (
            item.page === "meet-your-reformer" ? <details className="method-nav" key={item.page}><summary>The Cave Method</summary><div className="method-nav-links"><a href="/class-types">Class Types</a><a href={item.href} aria-current={activePage === item.page ? "page" : undefined}>Our Reformer</a><a href="/prenatal-postnatal">Prenatal &amp; Postnatal</a></div></details> : <a key={item.page} className={item.className} href={item.href} aria-current={activePage === item.page ? "page" : undefined}>
              {item.label}
            </a>
          ))}
        </nav>

        <div className="nav-actions">
          <InstagramLink />
          <TikTokLink />
          <a className="login-button" href={accountHref} aria-current={["login", "signup", "account"].includes(activePage) ? "page" : undefined}>
            {accountLabel}
          </a>
        </div>

        <button
          className="menu-toggle"
          type="button"
          aria-expanded={menuOpen}
          aria-controls="mobile-menu"
          onClick={onMenuToggle}
        >
          {menuOpen ? <X aria-hidden="true" size={22} strokeWidth={1.7} /> : <Menu aria-hidden="true" size={22} strokeWidth={1.7} />}
          <span className="sr-only">{menuOpen ? "Close menu" : "Open menu"}</span>
        </button>
      </header>

      <div className={`mobile-menu${menuOpen ? " is-open" : ""}`} id="mobile-menu" aria-hidden={!menuOpen} hidden={!menuOpen}>
        <nav aria-label="Mobile navigation">
          {navItems.map((item) => (
            item.page === "meet-your-reformer" ? <details className="method-nav" key={item.page}><summary>The Cave Method</summary><div className="method-nav-links"><a href="/class-types">Class Types</a><a href={item.href} onClick={onCloseMenu} aria-current={activePage === item.page ? "page" : undefined}>Our Reformer</a><a href="/prenatal-postnatal">Prenatal &amp; Postnatal</a></div></details> : <a key={item.page} className={item.className} href={item.href} aria-current={activePage === item.page ? "page" : undefined} onClick={onCloseMenu}>
              {item.label}
            </a>
          ))}
        </nav>
        <a className="mobile-book" href={accountHref} onClick={onCloseMenu}>
          {accountLabel}
        </a>
      </div>
    </>
  );
}

function Page({ page, cache, bookingUrl, clientSession, setClientSession, isSessionLoading, cacheLoading, introOffer, newYearItems = [] }) {
  const cart = useCart();
  if (page === "black-friday") return <BlackFridayShop store={cache.store || {}} memberships={cache.memberships || []} clientSession={clientSession} setClientSession={setClientSession} isSessionLoading={isSessionLoading} cart={cart} />;

  if (page === "pricing" && new URLSearchParams(window.location.search).get("category") === "private-sessions") {
    return <PricingCategoryPage category={{ key: "privateSessions", title: "Private Sessions", href: "/pricing?category=private-sessions" }} store={cache.store || {}} memberships={cache.memberships || []} clientSession={clientSession} cart={cart} />;
  }

  if (page === "pricing") {
    return <PricingLandingPage store={cache.store || {}} memberships={cache.memberships || []} clientSession={clientSession} />;
  }

  const pricingCategory = PRICING_CATEGORIES.find((category) => category.page === page);

  if (pricingCategory) {
    if (isBlackFridaySaleActive() && ["newbie", "classPacks", "memberships"].includes(pricingCategory.key)) return <><BlackFridayCategoryCallout categoryKey={pricingCategory.key} /><PricingCategoryPage category={pricingCategory} store={cache.store || {}} memberships={cache.memberships || []} clientSession={clientSession} setClientSession={setClientSession} isSessionLoading={isSessionLoading} cart={cart} /></>;
    return <PricingCategoryPage category={pricingCategory} store={cache.store || {}} memberships={cache.memberships || []} clientSession={clientSession} setClientSession={setClientSession} isSessionLoading={isSessionLoading} cart={cart} />;
  }

  if (page === "schedule") {
    return <SchedulePage schedule={cache.schedule || []} bookingUrl={bookingUrl} clientSession={clientSession} spotsLoading={cacheLoading} />;  }

  if (page === "class-types") return <ClassTypes />;
  if (page === "prenatal-postnatal") return <PrenatalPostnatal />;
  if (page === "meet-your-reformer") return <CaveMethod />;

  if (page === "challenge") return <ChallengePage />;

  if (page === "about") {
    return <AboutPage />;
  }

  if (page === "contact") {
    return <ContactPage location={cache.location || {}} />;
  }

  if (page === "faq") {
    return <FaqPage />;
  }

  if (page === "login") {
    return <LoginPage bookingUrl={bookingUrl} clientSession={clientSession} setClientSession={setClientSession} />;
  }

  if (page === "signup") {
    return <SignupPage clientSession={clientSession} bookingUrl={bookingUrl} />;
  }

  if (page === "sms") {
    return <SmsSignupPage clientSession={clientSession} />;
  }

  if (page === "join") {
    return <JoinPage clientSession={clientSession} />;
  }

  if (page === "account") {
    return <AccountPage clientSession={clientSession} setClientSession={setClientSession} bookingUrl={bookingUrl} isSessionLoading={isSessionLoading} />;
  }

  if (page === "terms") {
    return <TermsPage />;
  }

  if (page === "policies") {
    return <PoliciesPage />;
  }

  return <HomePage memberships={cache.memberships || []} store={cache.store || {}} bookingUrl={bookingUrl} introOffer={introOffer} newYearItems={newYearItems} />;
}

function JoinPage({ clientSession }) {
  const signedInEmail = clientSession?.signedIn
    ? String(clientSession?.user?.email || clientSession?.user?.username || "").trim().toLowerCase()
    : "";
  const [result, setResult] = useState(null);

  return (
    <section className="sms-signup-page section" aria-labelledby="join-title">
      <div className="sms-signup-card">
        {result ? (
          <div className="sms-signup-success" aria-live="polite">
            <p className="cave-updates-kicker">You’re on the list</p>
            <h1 id="join-title">Welcome to Cave updates.</h1>
            <p>Watch your inbox{result.includeSms ? " and phone" : ""} for studio news and offers.</p>
            <a className="pill-button black" href={ROUTES.home}>Back to Cave</a>
          </div>
        ) : (
          <>
            <p className="cave-updates-kicker">Email &amp; Text Updates</p>
            <h1 id="join-title">Join the Cave list.</h1>
            <p className="sms-signup-intro">Get class openings, studio news, and special offers by email. Add your number to get texts too.</p>
            <CaveUpdatesForm initialEmail={signedInEmail} onSuccess={setResult} />
          </>
        )}
      </div>
    </section>
  );
}

function SmsSignupPage({ clientSession }) {
  const signedInEmail = clientSession?.signedIn
    ? String(clientSession?.user?.email || clientSession?.user?.username || "").trim().toLowerCase()
    : "";
  const [email, setEmail] = useState(signedInEmail);
  const [phone, setPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    if (signedInEmail) setEmail(signedInEmail);
  }, [signedInEmail]);

  const submit = async (event) => {
    event.preventDefault();
    setError("");

    const phoneNumber = normalizeKlaviyoPhone(phone);
    if (!phoneNumber) {
      setError("Enter a valid mobile number, including the area code.");
      return;
    }
    if (!consent) {
      setError("Please confirm that you want Cave text updates.");
      return;
    }

    setStatus("submitting");
    try {
      await subscribeToCaveTexts({ email, phoneNumber });
      trackLead("sms");
      rememberCaveUpdatesSubscription({ includeEmail: false, includeSms: true });
      window.dispatchEvent(new CustomEvent(CAVE_UPDATES_PREFERENCES_EVENT));
      setStatus("success");
    } catch {
      setStatus("idle");
      setError("We couldn’t save your signup. Please try again.");
    }
  };

  return (
    <section className="sms-signup-page section" aria-labelledby="sms-signup-title">
      <div className="sms-signup-card">
        {status === "success" ? (
          <div className="sms-signup-success" aria-live="polite">
            <p className="cave-updates-kicker">You’re on the list</p>
            <h1 id="sms-signup-title">Cave texts are headed your way.</h1>
            <p>Check your phone for the confirmation message. Reply STOP anytime to unsubscribe.</p>
            <a className="pill-button black" href={ROUTES.home}>Back to Cave</a>
          </div>
        ) : (
          <>
            <p className="cave-updates-kicker">Cave Text Updates</p>
            <h1 id="sms-signup-title">Be the first to know.</h1>
            <p className="sms-signup-intro">Get class openings, studio updates, and occasional offers sent straight to your phone.</p>
            <form className="cave-updates-form" onSubmit={submit}>
              {signedInEmail ? (
                <div className="sms-signup-account-email">
                  <span>Signed in as</span>
                  <strong>{signedInEmail}</strong>
                </div>
              ) : (
                <label className="cave-updates-field">
                  <span>Email address</span>
                  <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@example.com" required />
                </label>
              )}
              <label className="cave-updates-field">
                <span>Mobile number</span>
                <input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" inputMode="tel" placeholder="(708) 555-0123" required />
              </label>
              <label className="cave-updates-check cave-updates-sms-check">
                <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
                <span>Text me recurring automated marketing messages from Cave Modern Pilates. Consent is not a condition of purchase. Message frequency varies. Msg &amp; data rates may apply. Reply STOP to cancel or HELP for help.</span>
              </label>
              {error ? <p className="cave-updates-error" role="alert">{error}</p> : null}
              <button className="pill-button black cave-updates-submit" type="submit" disabled={status === "submitting"}>
                {status === "submitting" ? "Joining…" : "Join Cave Texts"}
              </button>
              <p className="cave-updates-legal">
                By signing up, you agree to our <a href={`${ROUTES.policies}#privacy`}>Privacy Policy</a> and <a href={`${ROUTES.terms}#mobile-messaging-terms`}>Mobile Terms</a>.
              </p>
            </form>
          </>
        )}
      </div>
    </section>
  );
}

function IntroPromoFeature({ offer, compact = false }) {
  return <div className="intro-promo-section"><section className={`intro-promo-feature${compact ? " is-compact" : ""}`} aria-label="14-day new client offer">
    <div className="intro-promo-copy">
      <p className="intro-promo-kicker">THE CAVE INTRO · NEW CLIENTS</p>
      <h2>Find your rhythm.<br /><span>14 days unlimited.</span></h2>
      <p>Make time for yourself. Explore our reformer classes and find the times that fit your day.</p>
      <a className="intro-promo-cta" href={`${ROUTES.newbie}?offer=intro`}>Get 14 days unlimited <span aria-hidden="true">↗</span></a>
      <small>New clients only.</small>
    </div>
    <div className="intro-promo-price"><span>YOUR FIRST 14 DAYS</span><strong>{compactPrice(offer.price)}</strong><p>Unlimited reformer classes</p></div>
  </section></div>;
}

function HomePage({ memberships, store, bookingUrl, introOffer, newYearItems = [] }) {
  const pricingPreview = getHomePricingPreview(store, memberships);

  return (
    <>
      <section className="hero" id="home" aria-label="Cave Modern Pilates home">
        <h1 className="sr-only">Women's reformer Pilates and low-impact fitness in Orland Park</h1>
        <video className="hero-video" autoPlay muted loop playsInline poster={homeHeroPoster} aria-hidden="true">
          <source src={homeHeroVideo} type="video/mp4" />
        </video>
        <a className="hero-book" href={bookingUrl}>Book Now</a>

        <svg className="hero-wave" viewBox="0 0 1440 185" preserveAspectRatio="none" aria-hidden="true">
          <path className="wave-line" d="M0 54C170 18 309 42 468 70C634 100 781 133 982 111C1144 93 1272 42 1440 46" />
          <path className="wave-fill" d="M0 54C170 18 309 42 468 70C634 100 781 133 982 111C1144 93 1272 42 1440 46V185H0Z" />
        </svg>
      </section>

      {isBlackFridaySaleActive() ? <BlackFridayHomeBand /> : null}
      {newYearItems.length ? <NewYearHomeBand offers={newYearItems} href={ROUTES.memberships} /> : null}
      <div className="home-member-perks"><MembershipPerks /></div>
      <ComingUp />
      {introOffer && !isBlackFridaySaleActive() ? <IntroPromoFeature offer={introOffer} /> : null}

      <section className="home-pricing-preview section">
        <div className="section-heading center">
          <h2>Pricing</h2>
          <p>Newbie offers, memberships, and class packs.</p>
        </div>

        <div className="home-pricing-grid">
          {pricingPreview.map((category) => (
            <article className="home-pricing-card" key={category.title}>
              <a className="home-category-art" href={category.href} aria-label={`View ${category.title}`}><img src={category.image} alt="" loading="lazy" /></a>
              <div>
                <p className="home-pricing-label">{category.label}</p>
                <h3>{category.title}</h3>
              </div>
              <p className="home-pricing-from">{category.priceLabel}</p>
              <p className="home-pricing-description">{category.description}</p>
              <a className="home-pricing-link" href={category.href}>
                View {category.title}
              </a>
            </article>
          ))}
        </div>

        <div className="button-row compact">
          <a className="pill-button black" href={ROUTES.pricing}>
            View All Pricing
          </a>
        </div>
      </section>

      <section className="booking-app app-download section">
        <div className="app-copy">
          <h2>Get the Cave app.</h2>
          <p>Book your next class, manage reservations, and keep your studio account close at hand.</p>
          <div className="app-buttons">
            <a className="pill-button black" href="https://apps.apple.com/us/app/cave-modern-pilates/id6824309298" target="_blank" rel="noopener noreferrer">Download on the App Store</a>
            <a className="pill-button black" href="https://play.google.com/store/apps/details?id=com.cavemodernpilates.app" target="_blank" rel="noopener noreferrer">Get it on Google Play</a>
          </div>
        </div>
        <div className="phone-art">
          <div className="phone-screen">
            <img className="cave-app-preview" src={caveAppHome} alt="Cave app home screen with the studio, Book Now button, and navigation for classes and your profile" loading="lazy" />
          </div>
        </div>
      </section>
    </>
  );
}

// Public class list, cached for two minutes on Vercel's CDN (no session read).
const PUBLIC_CLASSES_URL = "/api/mindbody/classes?scope=public";

// Signed-in clients only need the personal (uncached) list on the 18th and
// 19th, when members already see next month's classes; otherwise it is the
// same as the public list.
function classesUrlFor(clientSession) {
  const studioDate = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Chicago", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return clientSession?.signedIn && isMemberEarlyReleaseWindow(studioDate) ? "/api/mindbody/classes" : PUBLIC_CLASSES_URL;
}

function useScheduleClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const update = () => { if (document.visibilityState !== "hidden") setNow(Date.now()); };
    const timer = window.setInterval(update, 15_000);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
    };
  }, []);
  return now;
}

function ComingUp() {
  const now = useScheduleClock();
  const [classes, setClasses] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch(PUBLIC_CLASSES_URL, { cache: "no-store", signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(result => {
        if (!controller.signal.aborted) setClasses(result?.ok && Array.isArray(result.data?.classes)
          ? result.data.classes.filter(item => !item.isCanceled).sort((a,b) => a.startTime.localeCompare(b.startTime)) : []);
      }).catch(() => { if (!controller.signal.aborted) setClasses([]); });
    return () => controller.abort();
  }, []);
  const visibleClasses = classes?.filter(item => isClassVisible(item, now)).slice(0, 3);
  return <section className="home-coming-up section" aria-labelledby="coming-up-title">
    <div className="section-heading center"><h2 id="coming-up-title">Coming up</h2><p>Your next class at Cave.</p></div>
    <div className="coming-up-panel">
      <div className="coming-up-list">{visibleClasses?.map(item => {
        const waitlistFull = waitlistAvailability(item.waitlistSize, item.maxWaitlistSize).waitlistFull;
        const status = item.canBook ? "" : item.canWaitlist && !isWaitlistClosed(item.startTime) ? (waitlistFull ? "Waitlist full" : "Waitlist") : "Full";
        return <a className="coming-up-row" key={item.id} href={`${ROUTES.schedule}?focusClass=${encodeURIComponent(item.id)}`} aria-label={`${item.name}, ${item.date}, ${item.time}${status ? `, ${status}` : ""}. View schedule`}>
          <span className="coming-up-avatar" aria-hidden="true"><UserRound /></span>
          <span className="coming-up-details">
            <span className="coming-up-name">{item.name}</span>
            <span className="coming-up-time"><Clock aria-hidden="true" />{item.time}{item.duration ? ` | ${item.duration} min` : ""}</span>
            <span className="coming-up-instructor">{item.instructor}</span>
            {status ? <span className="coming-up-status">{status}</span> : null}
          </span>
        </a>;
      })}</div>
      {visibleClasses?.length === 0 ? <p className="coming-up-empty">See the full schedule for current class availability.</p> : null}
      <div className="coming-up-footer"><a href={ROUTES.schedule}><CalendarDays aria-hidden="true" />View full schedule</a></div>
    </div>
  </section>;
}

function getHomePricingPreview(store, memberships) {
  const fallbackStore = FALLBACK_CACHE.store || {};
  const classPacks = store.classPacks?.length ? store.classPacks : memberships.length ? memberships : fallbackStore.classPacks || [];
  const newbieOffers = store.newbie?.length ? store.newbie : store.starter?.length ? store.starter : fallbackStore.newbie || fallbackStore.starter || [];
  const membershipOptions = store.memberships?.length ? store.memberships : fallbackStore.memberships || [];

  const visibleClassPacks = classPacks.filter((item) => !String(item.name).toLowerCase().includes("training"));

  return [
    ...(isBlackFridayVisible() ? [{ title: "Black Friday", image: blackFridayImage, description: "Newbie, class pack, and membership deals. November 23–December 4.", label: "Black Friday offers", href: "/black-friday", priceLabel: isBlackFridaySaleActive() ? "Shop the offers" : "Opens November 23", items: [] }] : []),
    {
      title: "New Client",
      image: newbieSquare,
      description: "Start with an introductory offer for new clients.",
      label: "First visit",
      href: ROUTES.newbie,
      priceLabel: priceRangeLabel(newbieOffers),
      items: previewStoreItems(newbieOffers, "newbie", 2)
    },
    {
      title: "Memberships",
      image: membershipSquare,
      description: "Make Cave part of your routine with a monthly membership.",
      label: "Monthly",
      href: ROUTES.memberships,
      priceLabel: priceRangeLabel(membershipOptions, "/mo"),
      items: previewStoreItems(groupMembershipItems(membershipOptions), "memberships", 3)
    },
    {
      title: "Class Packs",
      image: packsSquare,
      description: "A pack of classes to book around your schedule.",
      label: "Flexible",
      href: ROUTES.classPacks,
      priceLabel: priceRangeLabel(visibleClassPacks),
      items: previewStoreItems(visibleClassPacks, "classPacks", 3)
    }
  ];
}

function previewStoreItems(items, categoryKey, limit) {
  return items.filter(isPricingItemCurrentlyVisible).slice(0, limit).map((item) => ({
    name: homePricingName(item, categoryKey),
    price: item.price || "Ask studio"
  }));
}

function homePricingName(item, categoryKey) {
  if (categoryKey === "memberships") {
    if (item.sessions) {
      return `${item.sessions} classes / month`;
    }
  }

  return String(item.name || item.sourceName || "Pricing option").replace(/\s+/g, " ").trim();
}

function groupMembershipItems(items) {
  const bySessionCount = new Map();

  items.forEach((item) => {
    const key = String(item.sessions || item.name);
    const current = bySessionCount.get(key);

    if (!current || priceNumber(item.price) < priceNumber(current.price)) {
      bySessionCount.set(key, item);
    }
  });

  return [...bySessionCount.values()].sort((a, b) => Number(a.sessions || 0) - Number(b.sessions || 0));
}

function priceRangeLabel(items, suffix = "") {
  const prices = items.map((item) => item.price).filter(Boolean).sort((a, b) => priceNumber(a) - priceNumber(b));

  if (!prices.length) {
    return "Ask studio";
  }

  return `From ${compactPrice(prices[0])}${suffix}`;
}

function priceNumber(price) {
  const parsed = Number(String(price || "").replace(/[^0-9.]/g, ""));

  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

function compactPrice(price) {
  return String(price || "").replace(/\.00\b/, "");
}

function SimpleInfoPage({ title, kicker, copy }) {
  return (
    <>
      <section className="page-hero">
        <p className="kicker">{kicker}</p>
        <h1>{title}</h1>
        <p className="page-intro">{copy}</p>
      </section>
    </>
  );
}

function TermsPage() {
  return (
    <>
      <section className="page-hero">
        <h1>Terms of service.</h1>
        <p className="page-intro">Memberships, class packs, and promo offers are final sale and follow the studio terms shown before checkout.</p>
      </section>
      <section className="policy-section section page-section">
        <div className="policy-copy">
          <h2>Cave Modern Pilates Membership Agreement</h2>
          <p>Memberships include the class count and commitment term shown on the pricing page. Membership fees are automatically billed each month for the duration of the agreement.</p>
          <p>Unused classes expire at the end of each billing cycle and do not roll over. Memberships are non-transferable, non-refundable, and may not be shared.</p>
          <p>Members who cancel before completing their commitment term remain responsible for the remaining payments due under the agreement.</p>
        </div>
        <div className="policy-copy" id="mobile-messaging-terms">
          <h2>Mobile Messaging Terms</h2>
          <p>By opting in to Cave Modern Pilates text messages, you agree to receive recurring promotional and informational messages, including studio news, offers, booking reminders, and account updates, at the mobile number you provide. Messages may be sent using automated technology. Consent is not a condition of purchase.</p>
          <p>Message frequency varies. Message and data rates may apply. Reply STOP to any message to unsubscribe or HELP for assistance. You may also contact <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> or <a href={`tel:${CONTACT_PHONE}`}>{CONTACT_PHONE_DISPLAY}</a>. Carriers are not liable for delayed or undelivered messages.</p>
          <p>You represent that you are the subscriber or customary user of the mobile number provided and will notify Cave if that number changes. Cave may change or end the messaging program at any time. Your participation is also governed by our <a href={`${ROUTES.policies}#privacy`}>Privacy Policy</a>.</p>
        </div>
      </section>
    </>
  );
}

function NoShowPolicy() {
  return (
    <>
      <p>{NO_SHOW_POLICY.introduction}</p>
      <ul className="no-show-policy-tiers">
        {NO_SHOW_POLICY.tiers.map(({ label, description }) => (
          <li key={label}><strong>{label}:</strong> {description}</li>
        ))}
      </ul>
      <p>{NO_SHOW_POLICY.conclusion}</p>
    </>
  );
}

function PoliciesPage() {
  return (
    <>
      <section className="page-hero">
        <h1>Policies and waiver.</h1>
        <p className="page-intro">Review studio expectations, cancellation rules, and sign the first-class liability waiver.</p>
      </section>

      <section className="waiver-document section page-section" id="liability-waiver">
        <div className="waiver-heading">
          <h2>Cave Pilates, LLC</h2>
          <p>31 Orland Square Drive, Suite B<br />Orland Park, Illinois 60462</p>
          <p>This Waiver and Release of Liability Agreement is entered into by and between Cave Pilates, LLC and the undersigned participant.</p>
        </div>

        <div className="waiver-body" id="waiver-copy">
          {LIABILITY_WAIVER_SECTIONS.map((section, index) => (
            <section className="waiver-clause" key={section.title}>
              <h3>{index + 1}. {section.title}</h3>
              {section.paragraphs.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
              {section.bullets?.length ? (
                <ul>
                  {section.bullets.map((bullet) => (
                    <li key={bullet}>{bullet}</li>
                  ))}
                </ul>
              ) : null}
            </section>
          ))}
        </div>

        <div className="waiver-signature">
          <h3>Sign the waiver</h3>
          <StandaloneWaiverForm />
        </div>
      </section>

      <section className="policy-section section page-section">
        <div className="policy-copy">
          <h2>Cancellation Policy</h2>
          <p>Reservations canceled less than twelve hours before class are treated as late cancellations.</p>
          <p>{LATE_CANCEL_POLICY}</p>
          <p>{CLASS_SWITCH_POLICY}</p>
        </div>
        <div className="policy-copy" id="late-arrival-policy">
          <h2>Late Arrival Policy</h2>
          {LATE_ARRIVAL_POLICY.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
        <div className="policy-copy" id="no-show-policy">
          <h2>No-Show Policy</h2>
          <NoShowPolicy />
        </div>
        <div className="policy-copy" id="privacy">
          <h2>Privacy Policy</h2>
          <p>Cave uses the information you provide to create and manage your studio account, process purchases, schedule classes, provide support, and send communications you request.</p>
          <p>If you choose promotional text updates, Cave records that choice with its studio-management provider. Message frequency varies, message and data rates may apply, and you may reply STOP to opt out or HELP for help. Promotional-text consent is not required to purchase a class, package, or membership.</p>
          <p>Mobile information and text-message consent are not shared with third parties or affiliates for marketing or promotional purposes. Text-message originator opt-in data and consent are excluded from all other data sharing.</p>
          <p>Cave does not sell personal information. Information is shared only with service providers needed for studio operations, payment processing, scheduling, customer support, and communications, with the advertising and analytics providers described below, or when required by law.</p>
          <p><strong>Advertising and analytics.</strong> The website uses cookies and tags from Meta (the Meta Pixel and Conversions API) and Google (Google Analytics and Google Ads) to understand how visitors use the site, measure whether ads lead to sign-ups and purchases, and show Cave ads to people who may be interested. These tools may receive the pages you visit, your browser and device information, your IP address, and, when you make a purchase, the purchase amount and a hashed (scrambled) version of your email address and studio customer ID. Text-message consent and phone numbers collected for texts are never shared with these tools. The site also uses Vercel Web Analytics, which sets no cookies and counts page visits, the referring site, and general device, browser, and country information without identifying you. You can limit ad tracking in your browser's cookie settings, in Meta's Ad Preferences, and in Google's My Ad Center.</p>
          <p><strong>Email and text updates.</strong> Cave uses Klaviyo to send its marketing emails and texts. Klaviyo uses cookies to remember your browser after you open a link in a Cave email, fill in a signup form, or view memberships while signed in; when you are signed in there, the site shares your account email address with Klaviyo. It may record that you visited the site, viewed the memberships page or started a membership purchase, so Cave can send you relevant updates you have agreed to receive. Every marketing email has an unsubscribe link, and you can reply STOP to any text.</p>
          <p><strong>Optional app activity sharing.</strong> When you’re signed in to the Cave app and allow app activity sharing, we send your account email and certain activity to Klaviyo to help us tailor email and text follow-ups. This includes opening the app, viewing memberships and starting membership checkout. We include the membership name and a reference to the selected plan when you start checkout. We use event identifiers to avoid duplicates and store the last reported opening date on your device. Klaviyo may create a profile for you. These events do not include card details or subscribe you to email or text messages. We send marketing messages only through channels you’ve agreed to. You can unsubscribe from marketing emails or reply STOP to marketing texts. For questions, contact support@cavemodernpilates.com. You can change this choice on this device in the app’s Privacy Policy.</p>
        </div>
        <div className="policy-copy" id="account-deletion">
          <h2>Cave app account deletion</h2>
          <p>To request deletion of your Cave Modern Pilates app account and its associated personal data, open Profile → Settings → Request account deletion in the app, or email <a href={`mailto:${CONTACT_EMAIL}?subject=Cave%20app%20account%20deletion%20request`}>{CONTACT_EMAIL}</a> from the address on your account. You can use the email option even if you cannot sign in. We will verify that the request belongs to you and explain the next steps by email.</p>
          <p>The in-app action deactivates your studio profile and signs you out; it does not by itself erase all records held by Cave or Mindbody. We will process a verified deletion request with our studio-management and service providers, remove account and profile data that is no longer needed, and tell you when that work is complete. You may also request deletion of particular personal data without closing the account by emailing us.</p>
          <p>Active membership, booking, payment, dispute, and legal records may need to be retained. Illinois law requires original fitness-service contracts to be kept while in effect and for three years afterward. Other records are kept only for the period required by applicable law or a pending transaction or dispute. Account deletion does not cancel an active membership or waive amounts due; contact the studio separately to discuss cancellation.</p>
        </div>
      </section>
    </>
  );
}

const PRICING_CATALOG_REUSE_MS = 10 * 60 * 1000;
let pricingCatalogRequest = null;
let pricingCatalogRequestedAt = 0;

function loadPricingCatalog(force = false) {
  if (!force && pricingCatalogRequest && Date.now() - pricingCatalogRequestedAt < PRICING_CATALOG_REUSE_MS) {
    return pricingCatalogRequest;
  }
  pricingCatalogRequestedAt = Date.now();
  pricingCatalogRequest = apiRequest("/api/pricing/catalog").catch((error) => {
    // A failed read is not reused.
    pricingCatalogRequest = null;
    throw error;
  });
  return pricingCatalogRequest;
}

function usePricingCatalog(store, memberships) {
  const [catalog, setCatalog] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const refresh = (force = false) => loadPricingCatalog(force === true)
      .then((data) => {
        if (mounted && data?.ok) {
          setCatalog(data.catalog || {});
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) {
          setLoading(false);
        }
      });

    // Prices rarely change: one shared request per 10 minutes for the whole
    // page (every catalog miss costs billed Mindbody calls). Returning to the
    // tab refreshes only once that copy is older than 10 minutes, and a sale
    // boundary still forces a fresh read.
    refresh();
    const boundaryTimers = [...Object.values(BLACK_FRIDAY_WINDOW), ...Object.values(NEW_YEAR_WINDOW)].map(at => { const delay = at - Date.now(); return delay > 0 && delay < 2147483647 ? window.setTimeout(() => refresh(true), delay + 50) : null; });
    const onFocus = () => refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      boundaryTimers.forEach(clearTimeout);
      window.removeEventListener("focus", onFocus);
      mounted = false;
    };
  }, []);

  const groups = pricingStoreGroups(store, memberships);

  const membershipItems = sortMembershipItems(
    catalog
      ? filterPublicPricingItems(catalog.memberships || [])
      : []
  );

  return {
    newbie: catalog
      ? filterPublicPricingItems(catalog.newbie || [])
      : [],

    classPacks: catalog
      ? sortBySessionsAsc(filterPublicPricingItems(catalog.classPacks || []))
      : [],

    dropIn: catalog
      ? filterPublicPricingItems(catalog.dropIn || [])
      : [],

    privateSessions: sortBySessionsAsc(catalog?.privateSessions || []).map((item) => ({ ...item, description: /^\d+ classes?$/.test(item.description || "") ? `${item.sessions} private session${item.sessions === 1 ? "" : "s"}` : item.description })),

    blackFriday: catalog?.blackFriday || [],
    memberships: membershipItems,

    loading
  };
}
function useCart() {
  const [items, setItems] = useState([]);
  const [isOpen, setIsOpen] = useState(false);

  const addItem = (item) => {
    setItems((prev) => {
      const existing = prev.find((i) => i.id === item.id && i.kind === item.kind);
      if (existing) return prev.map((i) => i.id === item.id && i.kind === item.kind ? { ...i, quantity: i.quantity + 1 } : i);
      return [...prev, { ...item, quantity: 1 }];
    });
    setIsOpen(true);
  };

  const removeItem = (id, kind) => setItems((prev) => prev.filter((i) => !(i.id === id && i.kind === kind)));

  const updateQty = (id, kind, qty) => {
    if (qty <= 0) { removeItem(id, kind); return; }
    setItems((prev) => prev.map((i) => i.id === id && i.kind === kind ? { ...i, quantity: qty } : i));
  };

  const clear = () => setItems([]);
  const total = items.reduce((sum, i) => sum + Number(String(i.price || "0").replace(/[^0-9.]/g, "")) * i.quantity, 0);

  return { items, total, isOpen, addItem, removeItem, updateQty, clear, open: () => setIsOpen(true), close: () => setIsOpen(false) };
}

const PRICING_TABS = [
  { key: "newbie", label: "New Client" },
  { key: "classPacks", label: "Class Packs" },
  { key: "memberships", label: "Memberships" },
  { key: "dropIn", label: "Drop In" }
];

// The October bubble opens /class-packs showing only the Buy 3, Get 1 Free pack.
const OCTOBER_OFFER_HREF = `${ROUTES.classPacks}?offer=october#purchase-options`;

function isOctoberOfferView() {
  return new URLSearchParams(window.location.search).get("offer") === "october";
}

function PricingLandingPage({ store, memberships, clientSession }) {
  const [selectedPrivateOption, setSelectedPrivateOption] = useState(null);
  const catalog = usePricingCatalog(store, memberships);
  const octoberOffer = catalog.classPacks.find(isOctoberBuyThreeGetOnePackage);

  return (
    <section className="pricing-choice section">
      <h1 className="sr-only">Pilates memberships, class packs, and pricing in Orland Park</h1>
      <div className="pricing-choice-grid">
        {isBlackFridayVisible() && <a className="pricing-choice-card black-friday" href="/black-friday"><div className="pricing-choice-image bf-bubble" aria-hidden="true"><img src={blackFridayBubble} alt="" /></div><div className="pricing-choice-copy"><strong>Black Friday</strong></div></a>}
        {octoberOffer && (
          <a className="pricing-choice-card october-offer" href={OCTOBER_OFFER_HREF}>
            <div className="pricing-choice-image" role="img" aria-label="Buy 3, get 1 free" style={{ backgroundImage: `url(${octoberOfferImage})` }} />
            <div className="pricing-choice-copy">
              <strong>Buy 3, Get 1 Free</strong>
            </div>
          </a>
        )}
        {PRICING_CATEGORIES.map((category) => (
          <a className={`pricing-choice-card ${category.key}`} href={category.href} key={category.key}>
            <div className="pricing-choice-image" role="img" aria-label={category.title} />
            <div className="pricing-choice-copy">
              <strong>{category.title}</strong>

            </div>
          </a>
        ))}
        {PRIVATE_PRICING_OPTIONS.map((option) => (
          <button
            className={`pricing-choice-card private-option ${option.key}`}
            key={option.key}
            type="button"
            aria-haspopup={option.key === "privateSessions" ? undefined : "dialog"}
            onClick={() => option.key === "privateSessions" ? window.location.assign("/pricing?category=private-sessions") : setSelectedPrivateOption(option)}
          >
            <div className="pricing-choice-image" role="img" aria-label={option.title} />
            <div className="pricing-choice-copy">
              <strong>{option.title}</strong>
            </div>
          </button>
        ))}
      </div>
      {selectedPrivateOption && (
        <div className="private-details-overlay" role="presentation" onMouseDown={() => setSelectedPrivateOption(null)}>
          <section
            className="private-details-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="private-details-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <button className="private-details-close" type="button" aria-label="Close" onClick={() => setSelectedPrivateOption(null)}>
              ×
            </button>
            <div className={`private-details-image ${selectedPrivateOption.key}`} role="img" aria-label={selectedPrivateOption.title} />
            <div className="private-details-content">
              <span>Personalized Cave experiences</span>
              <h2 id="private-details-title">{selectedPrivateOption.title}</h2>
              <p>{selectedPrivateOption.description}</p>
              <p className="private-details-contact">For availability, pricing, and more information, please email our team.</p>
              <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(`${selectedPrivateOption.title} inquiry`)}`}>
                Email {CONTACT_EMAIL}
              </a>
            </div>
          </section>
        </div>
      )}
      <GiftCardPurchaseSection clientSession={clientSession} />
    </section>
  );
}

function GiftCardPurchaseSection({ clientSession }) {
  const { cards, loaded: cardsLoaded, refresh: refreshCards } = useSavedCards(clientSession);
  const [showModal, setShowModal] = useState(false);
  const [showCardForm, setShowCardForm] = useState(false);
  const [giftCards, setGiftCards] = useState([]);
  const [optionsState, setOptionsState] = useState({ type: "idle", message: "" });
  const [purchaseState, setPurchaseState] = useState({ type: "idle", message: "" });
  const [selectedCard, setSelectedCard] = useState("");
  const [form, setForm] = useState({
    giftCardId: "",
    layoutId: "",
    recipientName: "",
    recipientEmail: "",
    title: "A gift from Cave",
    giftMessage: "",
    deliveryDate: new Date().toISOString().slice(0, 10),
    website: ""
  });

  useEffect(() => {
    if (!showModal || giftCards.length || optionsState.type === "loading") return;
    setOptionsState({ type: "loading", message: "Loading gift-card options..." });
    apiRequest("/api/gift-cards/options")
      .then((data) => {
        const options = Array.isArray(data.giftCards) ? data.giftCards : [];
        setGiftCards(options);
        setForm((current) => ({
          ...current,
          giftCardId: current.giftCardId || String(options[0]?.id || ""),
          layoutId: current.layoutId || String(options[0]?.layouts?.[0]?.id || 0)
        }));
        setOptionsState(options.length
          ? { type: "success", message: "" }
          : { type: "error", message: "No online gift cards are currently available in Mindbody." });
      })
      .catch((error) => setOptionsState({ type: "error", message: friendlyApiErrorMessage(error, "Gift cards are temporarily unavailable.") }));
  }, [showModal, giftCards.length, optionsState.type]);

  useEffect(() => {
    if (showModal && cards.length && !selectedCard) setSelectedCard(cards[0].lastFour);
  }, [showModal, cards, selectedCard]);

  const openPurchase = () => {
    if (!clientSession?.signedIn) {
      window.location.href = `/api/auth/start?returnTo=${encodeURIComponent("/pricing#gift-cards")}`;
      return;
    }
    setPurchaseState({ type: "idle", message: "" });
    setShowModal(true);
  };

  const closePurchase = () => {
    if (purchaseState.type !== "loading") {
      setShowModal(false);
      setShowCardForm(false);
    }
  };

  const submitPurchase = async (event) => {
    event.preventDefault();
    setPurchaseState({ type: "idle", message: "" });

    if (!/^\d{4}$/.test(selectedCard)) {
      setPurchaseState({ type: "error", message: "Please select or add a saved payment card." });
      return;
    }

    setPurchaseState({ type: "loading", message: "Purchasing and scheduling your gift card..." });
    try {
      const selectedGiftCard = giftCards.find((card) => String(card.id) === String(form.giftCardId));
      const data = await apiRequest("/api/gift-cards/purchase", {
        method: "POST",
        body: {
          ...form,
          trackingEventId: newTrackingEventId(),
          giftCardId: Number(form.giftCardId),
          layoutId: Number(form.layoutId || selectedGiftCard?.layouts?.[0]?.id || 0),
          storedCardLastFour: selectedCard
        }
      });
      trackConversionReceipt(data.tracking, clientSession?.user?.email);
      setPurchaseState({
        type: "success",
        message: `Gift card purchased${data.purchase?.RecipientEmail ? ` for ${data.purchase.RecipientEmail}` : ""}. Mindbody will deliver it on the selected date.`
      });
    } catch (error) {
      if (error.loginUrl) {
        window.location.href = error.loginUrl;
        return;
      }
      if (error.data?.paymentAuthenticationUrl) {
        window.location.href = error.data.paymentAuthenticationUrl;
        return;
      }
      setPurchaseState({ type: "error", message: friendlyApiErrorMessage(error, "Gift card purchase could not be completed.") });
    }
  };

  return (
    <section className="gift-card-purchase" id="gift-cards" aria-labelledby="gift-card-title">
      <div className="gift-card-visual category-gift-art" role="img" aria-label="Gift Cards" />
      <div className="gift-card-copy">
        <p className="gift-card-eyebrow">Give the gift of movement</p>
        <h2 id="gift-card-title">Cave Gift Cards</h2>
        <button className="pill-button black gift-card-button" type="button" onClick={openPurchase}>
          {clientSession?.signedIn ? "Buy a Gift Card" : "Sign In to Buy"}
        </button>
      </div>

      {showModal ? (
        <div className="purchase-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="gift-card-modal-title">
          <button className="purchase-modal-backdrop" type="button" onClick={closePurchase} aria-label="Close gift card checkout" />
          <div className="purchase-modal gift-card-modal">
            <div className="purchase-modal-header">
              <div>
                <p className="gift-card-eyebrow">Secure Mindbody checkout</p>
                <h3 className="gift-card-modal-title" id="gift-card-modal-title">Send a Cave Gift Card</h3>
              </div>
              <button className="cart-close" type="button" onClick={closePurchase} aria-label="Close"><X size={20} strokeWidth={1.7} /></button>
            </div>

            {purchaseState.type === "success" ? (
              <div className="purchase-modal-success">
                <div className="gift-card-success-mark"><Gift size={28} /></div>
                <p className="form-status success">{purchaseState.message}</p>
                <button className="pill-button black" type="button" onClick={closePurchase}>Done</button>
              </div>
            ) : showCardForm ? (
              <AddCardForm
                clientSession={clientSession}
                onCancel={() => setShowCardForm(false)}
                onSuccess={() => {
                  refreshCards();
                  setSelectedCard("");
                  setShowCardForm(false);
                }}
              />
            ) : (
              <form className="gift-card-form" onSubmit={submitPurchase}>
                <label className="payment-safe-field">
                  <span>Gift-card amount</span>
                  <select required value={form.giftCardId} onChange={(event) => {
                    const selected = giftCards.find((card) => String(card.id) === event.target.value);
                    setForm({ ...form, giftCardId: event.target.value, layoutId: String(selected?.layouts?.[0]?.id || 0) });
                  }} disabled={optionsState.type === "loading"}>
                    <option value="">Choose an amount</option>
                    {giftCards.map((card) => (
                      <option key={card.id} value={card.id}>
                        ${Number(card.cardValue).toFixed(2)}{card.description && !/^gift card$/i.test(card.description) ? ` — ${card.description}` : ""}
                      </option>
                    ))}
                  </select>
                </label>

                {giftCards.find((card) => String(card.id) === String(form.giftCardId))?.layouts?.length > 1 ? (
                  <label className="payment-safe-field">
                    <span>Email design</span>
                    <select value={form.layoutId} onChange={(event) => setForm({ ...form, layoutId: event.target.value })}>
                      {giftCards.find((card) => String(card.id) === String(form.giftCardId)).layouts.map((layout) => (
                        <option key={layout.id} value={layout.id}>{layout.name}</option>
                      ))}
                    </select>
                  </label>
                ) : null}

                <div className="gift-card-form-row">
                  <label className="payment-safe-field">
                    <span>Recipient name</span>
                    <input required maxLength={20} value={form.recipientName} onChange={(event) => setForm({ ...form, recipientName: event.target.value })} placeholder="First name" />
                  </label>
                  <label className="payment-safe-field">
                    <span>Delivery date</span>
                    <input required type="date" min={new Date().toISOString().slice(0, 10)} value={form.deliveryDate} onChange={(event) => setForm({ ...form, deliveryDate: event.target.value })} />
                  </label>
                </div>

                <label className="payment-safe-field">
                  <span>Recipient email</span>
                  <input required type="email" maxLength={100} autoComplete="email" value={form.recipientEmail} onChange={(event) => setForm({ ...form, recipientEmail: event.target.value })} placeholder="recipient@email.com" />
                </label>

                <label className="payment-safe-field">
                  <span>Gift-card title</span>
                  <input required maxLength={20} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} />
                </label>

                <label className="payment-safe-field">
                  <span>Personal message <small>{form.giftMessage.length}/300</small></span>
                  <textarea maxLength={300} rows={3} value={form.giftMessage} onChange={(event) => setForm({ ...form, giftMessage: event.target.value })} placeholder="Add a note for the recipient" />
                </label>

                <input className="gift-card-honeypot" tabIndex={-1} autoComplete="off" aria-hidden="true" name="website" value={form.website} onChange={(event) => setForm({ ...form, website: event.target.value })} />

                <div className="payment-safe-box gift-card-payment">
                  {cardsLoaded && cards.length ? (
                    <label className="payment-safe-field">
                      <span>Payment card</span>
                      <select required value={selectedCard} onChange={(event) => setSelectedCard(event.target.value)}>
                        <option value="">Select a saved card</option>
                        {cards.map((card) => (
                          <option key={`${card.cardType}-${card.lastFour}`} value={card.lastFour}>
                            {card.cardType ? `${card.cardType} ` : "Card "}ending in {card.lastFour}
                            {card.expMonth && card.expYear ? ` (exp ${card.expMonth}/${card.expYear})` : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : cardsLoaded ? (
                    <p>No saved payment card is on your Mindbody account.</p>
                  ) : <p>Loading saved cards...</p>}
                  <button className="text-button" type="button" onClick={() => setShowCardForm(true)}>{cards.length ? "Add another card" : "Add a payment card"}</button>
                </div>

                {optionsState.message ? <p className={`form-status ${optionsState.type === "error" ? "error" : ""}`}>{optionsState.message}</p> : null}
                {purchaseState.message ? <p className={`form-status ${purchaseState.type === "error" ? "error" : ""}`}>{purchaseState.message}</p> : null}

                <button className="pill-button black gift-card-confirm" type="submit" disabled={purchaseState.type === "loading" || optionsState.type !== "success"}>
                  {purchaseState.type === "loading" ? "Processing securely..." : "Purchase Gift Card"}
                </button>
                <p className="gift-card-security">Payment is processed by Mindbody using your saved card. The recipient receives the gift card by email.</p>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}

function useSavedCards(clientSession) {
  const [cards, setCards] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!clientSession?.signedIn) {
      setCards([]);
      setLoaded(true);
      return;
    }

    let isMounted = true;
    setLoaded(false);
    apiRequest("/api/client/saved-cards")
      .then((data) => {
        if (isMounted) {
          setCards(Array.isArray(data.cards) ? data.cards : []);
          setLoaded(true);
        }
      })
      .catch(() => {
        if (isMounted) {
          setCards([]);
          setLoaded(true);
        }
      });

    return () => {
      isMounted = false;
    };
  }, [clientSession, refreshTick]);

  return { cards, loaded, refresh: () => setRefreshTick((n) => n + 1) };
}

// Credit on the client's studio account, such as a gift card the desk loaded.
// Read only while a checkout is open, to keep Mindbody calls down.
function useAccountCredit(enabled) {
  const [accountCredit, setAccountCredit] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let isMounted = true;
    apiRequest("/api/client/account-credit")
      .then((data) => { if (isMounted) setAccountCredit(Number(data.accountCredit) || 0); })
      .catch(() => {});
    return () => { isMounted = false; };
  }, [enabled]);

  return [accountCredit, setAccountCredit];
}

function AddCardForm({ clientSession, onSuccess, onCancel }) {
  const emptyForm = { number: "", expiry: "", cardHolder: "", address: "", city: "", state: "", postalCode: "" };
  const [form, setForm] = useState(emptyForm);
  const [status, setStatus] = useState({ type: "", message: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [profileCheck, setProfileCheck] = useState({ state: "checking", message: "" });
  const checkProfile = async () => {
    setProfileCheck({ state: "checking", message: "" });
    try {
      await apiRequest("/api/account/payment-card");
      setProfileCheck({ state: "ready", message: "" });
    } catch (error) {
      if (error.loginUrl) { window.location.href = error.loginUrl; return; }
      setProfileCheck({ state: "error", message: error.message || "We couldn’t check your studio profile. Please try again." });
    }
  };
  useEffect(() => { checkProfile(); }, []);

  const formatCardNumber = (raw) => {
    const digits = raw.replace(/\D/g, "").slice(0, 16);
    return digits.replace(/(\d{4})(?=\d)/g, "$1 ");
  };

  const formatExpiry = (raw) => {
    const digits = raw.replace(/\D/g, "").slice(0, 4);
    return digits.length >= 3 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
  };

  const handleChange = (field, transform) => (e) => {
    const val = transform ? transform(e.target.value) : e.target.value;
    setForm((f) => ({ ...f, [field]: val }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setStatus({ type: "", message: "" });

    const digits = form.number.replace(/\D/g, "");
    if (digits.length < 13) {
      setStatus({ type: "error", message: "Please enter a valid card number." });
      return;
    }

    const expiryMatch = form.expiry.match(/^(\d{2})\/(\d{2,4})$/);
    if (!expiryMatch) {
      setStatus({ type: "error", message: "Please enter expiry as MM/YY." });
      return;
    }
    const [, expMonth, expYearShort] = expiryMatch;
    const expYear = expYearShort.length === 2 ? `20${expYearShort}` : expYearShort;

    if (!form.cardHolder.trim()) {
      setStatus({ type: "error", message: "Please enter the name on the card." });
      return;
    }
    if (!form.address.trim()) {
      setStatus({ type: "error", message: "Please enter the billing address." });
      return;
    }
    if (!form.city.trim()) {
      setStatus({ type: "error", message: "Please enter the billing city." });
      return;
    }
    if (!form.state.trim()) {
      setStatus({ type: "error", message: "Please enter the billing state." });
      return;
    }
    if (!form.postalCode.trim()) {
      setStatus({ type: "error", message: "Please enter the billing ZIP code." });
      return;
    }

    setIsSubmitting(true);
    try {
      const saved = await apiRequest("/api/account/payment-card", {
        method: "POST",
        body: {
          cardNumber: digits,
          expMonth,
          expYear,
          cardHolder: form.cardHolder.trim(),
          address: form.address.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          postalCode: form.postalCode.trim()
        }
      });
      // Clear all card fields immediately after successful submission
      setForm(emptyForm);
      setStatus({ type: "success", message: "Card saved to your studio account." });
      onSuccess?.(saved?.card || null);
    } catch (error) {
      if (error.loginUrl) { window.location.href = error.loginUrl; return; }
      setStatus({ type: "error", message: error.message || "Could not save card. Please try again." });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (profileCheck.state !== "ready") {
    return <div className="add-card-form" role="status">
      <p>{profileCheck.state === "checking" ? "Checking your studio profile…" : profileCheck.message}</p>
      {profileCheck.state === "error" ? <>
        <a className="pill-button black" href="/account">Complete Studio Profile</a>
        <button type="button" className="text-button" onClick={checkProfile}>Try Again</button>
      </> : null}
      {onCancel ? <button type="button" className="text-button" onClick={onCancel}>Cancel</button> : null}
    </div>;
  }

  return (
    <form className="add-card-form" onSubmit={handleSubmit} autoComplete="on">
      <p className="add-card-form-title">Add a payment card</p>
      <label className="payment-safe-field">
        <span>Card number</span>
        <input
          type="text"
          inputMode="numeric"
          autoComplete="cc-number"
          placeholder="1234 5678 9012 3456"
          value={form.number}
          onChange={handleChange("number", formatCardNumber)}
          maxLength={19}
          required
        />
      </label>
      <div className="add-card-two-col">
        <label className="payment-safe-field">
          <span>Expiry</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="cc-exp"
            placeholder="MM/YY"
            value={form.expiry}
            onChange={handleChange("expiry", formatExpiry)}
            maxLength={5}
            required
          />
        </label>
        <label className="payment-safe-field">
          <span>Name on card</span>
          <input
            type="text"
            autoComplete="cc-name"
            placeholder="Full name"
            value={form.cardHolder}
            onChange={handleChange("cardHolder")}
            required
          />
        </label>
      </div>
      <label className="payment-safe-field">
        <span>Billing address</span>
        <input
          type="text"
          autoComplete="billing address-line1"
          placeholder="123 Main St"
          value={form.address}
          onChange={handleChange("address")}
          required
        />
      </label>
      <div className="add-card-three-col">
        <label className="payment-safe-field">
          <span>City</span>
          <input
            type="text"
            autoComplete="billing address-level2"
            placeholder="City"
            value={form.city}
            onChange={handleChange("city")}
            required
          />
        </label>
        <label className="payment-safe-field">
          <span>State</span>
          <input
            type="text"
            autoComplete="billing address-level1"
            placeholder="IL"
            value={form.state}
            onChange={handleChange("state")}
            maxLength={2}
            required
          />
        </label>
        <label className="payment-safe-field">
          <span>ZIP</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="billing postal-code"
            placeholder="60601"
            value={form.postalCode}
            onChange={handleChange("postalCode", (v) => v.replace(/[^\d-]/g, "").slice(0, 10))}
            maxLength={10}
            required
          />
        </label>
      </div>
      <div className="add-card-actions">
        <button type="submit" className="pill-button black" disabled={isSubmitting}>
          {isSubmitting ? "Saving..." : "Save Card"}
        </button>
        {onCancel ? (
          <button type="button" className="text-button" onClick={onCancel} disabled={isSubmitting}>
            Cancel
          </button>
        ) : null}
      </div>
      <p className="payment-safe-note">Card info is sent securely to Mindbody. Cave never stores card numbers.</p>
      {status.message ? <p className={`form-status ${status.type}`}>{status.message}</p> : null}
    </form>
  );
}

const BLACK_FRIDAY_ORDER = ["100066", "100067", "100068", "120", "117", "104", "118", "122", "119"];
const offerKey = (item) => `${item.kind || "service"}-${item.id}`;

function BlackFridayShop({ store, memberships, clientSession, setClientSession, isSessionLoading, cart }) {
  const catalog = usePricingCatalog(store, memberships);
  const { cards, loaded, refresh } = useSavedCards(clientSession);
  const active = isBlackFridaySaleActive();
  const [checkoutItem, setCheckoutItem] = useState(null);
  const [pendingBuy, setPendingBuy] = useState(() => new URLSearchParams(window.location.search).get("buy") || "");
  const inApp = typeof navigator !== "undefined" ? detectInAppBrowser(navigator.userAgent) : null;
  const signedOut = !isSessionLoading && !clientSession?.signedIn;

  const clearPendingBuy = () => {
    setPendingBuy("");
    const url = new URL(window.location.href);
    if (url.searchParams.has("buy")) {
      url.searchParams.delete("buy");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  };

  const notice = active ? <>
    {inApp ? <InAppBrowserNotice inApp={inApp} /> : null}
    {signedOut ? <p className="bf-new-client-note"><strong>New to Cave?</strong> Tap <em>Buy Now</em> and continue with your name, email and phone. No Mindbody account or app needed.</p> : null}
  </> : null;

  return <>
    <BlackFridayPage active={active} expired={!isBlackFridayVisible()} notice={notice}
      liveOffers={[...(catalog.blackFriday || [])].sort((a, b) => BLACK_FRIDAY_ORDER.indexOf(String(a.id)) - BLACK_FRIDAY_ORDER.indexOf(String(b.id)))}
      renderOffer={(item) =>
        <PricingCard key={offerKey(item)} item={item}
          category={{ key: item.kind === "contract" ? "memberships" : "blackFriday", href: "/black-friday" }}
          savedCards={cards} cardsLoaded={loaded} clientSession={clientSession} onCardAdded={refresh}
          onAddToCart={item.kind === "service" ? () => cart.addItem(item) : undefined} onPurchaseSuccess={refresh}
          onSignedOutBuy={setCheckoutItem}
          autoOpen={Boolean(pendingBuy) && pendingBuy === offerKey(item)} onAutoOpened={clearPendingBuy} />
      } />
    {checkoutItem ? <NewClientCheckout item={checkoutItem} returnTo={`/black-friday?buy=${encodeURIComponent(offerKey(checkoutItem))}`}
      onClose={() => setCheckoutItem(null)}
      onCreated={(session) => { setPendingBuy(offerKey(checkoutItem)); setCheckoutItem(null); setClientSession(session); }} /> : null}
    {active && cart.items.length > 0 && <button className="cart-fab" onClick={cart.open}>Cart ({cart.items.reduce((sum, item) => sum + item.quantity, 0)})</button>}
    {active && cart.isOpen && <CartDrawer cart={cart} clientSession={clientSession} savedCards={cards} cardsLoaded={loaded} onCardAdded={refresh} />}
  </>;
}

function InAppBrowserNotice({ inApp }) {
  const [copied, setCopied] = useState(false);
  const href = window.location.href;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(href);
      setCopied(true);
    } catch {
      window.prompt("Copy this link and open it in Safari or Chrome:", href);
    }
  };
  const browser = inApp.platform === "android" ? "Chrome" : "Safari";
  return <div className="bf-inapp-notice" role="note">
    <p><strong>You’re in the {inApp.app} browser.</strong> Checkout is quickest in {inApp.platform === "other" ? "your phone’s browser" : browser}.</p>
    <div className="bf-inapp-actions">
      {inApp.platform !== "other" ? <a className="pill-button black" href={externalBrowserUrl(href, inApp.platform)}>Open in {browser}</a> : null}
      <button className="text-button" type="button" onClick={copy}>{copied ? "Link copied" : "Copy link"}</button>
    </div>
    <p className="bf-inapp-hint">Or tap <strong>•••</strong> at the top and choose <strong>Open in {inApp.platform === "android" ? "browser" : "external browser"}</strong>. You can also stay here and tap Buy Now.</p>
  </div>;
}

function NewClientCheckout({ item, returnTo, onClose, onCreated }) {
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", phone: "", acceptWaiver: false, promotionalTexts: false });
  const [status, setStatus] = useState({ type: "", message: "", loginUrl: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const signInHref = authStartHref(returnTo);
  const isIntro = String(item.id) === "100066" || isTwoWeekUnlimitedIntro(item);
  const set = (field) => (event) => {
    const value = event.target.type === "checkbox" ? event.target.checked : event.target.value;
    setForm((current) => ({ ...current, [field]: value }));
    setStatus({ type: "", message: "", loginUrl: "" });
  };

  useEffect(() => {
    const closeOnEscape = (event) => { if (event.key === "Escape" && !isSubmitting) onClose(); };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [isSubmitting]);

  const submit = async (event) => {
    event.preventDefault();
    if (!form.firstName.trim() || !form.lastName.trim()) return setStatus({ type: "error", message: "Please enter your first and last name." });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) return setStatus({ type: "error", message: "Please enter a valid email address." });
    const phone = normalizeMobilePhone(form.phone);
    if (!phone) return setStatus({ type: "error", message: MOBILE_PHONE_ERROR });
    if (!form.acceptWaiver) return setStatus({ type: "error", message: "Please agree to the studio waiver to continue." });
    setIsSubmitting(true);
    setStatus({ type: "loading", message: "Creating your Cave account…" });
    try {
      const result = await apiRequest("/api/auth/new-client", {
        method: "POST",
        body: { ...form, firstName: form.firstName.trim(), lastName: form.lastName.trim(), email: form.email.trim(), phone, returnTo, trackingEventId: newTrackingEventId() }
      });
      trackConversionReceipt(result.tracking, form.email.trim());
      onCreated(result.session);
    } catch (error) {
      setIsSubmitting(false);
      if (error.data?.clientExists || error.clientExists) {
        setStatus({ type: "error", message: error.message || "You already have a Cave account with this email.", loginUrl: signInHref });
        return;
      }
      setStatus({ type: "error", message: friendlyApiErrorMessage(error, "We could not create your account. Please try again.") });
    }
  };

  return createPortal(
    <div className="purchase-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="new-client-checkout-title">
      <div className="purchase-modal-backdrop" onClick={() => { if (!isSubmitting) onClose(); }} />
      <div className="purchase-modal new-client-checkout">
        <div className="purchase-modal-header">
          <div>
            <p className="purchase-modal-price">{hasNewYearOffer(item) ? money(item.firstPaymentAmountTotal) : item.price}{item.kind === "contract" ? <small className="pricing-price-period">{hasNewYearOffer(item) ? "first month" : "per month"}</small> : null}</p>
            <h3 className="purchase-modal-name" id="new-client-checkout-title">{item.name}</h3>
            {hasNewYearOffer(item) ? <p className="payment-safe-note">{newYearBilling(item)}</p> : null}
            {isAnyClassPack(item) ? <p className="payment-safe-note">{classPackExpiryText(item)}</p> : null}
          </div>
          <button className="cart-close" type="button" onClick={onClose} disabled={isSubmitting} aria-label="Close"><X size={20} strokeWidth={1.7} /></button>
        </div>
        <a className="new-client-signin" href={signInHref}>Already have a Cave or Mindbody account? <strong>Sign in</strong></a>
        <form className="new-client-form" onSubmit={submit} autoComplete="on" noValidate>
          <p className="add-card-form-title">New to Cave? Continue with your email</p>
          <div className="add-card-two-col">
            <label className="payment-safe-field"><span>First name</span><input type="text" autoComplete="given-name" value={form.firstName} onChange={set("firstName")} disabled={isSubmitting} required /></label>
            <label className="payment-safe-field"><span>Last name</span><input type="text" autoComplete="family-name" value={form.lastName} onChange={set("lastName")} disabled={isSubmitting} required /></label>
          </div>
          <label className="payment-safe-field"><span>Email</span><input type="email" inputMode="email" autoComplete="email" autoCapitalize="off" value={form.email} onChange={set("email")} disabled={isSubmitting} required /></label>
          <label className="payment-safe-field"><span>Mobile phone</span><input type="tel" inputMode="tel" autoComplete="tel" placeholder="(708) 555-0123" value={form.phone} onChange={set("phone")} disabled={isSubmitting} required /></label>
          <label className="agreement-accept">
            <input type="checkbox" checked={form.acceptWaiver} onChange={set("acceptWaiver")} disabled={isSubmitting} />
            <span>I have read and agree to the <a href="/assets/cave-modern-pilates-liability-waiver.pdf" target="_blank" rel="noreferrer">studio waiver and release</a>. Typing my name above is my signature.</span>
          </label>
          <label className="agreement-accept">
            <input type="checkbox" checked={form.promotionalTexts} onChange={set("promotionalTexts")} disabled={isSubmitting} />
            <span>Text me class reminders and studio offers (optional).</span>
          </label>
          {status.message ? <p className={`form-status ${status.type === "loading" ? "" : status.type}`} role="status">{status.message}</p> : null}
          {status.loginUrl ? <a className="pill-button black" href={status.loginUrl}>Sign in to buy</a> : null}
          <button className="book-class" type="submit" disabled={isSubmitting}>{isSubmitting ? "Creating account…" : "Continue to payment"}</button>
          <p className="payment-safe-note">Next you’ll add a card. It’s saved securely to your studio account in Mindbody, and Cave never stores card numbers.</p>
        </form>
        {isIntro ? <a className="new-client-fallback" href={mindbodyPricingOptionUrl(item.id)} target="_blank" rel="noreferrer">Having trouble? Buy the {compactPrice(item.price)} intro on Mindbody instead</a> : null}
      </div>
    </div>,
    document.body
  );
}

function PricingCategoryPage({ category, store, memberships, clientSession, setClientSession, isSessionLoading, cart }) {
  const groups = usePricingCatalog(store, memberships);
  // New clients on the new-client pages (where intro ads land) buy without a
  // Mindbody login: name, email, phone and waiver, then the card + pay step.
  const newYearLive = category.key === "memberships" && isNewYearOfferActive() && newYearOffers(groups.memberships).length > 0;
  const newClientCheckout = (category.key === "newbie" || newYearLive) && typeof setClientSession === "function";
  const signedOut = !isSessionLoading && !clientSession?.signedIn;
  const [checkoutItem, setCheckoutItem] = useState(null);
  const [pendingBuy, setPendingBuy] = useState(() => category.key === "newbie" || (category.key === "memberships" && isNewYearOfferActive()) ? new URLSearchParams(window.location.search).get("buy") || "" : "");
  const clearPendingBuy = () => {
    setPendingBuy("");
    const url = new URL(window.location.href);
    if (url.searchParams.has("buy")) {
      url.searchParams.delete("buy");
      window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
    }
  };
  const buyReturnTo = (item) => {
    const url = new URL(window.location.href);
    url.searchParams.set("buy", offerKey(item));
    return `${url.pathname}${url.search}`;
  };
  const startNewClientCheckout = (item) => {
    trackInitiateCheckout([{ name: item.name, price: item.price, quantity: 1 }]);
    setCheckoutItem(item);
  };
  const categoryItems = groups[category.key] || [];
  const introViewRequested = category.key === "newbie" && new URLSearchParams(window.location.search).get("offer") === "intro";
  const featuredIntro = categoryItems.find(item => isTwoWeekUnlimitedIntro(item) && item.sellOnline !== false);
  const isIntroOffer = category.key === "newbie" && Boolean(featuredIntro) && (introViewRequested || categoryItems.length === 1);
  const octoberItems = category.key === "classPacks" && isOctoberOfferView() ? categoryItems.filter(isOctoberBuyThreeGetOnePackage) : [];
  const showOctoberOnly = octoberItems.length > 0;
  const standardItems = category.key === "classPacks"
    ? withoutOctoberBuyThreeGetOnePackage(categoryItems)
    : categoryItems;
  const introPack = category.key === "newbie" ? selectNewClientIntro(standardItems) : null;
  const items = [...(isIntroOffer ? [featuredIntro] : showOctoberOnly ? octoberItems : standardItems)].sort((a, b) =>
    category.key === "newbie" ? Number(b.id === introPack?.id) - Number(a.id === introPack?.id) : 0
  );
  const claimIntro = () => {
    if (!introPack) return;
    if (newClientCheckout && signedOut) return startNewClientCheckout(introPack);
    if (!cart) return;
    if (cart.items.some((item) => item.id === introPack.id)) cart.open();
    else cart.addItem(introPack);
  };
  const [activeMemberships, setActiveMemberships] = useState([]);
  const [isCurrentMember, setIsCurrentMember] = useState(false);
  const { cards: savedCards, loaded: cardsLoaded, refresh: refreshCards } = useSavedCards(clientSession);
  const totalQty = cart ? cart.items.reduce((n, i) => n + i.quantity, 0) : 0;

  useEffect(() => {
    let mounted = true;

    if (category.key !== "memberships" || !clientSession?.signedIn) {
      setActiveMemberships([]);
      setIsCurrentMember(false);
      return () => { mounted = false; };
    }

    // Only contracts are needed here: skip the schedule and reward reads.
    apiRequest("/api/client/dashboard?schedule=0&rewards=0")
      .then((data) => {
        if (!mounted) return;
        setActiveMemberships(Array.isArray(data?.contracts) ? data.contracts : []);
        setIsCurrentMember(Boolean(data?.contracts?.length || data?.eligibility?.upcomingMemberships?.length || data?.eligibility?.hasSuspendedMembership));
      })
      .catch(() => {
        if (mounted) setActiveMemberships([]);
      });

    return () => { mounted = false; };
  }, [category.key, clientSession?.signedIn]);

  return (
    <>
      <div className={isIntroOffer ? "intro-offer-layout" : "pricing-category-layout"}>
      <section className={`pricing-category-heading section page-section ${category.key}`}>
        {isIntroOffer ? <p className="intro-offer-eyebrow">NEW CLIENT PROMO</p> : null}
        <h1>{showOctoberOnly ? "Buy 3, Get 1 Free" : isIntroOffer ? "14 days. Unlimited Cave." : category.title}</h1>
        {showOctoberOnly ? <a className="october-offer-all-link" href={ROUTES.classPacks}>See all class packs</a> : null}
        {newYearLive && !isCurrentMember ? <NewYearMembershipIntro signedOut={signedOut} /> : null}
        {category.key === "memberships" ? <MembershipPerks /> : null}
        {category.key === "privateSessions" ? <p className="private-sessions-intro">One-on-one instruction, with time and attention focused on you.</p> : null}
        {isIntroOffer ? (
          <div className="intro-offer-copy">
            <p>Unlimited reformer classes for {compactPrice(featuredIntro.price)}. New clients only.</p>
            <p>No reformer experience needed. We’ll help you get set up and guide you through every move.</p>
            <div className="intro-offer-actions">
              <button className="pill-button black" type="button" onClick={() => newClientCheckout && signedOut ? startNewClientCheckout(featuredIntro) : claimIntro()} disabled={!cart && !(newClientCheckout && signedOut)}>Get my 14 days · {compactPrice(featuredIntro.price)}</button>
              <a href={ROUTES.newbie}>See all new-client offers <span aria-hidden="true">↗</span></a>
            </div>
            {newClientCheckout && signedOut ? <p className="bf-new-client-note"><strong>New to Cave?</strong> Continue with your name, email and phone. No Mindbody account or app needed.</p> : null}
          </div>
        ) : category.key === "newbie" && items.length === 1 && introPack ? <NewbieIntroLead onClaim={claimIntro} available={Boolean(cart) || (newClientCheckout && signedOut)} /> : null}
      </section>

      <section className="pricing-store pricing-store-page section" id="purchase-options" aria-label={`${category.title} purchase options`}>
        {groups.loading ? (
        <p className="empty-schedule">Loading pricing options...</p>
      ) : items.length ? (
          <div className={`pricing-card-grid ${category.key}`}>
            {items.map((item) => (
              <PricingCard
                key={`${item.kind}-${item.id}`}
                item={isCurrentMember ? withoutNewYearOffer(item) : item}
                category={isIntroOffer ? { ...category, introOffer: true, href: `${ROUTES.newbie}?offer=intro` } : category}
                isCurrentMembership={category.key === "memberships" && activeMemberships.some((membership) => membershipsMatch(item, membership))}
                savedCards={savedCards}
                cardsLoaded={cardsLoaded}
                clientSession={clientSession}
                onCardAdded={refreshCards}
                onAddToCart={cart && item.kind === "service" ? () => cart.addItem(item) : undefined}
                onPurchaseSuccess={refreshCards}
                onSignedOutBuy={newClientCheckout ? setCheckoutItem : undefined}
                autoOpen={Boolean(pendingBuy) && pendingBuy === offerKey(item)}
                onAutoOpened={clearPendingBuy}
              />
            ))}
          </div>
        ) : (
          <p className="empty-schedule">No online pricing options are available in this category right now.</p>
        )}
      </section>

      </div>

      {checkoutItem ? <NewClientCheckout item={checkoutItem} returnTo={buyReturnTo(checkoutItem)}
        onClose={() => setCheckoutItem(null)}
        onCreated={(session) => { setPendingBuy(offerKey(checkoutItem)); setCheckoutItem(null); setClientSession(session); }} /> : null}

      {category.key === "newbie" ? <>
        <NewbieWhatToExpect />
        {!isIntroOffer && items.length === 1 && introPack && ((cart && !cart.isOpen) || (newClientCheckout && signedOut)) && !checkoutItem ? <button className="pill-button black newbie-sticky-cta" onClick={claimIntro}>Claim my intro · {compactPrice(introPack.price)}</button> : null}
      </> : null}

      {cart && totalQty > 0 ? (
        <button className="cart-fab" type="button" onClick={cart.open} aria-label={`Open cart, ${totalQty} item${totalQty !== 1 ? "s" : ""}`}>
          <span className="cart-fab-icon"><Plus size={16} strokeWidth={2.5} /></span>
          <span>Cart ({totalQty}) &middot; ${cart.total.toFixed(2)}</span>
        </button>
      ) : null}

      {cart?.isOpen ? (
        <CartDrawer cart={cart} clientSession={clientSession} savedCards={savedCards} cardsLoaded={cardsLoaded} onCardAdded={refreshCards} />
      ) : null}
    </>
  );
}

function newbieHeadline(items) {
  const pack = selectNewClientIntro(items);
  if (!pack) return "";
  return isTwoWeekUnlimitedIntro(pack)
    ? `2 weeks unlimited for ${compactPrice(pack.price)}`
    : `3 reformer classes for ${compactPrice(pack.price)}`;
}

function NewbieIntroLead({ onClaim, available }) {
  return (
    <div className="newbie-intro-lead">
      <p>New clients only. Women's reformer Pilates at Orland Square. No experience needed: your instructor sets up your reformer and guides every move.</p>
      <button className="pill-button black newbie-intro-cta" type="button" onClick={onClaim} disabled={!available}>Claim my intro</button>
    </div>
  );
}

function NewbieWhatToExpect() {
  return (
    <section className="newbie-expect section page-section" aria-labelledby="newbie-expect-title">
      <h2 id="newbie-expect-title">Your first class at Cave</h2>
      <ol className="newbie-expect-steps">
        <li><strong>Book online.</strong> Buy your intro, then pick any class on the <a href={ROUTES.schedule}>schedule</a>.</li>
        <li><strong>Arrive 10 minutes early.</strong> We'll show you around and sign your waiver if you haven't yet.</li>
        <li><strong>Your instructor sets you up.</strong> Springs, straps and every move are cued, so you just follow along.</li>
      </ol>
      <details><summary>Do I need Pilates experience?</summary><p>{FAQ_ITEMS.find((item) => item.id === "first-class").answer[0]}</p></details>
      <details><summary>What if I need to cancel?</summary><p>Cancel at least 12 hours before class. A late cancellation costs $20. <a href={ROUTES.policies}>Read studio policies.</a></p></details>
      <p><a href={ROUTES.schedule}>See available class times</a> · <a href={ROUTES.about}>Meet Hala, Cave’s founder</a></p>
      <p className="newbie-expect-sms">Not ready yet? <a href={ROUTES.sms}>Get class openings by text.</a></p>
    </section>
  );
}

function MembershipPerks() {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isOpen]);

  return (
    <>
      <button className="membership-perks-trigger" type="button" onClick={() => setIsOpen(true)}>
        <span>Unlimited Member Perks</span>
        <span className="membership-perks-trigger-icon" aria-hidden="true"><Plus size={18} /></span>
      </button>

      {isOpen ? createPortal(
        <div className="membership-perks-overlay" role="dialog" aria-modal="true" aria-labelledby="membership-perks-title">
          <button className="membership-perks-backdrop" type="button" aria-label="Close membership perks" onClick={() => setIsOpen(false)} />
          <article className="membership-perks-modal">
            <div className="membership-perks-header">
              <div>
                <p className="membership-perks-kicker">Exclusive unlimited member benefits</p>
                <h2 id="membership-perks-title">Unlimited Membership Perks</h2>
              </div>
              <button className="membership-perks-close" type="button" aria-label="Close membership perks" onClick={() => setIsOpen(false)}>
                <X size={24} />
              </button>
            </div>

            <div className="membership-perks-list">
              <section>
                <h3>Late Cancellation &amp; No-Show Waivers</h3>
                <p>All unlimited members receive 1 complimentary late-cancellation waiver and 1 complimentary no-show waiver each month.</p>
                <p>Unlimited members on a 12-month commitment receive 2 complimentary late-cancellation waivers and 2 complimentary no-show waivers each month.</p>
              </section>
              <section>
                <h3>Complimentary Guest Pass</h3>
                <p>All unlimited members receive one complimentary guest pass each month.</p>
              </section>
              <section>
                <h3>Priority Access</h3>
                <p>Members receive first access to exclusive CAVE events, specialty classes, workshops, collaborations, and other limited-capacity experiences before they are released to the public.</p>
              </section>
              <section>
                <h3>Local Partner Discounts</h3>
                <ul>
                  <li>15% off CozyCare services</li>
                  <li>15% off at Oxygen Med Spa</li>
                  <li>10% off at StretchLab</li>
                  <li>10% off at Al Qahwah</li>
                  <li>10% off Cave retail</li>
                </ul>
              </section>
              <section>
                <h3>Members-Only Events</h3>
                <p>Enjoy exclusive access to curated CAVE events, specialty classes, workshops, and community experiences created just for our members.</p>
              </section>
            </div>
          </article>
        </div>
      , document.body) : null}
    </>
  );
}

function pricingStoreGroups(store, legacyMemberships) {
  const fallback = FALLBACK_CACHE.store || {};
  const groups = {
    newbie: Array.isArray(store?.newbie) && store.newbie.length ? store.newbie : Array.isArray(store?.starter) && store.starter.length ? store.starter : fallback.newbie || fallback.starter || [],
    memberships: Array.isArray(store?.memberships) && store.memberships.length ? store.memberships : fallback.memberships || [],
    classPacks: Array.isArray(store?.classPacks) && store.classPacks.length ? store.classPacks : fallback.classPacks || [],
    dropIn: Array.isArray(store?.dropIn) && store.dropIn.length ? store.dropIn : fallback.dropIn || []
  };

  if (!groups.classPacks.length && legacyMemberships?.length) {
    const allLegacy = legacyMemberships.map((item) => ({
      ...item,
      kind: "service",
      category: "classPacks",
      requiresWaiver: true,
      requiresTerms: false
    }));
    groups.dropIn = allLegacy.filter((item) => isDropInItem(item));
    groups.classPacks = allLegacy.filter((item) => !isDropInItem(item));
  }

  groups.memberships = sortMembershipItems(groups.memberships);
  groups.classPacks = sortBySessionsAsc(groups.classPacks);

  return groups;
}


function membershipSearchText(item) {
  return [
    item?.name,
    item?.Name,
    item?.sourceName,
    item?.SourceName,
    item?.description,
    item?.Description,
    item?.agreementTerms,
    item?.AgreementTerms
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function membershipIdentity(item) {
  const text = [item?.name, item?.Name, item?.sourceName, item?.SourceName]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  const commitment = text.match(/\b(3|6|12)\s*[- ]*months?\b/)?.[1] || "";
  const classCount = text.match(/\b(4|8)\s*[- ]*class(?:es)?\b/)?.[1] || "";
  const plan = /\bunlimited\b/.test(text)
    ? "unlimited"
    : classCount
      ? `${classCount}-class`
      : "";

  return { plan, commitment };
}

function membershipsMatch(catalogMembership, activeMembership) {
  const catalog = membershipIdentity(catalogMembership);
  const active = membershipIdentity(activeMembership);

  return Boolean(
    catalog.plan &&
    active.plan &&
    catalog.plan === active.plan &&
    catalog.commitment &&
    active.commitment &&
    catalog.commitment === active.commitment
  );
}

function membershipCommitmentMonths(item) {
  const text = [item?.name, item?.Name, item?.sourceName, item?.SourceName]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  // Prefer the displayed text because Mindbody fields may be inconsistent.
  const textMatch = text.match(/\b(3|6|12)\s*[- ]?\s*months?\b/i);

  if (textMatch) {
    return Number(textMatch[1]);
  }

  const directValue = Number(
    item?.commitmentMonths ??
    item?.CommitmentMonths ??
    item?.contractLengthMonths ??
    item?.ContractLengthMonths ??
    item?.termMonths ??
    item?.TermMonths
  );

  return Number.isFinite(directValue) && directValue > 0
    ? directValue
    : 9999;
}

function membershipGroup(item) {
  const plan = membershipIdentity(item).plan;

  // Force each membership type into its own row.
  if (plan === "unlimited") {
    return 3;
  }

  if (plan === "4-class") {
    return 1;
  }

  if (plan === "8-class") {
    return 2;
  }

  return 99;
}

function sortMembershipItems(items = []) {
  return [...items].sort((a, b) => {
    const groupDifference =
      membershipGroup(a) - membershipGroup(b);

    if (groupDifference !== 0) {
      return groupDifference;
    }

    return (
      membershipCommitmentMonths(a) -
      membershipCommitmentMonths(b)
    );
  });
}

function sortBySessionsAsc(items) {
  const sessionCount = (item) => /\bunlimited\b/i.test(String(item?.name || ""))
    ? Number.POSITIVE_INFINITY
    : Number(item?.sessions) || 0;
  return [...items].sort((a, b) => Number(isOctoberBuyThreeGetOnePackage(b)) - Number(isOctoberBuyThreeGetOnePackage(a)) || sessionCount(a) - sessionCount(b));
}

const CLASS_PACK_PROMO_CODES = new Set([
  "BACKTOSCHOOL15",
  "LILA15",
  "SAMAH15",
  "IMUNIQUE15",
  "KRYSTAL15",
  "ANGELINE15",
  "TARA15"
]);

function normalizePromoCode(value) {
  return String(value || "").trim().toUpperCase();
}

function isPromoEligibleClassPack(item) {
  const name = String(item?.name || item?.sourceName || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return name === "5 class pack" || name === "10 class pack";
}

function classPackExpiryText(item) {
  const name = `${item?.name || ""} ${item?.sourceName || ""}`;
  const isFivePack = /\b5[\s-]*class[\s-]*pack\b/i.test(name);
  return isFivePack ? "Expires 1 month after purchase" : "Expires 2 months after purchase";
}

function isAnyClassPack(item) {
  const name = String(item?.name || item?.sourceName || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /\bclass pack\b/.test(name) && !/\bnew client\b|\bnewbie\b|\bdrop in\b/.test(name);
}

function promoAppliesToItem(code, item) {
  return code === "BACKTOSCHOOL15" ? isAnyClassPack(item) : isPromoEligibleClassPack(item);
}

function moneyValue(value) {
  const amount = Number(String(value || "0").replace(/[^0-9.]/g, ""));
  return Number.isFinite(amount) ? amount : 0;
}

function membershipQuoteFromItem(item) {
  return {
    agreementTerms: item.agreementTerms,
    firstPaymentAmountTotal: item.firstPaymentAmountTotal,
    recurringPaymentAmountTotal: item.recurringPaymentAmountTotal,
    totalContractAmountTotal: item.totalContractAmountTotal,
    numberOfAutopays: item.numberOfAutopays,
    billingPeriod: item.billingPeriod,
    billingInterval: item.billingInterval,
    commitmentMonths: item.commitmentMonths,
    actionUponCompletionOfAutopays: item.actionUponCompletionOfAutopays
  };
}

function membershipDetails(item) {
  const identity = membershipIdentity(item);
  const directMonths = Number(item?.commitmentMonths ?? item?.termMonths ?? item?.contractLengthMonths);
  const commitmentMonths = Number.isFinite(directMonths) && directMonths > 0 && directMonths < 120
    ? directMonths
    : Number(identity.commitment || 0);
  const unlimited = identity.plan === "unlimited";
  const annualUnlimited = unlimited && (identity.commitment === "12" || commitmentMonths === 12);
  const classes = unlimited
    ? "Unlimited classes each month"
    : `${Number(item?.sessions) || Number(identity.plan?.match(/\d+/)?.[0]) || "—"} classes each month`;
  const description = item?.description && !/^(?:unlimited|\d+)\s+classes?\/month$/i.test(String(item.description).trim())
    ? item.description
    : unlimited
      ? "Designed for members who want maximum consistency and the flexibility to practice throughout the month."
      : identity.plan === "8-class"
        ? "A consistent twice-weekly rhythm for members who want to build strength, control, and lasting progress."
        : "A steady weekly rhythm for members who want consistency while keeping room in their schedule.";

  return {
    classes,
    billing: item?.billingPeriod === "month" && Number(item?.billingInterval || 1) > 1
      ? `Every ${item.billingInterval} months`
      : "Every month",
    commitment: commitmentMonths ? `${commitmentMonths} months` : "Month to month",
    renewal: commitmentMonths
      ? `Continues monthly during the ${commitmentMonths}-month commitment. Written notice is required at least 30 days before a later renewal.`
      : "Continues monthly until canceled with the notice required by the membership agreement.",
    guestAllowance: unlimited ? "1 guest pass each month" : "Not included",
    waiverAllowance: unlimited
      ? annualUnlimited
        ? "2 complimentary late-cancellation waivers and 2 complimentary no-show waivers each month"
        : "1 complimentary late-cancellation waiver and 1 complimentary no-show waiver each month"
      : "",
    rollover: unlimited ? "Not applicable" : "Unused classes expire at the end of each billing cycle",
    description
  };
}

function PricingCard({ item, category, savedCards, cardsLoaded, clientSession, onCardAdded, onAddToCart, onPurchaseSuccess, isCurrentMembership = false, onSignedOutBuy, autoOpen = false, onAutoOpened }) {
  const [showModal, setShowModal] = useState(false);
  const [cardFormDismissed, setCardFormDismissed] = useState(false);
  const [newCardLastFour, setNewCardLastFour] = useState("");
  const [showDetails, setShowDetails] = useState(false);
  const [selectedCard, setSelectedCard] = useState("");
  const [manualLastFour, setManualLastFour] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showTerms, setShowTerms] = useState(false);
  const [showCardForm, setShowCardForm] = useState(false);
  const [buyState, setBuyState] = useState({ type: "idle", message: "" });
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [promoState, setPromoState] = useState({ type: "", message: "" });

  const isLoading = buyState.type === "loading";
  const isContract = item.kind === "contract";
  const blackFridayBilling = isContract && isBlackFridayOffer(item) && Number.isFinite(item.firstPaymentAmountTotal)
    ? `${item.firstPaymentAmountTotal === 0 ? "First month free" : `$${item.firstPaymentAmountTotal.toFixed(2)} for your first month`}. Then ${item.price}/month for the remaining ${item.numberOfAutopays - 1} months. ${item.commitmentMonths}-month commitment.`
    : null;
  const newYearOffer = hasNewYearOffer(item);
  const membershipPromoEligible = isContract && ["120", "104", "122"].includes(String(item.id)) && isBlackFridaySaleActive();
  const membershipPromoVerified = membershipPromoEligible && Number.isFinite(item.recurringPaymentAmountTotal) && Number.isFinite(item.firstPaymentAmountTotal) && Math.abs(Number(item.recurringPaymentAmountTotal) - Number(item.firstPaymentAmountTotal) - 30) < 0.01;
  const promoEligible = !isContract && isAnyClassPack(item);
  // Account credit is spent in the cart, so Buy Now points clients there.
  const [accountCredit] = useAccountCredit(showModal && !isContract && Boolean(onAddToCart) && Boolean(clientSession?.signedIn));
  const itemAmount = moneyValue(item.price);
  const discountedAmount = appliedPromo && promoEligible ? itemAmount * 0.85 : itemAmount;
  const titleLines = category.key === "privateSessions" ? [item.sessions === 1 ? "Single Session" : `${item.sessions} Session Pack`] : category.introOffer ? ["14 days unlimited"] : pricingTitleLines(item, category);
  const details = category.key === "memberships" ? membershipDetails(item) : null;
  const cardDescription = category.key === "privateSessions" ? (item.sessions === 1 ? "One private Pilates session" : `${item.sessions} private Pilates sessions`) : category.key === "classPacks" && /^expires?\s+in\s+[12]\s+months?$/i.test(String(item.description || "").trim())
    ? ""
    : item.description;
const effectiveLastFour = !savedCards.length || selectedCard === "__manual__"
  ? manualLastFour
  : selectedCard;

  const openModal = () => {
    trackInitiateCheckout([{ name: item.name, price: item.price, quantity: 1 }]);
    trackStartedMembershipCheckout(item, clientSession);
    setBuyState({ type: "idle", message: "" });
    setSelectedCard(savedCards.length ? savedCards[0].lastFour : "__manual__");
    setManualLastFour("");
    setAcceptedTerms(false);
    setShowTerms(false);
    setShowCardForm(Boolean(cardsLoaded && !savedCards.length));
    setCardFormDismissed(false);
    setNewCardLastFour("");
    setPromoInput(membershipPromoEligible ? "SAVE30" : "");
    setAppliedPromo(newYearOffer ? item.promotion.code : membershipPromoVerified ? "SAVE30" : "");
    setPromoState(membershipPromoVerified ? { type: "success", message: "SAVE30 applied — $30 off your first month. Included in the amount due today." } : { type: "", message: "" });
    setShowModal(true);
  };

  // Brand-new clients have no card on file: open the card form right away and
  // pick the new card as soon as it is saved.
  useEffect(() => {
    if (!showModal || !cardsLoaded) return;
    if (!savedCards.length && !newCardLastFour && !cardFormDismissed) setShowCardForm(true);
    if (savedCards.length && (!selectedCard || (selectedCard === "__manual__" && !manualLastFour))) {
      const match = savedCards.find((card) => card.lastFour === newCardLastFour);
      setSelectedCard((match || savedCards[0]).lastFour);
    }
  }, [showModal, cardsLoaded, savedCards, newCardLastFour]);

  useEffect(() => {
    if (!autoOpen || !clientSession?.signedIn || !cardsLoaded || showModal) return;
    onAutoOpened?.();
    if (isCurrentMembership || item.sellOnline === false || (isContract && item.purchaseAvailable === false)) return;
    openModal();
  }, [autoOpen, clientSession?.signedIn, cardsLoaded]);

  const onCardSaved = (card) => {
    setShowCardForm(false);
    const lastFour = String(card?.lastFour || "").replace(/\D/g, "").slice(-4);
    if (lastFour) {
      setNewCardLastFour(lastFour);
      setManualLastFour(lastFour);
      setSelectedCard(lastFour);
    }
    onCardAdded?.();
  };
  const closeModal = () => { if (!isLoading) setShowModal(false); };

  useEffect(() => {
    if (!showDetails) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setShowDetails(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [showDetails]);

  const applyPromo = () => {
    const code = normalizePromoCode(promoInput);
    if (membershipPromoEligible) {
      setAppliedPromo("");
      if (code !== "SAVE30") {
        setPromoState({ type: "error", message: "Use SAVE30 for this Black Friday membership." });
        return;
      }
      if (!membershipPromoVerified) {
        setPromoState({ type: "error", message: "The discounted billing amount could not be verified. Please refresh before purchasing." });
        return;
      }
      setPromoInput(code);
      setAppliedPromo(code);
      setPromoState({ type: "success", message: "SAVE30 applied — $30 off your first month. Included in the amount due today." });
      return;
    }
    if (isContract) {
      setAppliedPromo("");
      setPromoState({ type: "error", message: "This code is not available for this membership. Choose an eligible Black Friday three-month membership to use SAVE30." });
      return;
    }
    if (!CLASS_PACK_PROMO_CODES.has(code)) {
      setAppliedPromo("");
      setPromoState({ type: "error", message: "That promo code is invalid." });
      return;
    }
    if (code === "BACKTOSCHOOL15" && !isBackToSchoolPromotionActive()) {
      setAppliedPromo("");
      setPromoState({ type: "error", message: "BACKTOSCHOOL15 has ended." });
      return;
    }
    if (!promoAppliesToItem(code, item)) {
      setAppliedPromo("");
      setPromoState({ type: "error", message: code === "BACKTOSCHOOL15" ? "This promo code only applies to class packs." : "This promo code only applies to the 5 Class Pack and 10 Class Pack." });
      return;
    }
    setAppliedPromo(code);
    setPromoInput(code);
    setPromoState({ type: "success", message: "15% discount applied." });
  };

  const buyItem = async () => {
    setBuyState({ type: "idle", message: "" });
    const storedCardLastFour = effectiveLastFour.replace(/\D/g, "");

    if (isContract && !acceptedTerms) {
      setBuyState({ type: "error", message: "Please accept the membership agreement before continuing." });
      return;
    }

    if (!/^\d{4}$/.test(storedCardLastFour)) {
      setBuyState({ type: "error", message: savedCards.length ? "Please select a saved card." : "Enter the last four digits of your saved card." });
      return;
    }

    setBuyState({ type: "loading", message: isContract ? "Processing membership..." : "Starting checkout..." });
const endpoint = isContract ? "/api/pricing/contracts/purchase" : "/api/cart/checkout";
const trackingEventId = newTrackingEventId();

const payload = isContract
  ? {
      checkoutVersion: 2,
      contractId: item.id,
      quote: membershipQuoteFromItem(item),
      ...(appliedPromo ? { promoCode: appliedPromo } : {}),
      storedCardLastFour,
      acceptTerms: true,
      acceptWaiver: true,
      trackingEventId
    }
  : {
      items: [
        {
          id: item.id,
          kind: item.kind || "service",
          name: item.name,
          price: item.price,
          quantity: 1
        }
      ],
      storedCardLastFour,
      trackingEventId,
      ...(appliedPromo ? { promoCode: appliedPromo } : {})
    };
    try {
      const result = await apiRequest(endpoint, { method: "POST", body: payload });
      trackConversionReceipt(result.tracking, clientSession?.user?.email);
      setBuyState({ type: "success", message: isContract ? "Membership activated!" : "Purchase complete!" });
      onPurchaseSuccess?.();
    } catch (err) {
      if (err.loginUrl) { window.location.href = err.loginUrl; return; }
      setBuyState({ type: "error", message: friendlyApiErrorMessage(err, "Purchase could not be completed.") });
    }
  };

  return (
    <>
      <article className={`pricing-card ${category.key}${isCurrentMembership ? " current-membership" : ""}`}>
        <div className="pricing-card-summary">
          {isCurrentMembership ? <span className="pricing-current-badge">Your current membership</span> : null}
          {item.isNewbiePromo ? <span className="pricing-badge">New Client</span> : null}
          <p className="pricing-card-price">
            {newYearOffer ? money(item.firstPaymentAmountTotal) : item.price || "Ask studio"}
            {category.key === "memberships" && item.price ? <small className="pricing-price-period">{newYearOffer ? `first month (${NEW_YEAR_PERCENT_OFF}% off)` : "per month"}</small> : null}
          </p>
          <h3>{titleLines.map((line) => <span key={line}>{line}</span>)}</h3>
          {category.introOffer ? <p className="pricing-card-desc">Unlimited reformer classes. New clients only.</p> : cardDescription ? <p className="pricing-card-desc">{cardDescription}</p> : null}
          {blackFridayBilling ? <p className="pricing-card-desc">{blackFridayBilling}</p> : null}
          {newYearOffer ? <p className="ny-then">Then {money(item.recurringPaymentAmountTotal)} per month</p> : null}
          {details?.waiverAllowance ? <p className="pricing-card-perks"><strong>Monthly waivers</strong>{details.waiverAllowance}</p> : null}
          {category.key === "classPacks" ? (
  <p className="pricing-card-expiry">{classPackExpiryText(item)}</p>
) : null}
          {category.key === "memberships" ? (
            <button className="membership-details-trigger" type="button" onClick={() => setShowDetails(true)}>
              View Membership Details
            </button>
          ) : null}
          {isContract && item.purchaseAvailable === false ? (
            <p className="pricing-purchase-note">Purchase at this updated price by contacting the studio.</p>
          ) : null}
        </div>

        <div className="pricing-card-actions">
          {isCurrentMembership ? (
            <span className="pricing-current-status" aria-label="This is your active membership">Active</span>
          ) : isContract && item.purchaseAvailable === false ? (
            <a className="pill-button black" href="tel:+17146036995">Call to Purchase</a>
          ) : !clientSession?.signedIn && onSignedOutBuy ? (
            <button className="pill-button black" type="button" onClick={() => { trackInitiateCheckout([{ name: item.name, price: item.price, quantity: 1 }]); onSignedOutBuy(item); }}>
              {isContract ? "Buy Membership" : "Buy Now"}
            </button>
          ) : !clientSession?.signedIn ? (
            <a className="pill-button black" href={`/api/auth/start?returnTo=${encodeURIComponent(category.href || "/pricing")}`}>
              Sign In to Buy
            </a>
          ) : onAddToCart ? (
            <div className="pricing-card-ctas">
              <button className="pill-button black" type="button" onClick={onAddToCart}>Add to Cart</button>
              <button className="text-button" type="button" onClick={openModal}>Buy Now</button>
            </div>
          ) : (
            <button className="pill-button black" type="button" onClick={openModal}>
              {isContract ? "Buy Membership" : "Purchase"}
            </button>
          )}
        </div>
      </article>

      {showDetails ? createPortal(
        <div className="purchase-modal-overlay membership-details-overlay" role="dialog" aria-modal="true" aria-labelledby={`membership-details-${item.id}`}>
          <button className="purchase-modal-backdrop" type="button" aria-label="Close membership details" onClick={() => setShowDetails(false)} />
          <section className="purchase-modal membership-details-modal">
            <div className="membership-details-header">
              <div>
                <p className="membership-details-kicker">Membership Details</p>
                <h2 id={`membership-details-${item.id}`}>{titleLines.join(" · ")}</h2>
                <p className="membership-details-price">{item.price || "Ask studio"}<small>per month</small></p>
              </div>
              <button className="cart-close" type="button" onClick={() => setShowDetails(false)} aria-label="Close"><X size={20} strokeWidth={1.7} /></button>
            </div>

            <dl className="membership-details-grid">
              <div><dt>Classes</dt><dd>{details.classes}</dd></div>
              <div><dt>Billing Frequency</dt><dd>{details.billing}</dd></div>
              {newYearOffer ? <div className="membership-details-wide"><dt>New Year, New You</dt><dd>{newYearBilling(item)} New members only.</dd></div> : null}
              <div><dt>Commitment</dt><dd>{details.commitment}</dd></div>
              <div><dt>Guest Allowance</dt><dd>{details.guestAllowance}</dd></div>
              <div><dt>Class Rollover</dt><dd>{details.rollover}</dd></div>
              {details.waiverAllowance ? <div className="membership-details-wide"><dt>Monthly Waivers</dt><dd>{details.waiverAllowance}</dd></div> : null}
              <div className="membership-details-wide"><dt>Renewal</dt><dd>{details.renewal}</dd></div>
              <div className="membership-details-wide"><dt>About This Plan</dt><dd>{details.description}</dd></div>
            </dl>

            <div className="membership-details-actions">
              {isCurrentMembership ? (
                <span className="pricing-current-status">Your active membership</span>
              ) : item.purchaseAvailable === false ? (
                <a className="pill-button black" href="tel:+17146036995">Call to Purchase</a>
              ) : clientSession?.signedIn ? (
                <button className="pill-button black" type="button" onClick={() => { setShowDetails(false); openModal(); }}>Buy Membership</button>
              ) : onSignedOutBuy ? (
                <button className="pill-button black" type="button" onClick={() => { setShowDetails(false); onSignedOutBuy(item); }}>Buy Membership</button>
              ) : (
                <>
                  <a className="pill-button black" href={`/api/auth/start?returnTo=${encodeURIComponent(category.href || "/memberships")}`}>Sign In to Purchase</a>
                  <a className="membership-create-link" href={ROUTES.signup}>Don’t have an account? Create one.</a>
                </>
              )}
            </div>
          </section>
        </div>
      , document.body) : null}

      {showModal ? createPortal(
        <div className="purchase-modal-overlay" role="dialog" aria-modal="true" aria-label={`Purchase ${item.name}`}>
          <div className="purchase-modal-backdrop" onClick={closeModal} />
          <div className="purchase-modal">
            <div className="purchase-modal-header">
              <div>
                <p className="purchase-modal-price">
                  {appliedPromo && promoEligible && itemAmount > 0
                    ? `$${discountedAmount.toFixed(2)}`
                    : newYearOffer ? money(item.firstPaymentAmountTotal) : (item.price || "Ask studio")}
                  {category.key === "memberships" && item.price ? <small className="pricing-price-period">{newYearOffer ? "first month" : "per month"}</small> : null}
                </p>
                <h3 className="purchase-modal-name">{titleLines.join(" · ")}</h3>
                {category.key === "classPacks" || isAnyClassPack(item) ? <p className="payment-safe-note">{classPackExpiryText(item)}</p> : null}
              </div>
              <button className="cart-close" type="button" onClick={closeModal} aria-label="Close"><X size={20} strokeWidth={1.7} /></button>
            </div>

            {blackFridayBilling ? <p className="payment-safe-note">${item.firstPaymentAmountTotal.toFixed(2)} due today. {blackFridayBilling}</p> : null}

            {newYearOffer && buyState.type !== "success" ? <p className="ny-checkout"><strong>{money(item.firstPaymentAmountTotal)} due today</strong>New Year, New You, {NEW_YEAR_PERCENT_OFF}% off applied. {newYearBilling(item)}</p> : null}

            {buyState.type === "success" ? (
              <div className="purchase-modal-success">
                <p className="form-status success">{buyState.message}</p>
                <a className="pill-button black" href="/account">View Account</a>
                <button className="text-button" type="button" onClick={closeModal} style={{ marginTop: "8px" }}>Close</button>
              </div>
            ) : (
              <>
                {accountCredit > 0 ? (
                  <div className="payment-safe-box">
                    <p className="payment-safe-note"><strong>You have ${accountCredit.toFixed(2)} of account credit.</strong></p>
                    <button className="payment-add-card" type="button" disabled={isLoading} onClick={() => { setShowModal(false); onAddToCart(); }}>
                      Use Credit in Cart
                    </button>
                  </div>
                ) : null}
                {promoEligible || (isContract && !newYearOffer) ? (
                  <div className="payment-safe-box">
                    <label className="payment-safe-field">
                      <span>Promo code</span>
                      <div style={{ display: "flex", gap: "8px" }}>
                        <input
                          type="text"
                          autoComplete="off"
                          placeholder="Enter promo code"
                          value={promoInput}
                          onChange={(e) => {
                            setPromoInput(e.target.value.toUpperCase());
                            setAppliedPromo("");
                            setPromoState({ type: "", message: "" });
                          }}
                          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyPromo(); } }}
                        />
                        <button className="payment-add-card" type="button" onClick={applyPromo} disabled={isLoading}>Apply</button>
                      </div>
                    </label>
                    {isContract && !membershipPromoEligible && isBlackFridaySaleActive() ? <p className="payment-safe-note">SAVE30 is available on Black Friday three-month memberships. <a href="/black-friday#memberships">View membership deals</a></p> : null}
                    {promoState.message ? <p className={`form-status ${promoState.type}`}>{promoState.message}</p> : null}
                  </div>
                ) : null}

                <div className="payment-safe-box">
                  {cardsLoaded && savedCards.length > 0 ? (
                    <>
                      <label className="payment-safe-field">
                        <span>Saved card</span>
                        <select value={selectedCard} onChange={(e) => setSelectedCard(e.target.value)} aria-label="Select saved card">
                          <option value="">Select a card</option>
                          {savedCards.map((c) => (
                            <option key={c.lastFour} value={c.lastFour}>
                              {c.cardType ? `${c.cardType} ` : ""}ending in {c.lastFour}
                              {c.expMonth && c.expYear ? ` (exp ${c.expMonth}/${c.expYear})` : ""}
                            </option>
                          ))}
                          <option value="__manual__">Enter last 4 manually</option>
                        </select>
                      </label>
                      {selectedCard === "__manual__" ? (
                        <label className="payment-safe-field">
                          <span>Last 4 digits</span>
                          <input type="text" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} placeholder="1234"
                            value={manualLastFour} onChange={(e) => setManualLastFour(e.target.value.replace(/\D/g, "").slice(0, 4))} />
                        </label>
                      ) : null}
                    </>
                  ) : newCardLastFour ? (
                    <p className="payment-safe-note"><strong>Paying with your card ending in {newCardLastFour}.</strong></p>
                  ) : cardsLoaded && showCardForm ? (
                    <p className="payment-safe-note">Add your card to finish checkout. It is saved securely to your Cave studio account in Mindbody.</p>
                  ) : (
                    <label className="payment-safe-field">
                      <span>Card on file — last 4</span>
                      <input type="text" inputMode="numeric" autoComplete="off" pattern="[0-9]{4}" maxLength={4} placeholder="Last 4"
                        value={manualLastFour} onChange={(e) => setManualLastFour(e.target.value.replace(/\D/g, "").slice(0, 4))} />
                    </label>
                  )}
                  {showCardForm ? (
                    <AddCardForm clientSession={clientSession} onSuccess={onCardSaved} onCancel={() => { setShowCardForm(false); setCardFormDismissed(true); }} />
                  ) : (
                    <button className="payment-add-card" type="button" disabled={isLoading} onClick={() => setShowCardForm(true)}>
                      {cardsLoaded && savedCards.length === 0 ? "Add Card to Studio Account" : "Add / Update Card"}
                    </button>
                  )}
                </div>



   {isContract ? (
  <div className="agreement-box">
    {item.agreementTerms ? (
      <>
        <button
          className="agreement-toggle"
          type="button"
          onClick={() => setShowTerms((v) => !v)}
          aria-expanded={showTerms}
        >
          {showTerms ? "Hide" : "View"} Membership Agreement
        </button>

        {showTerms ? (
          <div className="agreement-text">{item.agreementTerms}</div>
        ) : null}
      </>
    ) : (
      <p className="payment-safe-note">
        By continuing, I agree to the Cave Modern Pilates membership agreement, recurring billing terms, cancellation policy, and studio policies.
      </p>
    )}

    <label className="agreement-accept">
      <input
        type="checkbox"
        checked={acceptedTerms}
        onChange={(e) => {
          setAcceptedTerms(e.target.checked);
          setBuyState({ type: "idle", message: "" });
        }}
      />
      <span>I have read and agree to the membership agreement</span>
    </label>
  </div>
) : null}

                {!showCardForm && buyState.message && buyState.type !== "success" ? <p className={`form-status ${buyState.type}`}>{buyState.message}</p> : null}

                <button className="book-class" type="button" disabled={showCardForm || isLoading || !item.id || item.sellOnline === false} onClick={buyItem}>
                  {isLoading
                    ? (isContract ? "Processing..." : "Starting...")
                    : buyState.type === "error"
                      ? "Try Again"
                      : (isContract ? "Buy Membership" : "Complete Purchase")}
                </button>
              </>
            )}
          </div>
        </div>
      , document.body) : null}
    </>
  );
}

function CartDrawer({ cart, clientSession, savedCards, cardsLoaded, onCardAdded }) {
  const [quoteState, setQuoteState] = useState({ grandTotal: cart.total, loading: false });
  const [checkoutState, setCheckoutState] = useState({ type: "", message: "" });
  const [selectedCard, setSelectedCard] = useState("");
  const [manualLastFour, setManualLastFour] = useState("");
  const [showAddCard, setShowAddCard] = useState(false);
  const [promoInput, setPromoInput] = useState("");
  const [appliedPromo, setAppliedPromo] = useState("");
  const [promoState, setPromoState] = useState({ type: "", message: "" });
  const [accountCredit, setAccountCredit] = useAccountCredit(Boolean(clientSession?.signedIn));
  const [useCredit, setUseCredit] = useState(false);
  const closeTimerRef = React.useRef(null);

  useEffect(() => {
    if (cart.items.length) trackInitiateCheckout(cart.items);
    // Track once per drawer open, not on every quantity change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => { if (closeTimerRef.current) clearTimeout(closeTimerRef.current); };
  }, []);

  useEffect(() => {
    if (cardsLoaded && savedCards.length > 0 && !selectedCard) {
      setSelectedCard(savedCards[0].lastFour);
    }
  }, [cardsLoaded, savedCards, selectedCard]);

  const cartItemsKey = cart.items.map((i) => `${i.id}:${i.kind}:${i.quantity}`).join(",");
  const hasPromoEligibleItem = cart.items.some(isAnyClassPack);
  const requiresIntroQuote = cart.items.some(item => ["100055", "100066"].includes(String(item.id)));
  useEffect(() => {
    if (!cart.items.length || !clientSession?.signedIn) return;
    let mounted = true;
    setQuoteState((s) => ({ ...s, loading: true, error: "", verifiedKey: "" }));
    apiRequest("/api/cart/quote", { method: "POST", body: { items: cart.items, ...(appliedPromo ? { promoCode: appliedPromo } : {}) } })
      .then((data) => { if (mounted) setQuoteState({ grandTotal: data.grandTotal ?? cart.total, loading: false, verifiedKey: data.quoted ? cartItemsKey : "", error: "" }); })
      .catch((error) => { if (mounted) setQuoteState((s) => ({ ...s, loading: false, verifiedKey: "", error: error.message || "Unable to confirm your total. Please try again." })); });
    return () => { mounted = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cartItemsKey, clientSession?.signedIn, appliedPromo]);

  // Credit is only offered on a total Mindbody has confirmed.
  const totalConfirmed = !quoteState.loading && Boolean(cartItemsKey) && quoteState.verifiedKey === cartItemsKey;
  const creditSelected = useCredit && accountCredit > 0;
  const { creditApplied, cardAmount } = splitAccountCredit(quoteState.grandTotal, creditSelected ? accountCredit : 0);
  const cardNeeded = cardAmount > 0;

const effectiveLastFour = !savedCards.length || selectedCard === "__manual__"
  ? manualLastFour
  : selectedCard;
  const applyCartPromo = () => {
    const code = normalizePromoCode(promoInput);
    if (!CLASS_PACK_PROMO_CODES.has(code)) {
      setAppliedPromo("");
      setPromoState({ type: "error", message: "That promo code is invalid." });
      return;
    }
    if (code === "BACKTOSCHOOL15" && !isBackToSchoolPromotionActive()) {
      setAppliedPromo("");
      setPromoState({ type: "error", message: "BACKTOSCHOOL15 has ended." });
      return;
    }
    if (!cart.items.some((item) => promoAppliesToItem(code, item))) {
      setAppliedPromo("");
      setPromoState({ type: "error", message: code === "BACKTOSCHOOL15" ? "This promo code only applies to class packs." : "This promo code only applies to the 5 Class Pack and 10 Class Pack." });
      return;
    }
    setAppliedPromo(code);
    setPromoInput(code);
    setPromoState({ type: "success", message: "15% discount applied." });
  };

  const handleCheckout = async () => {
    const lastFour = effectiveLastFour.replace(/\D/g, "");
    if (cardNeeded && !/^\d{4}$/.test(lastFour)) {
      setCheckoutState({ type: "error", message: savedCards.length ? "Please select a saved card." : "Enter the last 4 digits of your card." });
      return;
    }
    setCheckoutState({ type: "loading", message: "Processing payment..." });
    const trackingEventId = newTrackingEventId();
    try {
      const result = await apiRequest("/api/cart/checkout", { method: "POST", body: { items: cart.items, ...(cardNeeded ? { storedCardLastFour: lastFour } : {}), ...(creditSelected ? { useAccountCredit: true, expectedCardAmount: cardAmount } : {}), trackingEventId, ...(appliedPromo ? { promoCode: appliedPromo } : {}) } });
      trackConversionReceipt(result.tracking, clientSession?.user?.email);
      setCheckoutState({ type: "success", message: result.creditApplied > 0 ? `Purchase complete! $${result.creditApplied.toFixed(2)} of account credit was used.` : "Purchase complete!" });
      cart.clear();
    } catch (err) {
      if (err.loginUrl) { window.location.href = err.loginUrl; return; }
      if (err.data?.code === "ACCOUNT_CREDIT_CHANGED") {
        setAccountCredit(Number(err.data.accountCredit) || 0);
        setQuoteState((s) => ({ ...s, grandTotal: err.data.grandTotal ?? s.grandTotal }));
      }
      setCheckoutState({ type: "error", message: friendlyApiErrorMessage(err, "Checkout failed. Please try again.") });
    }
  };

  return (
    <div className="cart-overlay" role="dialog" aria-modal="true" aria-label="Shopping cart">
      <div className="cart-backdrop" onClick={cart.close} />
      <div className="cart-drawer">
        <div className="cart-drawer-header">
          <h2>Your Cart</h2>
          <button className="cart-close" type="button" onClick={cart.close} aria-label="Close cart"><X size={20} strokeWidth={1.7} /></button>
        </div>

        <div className="cart-items">
          {cart.items.map((item) => (
            <div className="cart-item" key={`${item.kind}-${item.id}`}>
              <div className="cart-item-info">
                <p className="cart-item-name">{item.name}</p>
                <p className="cart-item-price">{item.price}</p>
                {isAnyClassPack(item) ? <p className="payment-safe-note">{classPackExpiryText(item)}</p> : null}
              </div>
              <div className="cart-item-qty">
                <button type="button" className="cart-qty-btn" onClick={() => cart.updateQty(item.id, item.kind, item.quantity - 1)} aria-label="Decrease"><Minus size={13} strokeWidth={2} /></button>
                <span>{item.quantity}</span>
                <button type="button" className="cart-qty-btn" onClick={() => cart.updateQty(item.id, item.kind, item.quantity + 1)} aria-label="Increase"><Plus size={13} strokeWidth={2} /></button>
              </div>
              <button type="button" className="cart-remove" onClick={() => cart.removeItem(item.id, item.kind)} aria-label="Remove"><X size={14} strokeWidth={2} /></button>
            </div>
          ))}
        </div>

        {requiresIntroQuote && quoteState.error ? <p role="alert" className="form-status error">{quoteState.error}</p> : null}
        <div className="cart-totals">
          {quoteState.loading ? (
            <p className="cart-total-loading">Calculating...</p>
          ) : (
            <>
              <div className="cart-total-row"><span>Total</span><strong>${quoteState.grandTotal.toFixed(2)}</strong></div>
              {creditApplied > 0 && checkoutState.type !== "success" ? (
                <>
                  <div className="cart-total-row"><span>Account credit</span><span>-${creditApplied.toFixed(2)}</span></div>
                  <div className="cart-total-row"><span>Due on card</span><strong>${cardAmount.toFixed(2)}</strong></div>
                </>
              ) : null}
            </>
          )}
        </div>

        {checkoutState.type === "success" ? (
          <div className="cart-success-block">
            <p className="form-status success cart-success">{checkoutState.message}</p>
            <a className="pill-button black cart-checkout-btn" href="/account">View Account</a>
          </div>
        ) : clientSession?.signedIn ? (
          <>
            {hasPromoEligibleItem ? (
              <div className="cart-payment">
                <label className="payment-safe-field">
                  <span>Promo code</span>
                  <div style={{ display: "flex", gap: "8px" }}>
                    <input
                      type="text"
                      autoComplete="off"
                      placeholder="Enter promo code"
                      value={promoInput}
                      onChange={(e) => {
                        setPromoInput(e.target.value.toUpperCase());
                        setAppliedPromo("");
                        setPromoState({ type: "", message: "" });
                      }}
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyCartPromo(); } }}
                    />
                    <button type="button" className="payment-add-card" onClick={applyCartPromo}>Apply</button>
                  </div>
                </label>
                {promoState.message ? <p className={`form-status ${promoState.type}`}>{promoState.message}</p> : null}
              </div>
            ) : null}
            {accountCredit > 0 ? (
              <label className="cart-credit">
                <input type="checkbox" checked={useCredit} disabled={checkoutState.type === "loading"}
                  onChange={(e) => { setUseCredit(e.target.checked); setCheckoutState({ type: "", message: "" }); }} />
                <span>Use my account credit (${accountCredit.toFixed(2)} available)</span>
              </label>
            ) : null}
            {creditSelected && !quoteState.loading && !totalConfirmed ? (
              <p role="alert" className="form-status error">We can't confirm your total right now, so account credit can't be used. Untick it to pay by card, or try again in a few minutes.</p>
            ) : null}
            {cardNeeded ? <div className="cart-payment">
              {cardsLoaded && savedCards.length > 0 ? (
                <>
                  <label className="payment-safe-field">
                    <span>Payment card</span>
                    <select value={selectedCard} onChange={(e) => setSelectedCard(e.target.value)}>
                      <option value="">Select a card</option>
                      {savedCards.map((c) => (
                        <option key={c.lastFour} value={c.lastFour}>{c.cardType ? `${c.cardType} ` : ""}ending in {c.lastFour}</option>
                      ))}
                      <option value="__manual__">Enter last 4 manually</option>
                    </select>
                  </label>
                  {selectedCard === "__manual__" ? (
                    <label className="payment-safe-field">
                      <span>Last 4 digits</span>
                      <input type="text" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="1234"
                        value={manualLastFour} onChange={(e) => setManualLastFour(e.target.value.replace(/\D/g, "").slice(0, 4))} />
                    </label>
                  ) : null}
                </>
              ) : (
                <label className="payment-safe-field">
                  <span>Card on file — last 4</span>
                  <input type="text" inputMode="numeric" autoComplete="off" maxLength={4} placeholder="1234"
                    value={manualLastFour} onChange={(e) => setManualLastFour(e.target.value.replace(/\D/g, "").slice(0, 4))} />
                </label>
              )}
              {showAddCard ? (
                <AddCardForm clientSession={clientSession} onSuccess={() => { setShowAddCard(false); onCardAdded?.(); }} onCancel={() => setShowAddCard(false)} />
              ) : (
                <button type="button" className="payment-add-card" onClick={() => setShowAddCard(true)}>
                  {cardsLoaded && savedCards.length === 0 ? "Add Card to Studio Account" : "Add / Update Card"}
                </button>
              )}
            </div> : null}
            {checkoutState.message ? <p className={`form-status ${checkoutState.type}`}>{checkoutState.message}</p> : null}
            <button className="pill-button black cart-checkout-btn" type="button"
              disabled={checkoutState.type === "loading" || cart.items.length === 0 || (creditSelected && !totalConfirmed) || (requiresIntroQuote && (quoteState.loading || quoteState.verifiedKey !== cartItemsKey))} onClick={handleCheckout}>
              {checkoutState.type === "loading" ? "Processing..." : `Complete Purchase · $${cardAmount.toFixed(2)}`}
            </button>
          </>
        ) : (
          <a className="pill-button black cart-checkout-btn" href={`/api/auth/start?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`}>
            Sign In to Purchase
          </a>
        )}
      </div>
    </div>
  );
}

function cleanPricingName(name) {
  return String(name || "").replace(/\s+/g, " ").replace(/\bpack-/i, "pack - ").trim();
}

function pricingTitleLines(item, category) {
  if (isBlackFridayOffer(item)) {
    if (item.kind === "contract") return [String(item.name).toLowerCase().includes("unlimited") ? "Unlimited Membership" : `${String(item.name).match(/(?:4|8)/)?.[0] || ""} Class Membership`, `${item.commitmentMonths}-Month Commitment`];
    return [{"100066":"The Cave Intro · 14 Days Unlimited", "100067":"Buy 5, Get 1 Free", "100068":"Buy 10, Get 2 Free"}[String(item.id)] || item.name];
  }

  const cleanName = cleanPricingName(item.name);

  if (category.key !== "memberships") {
    return [cleanName];
  }

  const match = cleanName.match(/^(.+?)\s*-\s*(.+)$/);

  if (!match) {
    return [cleanName];
  }

  return [match[1].trim(), match[2].trim()];
}

function SchedulePage({ schedule, bookingUrl, clientSession, spotsLoading }) {
  return (
    <section className="schedule section page-section">
      <h1 className="sr-only">Orland Park reformer Pilates class schedule</h1>
      <ScheduleList schedule={schedule} bookingUrl={bookingUrl} clientSession={clientSession} spotsLoading={spotsLoading} />
    </section>
  );
}

function AboutPage() {
  return (
    <div className="about-page">
      <section className="about-hero">
        <div className="about-hero-copy">
          <h1>Built for women who show up for themselves.</h1>
          <p>
            Cave Modern Pilates is a focused studio for intentional movement, full-body strength,
            and the kind of confidence that follows you outside the room.
          </p>
        </div>
      </section>

      <section className="about-mission">
        <div className="about-mission-copy">
          <p className="about-mission-lead">
            Our mission is simple: empower women through movement.
          </p>
          <div className="about-mission-body">
            <p>
              We believe fitness is about more than physical transformation. It is about confidence,
              resilience, strength, and showing up for yourself even on the hardest days.
            </p>
            <p>
              Cave was created to be a space where women can challenge themselves, grow stronger,
              and become part of a supportive community. Whether you're celebrating a win, navigating
              a difficult season, or simply showing up for yourself one workout at a time, we want
              you to leave every class feeling better than when you walked in.
            </p>
            <p>
              Our goal is to help you build strength that extends beyond the studio walls. We want
              every woman who enters Cave to feel seen, supported, and capable of more than she
              thought possible.
            </p>
          </div>
        </div>
      </section>

      <section className="about-founder">
        <div className="about-founder-image" aria-label="Cave Modern Pilates founder Hala" />
        <div className="about-founder-copy">
          <h2>Meet Hala.</h2>
          <p className="about-founder-lead">
            Founder of Cave Modern Pilates, Hala built the studio from a personal belief that
            movement can help women feel stronger, steadier, and more connected to themselves.
          </p>
          <div className="about-founder-story">
            <p>
              Her fitness journey began long before Pilates. During one of the hardest seasons of
              her life, training became the thing that helped her get out of bed, rebuild
              confidence, and create structure when she needed it most.
            </p>
            <p>
              After years of strength training, she found Modern Pilates and connected with the
              intentional pace, mind-body focus, controlled tension, and full-body challenge.
            </p>
            <p>
              Cave was created for women who want to challenge themselves, support one another,
              and leave each class feeling more capable than when they walked in.
            </p>
          </div>
          <p className="about-welcome">No matter what season you're in, there's a place for you at Cave.</p>
        </div>
      </section>
    </div>
  );
}

function ContactPage({ location }) {
  const contact = getContactDetails(location);
  const mapSrc = `https://www.google.com/maps?q=${encodeURIComponent(contact.mapQuery)}&output=embed`;
  const mapsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(contact.mapQuery)}`;
  const contactParams = new URLSearchParams(window.location.search);
  const isGuestBookingRequest = contactParams.get("topic") === "guest-pass";
  const guestClassDetails = [
    contactParams.get("className"),
    contactParams.get("date"),
    contactParams.get("time")
  ].filter(Boolean).join(" · ");

  const [form, setForm] = useState({
    name: "",
    email: "",
    message: isGuestBookingRequest
      ? `I would like to use my available guest pass for ${guestClassDetails || "an upcoming class"}. Guest name and email: `
      : ""
  });
  const [status, setStatus] = useState({ type: "", message: "" });

  const updateField = (e) => setForm((prev) => ({ ...prev, [e.target.name]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.message.trim()) {
      setStatus({ type: "error", message: "Please fill in all fields." });
      return;
    }
    setStatus({ type: "loading", message: "" });
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus({ type: "error", message: data.message || "Something went wrong. Please try again." });
      } else {
        trackLead("contact_form");
        setStatus({ type: "success", message: "Message sent! We’ll get back to you soon." });
        setForm({ name: "", email: "", message: "" });
      }
    } catch {
      setStatus({ type: "error", message: "Could not send your message. Please try again." });
    }
  };

  return (
    <>
      <section className="contact-hero">
        <div className="contact-hero-copy">
          <h1>{isGuestBookingRequest ? "Book Your Guest" : "Contact Us"}</h1>
          <p>{isGuestBookingRequest
            ? "Add your guest’s name and email to the message. Cave will confirm the reservation and redeem your guest pass."
            : "Questions before class, private sessions, or memberships? Send us a note and we’ll get back to you."}</p>
          <a href={`mailto:${contact.email}`}>{contact.email}</a>
          <a href={`tel:${contact.phone}`}>{contact.phoneDisplay}</a>
        </div>
        <form className="contact-form-card" onSubmit={handleSubmit} noValidate aria-label="Contact form">
          <label>
            Name
            <input
              type="text"
              name="name"
              value={form.name}
              onChange={updateField}
              autoComplete="name"
              required
              placeholder="Your name"
              disabled={status.type === "loading" || status.type === "success"}
            />
          </label>
          <label>
            Email
            <input
              type="email"
              name="email"
              value={form.email}
              onChange={updateField}
              autoComplete="email"
              required
              placeholder="you@example.com"
              disabled={status.type === "loading" || status.type === "success"}
            />
          </label>
          <label className="message-line">
            Message
            <textarea
              name="message"
              value={form.message}
              onChange={updateField}
              required
              rows={4}
              placeholder="How can we help?"
              disabled={status.type === "loading" || status.type === "success"}
            />
          </label>
          {status.message ? (
            <p className={`contact-form-status contact-form-status--${status.type}`}>{status.message}</p>
          ) : null}
          {status.type !== "success" ? (
            <button className="pill-button black" type="submit" disabled={status.type === "loading"}>
              {status.type === "loading" ? "Sending…" : "Send Message"}
            </button>
          ) : null}
        </form>
      </section>

      <section className="contact-location" aria-label="Studio location">
        <div className="contact-map" aria-label={`Map for ${contact.address}`}>
          <iframe
            title="Cave Modern Pilates location map"
            src={mapSrc}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
        <div className="contact-location-copy">
          <h2>Location</h2>
          <p>{contact.address}</p>
          {contact.parking ? <p className="contact-note">{contact.parking}</p> : null}
          <a className="pill-button black" href={mapsUrl}>
            Open in Maps
          </a>
        </div>
      </section>
    </>
  );
}

function FaqPage() {
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const [openId, setOpenId] = useState("");

  const filteredItems = FAQ_ITEMS.filter((item) => {
    const matchesCategory = activeCategory === "All" || item.category === activeCategory;
    const searchable = [item.question, item.category, ...item.answer].join(" ").toLowerCase();
    const matchesQuery = searchable.includes(query.trim().toLowerCase());
    return matchesCategory && matchesQuery;
  });

  return (
    <>
      <section className="faq-hero">
        <div className="faq-hero-copy">
          <h1>What to know before class.</h1>
          <p>Find quick answers about booking, memberships, cancellations, refunds, and studio policies.</p>
        </div>
        <div className="faq-hero-card" aria-label="Policy highlights">
          <span>12-hour cancellation window</span>
          <span>$30 no-show fee</span>
          <span>30-day notice for non-renewals</span>
        </div>
      </section>

      <section className="faq-interactive section page-section" aria-label="Frequently asked questions">
        <div className="faq-tools">
          <label className="faq-search">
            <Search size={20} aria-hidden="true" />
            <span className="sr-only">Search FAQ</span>
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search cancellation, memberships, refunds..."
              type="search"
            />
          </label>
          <div className="faq-tabs" aria-label="FAQ categories">
            {FAQ_CATEGORIES.map((category) => (
              <button
                className={activeCategory === category ? "is-active" : ""}
                type="button"
                onClick={() => {
                  setActiveCategory(category);
                  setOpenId("");
                }}
                key={category}
              >
                {category}
              </button>
            ))}
          </div>
        </div>

        <div className="faq-layout">
          <aside className="faq-policy-panel" aria-label="Quick policy guide">
            <p className="kicker">Quick Guide</p>
            <strong>Book with confidence.</strong>
            <p>Most questions come down to three rules: cancel early, keep payment current, and treat the studio like a shared focused space.</p>
            <a className="pill-button black" href={ROUTES.schedule}>View Schedule</a>
          </aside>

          <div className="faq-list">
            {filteredItems.length ? (
              filteredItems.map((item) => {
                const isOpen = openId === item.id;
                return (
                  <article className={`faq-item ${isOpen ? "is-open" : ""}`} key={item.id}>
                    <div className="faq-question">
                      <span className="faq-question-title">{item.question}</span>
                      <button
                        className="faq-toggle"
                        type="button"
                        aria-expanded={isOpen}
                        aria-controls={`faq-answer-${item.id}`}
                        onClick={() => setOpenId(isOpen ? "" : item.id)}
                      >
                        <span className="sr-only">{isOpen ? "Hide" : "Show"} answer for {item.question}</span>
                        {isOpen ? <Minus size={22} aria-hidden="true" /> : <Plus size={22} aria-hidden="true" />}
                      </button>
                    </div>
                    {isOpen ? (
                      <div className="faq-answer" id={`faq-answer-${item.id}`}>
                        {item.id === "no-show" ? <NoShowPolicy /> : item.answer.map((paragraph) => (
                          <p key={paragraph}>{paragraph}</p>
                        ))}
                      </div>
                    ) : null}
                  </article>
                );
              })
            ) : (
              <div className="faq-empty">
                <strong>No exact match.</strong>
                <p>Try a shorter search like "cancel", "refund", "membership", or "privacy".</p>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}

function oauthStatusFromQuery() {
  const params = new URLSearchParams(window.location.search);
  const authStatus = params.get("auth");
  const explicitMessage = params.get("message");
  const authMessages = {
    "not-ready": "Online account login will turn on once the OAuth credentials are fully approved.",
    state: "We could not verify the sign-in session. Please try again.",
    "missing-code": "The secure sign-in did not return a code. Please try again.",
    provider: "The secure sign-in could not be completed. Please try again.",
    error: "We could not complete sign-in. Please try again."
  };

  if (!authStatus) {
    return { type: "", message: "" };
  }

  return {
    type: authStatus === "not-ready" ? "success" : "error",
    message: explicitMessage || authMessages[authStatus] || authMessages.error
  };
}

function normalizeLocalReturnTo(value) {
  const text = cleanInternalUrl(value || ROUTES.account, ROUTES.account);

  if (!text || text.includes("://") || text.startsWith("//")) {
    return ROUTES.account;
  }

  return text.startsWith("/") ? text : `/${text}`;
}

function authStartHref(returnTo = ROUTES.account, options = {}) {
  const params = new URLSearchParams({ returnTo: normalizeLocalReturnTo(returnTo) });

  if (options.force) {
    params.set("force", "1");
  }

  return `/api/auth/start?${params.toString()}`;
}

function switchAccount(returnTo = ROUTES.account) {
  apiRequest("/api/auth/sign-out", { method: "POST" }).finally(() => {
    window.location.href = authStartHref(returnTo, { force: true });
  });
}

function startOAuthRedirect(returnTo = ROUTES.account) {
  window.location.href = authStartHref(returnTo);
}

function LoginPage({ bookingUrl, clientSession, setClientSession }) {
  const [status, setStatus] = useState(oauthStatusFromQuery);

  useEffect(() => {
    const onMessage = async (event) => {
      if (event.origin !== window.location.origin || event.data?.type !== "cave:auth:complete") {
        return;
      }

      if (!event.data.ok) {
        setStatus({
          type: "error",
          message: event.data.message || "We could not complete sign-in. Please try again."
        });
        return;
      }

      setStatus({ type: "success", message: "Signed in. Taking you to your account." });

      try {
        const data = await apiRequest("/api/auth/session");
        setClientSession(data.session || null);
      } catch (error) {
        setStatus({ type: "error", message: friendlyApiErrorMessage(error, "We could not refresh your account session.") });
        return;
      }

      window.location.replace(ROUTES.account);
    };

    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [setClientSession]);

  const signOut = () => {
    apiRequest("/api/auth/sign-out", { method: "POST" }).finally(() => {
      setClientSession(null);
      setStatus({ type: "success", message: "Signed out. Choose an account to continue." });
    });
  };

  const signedInUser = clientSession?.user || {};

  return (
    <>
      <section className="login-page">
        <div className="login-copy">
          <h1>{clientSession?.signedIn ? `You're signed in${signedInUser.firstName ? `, ${signedInUser.firstName}` : ""}.` : "Sign in to your Cave account."}</h1>
          <p>{clientSession?.signedIn ? signedInUser.email || "Manage your Cave account from here." : "Use your studio account to book classes, review credits, and manage your Cave details in one place."}</p>
        </div>

        <div className="login-panel">
          {clientSession?.signedIn ? (
            <>
              <a className="pill-button black" href={ROUTES.account}>Go to Account</a>
              <button className="pill-button outline" type="button" onClick={() => switchAccount(ROUTES.account)}>Switch Account</button>
              <button className="pill-button outline" type="button" onClick={signOut}>Sign Out</button>
            </>
          ) : (
            <>
              <a className="pill-button black" href={authStartHref(ROUTES.account, { force: true })}>Sign In</a>
              <a className="pill-button outline" href={ROUTES.signup}>
                Create Account
              </a>
            </>
          )}
          <a className="pill-button outline" href={bookingUrl}>
            View Schedule
          </a>
          {status.message ? <p className={`form-status ${status.type}`}>{status.message}</p> : null}
        </div>
      </section>
    </>
  );
}

function defaultWaiverDate() {
  return new Date().toISOString().slice(0, 10);
}

function buildWaiverPayload(form) {
  return {
    version: FALLBACK_CACHE.waiver?.version || "2026-06-14",
    title: FALLBACK_CACHE.waiver?.title || "Cave Pilates, LLC Waiver and Release of Liability",
    participantName: String(form.waiverParticipantName || `${form.firstName || ""} ${form.lastName || ""}`).trim(),
    birthDate: form.birthDate || "",
    address: [form.addressLine1, form.addressLine2, form.city, form.state, form.postalCode].filter(Boolean).join(", "),
    phone: form.phone || "",
    email: form.email || "",
    signature: form.waiverSignature || "",
    signedDate: form.waiverDate || defaultWaiverDate(),
    parentGuardianName: form.guardianName || "",
    parentGuardianSignature: form.guardianSignature || "",
    mediaOptOut: Boolean(form.mediaOptOut),
    accepted: Boolean(form.acceptWaiver),
    acceptedAt: new Date().toISOString()
  };
}

function SignupPage({ clientSession, bookingUrl }) {
  const signupParams = new URLSearchParams(window.location.search);
  const initialPhone = signupParams.get("phone") || window.sessionStorage.getItem("cave-newbie-phone") || "";
  const promotionalTexts = signupParams.get("sms") === "1" || window.sessionStorage.getItem("cave-newbie-sms-consent") === "1";
  const [phone, setPhone] = useState(initialPhone);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (initialPhone && !phone) setPhone(initialPhone);
  }, [initialPhone, phone]);

  useEffect(() => {
    if (clientSession?.signedIn) window.location.replace(ROUTES.account);
  }, [clientSession?.signedIn]);

  const submit = async (event) => {
    event.preventDefault();
    const normalizedPhone = normalizeMobilePhone(phone);
    if (!normalizedPhone) {
      setError(MOBILE_PHONE_ERROR);
      return;
    }
    setError("");
    setIsSubmitting(true);
    try {
      const result = await apiRequest("/api/auth/start", {
        method: "POST",
        body: { phone: normalizedPhone, promotionalTexts, returnTo: ROUTES.account }
      });
      if (!result.ok || !result.authorizationUrl) {
        throw new Error("Account creation could not start. Please try again.");
      }
      window.location.assign(result.authorizationUrl);
    } catch (error) {
      setError(friendlyApiErrorMessage(error, "Account creation could not start. Please try again."));
      setIsSubmitting(false);
    }
  };

  if (clientSession?.signedIn) return null;

  const email = new URLSearchParams(window.location.search).get("email") || window.sessionStorage.getItem("cave-newbie-email") || "";

  return (
    <section className="login-page signup-page">
      <div className="login-copy">
        <h1>Start your Cave account.</h1>
        <p>Enter your phone number, then create your Mindbody account and complete your Cave studio profile.</p>
      </div>
      <form className="login-panel signup-panel" onSubmit={submit}>
        {email ? <p className="signup-email-note">Creating an account for <strong>{email}</strong></p> : null}
        <MobilePhoneField value={phone} onChange={(event) => { setPhone(event.target.value); setError(""); }} disabled={isSubmitting} />
        {promotionalTexts ? <p className="signup-phone-note">Text updates selected. You can reply STOP at any time.</p> : null}
        <p className="signup-phone-note">We’ll carry this number into your studio profile so you can confirm it after signing in.</p>
        {error ? <p className="form-status error" role="alert">{error}</p> : null}
        <button className="pill-button black" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Connecting to Mindbody…" : "Create Account"}
        </button>
        <a className="pill-button outline" href={ROUTES.login}>Already Have an Account</a>
        {bookingUrl && <a className="pill-button outline" href={bookingUrl}>View Schedule</a>}
      </form>
    </section>
  );
}

function LiabilityWaiverForm({ form, onChange }) {
  return (
    <div className="waiver-form-block" id="liability-waiver">
      <div className="waiver-form-copy">
        <strong>Waiver and release</strong>
        <p>Type your legal name to sign the Cave Pilates, LLC waiver before your first class.</p>
      </div>
      <div className="form-grid two">
        <FormField label="Participant Legal Name" name="waiverParticipantName" value={form.waiverParticipantName} onChange={onChange} required />
        <FormField label="Signature Date" name="waiverDate" type="date" value={form.waiverDate} onChange={onChange} required />
      </div>
      <FormField label="Participant Signature" name="waiverSignature" value={form.waiverSignature} onChange={onChange} required />
      <div className="form-grid two">
        <FormField label="Parent/Guardian Name, If Under 18" name="guardianName" value={form.guardianName} onChange={onChange} />
        <FormField label="Parent/Guardian Signature" name="guardianSignature" value={form.guardianSignature} onChange={onChange} />
      </div>
      <label className="check-row waiver-consent">
        <input name="acceptWaiver" type="checkbox" checked={form.acceptWaiver} onChange={onChange} required />
        <span>
          I have read and agree to the <a href={`${ROUTES.policies}#waiver-copy`}>Waiver and Release of Liability</a>.
        </span>
      </label>
      <label className="check-row">
        <input name="mediaOptOut" type="checkbox" checked={form.mediaOptOut} onChange={onChange} />
        <span>I do not want my photo or video used for studio marketing.</span>
      </label>
    </div>
  );
}

function StandaloneWaiverForm() {
  const [form, setForm] = useState({
    email: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
    birthDate: "",
    waiverParticipantName: "",
    waiverSignature: "",
    waiverDate: defaultWaiverDate(),
    guardianName: "",
    guardianSignature: "",
    mediaOptOut: false,
    acceptWaiver: false
  });
  const [status, setStatus] = useState({ type: "", message: "" });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const updateField = (event) => {
    const { name, type, checked, value } = event.target;
    setForm((current) => ({ ...current, [name]: type === "checkbox" ? checked : value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const waiver = buildWaiverPayload(form);

    if (!waiver.participantName || !waiver.signature || !waiver.accepted) {
      setStatus({ type: "error", message: "Please complete and sign the waiver." });
      return;
    }

    setIsSubmitting(true);
    setStatus({ type: "", message: "" });

    try {
      await apiRequest("/api/client/waiver", {
        method: "POST",
        body: { waiver }
      });
      setStatus({ type: "success", message: "Waiver saved to your studio account." });
    } catch (error) {
      if (error.loginUrl) {
        window.location.href = error.loginUrl;
        return;
      }

      setStatus({ type: "error", message: friendlyApiErrorMessage(error, "Waiver could not be saved right now.") });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form className="login-panel waiver-panel" onSubmit={submit}>
      <FormField label="Date of Birth" name="birthDate" type="date" value={form.birthDate} onChange={updateField} required />
      <FormField label="Email" name="email" type="email" value={form.email} onChange={updateField} autoComplete="email" required />
      <FormField label="Phone" name="phone" type="tel" value={form.phone} onChange={updateField} autoComplete="tel" required />
      <FormField label="Address" name="addressLine1" value={form.addressLine1} onChange={updateField} autoComplete="address-line1" required />
      <div className="form-grid three">
        <FormField label="City" name="city" value={form.city} onChange={updateField} autoComplete="address-level2" required />
        <FormField label="State" name="state" value={form.state} onChange={updateField} autoComplete="address-level1" required />
        <FormField label="Zip" name="postalCode" value={form.postalCode} onChange={updateField} autoComplete="postal-code" required />
      </div>
      <LiabilityWaiverForm form={form} onChange={updateField} />
      <button className="pill-button black" type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Saving Waiver..." : "Save Waiver"}
      </button>
      {status.message ? <p className={`form-status ${status.type}`}>{status.message}</p> : null}
    </form>
  );
}

function useMonthlyGuestPassRefresh(clientSession, benefit, refresh) {
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  // Only members who have the monthly guest pass need it kept fresh; everyone
  // else gets the current state on page load and after each booking action.
  const eligible = benefit?.eligible === true;
  useEffect(() => {
    if (!clientSession?.signedIn || !eligible) return;
    return watchGuestPassRenewal({
      window,
      document,
      refresh: (isActive) => refreshRef.current(isActive)
    });
  }, [clientSession?.signedIn, clientSession?.clientId, eligible]);
}

function AccountPage({ clientSession, setClientSession, bookingUrl, isSessionLoading }) {
  const [accountData, setAccountData] = useState(null);
  const [accountLoading, setAccountLoading] = useState(false);
  const [dashboard, setDashboard] = useState(null);
  const [dashboardLoading, setDashboardLoading] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [milestones, setMilestones] = useState({ status: "loading", data: null });
  const accountLoadedRef = useRef(false);

  useMonthlyGuestPassRefresh(clientSession, dashboard?.monthlyGuestPass, async (isActive) => {
    try {
      const result = await apiRequest("/api/client/eligibility");
      if (!result?.ok || !result.data?.monthlyGuestPass) throw new Error("Guest pass unavailable");
      if (isActive()) setDashboard((current) => ({
        ...current,
        monthlyGuestPass: result.data.monthlyGuestPass,
        eligibility: result.data,
        services: (result.data.activeServices || []).map((item) => ({ ...item, Id: item.id, Name: item.name, Remaining: item.remaining, ExpirationDate: item.expirationDate })),
        contracts: (result.data.activeMemberships || []).map((item) => ({ ...item, Id: item.id, Name: item.name, Remaining: item.remaining, ExpirationDate: item.expirationDate }))
      }));
    } catch (error) {
      if (isActive()) setDashboard((current) => ({
        ...current,
        monthlyGuestPass: { ...current?.monthlyGuestPass, available: false, status: "unavailable" }
      }));
      throw error;
    }
  });

  useEffect(() => {
    if (!clientSession?.signedIn) return;
    if (accountLoadedRef.current) return;
    accountLoadedRef.current = true;
    let isMounted = true;

    setAccountLoading(true);
    setDashboardLoading(true);

    // Loaded on its own so a long class history never slows the rest of the page.
    apiRequest("/api/client/milestones")
      .then((result) => {
        if (!isMounted) return;
        setMilestones(result?.data ? { status: "ready", data: result.data } : { status: "hidden", data: null });
      })
      .catch(() => {
        if (isMounted) setMilestones({ status: "error", data: null });
      });

    // The page shows /api/client/schedule's visits, so the dashboard skips
    // its own schedule read; if that call fails, the full dashboard is the
    // fallback, as before.
    Promise.all([
      apiRequest("/api/account/me").catch(() => null),
      apiRequest("/api/client/dashboard?schedule=0").catch(() => null),
      apiRequest("/api/client/schedule").catch(() => null)
    ]).then(async ([acct, dashWithoutSchedule, reconciledSchedule]) => {
      const dash = Array.isArray(reconciledSchedule?.data?.visits) || !dashWithoutSchedule
        ? dashWithoutSchedule
        : await apiRequest("/api/client/dashboard").catch(() => dashWithoutSchedule);
      if (!isMounted) return;
      if (acct?.data) setAccountData(acct.data);
      if (dash) {
        if (dash.session?.signedIn) setClientSession((prev) => ({ ...prev, ...dash.session }));
        setDashboard({
          ...dash,
          schedule: Array.isArray(reconciledSchedule?.data?.visits)
            ? reconciledSchedule.data.visits
            : dash.schedule
        });
      }
    }).finally(() => {
      if (!isMounted) return;
      setAccountLoading(false);
      setDashboardLoading(false);
    });

    return () => { isMounted = false; };
  }, [clientSession?.signedIn]);

  const signOut = () => {
    apiRequest("/api/auth/sign-out", { method: "POST" }).finally(() => {
      setClientSession(null);
      window.location.href = ROUTES.login;
    });
  };

  if (isSessionLoading) {
    return (
      <section className="login-page">
        <div className="login-copy">
          <p className="kicker">Account</p>
          <h1></h1>
          <p>Checking the secure studio session.</p>
        </div>
      </section>
    );
  }

  if (!clientSession?.signedIn) {
    return (
      <section className="login-page">
        <div className="login-copy">
          <p className="kicker">Account</p>
          <h1>Please sign in.</h1>
          <p>Your account page shows bookings, class credits, and memberships once connected.</p>
        </div>
        <div className="login-panel">
          <a className="pill-button black" href={authStartHref(ROUTES.account, { force: true })}>Sign In</a>
          <a className="pill-button outline" href={ROUTES.signup}>Create Account</a>
          <a className="pill-button outline" href={bookingUrl}>View Schedule</a>
        </div>
      </section>
    );
  }

  const user = clientSession.user || {};

  return (
    <section className="account-page">
      <div className="account-header">
        <div>
          <p className="kicker">Account</p>
          <h1>{user.firstName ? `Hi, ${user.firstName}.` : "Your Cave account. "}</h1>
          <p>{user.email || user.username}</p>
        </div>
        <div className="account-actions">
          <button className="pill-button outline" type="button" onClick={() => switchAccount(ROUTES.account)}>Switch Account</button>
          <button className="pill-button outline" type="button" onClick={signOut}>Sign Out</button>
        </div>
      </div>

      {accountLoading && (
        <p className="account-link-note"></p>
      )}

      {!accountLoading && accountData !== null && !accountData.hasBusinessProfile && (
        <CompleteStudioProfile
          accountData={accountData}
          clientSession={clientSession}
          onComplete={(updated, session) => {
            setAccountData(updated);
            if (session) setClientSession(session);
          }}
        />
      )}

      {!accountLoading && accountData?.hasBusinessProfile && clientSession.signupPhone && (
        <SignupPhoneConfirmation
          phone={clientSession.signupPhone}
          onSaved={(result) => {
            setAccountData((current) => ({ ...current, phone: result.phone }));
            setClientSession(result.session);
          }}
        />
      )}

      {!accountLoading && accountData?.hasBusinessProfile && (
        <>
          <div className="account-info-section">
            <div className="account-info-grid">
              <AccountInfoField label="First Name" value={accountData.firstName || user.firstName} />
              <AccountInfoField label="Last Name" value={accountData.lastName || user.lastName} />
              <AccountInfoField label="Email" value={accountData.email || user.email} />
              <AccountInfoField label="Phone" value={accountData.phone} />
              <AccountInfoField label="Address" value={accountData.addressLine1} />
              <AccountInfoField label="City" value={accountData.city} />
              {accountData.userId && <AccountInfoField label="Mindbody User ID" value={accountData.userId} mono />}
              {accountData.clientId && <AccountInfoField label="Studio Client ID" value={accountData.clientId} mono />}
            </div>
            <button
              className="pill-button outline account-edit-toggle"
              type="button"
              onClick={() => setEditOpen((v) => !v)}
            >
              {editOpen ? "Cancel Edit" : "Edit Profile"}
            </button>
          </div>

          {!accountLoading && accountData?.hasBusinessProfile && (
            <AccountWaiverSection
              accountData={accountData}
              onSigned={(updated) => setAccountData((prev) => ({ ...prev, ...updated }))}
            />
          )}

          {editOpen && (
            <EditProfileSection
              accountData={accountData}
              clientSession={clientSession}
              onSaved={(updatedProfile) => {
                if (updatedProfile) {
                  setAccountData(updatedProfile);
                }
                setEditOpen(false);
              }}
            />
          )}
        </>
      )}

      <ClassMilestones state={milestones} clientKey={accountData?.clientId || user.id || user.email} scheduleHref={bookingUrl} />

      <KlaviyoSignupCard variant="account" />

      <div className="account-grid">
       <AccountCard title="Upcoming Classes" type="schedule" data={dashboard?.schedule} loading={dashboardLoading} empty="No upcoming bookings or waitlists. Head to the schedule to choose a class." />

<AccountCard
  title="Class Credits"
  type="services"
  data={dashboard?.services?.length ? dashboard.services : dashboard?.contracts}
  loading={dashboardLoading}
  empty="No active class credits or membership on file."
/>

<AccountCard title="Memberships" type="contracts" data={dashboard?.contracts} loading={dashboardLoading} empty="No active memberships. View Memberships to learn more." />
<MonthlyGuestPassCard benefit={dashboard?.monthlyGuestPass} loading={dashboardLoading} />
<AccountCard title="Rewards" type="rewards" data={dashboard?.rewards} loading={dashboardLoading} empty="No reward points on file." /></div>

      <a className="pill-button outline account-edit-toggle" href={bookingUrl}>View Schedule</a>
    </section>
  );
}

function AccountWaiverSection({ accountData, onSigned }) {
  const [accepted, setAccepted] = useState(false);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ type: "", message: "" });

  // Already signed — show green confirmation
  if (accountData?.hasWaiver) {
    const dateStr = accountData.waiverDate
      ? new Date(accountData.waiverDate).toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })
      : null;
    return (
      <div className="account-waiver-section account-waiver-signed">
        <div className="account-waiver-header">
          <strong>Liability Waiver Signed</strong>
          {dateStr ? <p>Signed on {dateStr}</p> : <p>On file with the studio.</p>}
        </div>
      </div>
    );
  }

  const submit = async (e) => {
    e.preventDefault();
    if (!accepted) {
      setStatus({ type: "error", message: "Please check the box to accept the waiver." });
      return;
    }
    setSaving(true);
    setStatus({ type: "", message: "" });
    try {
      const waiver = {
        accepted: true,
        participantName: `${accountData.firstName || ""} ${accountData.lastName || ""}`.trim(),
        signature: `${accountData.firstName || ""} ${accountData.lastName || ""}`.trim(),
        signedDate: new Date().toISOString().slice(0, 10),
        acceptedAt: new Date().toISOString()
      };
      const result = await apiRequest("/api/client/waiver", {
  method: "POST",
  body: { waiver }
});

if (!result?.ok || !result?.waiver?.storedInMindbody) {
  throw new Error("Mindbody did not confirm the liability waiver was saved.");
}

setStatus({ type: "success", message: "Liability waiver signed and saved in Mindbody." });

if (onSigned) {
  onSigned({
    hasWaiver: true,
    waiverDate: result.waiverDate || new Date().toISOString()
  });
}
    } catch (err) {
      setStatus({ type: "error", message: err.message || "Could not save waiver. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="account-waiver-section">
      <div className="account-waiver-header">
        <strong>Liability Waiver Required</strong>
        <a className="account-waiver-link" href="/assets/cave-modern-pilates-liability-waiver.pdf" target="_blank" rel="noopener noreferrer">Read the full waiver (PDF)</a>
      </div>
      <form onSubmit={submit} className="account-waiver-form">
        <label className="waiver-checkbox-label">
          <input
            type="checkbox"
            checked={accepted}
            onChange={(e) => setAccepted(e.target.checked)}
          />
          I have read and agree to the Cave Modern Pilates liability waiver.
        </label>
        {status.message && <p className={`form-status ${status.type}`}>{status.message}</p>}
        <button className="pill-button black" type="submit" disabled={saving || !accepted}>
          {saving ? "Saving\u2026" : "Sign Waiver"}
        </button>
      </form>
    </div>
  );
}

function AccountInfoField({ label, value, mono }) {
  if (!value) return null;
  return (
    <div className="account-info-field">
      <span className="account-info-label">{label}</span>
      <span className={`account-info-value${mono ? " account-info-mono" : ""}`}>{value}</span>
    </div>
  );
}

function MobilePhoneField({ value, onChange, disabled = false }) {
  const hintId = useId();
  return (
    <div className="mobile-phone-field">
      <label>
        Phone Number
        <input
          name="phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={32}
          value={value}
          onChange={(event) => {
            event.target.setCustomValidity(event.target.value && !normalizeMobilePhone(event.target.value) ? MOBILE_PHONE_ERROR : "");
            onChange(event);
          }}
          aria-describedby={hintId}
          disabled={disabled}
          required
        />
      </label>
      <span className="phone-field-hint" id={hintId}>Include the country code for international numbers, for example +44.</span>
    </div>
  );
}

function SignupPhoneConfirmation({ phone: initialPhone, onSaved }) {
  const [phone, setPhone] = useState(initialPhone);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const submit = async (event) => {
    event.preventDefault();
    const normalizedPhone = normalizeMobilePhone(phone);
    if (!normalizedPhone) {
      setError(MOBILE_PHONE_ERROR);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await apiRequest("/api/account/signup-phone", {
        method: "POST",
        body: { phone: normalizedPhone }
      });
      if (!result.ok || !result.phone || !result.session?.signedIn) {
        throw new Error("Mindbody did not confirm that your phone number was saved.");
      }
      onSaved(result);
    } catch (error) {
      setError(friendlyApiErrorMessage(error, "Your phone number could not be saved. Please try again."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="complete-profile-banner">
      <div className="complete-profile-header"><strong>Confirm your phone number</strong></div>
      <form onSubmit={submit}>
        <p>Save the number you entered during sign-up to your Cave studio profile.</p>
        <MobilePhoneField value={phone} onChange={(event) => { setPhone(event.target.value); setError(""); }} disabled={saving} />
        {error ? <p className="form-status error" role="alert">{error}</p> : null}
        <button className="pill-button black" type="submit" disabled={saving}>{saving ? "Saving…" : "Save Phone Number"}</button>
      </form>
    </div>
  );
}

function CompleteStudioProfile({ accountData, clientSession, onComplete }) {
  const user = clientSession?.user || {};
  const [form, setForm] = useState({
  firstName: accountData?.firstName || clientSession?.user?.firstName || "",
  lastName: accountData?.lastName || clientSession?.user?.lastName || "",
  email: clientSession?.user?.email || clientSession?.user?.username || accountData?.email || "",
  phone: clientSession?.signupPhone || accountData?.phone || "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  postalCode: "",
  birthDate: "",
  emergencyContactName: "",
  emergencyContactPhone: "",
  emergencyContactRelationship: "",
  gender: "",
  referredBy: ""
});

  const [status, setStatus] = useState({ type: "", message: "" });
  const [saving, setSaving] = useState(false);

  const updateField = (e) => {
    const { name, value } = e.target;
    setForm((c) => ({ ...c, [name]: value }));
  };

  const submit = async (e) => {
    e.preventDefault();
    const phoneNumber = normalizeMobilePhone(form.phone);
    if (!phoneNumber) {
      setStatus({ type: "error", message: MOBILE_PHONE_ERROR });
      return;
    }
    setSaving(true);
    setStatus({ type: "", message: "" });

    try {
    const result = await apiRequest("/api/account/profile", {
      method: "POST",
body: {
  clientId: accountData?.clientId || clientSession?.clientId || "",
  firstName: form.firstName,
  lastName: form.lastName,
  email: form.email,

  phone: phoneNumber,
  mobilePhone: phoneNumber,
  mobileNumber: phoneNumber,
  homePhone: accountData?.homePhone || phoneNumber,

  addressLine1: form.addressLine1,
  addressLine2: form.addressLine2,
  city: form.city,
  state: form.state,
  postalCode: form.postalCode,
  birthDate: form.birthDate,
  emergencyContactName: form.emergencyContactName,
  emergencyContactPhone: form.emergencyContactPhone,
  emergencyContactRelationship: form.emergencyContactRelationship,
  gender: form.gender,
  referredBy: form.referredBy,
  trackingEventId: newTrackingEventId()
}
});

        if (result.ok) {
          trackConversionReceipt(result.tracking, clientSession?.user?.email);
          // Reload account data with updated profile
          const updated = await apiRequest("/api/account/me").catch(() => null);
          if (updated?.data) {
            onComplete(updated.data, result.session);
          } else {
            onComplete({ ...accountData, phone: phoneNumber, hasBusinessProfile: true, clientId: result.clientId || accountData?.clientId }, result.session);
          }
        } else {
          throw new Error("Mindbody did not confirm that your studio profile was saved.");
        }
    } catch (err) {
      setStatus({ type: "error", message: err.message || "Profile could not be saved. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="complete-profile-banner">
      <div className="complete-profile-header">
        <strong>Complete your Cave studio profile</strong>
      </div>
      <form onSubmit={submit}>
        <div className="form-grid three">
        <FormField label="First Name" name="firstName" value={form.firstName} onChange={updateField} autoComplete="given-name" required />
        <FormField label="Last Name" name="lastName" value={form.lastName} onChange={updateField} autoComplete="family-name" required />
        <FormField label="Email" name="email" type="email" value={form.email} onChange={updateField} autoComplete="email" readOnly required />
      </div>
        <div className="form-grid two">
          <MobilePhoneField value={form.phone} onChange={updateField} disabled={saving} />
          <FormField label="Birth Date" name="birthDate" type="date" value={form.birthDate} onChange={updateField} />
        </div>
        <FormField label="Address" name="addressLine1" value={form.addressLine1} onChange={updateField} autoComplete="address-line1" required />
        <FormField label="Apt, Suite (Optional)" name="addressLine2" value={form.addressLine2} onChange={updateField} autoComplete="address-line2" />
        <div className="form-grid three">
          <FormField label="City" name="city" value={form.city} onChange={updateField} autoComplete="address-level2" required />
          <FormField label="State" name="state" value={form.state} onChange={updateField} autoComplete="address-level1" required />
          <FormField label="Zip" name="postalCode" value={form.postalCode} onChange={updateField} autoComplete="postal-code" required />
        </div>
        <div className="form-grid two">
          <FormField label="Emergency Contact Name" name="emergencyContactName" value={form.emergencyContactName} onChange={updateField} />
          <FormField label="Emergency Contact Phone" name="emergencyContactPhone" type="tel" value={form.emergencyContactPhone} onChange={updateField} />
        </div>
        <label className="form-field">
          <span>How did you hear about us? (Optional)</span>
          <select name="referredBy" value={form.referredBy} onChange={updateField}>
            <option value="">Select one</option>
            {["Instagram", "Facebook", "Google", "Friend or family", "Walked past the studio", "Other"].map((source) => <option key={source} value={source}>{source}</option>)}
          </select>
        </label>
        {status.message && <p className={`form-status ${status.type}`}>{status.message}</p>}
        <button className="pill-button black" type="submit" disabled={saving}>
          {saving ? "Saving\u2026" : "Complete Studio Profile"}
        </button>
      </form>
    </div>
  );
}

function EditProfileSection({ accountData, clientSession, onSaved }) {
  const [form, setForm] = useState({
    phone: accountData?.phone || "",
    homePhone: accountData?.homePhone || "",
    addressLine1: accountData?.addressLine1 || "",
    addressLine2: accountData?.addressLine2 || "",
    city: accountData?.city || "",
    state: accountData?.state || "",
    country: accountData?.country || accountData?.countryCode || "",
    postalCode: accountData?.postalCode || "",
    birthDate: accountData?.birthDate || "",
    gender: accountData?.gender || "",
    referredBy: accountData?.referredBy || "",
    middleName: accountData?.middleName || "",
    emergencyContactName: accountData?.emergencyContactName || "",
    emergencyContactEmail: accountData?.emergencyContactEmail || "",
    emergencyContactPhone: accountData?.emergencyContactPhone || "",
    emergencyContactRelationship: accountData?.emergencyContactRelationship || ""
  });
  const [status, setStatus] = useState({ type: "", message: "" });
  const [saving, setSaving] = useState(false);

  const updateField = (e) => {
    const { name, value } = e.target;
    setForm((c) => ({ ...c, [name]: value }));
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setStatus({ type: "", message: "" });

    try {
      const result = await apiRequest("/api/account/profile", {
        method: "POST",
        body: {
          clientId: accountData?.clientId,
          firstName: accountData?.firstName || clientSession?.user?.firstName || "",
          lastName: accountData?.lastName || clientSession?.user?.lastName || "",
          ...form
        }
      });

      if (!result?.ok) {
        throw new Error("Mindbody did not confirm that the profile was saved.");
      }

      const refreshed = await apiRequest("/api/account/me");

      if (!refreshed?.data) {
        throw new Error("The profile was saved, but the updated details could not be reloaded.");
      }

      setStatus({ type: "success", message: "Profile updated." });
      if (onSaved) {
        setTimeout(() => onSaved(refreshed.data), 700);
      }
    } catch (err) {
      setStatus({ type: "error", message: err.message || "Profile could not be saved. Please try again." });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="edit-profile-section">
      <div className="edit-profile-header">
        <h2>Edit Profile</h2>
      </div>
      <form onSubmit={submit} className="edit-profile-body">
        <div>
          <p className="edit-profile-section-title">Contact</p>
          <div style={{ display: "grid", gap: "14px", marginTop: "10px" }}>
            <div className="form-grid two">
              <FormField label="Mobile Phone" name="phone" type="tel" value={form.phone} onChange={updateField} autoComplete="tel" />
              <FormField label="Home Phone" name="homePhone" type="tel" value={form.homePhone} onChange={updateField} />
            </div>
          </div>
        </div>
        <div className="edit-profile-divider" />
        <div>
          <p className="edit-profile-section-title">Personal</p>
          <div style={{ display: "grid", gap: "14px", marginTop: "10px" }}>
            <div className="form-grid two">
              <FormField label="Middle Name" name="middleName" value={form.middleName} onChange={updateField} />
              <FormField label="Birth Date" name="birthDate" type="date" value={form.birthDate} onChange={updateField} />
            </div>
          </div>
        </div>
        <div className="edit-profile-divider" />
        <div>
          <p className="edit-profile-section-title">Address</p>
          <div style={{ display: "grid", gap: "14px", marginTop: "10px" }}>
            <FormField label="Address Line 1" name="addressLine1" value={form.addressLine1} onChange={updateField} autoComplete="address-line1" />
            <FormField label="Address Line 2" name="addressLine2" value={form.addressLine2} onChange={updateField} autoComplete="address-line2" />
            <div className="form-grid three">
              <FormField label="City" name="city" value={form.city} onChange={updateField} autoComplete="address-level2" />
              <FormField label="State" name="state" value={form.state} onChange={updateField} autoComplete="address-level1" />
              <FormField label="Zip / Postal Code" name="postalCode" value={form.postalCode} onChange={updateField} autoComplete="postal-code" />
            </div>
            <div className="form-grid two">
              <FormField label="Country" name="country" value={form.country} onChange={updateField} autoComplete="country-name" />
              <FormField label="Referred By" name="referredBy" value={form.referredBy} onChange={updateField} />
            </div>
          </div>
        </div>
        <div className="edit-profile-group">
          <p className="edit-profile-group-label">Emergency Contact</p>
          <div className="form-grid two">
            <FormField label="Name" name="emergencyContactName" value={form.emergencyContactName} onChange={updateField} />
            <FormField label="Relationship" name="emergencyContactRelationship" value={form.emergencyContactRelationship} onChange={updateField} />
          </div>
          <div className="form-grid two">
            <FormField label="Phone" name="emergencyContactPhone" type="tel" value={form.emergencyContactPhone} onChange={updateField} />
            <FormField label="Email" name="emergencyContactEmail" type="email" value={form.emergencyContactEmail} onChange={updateField} />
          </div>
        </div>
        <div className="edit-profile-footer">
          <button className="pill-button black" type="submit" disabled={saving}>
            {saving ? "Saving\u2026" : "Save Changes"}
          </button>
          {status.message && <p className={`form-status ${status.type}`} style={{ margin: 0 }}>{status.message}</p>}
        </div>
      </form>
    </div>
  );
}

function CompleteProfileBanner({ pendingProfile, clientSession, setClientSession, onDone }) {
  const [form, setForm] = useState({
    phone: pendingProfile.phone || "",
    addressLine1: pendingProfile.addressLine1 || "",
    addressLine2: pendingProfile.addressLine2 || "",
    city: pendingProfile.city || "",
    state: pendingProfile.state || "",
    postalCode: pendingProfile.postalCode || "",
    birthDate: pendingProfile.birthDate || "",
    waiverParticipantName: pendingProfile.waiver?.participantName || `${clientSession?.user?.firstName || ""} ${clientSession?.user?.lastName || ""}`.trim(),
    waiverSignature: pendingProfile.waiver?.signature || "",
    waiverDate: pendingProfile.waiver?.signedDate || defaultWaiverDate(),
    guardianName: pendingProfile.waiver?.parentGuardianName || "",
    guardianSignature: pendingProfile.waiver?.parentGuardianSignature || "",
    mediaOptOut: Boolean(pendingProfile.waiver?.mediaOptOut),
    acceptWaiver: Boolean(pendingProfile.waiver?.accepted)
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState({ type: "", message: "" });

  const updateField = (event) => {
    const { name, type, checked, value } = event.target;
    setForm((c) => ({ ...c, [name]: type === "checkbox" ? checked : value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    setIsSubmitting(true);
    setStatus({ type: "", message: "" });

    const waiver = buildWaiverPayload({ ...form, firstName: clientSession?.user?.firstName || "", lastName: clientSession?.user?.lastName || "", email: clientSession?.user?.email || "" });

    try {
      const data = await apiRequest("/api/client/complete-profile", {
        method: "POST",
        body: {
          phone: form.phone,
          addressLine1: form.addressLine1,
          addressLine2: form.addressLine2,
          city: form.city,
          state: form.state,
          postalCode: form.postalCode,
          birthDate: form.birthDate,
          waiver
        }
      });

      if (data.session?.signedIn) {
        setClientSession(data.session);
      }

      onDone();
    } catch (error) {
      setStatus({ type: "error", message: friendlyApiErrorMessage(error, "Profile could not be saved right now. You can update it later.") });
      setTimeout(() => onDone(), 4000);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="complete-profile-banner">
      <div className="complete-profile-header">
        <strong>Complete your Cave profile</strong>
      </div>
      <form onSubmit={submit}>
        <div className="form-grid two">
          <FormField label="Mobile Phone" name="phone" type="tel" value={form.phone} onChange={updateField} autoComplete="tel" required />
          <FormField label="Birth Date" name="birthDate" type="date" value={form.birthDate} onChange={updateField} />
        </div>
        <FormField label="Address" name="addressLine1" value={form.addressLine1} onChange={updateField} autoComplete="address-line1" required />
        <FormField label="Apt, Suite, Optional" name="addressLine2" value={form.addressLine2} onChange={updateField} autoComplete="address-line2" />
        <div className="form-grid three">
          <FormField label="City" name="city" value={form.city} onChange={updateField} autoComplete="address-level2" required />
          <FormField label="State" name="state" value={form.state} onChange={updateField} autoComplete="address-level1" required />
          <FormField label="Zip" name="postalCode" value={form.postalCode} onChange={updateField} autoComplete="postal-code" required />
        </div>
        <LiabilityWaiverForm form={form} onChange={updateField} />
        {status.message && <p className={`form-status ${status.type}`}>{status.message}</p>}
        <div className="complete-profile-actions">
          <button className="pill-button black" type="submit" disabled={isSubmitting}>{isSubmitting ? "Saving..." : "Save Profile"}</button>
          <button className="pill-button outline" type="button" onClick={onDone}>Skip for now</button>
        </div>
      </form>
    </div>
  );
}

function MonthlyGuestPassCard({ benefit, loading }) {
  const stale = benefit?.benefitMonth && benefit.benefitMonth !== getGuestPassPeriod().benefitMonth;
  const unavailable = !benefit || benefit.status === "unavailable";
  const renewalDate = benefit?.renewsOn && /^\d{4}-\d{2}-01$/.test(benefit.renewsOn)
    ? new Date(`${benefit.renewsOn}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", timeZone: "UTC" })
    : "";
  let message = "This benefit is included with active unlimited memberships.";
  if (loading || stale) message = "Checking your monthly guest pass…";
  else if (unavailable) message = "We couldn’t check your guest pass. We’ll try again shortly.";
  else if (benefit.eligible && benefit.available) message = "1 guest pass available to use.";
  else if (benefit.eligible && benefit.booking) message = "Your guest pass has been used this month.";
  else if (benefit.eligible) message = "A guest booking is being processed. We’ll check again shortly.";

  return (
    <article className="account-card monthly-guest-pass" aria-live="polite">
      <h2>Monthly Guest Pass</h2>
      <p>{message}</p>
      {!loading && !stale && !unavailable && benefit?.booking ? (
        <div className="account-list">
          <div className="account-list-item">
            <strong>{[benefit.booking.guestFirstName, benefit.booking.guestLastName].filter(Boolean).join(" ") || "Guest"} · Guest Pass</strong>
            {benefit.booking.guestEmail ? <small>{benefit.booking.guestEmail}</small> : null}
          </div>
        </div>
      ) : null}
      {benefit?.eligible && renewalDate && !stale ? (
        <p className="guest-pass-renewal">Renews automatically on {renewalDate} while your membership is active.</p>
      ) : null}
    </article>
  );
}

function AccountCard({ title, data, empty, type, loading }) {
  const items = normalizeAccountItems(data, type);

  return (
    <article className="account-card">
      <h2>{title}</h2>
      {loading ? (
        <p className="account-empty account-loading">Loading&hellip;</p>
      ) : items.length ? (
        <div className="account-list">
          {items.map((item, index) => (
            <div className="account-list-item" key={`${title}-${item.title}-${index}`}>
              <strong>{item.title}</strong>
              {item.detail ? <span>{item.detail}</span> : null}
              {item.meta ? <small>{item.meta}</small> : null}
            </div>
          ))}
        </div>
      ) : (
        <p className="account-empty">{empty}</p>
      )}
    </article>
  );
}

function normalizeAccountItems(data, type) {
  const sourceRows = type === "schedule"
    ? accountScheduleRows(data)
    : firstArrayFromAccountData(data, accountPreferredKeys(type));
  const rows = type === "contracts"
    ? dedupeAccountMemberships(sourceRows)
    : sourceRows;

  if (!rows.length) {
    return [];
  }

  return rows.slice(0, 6).map((item) => {
    if (type === "guest-pass") {
      const guestName = [item.guestFirstName, item.guestLastName].filter(Boolean).join(" ") || "Guest";
      return {
        title: `${guestName} · Guest Pass`,
        detail: "Booked for this month",
        meta: item.guestEmail || ""
      };
    }

    if (type === "schedule") {
      const isWaitlisted =
        item.type === "waitlist" ||
        item.Waitlist === true ||
        item.IsWaitlisted === true ||
        item.OnWaitlist === true ||
        item.Class?.IsWaitlisted === true ||
        item.Class?.OnWaitlist === true ||
        Number(item.WaitlistEntryId || item.WaitListEntryId || item.Waitlist?.Id || item.Class?.WaitlistEntryId || 0) > 0 ||
        Number(item.WaitlistPosition || item.WaitListPosition || item.Position || item.Class?.WaitlistPosition || 0) > 0 ||
        /wait\s*list/i.test(firstText(item.Status, item.BookingStatus, item.VisitStatus, item.WaitlistStatus, item.AppointmentStatus, item.SignedInStatus));
      const title = firstText(
        item.ClassDescription?.Name,
        item.Class?.ClassDescription?.Name,
        item.Class?.Name,
        item.ClassName,
        item.className,
        item.Name,
        item.SessionType?.Name,
        isWaitlisted ? "Waitlisted class" : "Booked class"
      );
      const when = formatAccountDate(firstText(item.StartDateTime, item.startDateTime, item.Class?.StartDateTime, item.StartDate, item.AppointmentStartDateTime, item.Date));
      const instructor = firstText(item.Staff?.Name, item.Class?.Staff?.Name, item.StaffName, item.InstructorName, item.instructor);
      const status = isWaitlisted
        ? "Waitlisted"
        : firstText(item.Status, item.BookingStatus, item.VisitStatus, "Booked");

      return {
        title,
        detail: [when, instructor].filter(Boolean).join(" with "),
        meta: status
      };
    }

if (type === "services") {
  const title = firstText(
    item.Name,
    item.ServiceName,
    item.ContractName,
    item.MembershipName,
    item.AgreementName,
    item.Program?.Name,
    item.SessionType?.Name,
    "Class credit"
  );

  const remaining = firstText(
    item.Remaining,
    item.RemainingVisits,
    item.RemainingClasses,
    item.Count,
    item.Current,
    item.Balance,
    item.VisitsRemaining
  );

  const expiration = formatAccountDate(
    firstText(item.ExpirationDate, item.Expires, item.ExpiryDate, item.EndDate, item.EndDateTime)
  );

  const remainingNumber = Number(remaining);
  const remainingText =
    Number.isFinite(remainingNumber) && remainingNumber > 1000
      ? "Unlimited remaining"
      : remaining
        ? `${remaining} remaining`
        : /unlimited/i.test(title)
          ? "Unlimited remaining"
          : "";

  return {
    title,
    detail: remainingText,
    meta: expiration ? `Expires ${expiration}` : ""
  };
}

    if (type === "rewards") {
      const name = firstText(item.Name, item.RewardType, item.ProgramName, "Reward Points");
      const balance = firstText(item.PointBalance, item.Balance, item.Points, item.Total);
      return {
        title: name,
        detail: balance !== null && balance !== undefined ? `${balance} points` : "",
        meta: ""
      };
    }

    const title = firstText(item.ContractName, item.Name, item.MembershipName, item.AgreementName, "Membership");
    const status = firstText(item.Status, item.ContractStatus, item.Active === true ? "Active" : "");
    const starts = formatAccountDate(firstText(item.StartDate, item.StartDateTime));
    const ends = formatAccountDate(firstText(item.EndDate, item.EndDateTime, item.ExpirationDate));

    return {
      title,
      detail: [status, starts ? `Started ${starts}` : ""].filter(Boolean).join(" · "),
      meta: ends ? `Renews or ends ${ends}` : ""
    };
  });
}

function dedupeAccountMemberships(rows) {
  const memberships = new Map();

  rows.forEach((item, index) => {
    const name = firstText(item.ContractName, item.Name, item.MembershipName, item.AgreementName, "Membership");
    const normalizedName = String(name).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
    const term = normalizedName.match(/\b(3|6|12)\s*months?\b/)?.[1] || "";
    const classCount = normalizedName.match(/\b(4|5|8|10)\s*class(?:es)?\b/)?.[1] || "";
    const tier = normalizedName.includes("unlimited")
      ? "unlimited"
      : classCount
        ? `${classCount}-class`
        : "";
    const key = tier ? `${tier}|${term || "open"}` : `${normalizedName}|${index}`;
    const endValue = firstText(item.EndDate, item.EndDateTime, item.ExpirationDate, item.Expires, item.ExpiryDate);
    const endTime = new Date(endValue || "").getTime();
    const current = memberships.get(key);

    if (!current || (Number.isFinite(endTime) ? endTime : 0) >= current.endTime) {
      memberships.set(key, {
        item,
        endTime: Number.isFinite(endTime) ? endTime : 0
      });
    }
  });

  return [...memberships.values()].map(({ item }) => item);
}

function accountScheduleRows(data) {
  if (!data || typeof data !== "object") {
    return Array.isArray(data) ? data : [];
  }

  const schedule = data.ClientSchedule && typeof data.ClientSchedule === "object"
    ? data.ClientSchedule
    : data;
  const visits = Array.isArray(schedule.Visits) ? schedule.Visits : [];
  const rawWaitlistEntries = schedule.WaitlistEntries || schedule.WaitListEntries;
  const waitlistEntries = Array.isArray(rawWaitlistEntries)
    ? rawWaitlistEntries.map((item) => ({ ...item, type: "waitlist", Status: "Waitlisted" }))
    : [];

  if (visits.length || waitlistEntries.length) {
    const rowsByClass = new Map();

    visits.forEach((item, index) => {
      const classId = Number(item.ClassId || item.Class?.Id || 0);
      rowsByClass.set(classId > 0 ? `class-${classId}` : `visit-${index}`, item);
    });
    waitlistEntries.forEach((item, index) => {
      const classId = Number(item.ClassId || item.Class?.Id || 0);
      rowsByClass.set(classId > 0 ? `class-${classId}` : `waitlist-${index}`, item);
    });

    return [...rowsByClass.values()];
  }

  return firstArrayFromAccountData(data, accountPreferredKeys("schedule"));
}

function accountPreferredKeys(type) {
  if (type === "schedule") {
    return ["ClientSchedule", "Schedule", "Classes", "Appointments", "Visits"];
  }

  if (type === "services") {
    return ["ClientServices", "Services", "Packages", "Credits"];
  }

  if (type === "rewards") {
    return ["RewardPoints", "LoyaltyPoints", "Points", "Rewards"];
  }

  if (type === "guest-pass") {
    return ["GuestPass"];
  }

  return ["ClientContracts", "Contracts", "Memberships", "Agreements"];
}

function firstArrayFromAccountData(data, preferredKeys = []) {
  if (!data) {
    return [];
  }

  if (Array.isArray(data)) {
    return data.filter((item) => item && typeof item === "object");
  }

  if (typeof data !== "object") {
    return [];
  }

  for (const key of preferredKeys) {
    if (Array.isArray(data[key])) {
      return data[key].filter((item) => item && typeof item === "object");
    }
  }

  for (const value of Object.values(data)) {
    if (Array.isArray(value)) {
      return value.filter((item) => item && typeof item === "object");
    }
  }

  for (const value of Object.values(data)) {
    const nested = firstArrayFromAccountData(value, preferredKeys);

    if (nested.length) {
      return nested;
    }
  }

  return [];
}

function firstText(...values) {
  for (const value of values) {
    if (value === undefined || value === null) {
      continue;
    }

    const text = String(value).trim();

    if (text && text !== "0") {
      return text;
    }
  }

  return "";
}

function formatAccountDate(value) {
  if (!value) {
    return "";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  const hasTime = /T|\d:\d/.test(String(value));

  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    ...(hasTime ? { hour: "numeric", minute: "2-digit" } : {})
  });
}

function FormField({ label, name, type = "text", value, onChange, required = false, readOnly = false, autoComplete }) {
  return (
    <label>
      {label}
      <input name={name} type={type} value={value} onChange={onChange} required={required} readOnly={readOnly} autoComplete={autoComplete} />
    </label>
  );
}

function MembershipGrid({ memberships }) {
  const visibleMemberships = memberships.length ? memberships : FALLBACK_CACHE.memberships;
  const knownPriceFallbacks = {
    "4 class pack": "$139.00"
  };

  return (
    <div className="membership-grid" aria-live="polite">
      {visibleMemberships.map((item) => {
        const displayPrice = item.price || knownPriceFallbacks[String(item.name).toLowerCase()] || "";

        return (
          <article className="membership-card" key={`${item.name}-${item.sessions}`}>
            <div className="membership-photo" style={{ "--image-position": item.imagePosition || "center" }} />
            <h3>{item.name}</h3>
            <p className="price">{displayPrice}</p>
            <p className="sessions">
              {item.sessions} {Number(item.sessions) === 1 ? "session" : "sessions"}
            </p>
          </article>
        );
      })}
    </div>
  );
}

function ScheduleList({ schedule, bookingUrl, clientSession, spotsLoading }) {
  const now = useScheduleClock();
  // Only when live classes can't load: a fresh snapshot from the server.
  const [fallbackSchedule, setFallbackSchedule] = useState(null);
  const cachedRows = fallbackSchedule?.length ? fallbackSchedule : schedule.length ? schedule : FALLBACK_CACHE.schedule;
  const [liveClasses, setLiveClasses] = useState(null);
  const [liveLoading, setLiveLoading] = useState(true);
  const [clientSchedule, setClientSchedule] = useState(new Map()); // classId → {visitId, status}
  const [eligibility, setEligibility] = useState(null); // {hasUsablePricingOption, ...}
  useMonthlyGuestPassRefresh(clientSession, eligibility?.monthlyGuestPass, async (isActive) => {
    try {
      const result = await apiRequest("/api/client/eligibility");
      if (!result?.ok || !result.data?.monthlyGuestPass) throw new Error("Guest pass unavailable");
      if (isActive()) setEligibility(result.data);
    } catch (error) {
      if (isActive()) setEligibility((current) => current ? {
        ...current,
        monthlyGuestPass: { ...current.monthlyGuestPass, available: false, status: "unavailable" }
      } : current);
      throw error;
    }
  });
  const [dataLoading, setDataLoading] = useState(false);
  const [clientDataLoaded, setClientDataLoaded] = useState(false);
  const [closedWaitlists, setClosedWaitlists] = useState(() => new Set());
  const [bookingState, setBookingState] = useState({ classId: null, operation: "", type: "", message: "" });
  const bookingGuard = React.useRef(createBookingGuard());
  const [reservationPending, setReservationPending] = useState(false);
  const [guestBookingClass, setGuestBookingClass] = useState(null);
  const [cancelConfirm, setCancelConfirm] = useState(null);
  // Set when the server refuses an advanced class: { className, message }.
  const [advancedNotice, setAdvancedNotice] = useState(null);
  useEffect(() => {
    if (!advancedNotice) return undefined;
    const onKeyDown = (event) => { if (event.key === "Escape") setAdvancedNotice(null); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [advancedNotice]);
  // Escape closes the cancel confirmation.
  useEffect(() => {
    if (!cancelConfirm) return undefined;
    const onKeyDown = (event) => { if (event.key === "Escape") setCancelConfirm(null); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [cancelConfirm]);

  const [guestForm, setGuestForm] = useState({ firstName: "", lastName: "", email: "", mobilePhone: "" });
  const autoBookTriggered = React.useRef(false);
  const returnedClassId = React.useRef(null);
  const visibleDayCount = useScheduleDayCount();
  const { classId: requestedClassId, wantsWaitlist } = readScheduleRequest(window.location.search);
  const focusedClassId = new URLSearchParams(window.location.search).get("focusClass");
  const focusedClassScrolled = useRef(false);

  // Load live classes on mount. Visitors get the CDN-shared public list;
  // once a client is signed in, the personal list (members see next month's
  // classes early) replaces it.
  const liveClassesLoadedRef = useRef(false);
  const classesUrl = classesUrlFor(clientSession);
  useEffect(() => {
    let cancelled = false;
    if (!liveClassesLoadedRef.current) setLiveLoading(true);
    fetch(classesUrl, { cache: "no-store", credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.ok && Array.isArray(data.data?.classes)) {
          liveClassesLoadedRef.current = true;
          setLiveClasses(data.data.classes.map(normalizeLiveClassForDisplay));
          return true;
        }
        return false;
      })
      .catch(() => false)
      .then(async (loaded) => {
        if (loaded || cancelled || liveClassesLoadedRef.current) return;
        const fresh = await fetch("/api/studio-cache?fresh=schedule", { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null)).catch(() => null);
        const rows = normalizeStudioCache(fresh || {}).schedule;
        if (!cancelled && rows.length) setFallbackSchedule(rows);
      })
      .finally(() => { if (!cancelled) setLiveLoading(false); });
    return () => { cancelled = true; };
  }, [classesUrl]);

  // Load client schedule + eligibility when signed in
  useEffect(() => {
    if (!clientSession?.signedIn) {
      setClientSchedule(new Map());
      setEligibility(null);
      return;
    }
    let cancelled = false;
    setDataLoading(true);

    Promise.all([
      fetch("/api/client/schedule", { cache: "no-store", credentials: "include" })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null),
      fetch("/api/client/eligibility", { cache: "no-store", credentials: "include" })
        .then((r) => (r.ok ? r.json() : null)).catch(() => null)
    ]).then(([schedData, eligData]) => {
      if (cancelled) return;
     if (schedData?.ok && Array.isArray(schedData.data?.visits)) {
  const map = new Map();

  schedData.data.visits.forEach((v) => {
    if (!v.classId) return;

    map.set(Number(v.classId), {
      type: v.type || "booking",
      visitId: v.visitId,
      waitlistEntryId: v.waitlistEntryId,
      status: v.status
    });
  });

  setClientSchedule(map);
}
      if (eligData?.ok) setEligibility(eligData.data);
    }).finally(() => { if (!cancelled) { setDataLoading(false); setClientDataLoaded(true); } });

    return () => { cancelled = true; };
  }, [clientSession?.signedIn]);

  const rows = (liveClasses ?? cachedRows).filter(item => isClassVisible(item, now));
  const groupedDays = rows.reduce((days, classItem) => {
    const key = getScheduleDateKey(classItem);
    if (!key) return days;
    const existing = days.find((day) => day.key === key);
    if (existing) { existing.classes.push(classItem); return days; }
    days.push({ key, label: formatScheduleDay(key), shortLabel: formatScheduleShortDay(key), classes: [classItem] });
    return days;
  }, []);
  const sortedDays = groupedDays
    .map((day) => ({
      ...day,
      classes: day.classes.slice().sort((a, b) => new Date(a.startDateTime || 0) - new Date(b.startDateTime || 0))
    }))
    .sort((a, b) => new Date(a.key) - new Date(b.key));
  const requestedDayIndex = sortedDays.findIndex((day) => day.classes.some((classItem) => String(classItem.id) === (focusedClassId || requestedClassId)));
  const [activeDayIndex, setActiveDayIndex] = useState(Math.max(requestedDayIndex, 0));
  const [isCalendarOpen, setCalendarOpen] = useState(false);
  const [calendarMonthKey, setCalendarMonthKey] = useState(() => {
    const initialDay = sortedDays[Math.max(requestedDayIndex, 0)] || sortedDays[0];
    return initialDay?.key.slice(0, 7) || new Date().toISOString().slice(0, 7);
  });
  const activeDay = sortedDays[activeDayIndex] || sortedDays[0];
  const visibleDays = getVisibleScheduleDays(sortedDays, activeDayIndex, visibleDayCount);
  const classCount = activeDay?.classes.length || 0;
  const scheduleDayMap = new Map(sortedDays.map((day, index) => [day.key, { ...day, index }]));
  const calendarDays = getCalendarMonthDays(calendarMonthKey, scheduleDayMap);
  const firstMonthKey = sortedDays[0]?.key.slice(0, 7);
  const lastMonthKey = sortedDays[sortedDays.length - 1]?.key.slice(0, 7);

  useEffect(() => {
    if (!sortedDays.length) return;
    setActiveDayIndex((currentIndex) => Math.min(currentIndex, sortedDays.length - 1));
  }, [sortedDays.length]);

  useEffect(() => {
    if (!activeDay?.key || !firstMonthKey || !lastMonthKey) return;
    const activeMonthKey = activeDay.key.slice(0, 7);
    setCalendarMonthKey((currentMonthKey) =>
      currentMonthKey < firstMonthKey || currentMonthKey > lastMonthKey ? activeMonthKey : currentMonthKey
    );
  }, [activeDay?.key, firstMonthKey, lastMonthKey]);

  useEffect(() => {
    if (!focusedClassId || requestedDayIndex < 0 || focusedClassScrolled.current || liveLoading) return;
    if (activeDayIndex !== requestedDayIndex) {
      setActiveDayIndex(requestedDayIndex);
      return;
    }
    const target = document.getElementById(`schedule-class-${focusedClassId}`);
    if (target) {
      target.scrollIntoView({ block: "center", behavior: "smooth" });
      target.focus({ preventScroll: true });
      focusedClassScrolled.current = true;
    }
  }, [focusedClassId, requestedDayIndex, activeDayIndex, liveLoading]);

  useEffect(() => {
    if (!requestedClassId || !clientSession?.signedIn || autoBookTriggered.current) return;
    const classItem = rows.find((c) => String(c.id) === requestedClassId);
    if (!classItem) return;
    // Wait for live classes; a waitlist request also needs the client's own.
    if (liveLoading || (wantsWaitlist && !clientDataLoaded)) return;
    finishScheduleRequest(requestedClassId);
    if (wantsWaitlist) returnToWaitlist(classItem);
    else bookClass(classItem);
    // Show the class they came back for, where the result appears.
    setActiveDayIndex(requestedDayIndex);
    returnedClassId.current = requestedClassId;
  }, [clientSession?.signedIn, rows.length, liveLoading, clientDataLoaded]);

  useEffect(() => {
    const target = returnedClassId.current && document.getElementById(`schedule-class-${returnedClassId.current}`);
    if (!target) return;
    returnedClassId.current = null;
    target.scrollIntoView({ block: "center" });
  }, [activeDayIndex, bookingState]);

  if (!sortedDays.length) {
    return <p className="empty-schedule">No upcoming classes are available right now.</p>;
  }

  const goToDay = (nextIndex) => {
    const boundedIndex = Math.min(Math.max(nextIndex, 0), sortedDays.length - 1);
    const nextDay = sortedDays[boundedIndex];
    setBookingState({ classId: null, operation: "", type: "", message: "" });
    setActiveDayIndex(boundedIndex);
    if (nextDay?.key) setCalendarMonthKey(nextDay.key.slice(0, 7));
  };

  const goToCalendarMonth = (offset) => {
    const nextMonthKey = addMonthsToKey(calendarMonthKey, offset);
    if ((firstMonthKey && nextMonthKey < firstMonthKey) || (lastMonthKey && nextMonthKey > lastMonthKey)) return;
    setCalendarMonthKey(nextMonthKey);
  };

  const selectCalendarDay = (day) => {
    if (day.scheduleIndex === null) return;
    goToDay(day.scheduleIndex);
    setCalendarOpen(false);
  };

  const refreshAll = () => {
    // Reload classes (spots) after a booking action
    fetch(classesUrlFor(clientSession), { cache: "no-store", credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.ok && Array.isArray(data.data?.classes)) {
          setLiveClasses(data.data.classes.map(normalizeLiveClassForDisplay));
        }
      })
      .catch(() => {});

    // Keep booking controls locked until the personal schedule is refreshed.
    if (clientSession?.signedIn) {
      return Promise.all([
        fetch("/api/client/schedule", { cache: "no-store", credentials: "include" })
          .then((r) => (r.ok ? r.json() : null)).catch(() => null),
        fetch("/api/client/eligibility", { cache: "no-store", credentials: "include" })
          .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      ]).then(([schedData, eligData]) => {
     if (schedData?.ok && Array.isArray(schedData.data?.visits)) {
  const map = new Map();

  schedData.data.visits.forEach((v) => {
    if (!v.classId) return;

    map.set(Number(v.classId), {
      type: v.type || "booking",
      visitId: v.visitId,
      waitlistEntryId: v.waitlistEntryId,
      status: v.status
    });
  });

  setClientSchedule(map);
}
        if (eligData?.ok) setEligibility(eligData.data);
        return schedData?.ok ? schedData.data?.visits : null;
      });
    }
  };

  // Shows the advanced-class pop-up for a refused booking or waitlist request.
  const showAdvancedNotice = (error, classItem) => {
    if (error.data?.code !== ADVANCED_CLASS_LOCKED) return false;
    setBookingState({ classId: null, operation: "", type: "", message: "" });
    setAdvancedNotice({ className: String(classItem.className || "").trim(), message: error.data.message });
    return true;
  };

// A class is booked or joined once: a click made while the page is still loading
// replaces the request the client brought back from sign-in.
const finishScheduleRequest = (classId) => {
  if (autoBookTriggered.current || String(classId) !== requestedClassId) return;
  autoBookTriggered.current = true;
  window.history.replaceState(null, "", window.location.pathname);
};

const bookClass = async (classItem) => {
  const classId = Number(classItem.classId || classItem.id);

    if (!classId) {
      setBookingState({ classId: null, operation: "book", type: "error", message: "This class is missing a booking ID." });
      return;
    }

    if (!clientSession?.signedIn) {
      window.location.href = scheduleSignInHref(classId);
      return;
    }
    finishScheduleRequest(classId);

if (
  eligibility &&
  eligibility.hasUsablePricingOption === false &&
  !classItem.isFree &&
  !eligibility.activeMemberships?.length &&
  !eligibility.activeServices?.length
) {
  console.warn("[schedule] Eligibility says no credits/membership. Sending booking to backend for final validation.");
}

    if (!bookingGuard.current.acquire()) return;
    setReservationPending(true);
    setBookingState({ classId, operation: "book", type: "loading", message: "Booking\u2026" });

    try {
      const clientServiceId = eligibility?.activeServices?.find((service) =>
        !/guest\s*pass/i.test(String(service.name || ""))
      )?.id;
      const result = await apiRequest("/api/mindbody/book-class", {
        method: "POST",
       body: {
              classId,
              clientServiceId: clientServiceId || undefined,
              startDateTime: classItem.startDateTime || classItem.startTime || undefined,
              locationId: classItem.locationId || undefined,
              classScheduleId: classItem.classScheduleId || undefined
            }
      });
      await refreshAll();
      setClientSchedule((current) => new Map(current).set(classId, { ...current.get(classId), type: "booking", visitId: result.data?.Visit?.Id || current.get(classId)?.visitId }));
      setBookingState({ classId, operation: "book", type: "success", message: result.data?.alreadyBooked ? "You are already booked for this class." : "Booked! Check your account for confirmation." });
    } catch (error) {
      if (error.loginUrl) { window.location.href = error.loginUrl; return; }
      if (showAdvancedNotice(error, classItem)) return;
      setBookingState({
        classId,
        operation: "book",
        type: "error",
        message: error.data?.message || error.message || "Booking could not be completed."
      });
    } finally {
      bookingGuard.current.release();
      setReservationPending(false);
    }
  };

  const unbookClass = async (classItem, late) => {
    const classId = Number(classItem.classId || classItem.id);
    const visitData = clientSchedule.get(Number(classId));
    const visitId = visitData?.visitId;

    if (!clientSession?.signedIn) {
      window.location.href = `/api/auth/start?returnTo=${encodeURIComponent(ROUTES.schedule)}`;
      return;
    }

    if (!bookingGuard.current.acquire()) return;
    setReservationPending(true);
    setBookingState({ classId, operation: "unbook", type: "loading", message: "Cancelling\u2026" });

    try {
      const cancelled = await apiRequest("/api/mindbody/unbook-class", {
        method: "POST",
        body: { classId, visitId: visitId || undefined, late }
      });
      const visits = await refreshAll();
      const remaining = visits?.some((visit) => Number(visit.classId) === classId && visit.type !== "waitlist");
      if (visits && !remaining) setClientSchedule((current) => { const next = new Map(current); next.delete(classId); return next; });
      setBookingState({ classId, operation: "unbook", type: "success", message: remaining
        ? "One reservation was cancelled, but another reservation for this class remains. Please contact the studio to resolve the duplicate."
        : visits ? (cancelled.lateCancel ? "Booking cancelled as a late cancellation." : "Booking cancelled.") : "Cancellation submitted. Please refresh to confirm your current reservations." });
    } catch (error) {
      if (error.loginUrl) { window.location.href = error.loginUrl; return; }
      if (error.data?.code === "LATE_CANCEL_CONFIRM") {
        setBookingState({ classId: null, operation: "", type: "", message: "" });
        setCancelConfirm({ kind: "unbook", classItem, forceLate: true });
        return;
      }
      setBookingState({
        classId,
        operation: "unbook",
        type: "error",
        message: error.data?.message || error.message || "Could not cancel this booking."
      });
    } finally {
      bookingGuard.current.release();
      setReservationPending(false);
    }
  };

  const joinWaitlist = async (classItem) => {
    const classId = classItem.id;

    if (!clientSession?.signedIn) {
      window.location.href = scheduleSignInHref(classId, { waitlist: true });
      return;
    }
    finishScheduleRequest(classId);

    setBookingState({ classId, operation: "waitlist", type: "loading", message: "Joining waitlist\u2026" });

    try {
      await apiRequest("/api/mindbody/join-waitlist", { method: "POST", body: { classId } });
      setBookingState({ classId, operation: "waitlist", type: "success", message: `You\u2019re on the waitlist! If a spot opens, we\u2019ll add you to class and notify you. This waitlist closes ${isEarlyClass(classItem.startDateTime) ? "at 11 PM the night before" : "1 hour before"} class.` });
      refreshAll();
    } catch (error) {
      if (error.loginUrl) { window.location.href = error.loginUrl; return; }
      if (showAdvancedNotice(error, classItem)) return;
      // The server's clock decides, even if this device's clock is behind.
      if (error.data?.code === "WAITLIST_CLOSED") setClosedWaitlists((current) => new Set(current).add(Number(classId)));
      if (error.data?.code === "CLASS_OPEN") {
        setLiveClasses((current) => current?.map((item) => Number(item.id) === Number(classId)
          ? { ...item, canBook: true, canWaitlist: false, waitlistFull: false, status: "Available", spotsLeft: null }
          : item) ?? current);
        setBookingState({ classId, operation: "waitlist", type: "info", message: error.data.message });
        return;
      }
      setBookingState({ classId, operation: "waitlist", type: "error", message: error.data?.message || error.message || "Could not join waitlist." });
    }
  };

  // Back from sign-in after choosing the waitlist: never books the class.
  const returnToWaitlist = (classItem) => {
    const classFull = classItem.canWaitlist || classItem.canBook === false || classItem.spotsLeft === 0;
    const step = waitlistReturnStep({ clientClass: clientSchedule.get(Number(classItem.id)), classFull });
    if (step.join) joinWaitlist(classItem);
    else setBookingState({ classId: Number(classItem.id), operation: "waitlist", type: "info", message: step.message });
  };

  const openGuestBooking = (classItem) => {
    setGuestBookingClass(classItem);
    setGuestForm({ firstName: "", lastName: "", email: "", mobilePhone: "" });
    setBookingState({ classId: null, operation: "", type: "", message: "" });
  };

  const closeGuestBooking = () => {
    if (bookingState.operation === "book-guest" && bookingState.type === "loading") return;
    setGuestBookingClass(null);
  };

  const bookGuest = async (event) => {
    event.preventDefault();
    const classItem = guestBookingClass;
    if (!classItem) return;

    const guestPass = eligibility?.activeServices?.find((service) =>
      /guest\s*pass/i.test(String(service.name || ""))
    );
    const firstName = guestForm.firstName.trim();
    const lastName = guestForm.lastName.trim();
    const email = guestForm.email.trim();
    const mobilePhone = guestForm.mobilePhone.trim();

    const classId = Number(classItem.id);
    setBookingState({ classId, operation: "book-guest", type: "loading", message: "Booking guest…" });

    try {
      await apiRequest("/api/mindbody/book-guest", {
        method: "POST",
        body: {
          classId,
          classScheduleId: classItem.classScheduleId || undefined,
          startDateTime: classItem.startDateTime || classItem.startTime || undefined,
          locationId: classItem.locationId || undefined,
          guestPassClientServiceId: guestPass?.id,
          guest: {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            email: email.trim(),
            mobilePhone: mobilePhone.trim()
          }
        }
      });
      setBookingState({
        classId,
        operation: "book-guest",
        type: "success",
        message: `${firstName.trim()} is booked! A confirmation will be sent to ${email.trim()}.`
      });
      refreshAll();
    } catch (error) {
      setBookingState({
        classId,
        operation: "book-guest",
        type: "error",
        message: error.data?.message || error.message || "The guest could not be booked."
      });
    }
  };

  const unbookGuest = async (classItem) => {
    const classId = Number(classItem.id);
    setBookingState({ classId, operation: "unbook-guest", type: "loading", message: "Cancelling guest booking…" });

    try {
      await apiRequest("/api/mindbody/unbook-guest", {
        method: "POST",
        body: { classId }
      });
      setBookingState({ classId, operation: "unbook-guest", type: "success", message: Number(eligibility?.monthlyGuestPass?.booking?.classId) === Number(classId) ? "Guest booking cancelled. Your monthly pass is available again." : "Guest booking cancelled." });
      refreshAll();
    } catch (error) {
      setBookingState({
        classId,
        operation: "unbook-guest",
        type: "error",
        message: error.data?.message || error.message || "The guest booking could not be cancelled."
      });
    }
  };

  const removeFromWaitlist = async (classItem) => {
  const classId = Number(classItem.id);
  const waitlistData = clientSchedule.get(classId);
  const waitlistEntryId = waitlistData?.waitlistEntryId;

  if (!clientSession?.signedIn) {
    window.location.href = `/api/auth/start?returnTo=${encodeURIComponent(ROUTES.schedule)}`;
    return;
  }

  if (!waitlistEntryId) {
    setBookingState({
      classId,
      operation: "remove-waitlist",
      type: "error",
      message: "Could not find your waitlist entry."
    });
    return;
  }

  setBookingState({
    classId,
    operation: "remove-waitlist",
    type: "loading",
    message: "Removing from waitlist…"
  });

  try {
    await apiRequest("/api/mindbody/remove-from-waitlist", {
      method: "POST",
      body: {
        classId,
        waitlistEntryId
      }
    });

    setBookingState({
      classId,
      operation: "remove-waitlist",
      type: "success",
      message: "Removed from waitlist."
    });

    refreshAll();
  } catch (error) {
    if (error.loginUrl) {
      window.location.href = error.loginUrl;
      return;
    }

    setBookingState({
      classId,
      operation: "remove-waitlist",
      type: "error",
      message: error.data?.message || error.message || "Could not remove from waitlist."
    });
  }
};

  const closeCancelConfirm = () => setCancelConfirm(null);

  const confirmCancellation = () => {
    const pending = cancelConfirm;
    setCancelConfirm(null);
    if (!pending) return;
    if (pending.kind === "unbook") unbookClass(pending.classItem, cancelCopy.late); // what the dialog told the client
    else if (pending.kind === "guest") unbookGuest(pending.classItem);
    else if (pending.kind === "waitlist") removeFromWaitlist(pending.classItem);
  };

  const cancelCopy = cancelConfirm ? cancelConfirmCopy(cancelConfirm.kind, cancelConfirm.classItem, Date.now(), cancelConfirm.forceLate) : null;

  const isLiveDataLoading = liveLoading && !liveClasses;
  const hasNoCredits = clientSession?.signedIn && eligibility !== null && !eligibility.hasUsablePricingOption;
  const guestPassBooking = eligibility?.monthlyGuestPass?.booking || null;
  const guestBookedClassIds = new Set([
    Number(guestPassBooking?.classId || 0),
    ...(eligibility?.monthlyGuestPass?.guestClassIds || []).map(Number)
  ].filter(Boolean));

  return (
    <div className="schedule-browser" aria-live="polite">
      <div className="schedule-panel">
        <div>
          <h2>{activeDay.label}</h2>
          <p>
            {classCount} {classCount === 1 ? "class" : "classes"} available
          </p>
        </div>

        <div className="schedule-controls" aria-label="Schedule day controls">
          <button
            className="schedule-arrow"
            type="button"
            aria-label="Previous day"
            disabled={activeDayIndex === 0}
            onClick={() => goToDay(activeDayIndex - 1)}
          >
            <ChevronLeft size={20} aria-hidden="true" />
          </button>
          <button
            className="schedule-arrow"
            type="button"
            aria-label="Next day"
            disabled={activeDayIndex >= sortedDays.length - 1}
            onClick={() => goToDay(activeDayIndex + 1)}
          >
            <ChevronRight size={20} aria-hidden="true" />
          </button>
          <div className="calendar-picker">
            <button
              className="calendar-trigger"
              type="button"
              aria-expanded={isCalendarOpen}
              aria-controls="schedule-calendar"
              onClick={() => setCalendarOpen((value) => !value)}
            >
              <CalendarDays size={18} aria-hidden="true" />
              <span>Choose Date</span>
            </button>
            {isCalendarOpen ? (
              <div className="calendar-popover" id="schedule-calendar">
                <div className="calendar-header">
                  <button
                    className="calendar-nav"
                    type="button"
                    aria-label="Previous month"
                    disabled={Boolean(firstMonthKey && calendarMonthKey <= firstMonthKey)}
                    onClick={() => goToCalendarMonth(-1)}
                  >
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <strong>{formatCalendarMonth(calendarMonthKey)}</strong>
                  <button
                    className="calendar-nav"
                    type="button"
                    aria-label="Next month"
                    disabled={Boolean(lastMonthKey && calendarMonthKey >= lastMonthKey)}
                    onClick={() => goToCalendarMonth(1)}
                  >
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                </div>

                <div className="calendar-weekdays" aria-hidden="true">
                  {["S", "M", "T", "W", "T", "F", "S"].map((label, index) => (
                    <span key={`${label}-${index}`}>{label}</span>
                  ))}
                </div>

                <div className="calendar-grid">
                  {calendarDays.map((day) => (
                    <button
                      className={`calendar-day${day.isCurrentMonth ? "" : " is-muted"}${day.isCurrentMonth && day.scheduleIndex === activeDayIndex ? " is-active" : ""}`}
                      key={day.key}
                      type="button"
                      disabled={!day.isCurrentMonth || day.scheduleIndex === null}
                      aria-label={`${day.label}${day.isCurrentMonth && day.classCount ? `, ${day.classCount} ${day.classCount === 1 ? "class" : "classes"}` : ", no classes"}`}
                      onClick={() => selectCalendarDay(day)}
                    >
                      <span>{day.dayNumber}</span>
                      {day.isCurrentMonth && day.classCount ? <em>{day.classCount}</em> : null}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="schedule-day-strip" aria-label="Choose a schedule date">
        {visibleDays.map((day) => (
          <button
            className={`schedule-day ${day.index === activeDayIndex ? "is-active" : ""}`}
            key={day.key}
            type="button"
            aria-label={`${day.label}, ${day.classes.length} ${day.classes.length === 1 ? "class" : "classes"}`}
            onClick={() => goToDay(day.index)}
          >
            <span>{day.shortLabel.weekday}</span>
            <strong>{day.shortLabel.day}</strong>
            <em>
              {day.classes.length} {day.classes.length === 1 ? "class" : "classes"}
            </em>
          </button>
        ))}
      </div>

      <div className="schedule-list">
        {activeDay.classes.map((classItem, index) => {
          const classIdNum = Number(classItem.id);
          const isGuestBooked = guestBookedClassIds.has(classIdNum);
          const clientClassState = clientSchedule.get(classIdNum);
          const isWaitlisted = clientClassState?.type === "waitlist";
          const isBooked = Boolean(clientClassState) && !isWaitlisted;
          const liveStatus = classItem.status || "";
          const isThisLoading = Number(bookingState.classId) === Number(classItem.id) && bookingState.type === "loading";
          const isThisSuccess = Number(bookingState.classId) === Number(classItem.id) && bookingState.type === "success";
          const isThisUnbook = Number(bookingState.classId) === Number(classItem.id) && bookingState.operation === "unbook";
          const isThisWaitlistSuccess =
            isThisSuccess && bookingState.operation === "waitlist";
          const isThisBookingSuccess =
            isThisSuccess && bookingState.operation === "book";

          

          // Spots badge
// Spots badge
const isDataLoading =
  isLiveDataLoading || (!liveClasses && spotsLoading);

const spotsNum =
  typeof classItem.spotsLeft === "number"
    ? classItem.spotsLeft
    : null;

const shouldWaitlist =
  !isDataLoading &&
  liveStatus !== "Canceled" &&
  (
    classItem.canWaitlist ||
    classItem.canBook === false ||
    spotsNum === 0 ||
    liveStatus === "Waitlist" ||
    liveStatus === "Join Waitlist" ||
    liveStatus === "Full" ||
    liveStatus === "Unavailable"
  );

const isWaitlistFull = !isDataLoading && shouldWaitlist &&
  (classItem.waitlistFull || liveStatus === "Waitlist Full");
const isWaitlistOver = !isDataLoading && shouldWaitlist &&
  (isWaitlistClosed(classItem.startDateTime) || closedWaitlists.has(classIdNum));

let spotsClass = "spots-badge spots-open";
let spotsText = "Available";

if (isDataLoading) {
  spotsClass = "spots-badge spots-loading";
  spotsText = "—";
} else if (isWaitlisted || isThisWaitlistSuccess) {
  spotsClass = "spots-badge spots-low";
  spotsText = isWaitlistClosed(classItem.startDateTime) ? "Waitlist Closed" : "Waitlisted";
} else if (isGuestBooked) {
  spotsClass = "spots-badge spots-booked";
  spotsText = isBooked ? "You + Guest Booked" : "Guest Booked";
} else if (isBooked || isThisBookingSuccess) {
  spotsClass = "spots-badge spots-booked";
  spotsText = "Booked";
} else if (isThisSuccess && isThisUnbook) {
  spotsClass = "spots-badge spots-open";
  spotsText = "Available";
} else if (liveStatus === "Canceled") {
  spotsClass = "spots-badge spots-full";
  spotsText = "Canceled";
} else if (isWaitlistOver) {
  spotsClass = "spots-badge spots-full";
  spotsText = "Waitlist Closed";
} else if (isWaitlistFull) {
  spotsClass = "spots-badge spots-full";
  spotsText = "Waitlist Full";
} else if (shouldWaitlist) {
  spotsClass = "spots-badge spots-low";
  spotsText = "Waitlist";
}

          // Action button
          let actionButton;
          const isBusy = isThisLoading || reservationPending;
          const effectiveBooked = isBooked || isThisBookingSuccess;
          const showGuestButton =
            Boolean(clientSession?.signedIn) &&
            eligibility !== null &&
            liveStatus !== "Canceled" &&
            !isDataLoading;
          const guestBlockReason = showGuestButton
            ? guestBookingBlockReason({ eligibility, className: classItem.className, isFull: shouldWaitlist })
            : null;
          if (liveStatus === "Canceled") {
  actionButton = (
    <button className="book-class book-canceled" type="button" disabled>
      Canceled
    </button>
  );
} else if (effectiveBooked) {
  actionButton = (
    <button
      className="book-class book-unbook"
      type="button"
      disabled={isBusy}
      aria-busy={isBusy && isThisUnbook}
      onClick={() => setCancelConfirm({ kind: "unbook", classItem })}
    >
      {isThisLoading && isThisUnbook ? "Cancelling…" : "Unbook"}
    </button>
  );
} else if (isWaitlisted) {
  actionButton = (
    <button
      className="book-class book-waitlist"
      type="button"
      disabled={isBusy}
      aria-busy={isBusy && bookingState.operation === "remove-waitlist"}
      onClick={() => setCancelConfirm({ kind: "waitlist", classItem })}
    >
      Remove Waitlist
    </button>
  );
} else if (isThisWaitlistSuccess) {
  actionButton = (
    <button className="book-class book-waitlist" type="button" disabled>
      Waitlisted
    </button>
  );
} else if (isWaitlistOver) {
  actionButton = (
    <button className="book-class book-full" type="button" disabled>
      Waitlist Closed
    </button>
  );
} else if (isWaitlistFull) {
  actionButton = (
    <button className="book-class book-full" type="button" disabled>
      Waitlist Full
    </button>
  );
} else if (!clientSession?.signedIn) {
  actionButton = (
    <a
      className="book-class book-signin"
      href={scheduleSignInHref(classItem.id, { waitlist: shouldWaitlist })}
    >
      {shouldWaitlist
        ? "Sign In to Join Waitlist"
        : "Sign In to Book"}
    </a>
  );
} else if (hasNoCredits && !classItem.isFree) {
  actionButton = (
    <a className="book-class book-credits" href={ROUTES.pricing}>
      Get Class Credits
    </a>
  );
} else if (shouldWaitlist) {
  actionButton = (
    <button
      className="book-class book-waitlist"
      type="button"
      disabled={isBusy}
      aria-busy={isBusy && bookingState.operation === "waitlist"}
      onClick={() => joinWaitlist(classItem)}
    >
      Waitlist
    </button>
  );
} else if (dataLoading || isDataLoading) {
  actionButton = (
    <button className="book-class" type="button" disabled>
      Book
    </button>
  );
} else {
  actionButton = (
    <button
      className="book-class book-available"
      type="button"
      disabled={isBusy}
      aria-busy={isBusy && bookingState.operation === "book"}
      onClick={() => bookClass(classItem)}
    >
      {isThisLoading ? "Booking…" : "Book"}
    </button>
  );
}
        

          return (
            <article id={`schedule-class-${classItem.id}`} tabIndex={-1} className={`schedule-row${String(classItem.id) === focusedClassId ? " schedule-row-selected" : ""}`} key={`${classItem.id || classItem.classScheduleId || index}-${classItem.startDateTime || classItem.time}`}>
              <div>
                <span>Date</span>
                <strong>{classItem.date}</strong>
              </div>
              <div>
                <span>Time</span>
                <strong>{classItem.time}</strong>
              </div>
              <div>
                <span>Class</span>
                <strong>{classItem.className}</strong>
                {isAdvancedClassName(classItem.className) ? <em className="schedule-advanced-label">{ADVANCED_CLASS_LABEL}</em> : null}
              </div>
              <div>
                <span>Instructor</span>
                <strong>{classItem.instructor || "Varies"}</strong>
              </div>
              <div>
                <span>Spots</span>
                <strong><span className={spotsClass}>{spotsText}</span></strong>
              </div>
              <div className="schedule-booking">
                {actionButton}
                {isGuestBooked ? (
                  <button
                    className="book-class book-guest book-unbook-guest"
                    type="button"
                    disabled={isBusy}
                    aria-busy={isBusy && bookingState.operation === "unbook-guest"}
                    onClick={() => setCancelConfirm({ kind: "guest", classItem })}
                  >
                    Unbook Guest
                  </button>
                ) : showGuestButton ? (
                  <button
                    className="book-class book-guest"
                    type="button"
                    disabled={isBusy}
                    onClick={() => guestBlockReason
                      ? setBookingState({ classId: classIdNum, operation: "book-guest", type: "info", message: guestBlockReason })
                      : openGuestBooking(classItem)}
                  >
                    Book Guest
                  </button>
                ) : null}
                {Number(bookingState.classId) === Number(classItem.id) && bookingState.type !== "loading" && bookingState.message ? (
                  <p className={`row-status ${bookingState.type}`} role={bookingState.type === "error" ? "alert" : "status"}>{bookingState.message}</p>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
      {advancedNotice ? (
        <div className="guest-modal-overlay" role="alertdialog" aria-modal="true" aria-labelledby="advanced-class-title" aria-describedby="advanced-class-message">
          <button className="guest-modal-backdrop" type="button" onClick={() => setAdvancedNotice(null)} aria-label="Close message" tabIndex={-1} />
          <div className="guest-modal cancel-confirm-modal">
            <div className="guest-modal-header">
              <div>
                <p className="guest-modal-eyebrow">Advanced class</p>
                <h3 id="advanced-class-title">{advancedNotice.className}</h3>
              </div>
              <button className="cart-close" type="button" onClick={() => setAdvancedNotice(null)} aria-label="Close">
                <X size={20} strokeWidth={1.7} />
              </button>
            </div>
            <p className="advanced-class-message" id="advanced-class-message">{advancedNotice.message}</p>
            <div className="cancel-confirm-actions">
              <button className="pill-button black" type="button" onClick={() => setAdvancedNotice(null)} autoFocus>Got it</button>
              <a className="pill-button" href="/class-types">See class types</a>
            </div>
          </div>
        </div>
      ) : null}
      {cancelConfirm && cancelCopy ? (
        <div className="guest-modal-overlay cancel-confirm-overlay" role="alertdialog" aria-modal="true" aria-labelledby="cancel-confirm-title" aria-describedby="cancel-confirm-question">
          <button className="guest-modal-backdrop" type="button" onClick={closeCancelConfirm} aria-label="Close confirmation" tabIndex={-1} />
          <div className="guest-modal cancel-confirm-modal">
            <div className="guest-modal-header">
              <div>
                <p className="guest-modal-eyebrow">{cancelCopy.eyebrow}</p>
                <h3 id="cancel-confirm-title">{cancelCopy.title}</h3>
              </div>
              <button className="cart-close" type="button" onClick={closeCancelConfirm} aria-label="Close">
                <X size={20} strokeWidth={1.7} />
              </button>
            </div>
            <p className="cancel-confirm-question" id="cancel-confirm-question">{cancelCopy.question}</p>
            <p className={`cancel-confirm-note${cancelCopy.late ? " cancel-confirm-late" : ""}`} role={cancelCopy.late ? "alert" : undefined}>
              {cancelCopy.note}{cancelConfirm.kind === "unbook" ? <> <a href={ROUTES.policies}>Studio policies</a></> : null}
            </p>
            <div className="cancel-confirm-actions">
              <button className="pill-button black cancel-confirm-keep" type="button" onClick={closeCancelConfirm} autoFocus>
                {cancelCopy.keepLabel}
              </button>
              <button className="pill-button cancel-confirm-go" type="button" onClick={confirmCancellation} disabled={reservationPending}>
                {cancelCopy.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {guestBookingClass ? (
        <div className="guest-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="guest-modal-title">
          <button className="guest-modal-backdrop" type="button" onClick={closeGuestBooking} aria-label="Close guest booking" />
          <div className="guest-modal">
            <div className="guest-modal-header">
              <div>
                <p className="guest-modal-eyebrow">Monthly guest pass</p>
                <h3 id="guest-modal-title">Book your guest</h3>
                <p>{guestBookingClass.className} · {guestBookingClass.date} at {guestBookingClass.time}</p>
              </div>
              <button className="cart-close" type="button" onClick={closeGuestBooking} aria-label="Close">
                <X size={20} strokeWidth={1.7} />
              </button>
            </div>

            {bookingState.operation === "book-guest" && bookingState.type === "success" ? (
              <div className="guest-modal-success">
                <div className="guest-modal-success-mark" aria-hidden="true">✓</div>
                <h4>Guest booked</h4>
                <p>{bookingState.message}</p>
                <button className="pill-button black" type="button" onClick={closeGuestBooking}>Done</button>
              </div>
            ) : (
              <form className="guest-modal-form" onSubmit={bookGuest}>
                <div className="guest-modal-name-row">
                  <label>
                    <span>First name</span>
                    <input required autoComplete="given-name" value={guestForm.firstName} onChange={(event) => setGuestForm((form) => ({ ...form, firstName: event.target.value }))} />
                  </label>
                  <label>
                    <span>Last name</span>
                    <input required autoComplete="family-name" value={guestForm.lastName} onChange={(event) => setGuestForm((form) => ({ ...form, lastName: event.target.value }))} />
                  </label>
                </div>
                <label>
                  <span>Email address</span>
                  <input required type="email" autoComplete="email" value={guestForm.email} onChange={(event) => setGuestForm((form) => ({ ...form, email: event.target.value }))} />
                </label>
                <label>
                  <span>Mobile phone</span>
                  <input required type="tel" autoComplete="tel" value={guestForm.mobilePhone} onChange={(event) => setGuestForm((form) => ({ ...form, mobilePhone: event.target.value }))} />
                </label>
                <p className="guest-modal-note">Your guest will receive the class confirmation and will have a Mindbody guest profile created if needed.</p>
                {bookingState.operation === "book-guest" && bookingState.type === "error" ? (
                  <p className="form-status error" role="alert">{bookingState.message}</p>
                ) : null}
                <button className="pill-button black guest-modal-submit" type="submit" disabled={bookingState.operation === "book-guest" && bookingState.type === "loading"}>
                  {bookingState.operation === "book-guest" && bookingState.type === "loading" ? "Booking guest…" : "Confirm guest booking"}
                </button>
              </form>
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function useScheduleDayCount() {
  const [dayCount, setDayCount] = useState(() => getScheduleDayCount());

  useEffect(() => {
    const updateDayCount = () => setDayCount(getScheduleDayCount());

    window.addEventListener("resize", updateDayCount);
    return () => window.removeEventListener("resize", updateDayCount);
  }, []);

  return dayCount;
}

function getScheduleDayCount() {
  if (window.innerWidth <= 420) {
    return 2;
  }

  if (window.innerWidth <= 640) {
    return 3;
  }

  if (window.innerWidth <= 820) {
    return 4;
  }

  if (window.innerWidth <= 1050) {
    return 5;
  }

  return 7;
}

function getScheduleDateKey(classItem) {
  if (classItem.startDateTime && /^\d{4}-\d{2}-\d{2}/.test(classItem.startDateTime)) {
    return classItem.startDateTime.slice(0, 10);
  }

  const date = new Date(classItem.startDateTime || classItem.date);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toISOString().slice(0, 10);
}

function formatScheduleDay(key) {
  const date = new Date(`${key}T12:00:00`);

  return date.toLocaleDateString([], {
    weekday: "long",
    month: "long",
    day: "numeric"
  });
}

function formatScheduleShortDay(key) {
  const date = new Date(`${key}T12:00:00`);

  return {
    weekday: date.toLocaleDateString([], { weekday: "short" }),
    day: date.toLocaleDateString([], { day: "numeric" })
  };
}

function formatCalendarMonth(key) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1, 1);

  return date.toLocaleDateString([], {
    month: "long",
    year: "numeric"
  });
}

function addMonthsToKey(key, offset) {
  const [year, month] = key.split("-").map(Number);
  const date = new Date(year, month - 1 + offset, 1);

  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function getCalendarMonthDays(monthKey, scheduleDayMap) {
  const [year, month] = monthKey.split("-").map(Number);
  const monthIndex = month - 1;
  const firstDay = new Date(year, monthIndex, 1);
  const gridStart = new Date(year, monthIndex, 1 - firstDay.getDay());

  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(gridStart);
    date.setDate(gridStart.getDate() + index);

    const key = getDateKeyFromDate(date);
    const scheduleDay = scheduleDayMap.get(key);

    return {
      key,
      label: formatScheduleDay(key),
      dayNumber: date.getDate(),
      isCurrentMonth: date.getMonth() === monthIndex,
      scheduleIndex: scheduleDay?.index ?? null,
      classCount: scheduleDay?.classes.length || 0
    };
  });
}

function getDateKeyFromDate(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function getVisibleScheduleDays(days, activeIndex, windowSize) {
  const maxStart = Math.max(days.length - windowSize, 0);
  const start = Math.min(Math.floor(activeIndex / windowSize) * windowSize, maxStart);

  return days.slice(start, start + windowSize).map((day, offset) => ({
    ...day,
    index: start + offset
  }));
}

function getContactDetails(location) {
  const fallbackAddress = "31 Orland Square Drive, Suite B, Orland Park, IL 60462";
  const rawAddress = String(location?.address || fallbackAddress);
  const normalizedAddress = rawAddress
    .replace(/\s+/g, " ")
    .replace(/31 Orland Square Drive\s+suite b,\s*Orland Park IL 60462,\s*Orland Park,\s*IL,?\s*60462/i, fallbackAddress)
    .replace(/\bsuite\s+b\b/i, "Suite B")
    .trim();

  return {
    address: normalizedAddress || fallbackAddress,
    mapQuery: normalizedAddress || fallbackAddress,
    parking: location?.parking && !/coming soon/i.test(location.parking) ? location.parking : "",
    email: location?.email || CONTACT_EMAIL,
    phone: location?.phone || CONTACT_PHONE,
    phoneDisplay: location?.phoneDisplay || CONTACT_PHONE_DISPLAY
  };
}

function LocationDetails({ location }) {
  const details = {
    address: location.address || "Launch address coming soon",
    parking: location.parking || "Parking details coming soon.",
    hours: location.hours || "Hours coming soon.",
    email: location.email || CONTACT_EMAIL,
    phoneDisplay: location.phoneDisplay || CONTACT_PHONE_DISPLAY
  };

  return (
    <div className="contact-details">
      <p>
        <strong>Address</strong>
        {details.address}
      </p>
      <p>
        <strong>Parking</strong>
        {details.parking}
      </p>
      <p>
        <strong>Hours</strong>
        {details.hours}
      </p>
      <p>
        <strong>Email</strong>
        {details.email}
      </p>
      <p>
        <strong>Phone</strong>
        {details.phoneDisplay}
      </p>
    </div>
  );
}

function cleanFooterAddress(address) {
  return String(address || "")
    .replace(/\s+/g, " ")
    .replace(/\bsuite\s+b\b/i, "Suite B")
    .replace(/,\s*Orland Park,\s*IL,?\s*60462$/i, "")
    .trim();
}

function openCaveUpdatesSignup() {
  window.dispatchEvent(new CustomEvent(CAVE_UPDATES_SIGNUP_EVENT));
}

function KlaviyoSignupCard({ variant = "footer" }) {
  return (
    <section className={`klaviyo-signup-card ${variant}`} aria-labelledby={`klaviyo-signup-${variant}`}>
      <div className="klaviyo-signup-copy">
        <span className="footer-label">Cave Updates</span>
        <h2 id={`klaviyo-signup-${variant}`}>Stay in the loop.</h2>
        <p>Get studio news, schedule updates, and special offers by email. Add texts if you want them too.</p>
      </div>
      <div className="klaviyo-signup-action">
        <button className="pill-button klaviyo-signup-button" type="button" onClick={openCaveUpdatesSignup}>
          Join Email &amp; Texts
        </button>
        <p>
          Email is required and texts are optional. Unsubscribe anytime. Message and data rates may apply. See our{" "}
          <a href={`${ROUTES.policies}#privacy`}>Privacy Policy</a> and{" "}
          <a href={`${ROUTES.terms}#mobile-messaging-terms`}>Mobile Terms</a>.
        </p>
      </div>
    </section>
  );
}

function CaveUpdatesNudge({ page }) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    if (!CAVE_UPDATES_NUDGE_PAGES.has(page)) {
      setIsVisible(false);
      return undefined;
    }

    let delayComplete = false;
    let hasOpened = false;

    const hideForKnownSubscriber = () => {
      if (!shouldShowCaveUpdatesPrompt()) setIsVisible(false);
    };

    const maybeOpen = () => {
      if (hasOpened || !delayComplete || !shouldShowCaveUpdatesPrompt()) return;

      const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const hasEngaged = maxScroll < 500 || window.scrollY >= Math.min(420, maxScroll * 0.28);
      if (!hasEngaged) return;

      hasOpened = true;
      rememberCaveUpdatesPrompt();
      setIsVisible(true);
    };

    const timer = window.setTimeout(() => {
      delayComplete = true;
      maybeOpen();
    }, CAVE_UPDATES_NUDGE_DELAY_MS);

    window.addEventListener("scroll", maybeOpen, { passive: true });
    window.addEventListener(CAVE_UPDATES_PREFERENCES_EVENT, hideForKnownSubscriber);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("scroll", maybeOpen);
      window.removeEventListener(CAVE_UPDATES_PREFERENCES_EVENT, hideForKnownSubscriber);
    };
  }, [page]);

  if (!isVisible) return null;

  const openSignup = () => {
    setIsVisible(false);
    openCaveUpdatesSignup();
  };

  return (
    <aside className="cave-updates-nudge" aria-label="Cave email and text updates">
      <button className="cave-updates-nudge-close" type="button" aria-label="Dismiss updates reminder" onClick={() => setIsVisible(false)}>
        <X size={18} aria-hidden="true" />
      </button>
      <p className="cave-updates-nudge-kicker">Cave Updates</p>
      <strong>Want studio news?</strong>
      <p>Get schedule updates and occasional offers by email. Texts are optional.</p>
      <button className="cave-updates-nudge-link" type="button" onClick={openSignup}>Join the list</button>
    </aside>
  );
}

function CaveUpdatesForm({ initialEmail = "", emailInputRef, onSuccess }) {
  const [email, setEmail] = useState(initialEmail);
  const [emailConsent, setEmailConsent] = useState(false);
  const [phone, setPhone] = useState("");
  const [smsConsent, setSmsConsent] = useState(false);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialEmail) setEmail(initialEmail);
  }, [initialEmail]);

  const submit = async (event) => {
    event.preventDefault();
    setError("");

    if (!emailConsent) {
      setError("Please confirm that you want Cave emails.");
      return;
    }

    const phoneNumber = normalizeKlaviyoPhone(phone);
    if (phone.trim() && !phoneNumber) {
      setError("Enter a valid mobile number, including the area code.");
      return;
    }
    if (phone.trim() && !smsConsent) {
      setError("Please check the text consent box or remove the phone number.");
      return;
    }
    if (smsConsent && !phoneNumber) {
      setError("Enter your mobile number to receive texts.");
      return;
    }

    setStatus("submitting");
    try {
      await subscribeToCaveUpdates({
        email,
        phoneNumber,
        includeSms: smsConsent
      });
      trackLead(smsConsent ? "email_sms" : "email");
      rememberCaveUpdatesSubscription({ includeSms: smsConsent });
      window.dispatchEvent(new CustomEvent(CAVE_UPDATES_PREFERENCES_EVENT));
      onSuccess({ includeSms: smsConsent });
    } catch {
      setStatus("idle");
      setError("We couldn’t save your signup. Please try again.");
    }
  };

  return (
    <form className="cave-updates-form" onSubmit={submit}>
      <label className="cave-updates-field">
        <span>Email address</span>
        <input ref={emailInputRef} type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" placeholder="you@example.com" required />
      </label>
      <label className="cave-updates-check">
        <input type="checkbox" checked={emailConsent} onChange={(event) => setEmailConsent(event.target.checked)} />
        <span>Email me Cave news, schedule updates, and special offers.</span>
      </label>
      <label className="cave-updates-field">
        <span>Mobile number <small>Optional</small></span>
        <input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" inputMode="tel" placeholder="(708) 555-0123" />
      </label>
      <label className="cave-updates-check cave-updates-sms-check">
        <input type="checkbox" checked={smsConsent} onChange={(event) => setSmsConsent(event.target.checked)} />
        <span>Text me recurring automated marketing messages from Cave Modern Pilates. Consent is not a condition of purchase. Message frequency varies. Msg &amp; data rates may apply. Reply STOP to cancel or HELP for help.</span>
      </label>
      {error ? <p className="cave-updates-error" role="alert">{error}</p> : null}
      <button className="pill-button black cave-updates-submit" type="submit" disabled={status === "submitting"}>
        {status === "submitting" ? "Joining…" : "Join Cave Updates"}
      </button>
      <p className="cave-updates-legal">
        By signing up, you agree to our <a href={`${ROUTES.policies}#privacy`}>Privacy Policy</a>. Text subscribers also agree to our <a href={`${ROUTES.terms}#mobile-messaging-terms`}>Mobile Terms</a>.
      </p>
    </form>
  );
}

function CaveUpdatesSignupModal() {
  const [isOpen, setIsOpen] = useState(false);
  const [result, setResult] = useState(null);
  const emailInputRef = useRef(null);
  const titleId = useId();
  const descriptionId = useId();

  const close = () => setIsOpen(false);

  useEffect(() => {
    const open = () => {
      setResult(null);
      setIsOpen(true);
      window.requestAnimationFrame(() => emailInputRef.current?.focus());
    };

    window.addEventListener(CAVE_UPDATES_SIGNUP_EVENT, open);
    return () => window.removeEventListener(CAVE_UPDATES_SIGNUP_EVENT, open);
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape") close();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="cave-updates-overlay" role="dialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descriptionId}>
      <button className="cave-updates-backdrop" type="button" aria-label="Close Cave updates signup" onClick={close} />
      <section className="cave-updates-modal">
        <button className="cave-updates-close" type="button" aria-label="Close" onClick={close}><X size={22} /></button>
        {result ? (
          <div className="cave-updates-success" aria-live="polite">
            <p className="cave-updates-kicker">You’re on the list</p>
            <h2 id={titleId}>Welcome to Cave updates.</h2>
            <p id={descriptionId}>Watch your inbox{result.includeSms ? " and phone" : ""} for studio news and offers.</p>
            <button className="pill-button black" type="button" onClick={close}>Done</button>
          </div>
        ) : (
          <>
            <p className="cave-updates-kicker">Cave Updates</p>
            <h2 id={titleId}>Stay in the loop.</h2>
            <p id={descriptionId} className="cave-updates-intro">Get studio news, schedule updates, and special offers. Add texts if you want them too.</p>
            <CaveUpdatesForm emailInputRef={emailInputRef} onSuccess={setResult} />
          </>
        )}
      </section>
    </div>
  );
}

function Footer({ location }) {
  const address = cleanFooterAddress(location?.address) || "Launch address coming soon";
  const email = location?.email || CONTACT_EMAIL;
  const phone = location?.phone || CONTACT_PHONE;
  const phoneDisplay = location?.phoneDisplay || CONTACT_PHONE_DISPLAY;
  const year = new Date().getFullYear();

  return (
    <footer className="site-footer">
      <div className="footer-main">
        <div className="footer-brand">
          <a className="footer-title" href={ROUTES.home}>
            Cave Modern Pilates
          </a>
          <p className="footer-address">
            <span>Studio</span>
            {address}
          </p>
        </div>

        <section className="footer-partners" aria-labelledby="local-partners-title">
          <span className="footer-label" id="local-partners-title">Local Partners</span>
          <div className="footer-partner-grid">
            {LOCAL_PARTNERS.map((partner) => (
              <div className={`footer-partner-logo ${partner.className}`} key={partner.name}>
                <img src={partner.logo} alt={`${partner.name} logo`} loading="lazy" />
              </div>
            ))}
          </div>
        </section>

        <KlaviyoSignupCard />

        <div className="footer-meta">
          <nav className="footer-nav" aria-label="Footer navigation">
            <span className="footer-label">Links</span>
            <div className="footer-link-list">
              {FOOTER_LINKS.map((item) => (
                <a key={item.page} href={item.href}>
                  {item.label}
                </a>
              ))}
            </div>
          </nav>

          <div className="footer-contact">
            <span className="footer-label">Contact</span>
            <div className="footer-contact-list">
              <a className="footer-social" href={INSTAGRAM_URL} aria-label="Cave Modern Pilates Instagram">
                <Instagram aria-hidden="true" size={22} strokeWidth={1.8} />
                <span>{SOCIAL_HANDLE}</span>
              </a>
              <a className="footer-social" href={TIKTOK_URL} aria-label="Cave Modern Pilates TikTok">
                <span className="tiktok-mark" aria-hidden="true">♪</span>
                <span>TikTok</span>
              </a>
              <a href={`tel:${phone}`}>{phoneDisplay}</a>
              <a href={`mailto:${email}`}>{email}</a>
            </div>
          </div>
        </div>
      </div>

      <div className="footer-bottom">
        <span>Copyright © {year} Cave Modern Pilates. All rights reserved.</span>
      </div>
    </footer>
  );
}

const ASSISTANT_QUICK_PROMPTS = [
  "Help me book a class",
  "Show pricing",
  "New client offer",
  "Cancellation policy"
];

function AiAssistant({ page, bookingUrl, clientSession }) {
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: "assistant",
      text: "Hi, I’m the Cave assistant. I can help with booking, pricing, memberships, policies, or getting in touch."
    }
  ]);

  const sendMessage = async (text = input) => {
    const message = String(text || "").trim();

    if (!message || isSending) {
      return;
    }

    setInput("");
    setMessages((current) => [...current, { role: "user", text: message }]);
    setIsSending(true);

    try {
      const result = await apiRequest("/api/assistant/chat", {
        method: "POST",
        body: {
          message,
          page,
          signedIn: Boolean(clientSession?.signedIn),
          returnTo: page === "schedule" ? ROUTES.schedule : window.location.pathname
        }
      });

      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: result.reply || "I can help with booking, pricing, memberships, policies, and contact info.",
          actions: Array.isArray(result.actions) ? result.actions : []
        }
      ]);
    } catch (error) {
      setMessages((current) => [
        ...current,
        {
          role: "assistant",
          text: "I’m having trouble connecting right now. You can still book, view pricing, or contact the studio from the links below.",
          actions: [
            { label: "Schedule", href: bookingUrl || ROUTES.schedule },
            { label: "Pricing", href: ROUTES.pricing },
            { label: "Contact", href: ROUTES.contact }
          ]
        }
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    sendMessage();
  };

  return (
    <aside className={`ai-assistant ${isOpen ? "is-open" : ""}`} aria-label="Cave virtual assistant">
      <button
        className="ai-assistant-trigger"
        type="button"
        onClick={() => setIsOpen((value) => !value)}
        aria-label={isOpen ? "Close Cave assistant" : "Open Cave assistant"}
        aria-expanded={isOpen}
      >
        {isOpen ? <X aria-hidden="true" size={23} /> : <MessageCircle aria-hidden="true" size={24} />}
      </button>

      {isOpen && (
        <section className="ai-assistant-panel">
          <div className="ai-assistant-header">
            <span className="ai-assistant-mark" aria-hidden="true">
              <Bot size={22} />
            </span>
            <div>
              <strong>Cave Assistant</strong>
              <span>Virtual studio help</span>
            </div>
          </div>

          <div className="ai-assistant-messages" aria-live="polite">
            {messages.map((message, index) => (
              <div className={`ai-message ${message.role}`} key={`${message.role}-${index}`}>
                <p>{message.text}</p>
                {message.actions?.length ? (
                  <div className="ai-message-actions">
                    {message.actions.map((action) => (
                      <a key={`${action.label}-${action.href}`} href={cleanInternalUrl(action.href, ROUTES.home)}>
                        {action.label}
                      </a>
                    ))}
                  </div>
                ) : null}
              </div>
            ))}
            {isSending ? (
              <div className="ai-message assistant ai-thinking">
                <p>Checking that for you...</p>
              </div>
            ) : null}
          </div>

          <div className="ai-quick-prompts" aria-label="Quick assistant prompts">
            {ASSISTANT_QUICK_PROMPTS.map((prompt) => (
              <button key={prompt} type="button" onClick={() => sendMessage(prompt)}>
                {prompt}
              </button>
            ))}
          </div>

          <form className="ai-assistant-form" onSubmit={handleSubmit}>
            <label className="sr-only" htmlFor="ai-assistant-input">Ask the Cave assistant</label>
            <input
              id="ai-assistant-input"
              type="text"
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="Ask about classes, pricing, policies..."
              maxLength={280}
            />
            <button type="submit" aria-label="Send message" disabled={isSending || !input.trim()}>
              <Send aria-hidden="true" size={18} />
            </button>
          </form>
        </section>
      )}
    </aside>
  );
}

function InstagramLink() {
  return (
    <a className="social-icon-link" href={INSTAGRAM_URL} aria-label="Instagram">
      <Instagram aria-hidden="true" size={23} strokeWidth={1.8} />
    </a>
  );
}

function TikTokLink() {
  return (
    <a className="social-icon-link tiktok-link" href={TIKTOK_URL} aria-label="TikTok">
      <span aria-hidden="true">♪</span>
    </a>
  );
}

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
