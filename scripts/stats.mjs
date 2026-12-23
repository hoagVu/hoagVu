// Draws assets/activity.svg and assets/languages.svg from the GitHub API.
// Run by .github/workflows/stats.yml. Locally: GITHUB_TOKEN=... node scripts/stats.mjs
import { readFile, writeFile } from "node:fs/promises";

const LOGIN = process.env.GITHUB_REPOSITORY_OWNER || "hoagVu";
const root = new URL("..", import.meta.url);

const query = `query ($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { contributionCount } }
      }
    }
    repositories(first: 100, privacy: PUBLIC, isFork: false, ownerAffiliations: OWNER) {
      totalCount
      nodes {
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges { size node { name color } }
        }
      }
    }
  }
}`;

const res = await fetch(process.env.GITHUB_GRAPHQL_URL || "https://api.github.com/graphql", {
  method: "POST",
  headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query, variables: { login: LOGIN } }),
});
const body = await res.json();
// Fail loudly and keep the previous images rather than publish empty cards.
if (!res.ok || body.errors || !body.data?.user) {
  throw new Error(`GitHub API ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
}
const { contributionsCollection, repositories } = body.data.user;

const font = async (weight) => {
  const data = await readFile(new URL(`scripts/be-vietnam-pro-${weight}.woff2`, root), "base64");
  return `@font-face{font-family:V;font-weight:${weight};src:url(data:font/woff2;base64,${data}) format("woff2")}`;
};
const css = `${await font(500)}${await font(700)}
text{font-family:V,-apple-system,"Segoe UI",Helvetica,Arial,sans-serif;font-weight:500}.b{font-weight:700}`;
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (n) => n.toLocaleString("en-US");

const card = (label, content) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="415" height="230" viewBox="0 0 415 230" role="img" aria-label="${esc(label)}"><style>${css}</style><rect x=".5" y=".5" width="414" height="229" rx="11.5" fill="#0f1a2b" stroke="#2a3a52"/>${content}</svg>\n`;

// Activity: one bar per week.
const { totalContributions, weeks } = contributionsCollection.contributionCalendar;
const days = weeks.flatMap((w) => w.contributionDays.map((d) => d.contributionCount));
const weekly = weeks.map((w) => w.contributionDays.reduce((sum, d) => sum + d.contributionCount, 0));
const max = Math.max(...weekly, 1);
let streak = 0;
let longest = 0;
for (const count of days) {
  streak = count ? streak + 1 : 0;
  longest = Math.max(longest, streak);
}
const step = 375 / weekly.length;
const bars = weekly
  .map((n, i) => {
    const h = n ? Math.max(4, (n / max) * 62) : 2;
    return `<rect x="${(20 + i * step).toFixed(1)}" y="${(152 - h).toFixed(1)}" width="${(step - 2).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${n ? "#ffc58a" : "#2a3a52"}"/>`;
  })
  .join("");
const facts = [
  [days.filter(Boolean).length, "active days"],
  [longest, "day best streak"],
  [repositories.totalCount, "public repos"],
]
  .map(
    ([value, label], i) =>
      `<text x="${20 + i * 130}" y="190" class="b" font-size="20" fill="#fff">${num(value)}</text><text x="${20 + i * 130}" y="210" font-size="13" fill="#b9c7d8">${label}</text>`,
  )
  .join("");
const activity = card(
  `${num(totalContributions)} contributions in the last year`,
  `<text x="20" y="56" class="b" font-size="38" fill="#fff">${num(totalContributions)}</text><text x="20" y="80" font-size="15" fill="#b9c7d8">contributions in the last year</text>${bars}${facts}`,
);

// Languages: share of code size over public, non-fork repositories.
const sizes = new Map();
for (const repo of repositories.nodes) {
  for (const { size, node } of repo.languages.edges) {
    const entry = sizes.get(node.name) ?? { size: 0, color: node.color ?? "#8b9bb0" };
    entry.size += size;
    sizes.set(node.name, entry);
  }
}
const total = [...sizes.values()].reduce((sum, l) => sum + l.size, 0) || 1;
const top = [...sizes].sort((a, b) => b[1].size - a[1].size).slice(0, 8);
const shown = top.reduce((sum, [, l]) => sum + l.size, 0) || 1;
let x = 20;
const segments = top
  .map(([, l]) => {
    const width = (l.size / shown) * 375;
    const rect = `<rect x="${x.toFixed(2)}" y="62" width="${width.toFixed(2)}" height="12" fill="${l.color}"/>`;
    x += width;
    return rect;
  })
  .join("");
const legend = top
  .map(([name, l], i) => {
    const cx = 26 + (i % 2) * 195;
    const cy = 106 + Math.floor(i / 2) * 31;
    return `<circle cx="${cx}" cy="${cy}" r="6" fill="${l.color}"/><text x="${cx + 14}" y="${cy + 5}" font-size="${name.length > 12 ? 12 : 15}" fill="#e8eef6">${esc(name)}</text><text x="${cx + 168}" y="${cy + 5}" text-anchor="end" font-size="14" fill="#b9c7d8">${((l.size / total) * 100).toFixed(1)}%</text>`;
  })
  .join("");
const languages = card(
  "Most used languages in public repositories",
  `<text x="20" y="42" class="b" font-size="20" fill="#fff">Most used languages</text><clipPath id="r"><rect x="20" y="62" width="375" height="12" rx="6"/></clipPath><g clip-path="url(#r)">${segments}</g>${legend}`,
);

await writeFile(new URL("assets/activity.svg", root), activity);
await writeFile(new URL("assets/languages.svg", root), languages);
