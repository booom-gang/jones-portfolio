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

export const defaultServices = [
  { title: "Inbox management", outcome: "Open a sorted inbox with priorities, drafts, and follow-ups clearly identified.", icon: "mail", order: 0 },
  { title: "Calendar and scheduling", outcome: "Use a workable calendar with clear time zones, buffers, and protected blocks.", icon: "calendar", order: 1 },
  { title: "Travel planning", outcome: "Keep travel options, decisions, and the final itinerary together in one place.", icon: "plane", order: 2 },
  { title: "Meeting prep and minutes", outcome: "Go into meetings prepared and leave with documented decisions and actions.", icon: "notes", order: 3 },
  { title: "Research briefs", outcome: "Review a concise brief with sources, caveats, and the decision clearly stated.", icon: "search", order: 4 },
  { title: "Process and document organization", outcome: "Find the current file, owner, and next step without hunting through folders.", icon: "folder", order: 5 }
];

export const defaultProjects = [
  {
    slug: "inbox-triage-system",
    title: "Inbox triage system",
    sourceFile: "inbox triage and email management.pdf",
    thumbnailFile: "thumbnails/inbox-triage-system.webp",
    problem: "An executive inbox needed clear priorities, decisions, follow-ups, and draft replies.",
    whatIDid: "Grouped messages into labels, drafted replies, and prepared reusable templates and a daily digest.",
    result: "Produced a categorized inbox, three response drafts, three templates, and documented next steps.",
    order: 0
  },
  {
    slug: "calendar-and-travel-management",
    title: "Calendar and travel management",
    sourceFile: "CALENDAR AND TRAVEL MANAGEMENT.pdf",
    thumbnailFile: "thumbnails/calendar-and-travel-management.webp",
    problem: "Conflicting requests and a flight change affected a protected schedule across several time zones.",
    whatIDid: "Applied scheduling rules, resolved meeting conflicts, and coordinated updates after a flight change.",
    result: "Documented decisions, attendee messages, travel options, a contingency plan, and a consolidated itinerary.",
    order: 1
  },
  {
    slug: "research-brief",
    title: "Research brief",
    sourceFile: "RESEARCH BRIEF.pdf",
    thumbnailFile: "thumbnails/research-brief.webp",
    problem: "A fictional delivery fleet faced an expiring lease offer, fuel-price uncertainty, and limited pilot evidence.",
    whatIDid: "Compared three electrification options, cited sources, and checked a recommendation against pilot data.",
    result: "Recommended a phased 40-bike start with measurable conditions before considering the other 80.",
    order: 2
  },
  {
    slug: "client-onboarding-pack",
    title: "Client onboarding pack",
    sourceFile: "CLIENT ONBOARDING PACK (1).pdf",
    thumbnailFile: "thumbnails/client-onboarding-pack.webp",
    problem: "A fictional client needed clear onboarding, access controls, confidentiality terms, and repeatable routines.",
    whatIDid: "Prepared a questionnaire, security checklist, confidentiality template, SOPs, 30-60-90 plan, and welcome guide.",
    result: "Organized the proposed onboarding workflow, with placeholders for details still to be agreed.",
    order: 3
  }
];
