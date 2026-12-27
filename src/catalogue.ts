// Category names are stored on profiles and agreement snapshots. Keep them stable.
const groups = {
  "Creative & media": {
    Photography:
      "Portrait photography|Product photography|Wedding photography|Event photography|Real estate photography|Photo editing|Photo restoration|Food photography",
    Design:
      "Logo design|Brand identity|Flyer design|Packaging design|Illustration|Book covers|Presentation design|Print layout",
    "Video & animation":
      "Video editing|Videography|Motion graphics|2D animation|3D animation|Subtitling|Colour grading|Live streaming",
    "Music & audio":
      "Music production|Sound editing|Voice-over|Podcast production|Audio mixing|Singing|Session instruments|Jingle writing",
    "Arts & crafts":
      "Basket weaving|Beadwork|Wood carving|Stone sculpture|Pottery|Mural painting|Crochet|Custom gifts",
    "Printing & signage":
      "Screen printing|Embroidery|T-shirt printing|Banner printing|Signwriting|Bookbinding|Vinyl lettering|Business cards",
    "Performing arts":
      "Dance choreography|Acting|Storytelling|Spoken word|Comedy|Puppetry|Theatre direction|Cultural performances",
  },
  "Home & trades": {
    "Home repairs":
      "Plumbing|Door repairs|Furniture assembly|Lock installation|Ceiling repairs|Window repairs|Leak repairs|General maintenance",
    Cleaning:
      "House cleaning|Office cleaning|Carpet cleaning|Upholstery cleaning|Window cleaning|Laundry|Ironing|Move-out cleaning",
    "Building & finishing":
      "Bricklaying|Plastering|Painting|Tiling|Roofing|Paving|Flooring|Waterproofing",
    "Woodwork & metalwork":
      "Carpentry|Cabinet making|Furniture restoration|Upholstery|Welding|Gate fabrication|Metalwork|Joinery",
    "Electrical & solar":
      "Electrical installation|Solar installation|Inverter servicing|Lighting design|Solar maintenance|Energy assessments|Battery servicing|Electrical inspection",
    "Water & irrigation":
      "Borehole maintenance|Water tank installation|Drip irrigation|Rainwater harvesting|Pump servicing|Drainage|Water filtration|Irrigation design",
    "Gardens & landscaping":
      "Gardening|Lawn care|Hedge trimming|Tree care|Garden design|Composting|Vegetable gardens|Plant care",
    "Architecture & interiors":
      "Architectural drafting|Floor plans|Interior design|3D rendering|Space planning|Quantity surveying|Building estimates|Home styling",
    "Appliance repair":
      "Fridge repair|Washing machine repair|Stove repair|Air conditioning|Freezer repair|Sewing machine repair|Fan repair|Small appliance repair",
  },
  "Digital & tech": {
    "Web & tech":
      "Web development|Website design|WordPress|E-commerce development|API integration|Website maintenance|Web hosting setup|No-code development",
    "Software & apps":
      "Mobile app development|Android development|iOS development|Backend development|Frontend development|Software testing|Desktop software|Game development",
    "Data & AI":
      "Data analysis|Data visualisation|Spreadsheet automation|Dashboard design|Machine learning|AI integration|Data cleaning|Data labelling",
    "IT & device support":
      "Computer repair|Phone repair|Wi-Fi setup|Printer setup|Software installation|IT support|Device setup|Data backup",
    "Product & UX":
      "UX research|UI design|Prototyping|Usability testing|Design systems|Product management|Accessibility audits|Wireframing",
    "Engineering & fabrication":
      "CAD modelling|3D printing|Technical drawings|Product design|Electronics prototyping|Mechanical design|CNC machining|Industrial design",
  },
  "Business & communication": {
    "Business support":
      "Virtual assistance|Data entry|Customer service|Calendar management|Document formatting|Email management|Transcription|Presentation preparation",
    Writing:
      "Copywriting|Proofreading|Editing|Technical writing|Blog writing|Ghostwriting|Scriptwriting|Grant writing",
    "Translation & languages":
      "Shona translation|Ndebele translation|English translation|Tonga translation|Kalanga translation|Sign language interpreting|Localisation|Live interpreting",
    "Marketing & sales":
      "Social media management|Search engine optimisation|Content creation|Email marketing|Market research|Sales support|Digital advertising|Community management",
    "Accounting & bookkeeping":
      "Bookkeeping|Payroll administration|Invoicing|Expense tracking|Budget preparation|Bank reconciliation|Inventory records|Financial reporting",
    "Consulting & operations":
      "Business plans|Project management|Process improvement|Procurement support|Strategy consulting|Operations planning|Quality assurance|Monitoring and evaluation",
    "Careers & recruitment":
      "CV writing|Cover letters|Interview coaching|Career coaching|Recruitment support|Portfolio reviews|LinkedIn profiles|Workplace training",
    "Retail & e-commerce":
      "Product listings|Online store setup|Stocktaking|Visual merchandising|Order processing|Catalogue management|Customer enquiries|Order packing",
  },
  "Education & community": {
    Tutoring:
      "Maths tutoring|Science tutoring|English tutoring|Shona tutoring|Ndebele tutoring|Exam preparation|Reading support|Study coaching",
    "Lessons & workshops":
      "Computer lessons|Coding lessons|Music lessons|Art classes|Sewing lessons|Dance classes|Public speaking|Cooking lessons",
    "Research & learning":
      "Survey design|Field research|Research assistance|Curriculum design|Lesson planning|E-learning design|Workshop facilitation|Learning materials",
    "Accessibility support":
      "Captioning|Audio description|Braille transcription|Accessible documents|Assistive technology setup|Easy-read editing|Screen reader training|Alt text writing",
    "Care & companionship":
      "Childcare|After-school care|Elder companionship|Respite care|Reading aloud|Household support|Companion visits|Activity planning",
    "Community services":
      "Community outreach|Programme coordination|Volunteer coordination|Cultural orientation|Community mapping|Fundraising support|Public awareness campaigns|Local guiding",
  },
  "Lifestyle & events": {
    Events:
      "Event planning|Wedding planning|Event decoration|MC services|DJ services|Sound hire|Event coordination|Tent setup",
    "Food & catering":
      "Catering|Cake decorating|Baking|Meal preparation|Personal chef|Menu planning|Lunch delivery|Traditional cooking",
    "Hair & beauty":
      "Hair braiding|Barbering|Hair styling|Natural hair care|Makeup|Nail care|Loc maintenance|Bridal styling",
    "Fashion & tailoring":
      "Tailoring|Dressmaking|Clothing alterations|Pattern making|School uniforms|Fashion design|Shoe repair|Leatherwork",
    "Sports & fitness":
      "Personal training|Football coaching|Running coaching|Yoga instruction|Swimming lessons|Tennis coaching|Group fitness|Sports officiating",
    "Travel & hospitality":
      "Itinerary planning|Tour guiding|Guest support|Housekeeping|Short-stay management|Travel research|Reception services|Local experiences",
    "Personal assistance":
      "Errands|Grocery shopping|Home organising|Personal shopping|House sitting|Queue assistance|Relocation support|Gift wrapping",
    "Pet care":
      "Dog walking|Pet sitting|Pet grooming|Pet training|Pet feeding|Aquarium maintenance|Kennel care|Pet transport",
  },
  "Agriculture & transport": {
    "Farming & crops":
      "Land preparation|Planting|Weeding|Harvesting|Farm management|Greenhouse setup|Horticulture|Produce grading",
    "Animal husbandry":
      "Poultry care|Livestock care|Dairy assistance|Beekeeping|Fish farming|Pasture management|Farm fencing|Animal housing",
    "Machinery & equipment":
      "Tractor services|Equipment maintenance|Generator servicing|Machinery hire|Tractor repair|Milling services|Tool repair|Equipment installation",
    "Transport & delivery":
      "Courier services|Parcel delivery|Furniture moving|Goods transport|Packing and moving|Dispatch coordination|Route planning|Loading assistance",
    "Vehicle services":
      "Car repair|Auto electrical|Car detailing|Tyre services|Motorcycle repair|Bicycle repair|Panel beating|Vehicle inspection",
    "Environment & recycling":
      "Recycling collection|Waste removal|Upcycling|Tree planting|Environmental surveys|Sustainability consulting|Compost systems|Site clean-up",
  },
};
export const catalogue = Object.entries(groups).flatMap(([group, entries]) =>
  Object.entries(entries).map(([name, items]) => ({
    name,
    group,
    skills: items.split("|"),
  })),
);
export const families = Object.keys(groups);
export const categories = [
  ...catalogue.map((c) => c.name).sort((a, b) => a.localeCompare(b, "en")),
  "Other",
];
export const knownSkills = catalogue.flatMap((c) => c.skills);
export const byCategory = new Map(catalogue.map((c) => [c.name, c.skills]));
export const tidy = (s: string) =>
  s.normalize("NFC").trim().replace(/\s+/gu, " ");
