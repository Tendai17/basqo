export const templates: Record<
  string,
  {
    questions: string[];
    ideas: string[];
    lead: string;
    duration: number;
    project?: boolean;
  }
> = {
  "Web & tech": {
    questions: [
      "Website type",
      "Number of pages",
      "Required features",
      "Existing domain",
      "Hosting requirements",
      "Design preferences",
      "Delivery deadline",
    ],
    ideas: [
      "Homepage",
      "About page",
      "Services page",
      "Contact form",
      "WhatsApp integration",
      "Mobile responsiveness",
      "Basic SEO",
    ],
    lead: "I’m looking for a web developer to build a clean, modern website with simple navigation and fast loading times.",
    duration: 20160,
    project: true,
  },
  Photography: {
    questions: [
      "Event type",
      "Venue area",
      "Coverage hours",
      "Edited photo count",
      "Video requirements",
      "Delivery period",
    ],
    ideas: ["Edited images", "Digital gallery", "High-resolution files"],
    lead: "I need a photographer to cover my event. Please describe your approach and turnaround time.",
    duration: 240,
  },
  Plumbing: {
    questions: ["Problem", "Urgency", "Property type", "Materials required"],
    ideas: ["Leak check", "Parts estimate", "Repair and testing"],
    lead: "I need a plumber to diagnose and repair a fault. Please explain what parts and labour are included.",
    duration: 120,
  },
  Design: {
    questions: [
      "Design type",
      "Required dimensions",
      "Brand colours",
      "Reference designs",
      "File formats",
      "Number of revisions",
    ],
    ideas: ["Source files", "Print-ready PDF", "Social media sizes"],
    lead: "I’m looking for a graphic designer to prepare artwork and supply the agreed final files.",
    duration: 4320,
    project: true,
  },
  Cleaning: {
    questions: [
      "Property type",
      "Number of rooms",
      "Cleaning requirements",
      "Equipment and supplies",
    ],
    ideas: ["Deep clean", "Windows", "Kitchen and bathrooms"],
    lead: "I need help cleaning my property. Please confirm your availability and which supplies you provide.",
    duration: 240,
  },
  "Building & finishing": {
    questions: [
      "Work specification",
      "Estimated measurements",
      "Site inspection",
      "Materials",
      "Labour requirements",
    ],
    ideas: ["Site assessment", "Labour estimate", "Materials list"],
    lead: "I need a professional to assess the site and complete the agreed work. Please include a breakdown of costs.",
    duration: 43200,
    project: true,
  },
};
templates["Home repairs"] = templates["Building & finishing"];
export const towns = [
  "Harare",
  "Bulawayo",
  "Mutare",
  "Gweru",
  "Masvingo",
  "Kwekwe",
  "Chinhoyi",
  "Bindura",
  "Victoria Falls",
  "Marondera",
  "Chitungwiza",
  "Manicaland",
  "Mashonaland Central",
  "Mashonaland East",
  "Mashonaland West",
  "Matabeleland North",
  "Matabeleland South",
  "Midlands",
];
