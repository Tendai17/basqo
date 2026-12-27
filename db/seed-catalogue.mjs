import { catalogue, aliases } from "../src/catalogue.ts";
const tuples = (rows) =>
  rows
    .map(
      (row) =>
        "(" +
        row.map((v) => "'" + v.replaceAll("'", "''") + "'").join(",") +
        ")",
    )
    .join(",\n");
console.log(
  "insert into public.categories(name,family) values " +
    tuples([...catalogue.map((c) => [c.name, c.group]), ["Other", "Custom"]]) +
    " on conflict do nothing;",
);
console.log(
  "insert into public.skills(category,name) values " +
    tuples(catalogue.flatMap((c) => c.skills.map((s) => [c.name, s]))) +
    " on conflict do nothing;",
);
console.log(
  "insert into public.skill_aliases(alias,canonical) values " +
    tuples(Array.from(aliases)) +
    " on conflict do nothing;",
);