export const fold = (s: string) =>
  tidy(s)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[-‐‑–]/g, " ");
export const aliases = new Map<string, string>();
for (const [label, ...others] of [
  ["Search engine optimisation", "SEO", "Search engine optimization"],
  ["CV writing", "Resume writing", "CVs"],
  ["Web development", "Website development", "Web developer"],
  ["Website design", "Web design"],
  ["Phone repair", "Mobile phone repair", "Cellphone repair"],
  ["Maths tutoring", "Math tutoring", "Mathematics tutoring"],
  ["Car repair", "Mechanic", "Auto repair"],
  ["Car detailing", "Auto detailing"],
  ["Hair braiding", "Braiding"],
  ["Colour grading", "Color grading"],
  ["Data visualisation", "Data visualization"],
  ["Virtual assistance", "Virtual assistant"],
  ["Social media management", "Social media manager"],
  ["MC services", "Master of ceremonies"],
  ["Localisation", "Localization"],
  ["Home organising", "Home organizing"],
  ["Plumbing", "Plumber"],
  ["Carpentry", "Carpenter"],
  ["Welding", "Welder"],
  ["Photography", "Photographer"],
  ["Tailoring", "Tailor"],
  ["Bookkeeping", "Bookkeeper"],
  ["Graphic design", "Graphic designer"],
  ["Logo design", "Logo designer"],
  ["Gardening", "Gardener"],
  ["Tutoring", "Tutor"],
  ["Baking", "Baker"],
])
  for (const value of others) aliases.set(fold(value), fold(label));
