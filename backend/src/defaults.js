export const defaultSettings = {
  key: "main",
  name: "[Full name]",
  positioning: "Executive virtual assistant for [founders / coaches / consultants / real estate agents] who need their inbox, calendar, travel, and meeting prep handled.",
  email: "[you@example.com]",
  linkedin: "[https://www.linkedin.com/in/your-name]",
  booking: "[https://calendly.com/your-link]",
  availability: {
    hours: "[days and hours]",
    overlap: "[client time zones]"
  },
  headshotFileId: null,
  videoEmbedUrl: "",
  videoFileId: null,
  seoTitle: "Executive Virtual Assistant | [Name]",
  seoDescription: "Executive virtual assistant for [client type]. Inbox, calendar, travel, and meeting preparation, handled with care.",
  onboardingSteps: [
    "Complete the 10-minute questionnaire before a 15–20 minute kickoff call.",
    "Agree priorities, decision limits, communication, and the least access needed; sign a confidentiality statement before sensitive access.",
    "Start with an inbox and calendar review, a daily brief, and a few agreed priorities.",
    "Use a 15-minute weekly check-in to review completed work, blockers, feedback, and next steps."
  ],
  communication: {
    daily: "A brief daily update with completed work, priorities, and decisions needed.",
    weekly: "A 15-minute weekly check-in. I send the agenda 24 hours ahead and notes within 24 hours.",
    responseTime: "Urgent matters: within [1 hour] during working hours. Routine messages: same working day."
  },
  confidentiality: [
    "Request the least access needed and prefer delegated access over shared logins.",
    "Never send passwords or one-time codes by email, text, or chat.",
    "Keep two-factor authentication enabled and agree access levels in writing.",
    "Ask the client to approve payments and other commitments before release.",
    "Report suspected security incidents within one hour where possible and confirm access removal at offboarding."
  ],
  ndaText: "I am happy to sign your NDA or the confidentiality agreement we agree together.",
  tools: [
    "Google Workspace", "Microsoft 365", "Slack", "Zoom", "Calendly",
    "Notion", "Asana", "Trello", "Canva", "Loom"
  ],
  offer: {
    title: "Two-week paid starter trial",
    price: "[price or Contact for rate]",
    slots: "Limited slots; contact me for current availability.",
    text: "Try a focused two-week engagement with an agreed scope, daily updates, and a weekly check-in. Decide whether to continue after you have seen how I work.",
    includes: [
      "A clear scope and agreed priorities",
      "Daily brief and weekly check-in",
      "Secure, least-privilege access",
      "NDA or confidentiality agreement by arrangement"
    ]
  },
  about: "I am [Full name], based in [location] and working in East Africa Time (UTC+3). I am building my executive virtual assistant practice for [client type]. My support focuses on inbox, calendar, travel, meeting preparation, research, and organized documents. I offer a paid two-week trial at [price or Contact for rate] so you can assess the fit before deciding on ongoing support."
};

export function createInitialSettings() {
  return {
    ...defaultSettings,
    name: "",
    positioning: "",
    email: "",
    linkedin: "",
    booking: "",
    seoTitle: "",
    seoDescription: "",
    about: ""
  };
}
