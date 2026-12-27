import { useState } from "react";
export const languages = {
  en: { name: "English", reviewed: true },
  sn: { name: "Shona", reviewed: false },
  nd: { name: "isiNdebele", reviewed: false },
};
export function translate(
  language: keyof typeof languages,
  english: string,
  versions: Partial<Record<keyof typeof languages, string>> = {},
) {
  return (languages[language].reviewed && versions[language]) || english;
}
export function readDisplay() {
  for (const key of ["low", "still"]) {
    try {
      if (localStorage.getItem("basqo." + key))
        document.documentElement.dataset[key] = "1";
      else delete document.documentElement.dataset[key];
    } catch {
      /* Tab storage is optional for display preferences. */
    }
  }
}
readDisplay();
export function Display() {
  const [, update] = useState(0);
  return (
    <section className="card stack">
      <h3>Display on this device</h3>
      {["low", "still"].map((key, i) => (
        <label className="qday" key={key}>
          <input
            type="checkbox"
            checked={!!document.documentElement.dataset[key]}
            onChange={(e) => {
              if (e.target.checked) localStorage.setItem("basqo." + key, "1");
              else localStorage.removeItem("basqo." + key);
              readDisplay();
              update((x) => x + 1);
            }}
          />
          {i ? "Reduce motion" : "Low data mode"}
        </label>
      ))}
      <small>
        Low data mode uses smaller reference photos, fewer background refreshes
        and a list instead of the moving radar.
      </small>
    </section>
  );
}