export const skillKey = (s: string) => {
  const key = fold(s);
  return aliases.get(key) ?? key;
};
export function skillList(value = "") {
  const distinct = new Map<string, string>();
  for (const raw of value.split(/[,;\n]+/u)) {
    const name = tidy(raw),
      key = skillKey(name);
    if (key && !distinct.has(key)) distinct.set(key, name);
  }
  return [...distinct.values()];
}
export const skillText = (value: string) => skillList(value).join(", ");
export function containsSkill(
  query: string,
  ...fields: (string | undefined)[]
) {
  const key = fold(query);
  if (!key) return true;
  const raw = fields.join(" ");
  const text = fold(raw);
  if (text.includes(key) || text.includes(skillKey(query))) return true;
  return fields.some(
    (field) =>
      field && skillList(field).some((s) => skillKey(s) === skillKey(query)),
  );
}
export function categoryFor(value: string) {
  const key = skillKey(value);
  if (!key) return "";
  return (
    catalogue.find(
      (c) =>
        skillKey(c.name) === key || c.skills.some((s) => skillKey(s) === key),
    )?.name || ""
  );
}
export function listingPath(service: boolean, category: string, skill = "") {
  const path = service ? "/me/services/new" : "/jobs/new/standard";
  const params = new URLSearchParams();
  if (categories.includes(category)) params.set("category", category);
  if (skill && skill.length <= 100) params.set("skill", skillText(skill));
  return path + (params.size ? "?" + params.toString() : "");
}
