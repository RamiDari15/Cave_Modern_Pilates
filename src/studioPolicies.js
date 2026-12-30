export const NO_SHOW_POLICY = {
  introduction: "If you do not attend your scheduled class and do not cancel before class begins, your reservation will be considered a no-show.",
  tiers: [
    {
      label: "Drop-In Guests",
      description: "You will forfeit the missed class credit, and we will charge a $30 no-show fee."
    },
    {
      label: "Class Package Members",
      description: "You will forfeit the missed class credit, and a $30 no-show fee will be charged."
    },
    {
      label: "Unlimited Members",
      description: "You will receive one complimentary no-show waiver per month. After you use your waiver, each additional no-show will result in a $30 fee."
    },
    {
      label: "12-Month Unlimited Members",
      description: "You will receive two complimentary no-show waivers per month. After you use both waivers, each additional no-show will result in a $30 fee."
    }
  ],
  conclusion: "Repeated no-shows may result in temporary booking restrictions at management’s discretion."
};

export const NO_SHOW_POLICY_PARAGRAPHS = [
  NO_SHOW_POLICY.introduction,
  ...NO_SHOW_POLICY.tiers.map(({ label, description }) => `${label}: ${description}`),
  NO_SHOW_POLICY.conclusion
];

// Owner wording (Dec 2026), shown on /policies, in the FAQ and by the assistant.
export const CLASS_SWITCH_POLICY =
  "Switching to a different class within 12 hours of your original class’s start time counts as a late cancellation, even if both classes are on the same day. The $20 late cancellation fee applies unless you have a membership waiver available.";

// Rami (Dec 30, 2026): class pack holders pay $20 and keep the credit. Shown
// on /policies, in the FAQ and by the assistant.
export const LATE_CANCEL_POLICY =
  "Drop-in guests, package holders, and members will be charged a $20 late cancellation fee if the cancellation is made within 12 hours of your scheduled class.";

// Owner wording (Dec 2026), shown on /policies, in the FAQ and (first paragraph) by the assistant.
export const LATE_ARRIVAL_POLICY = [
  "If you arrive 5 minutes or more after your scheduled class start time, you will not be permitted to enter the class and will forfeit your reserved reformer. If a waitlisted client is present in the lobby, they will have priority to claim your reformer. Applicable no-show fees and class credit forfeiture policies will apply.",
  "New clients are required to arrive 5–10 minutes before their scheduled class start time to allow sufficient time for check-in, equipment orientation, and safety instructions. Failure to arrive at least 5 minutes early may result in denied entry, even if you arrive exactly when the class begins.",
  "These policies are in place to ensure client safety, minimize disruptions, and respect the time of our instructors and fellow clients."
];
