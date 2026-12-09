// Generates self-hosted stat cards (no third-party image services).
// Usage:  node scripts/generate-stats.js            (needs the GitHub CLI logged in: gh auth login)
// Output: assets/stats.svg, assets/langs.svg, assets/activity.svg
// Only totals are used: no private repository names are ever written to the output.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const LOGIN = process.argv[2] || 'Hamza-AI-07';
const OUT = path.join(__dirname, '..', 'assets');

const query = `
query($login:String!){
  user(login:$login){
    followers{ totalCount }
    pullRequests{ totalCount }
    issues{ totalCount }
    repositories(ownerAffiliations:OWNER, isFork:false, first:100){
      totalCount
      nodes{
        stargazerCount
        primaryLanguage{ name color }
      }
    }
    contributionsCollection{
      totalCommitContributions
      restrictedContributionsCount
      contributionCalendar{
        totalContributions
        weeks{ contributionDays{ date contributionCount } }
      }
    }
  }
}`;

const raw = execFileSync('gh', ['api', 'graphql', '-f', `query=${query}`, '-F', `login=${LOGIN}`], { encoding: 'utf8' });
const u = JSON.parse(raw).data.user;

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmt = n => n.toLocaleString('en-US');
const FONT = "'Segoe UI', Ubuntu, Arial, sans-serif";
const MONO = "Consolas, 'Courier New', monospace";

// ---------- derived numbers ----------
const repos = u.repositories.nodes;
const stars = repos.reduce((a, r) => a + r.stargazerCount, 0);
const cc = u.contributionsCollection;
const days = cc.contributionCalendar.weeks.flatMap(w => w.contributionDays);
let cur = 0, best = 0, run = 0;
for (const d of days) { if (d.contributionCount > 0) { run++; best = Math.max(best, run); } else run = 0; }
const todayIdx = days.length - 1;
for (let i = todayIdx; i >= 0; i--) {
  if (days[i].contributionCount > 0) cur++;
  else if (i === todayIdx) continue; // today may not have contributions yet
  else break;
}

// ---------- shared card chrome ----------
function chrome(w, h, title, inner, defsExtra = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#5b6cff"/><stop offset="1" stop-color="#8a4fbf"/></linearGradient>
    <clipPath id="c"><rect width="${w}" height="${h}" rx="14"/></clipPath>
    ${defsExtra}
  </defs>
  <rect width="${w}" height="${h}" rx="14" fill="#0d1117"/>
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="14" fill="none" stroke="#2b3252"/>
  <g clip-path="url(#c)"><rect width="${w}" height="4" fill="url(#g)"/></g>
  <text x="22" y="38" font-family="${FONT}" font-size="17" font-weight="700" fill="#ffffff">${esc(title)}</text>
  ${inner}
</svg>`;
}

// ---------- stats.svg ----------
{
  const W = 420, H = 215;
  const activeDays = days.filter(d => d.contributionCount > 0).length;
  const rows = [
    ['Commits (last year)', cc.totalCommitContributions + cc.restrictedContributionsCount, '#5b6cff'],
    ['Pull requests', u.pullRequests.totalCount, '#8a4fbf'],
    ['Repositories', u.repositories.totalCount, '#2ecc71'],
    ['Active days (last year)', activeDays, '#16a085'],
    ['Current streak (days)', cur, '#e67e22'],
    ['Longest streak (days)', best, '#f1c40f'],
  ];
  let inner = '';
  rows.forEach(([label, val, col], i) => {
    const y = 74 + i * 22;
    inner += `<circle cx="28" cy="${y - 4}" r="4" fill="${col}"/>` +
      `<text x="42" y="${y}" font-family="${FONT}" font-size="13" fill="#b6bfd8">${esc(label)}</text>` +
      `<text x="238" y="${y}" text-anchor="end" font-family="${MONO}" font-size="13" font-weight="700" fill="#ffffff">${fmt(val)}</text>`;
  });
  // ring: total contributions in the last year
  const total = cc.contributionCalendar.totalContributions;
  const R = 44, C = 2 * Math.PI * R, cx = 332, cy = 118;
  const frac = Math.min(1, total / 1000);
  inner += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#1e2542" stroke-width="9"/>` +
    `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="url(#g)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}" transform="rotate(-90 ${cx} ${cy})">` +
    `<animate attributeName="stroke-dashoffset" from="${C.toFixed(1)}" to="${(C * (1 - frac)).toFixed(1)}" dur="1.6s" fill="freeze"/></circle>` +
    `<text x="${cx}" y="${cy + 2}" text-anchor="middle" font-family="${MONO}" font-size="22" font-weight="700" fill="#ffffff">${fmt(total)}</text>` +
    `<text x="${cx}" y="${cy + 17}" text-anchor="middle" font-family="${FONT}" font-size="10" fill="#8b949e">contributions</text>` +
    `<text x="${cx}" y="${cy + R + 24}" text-anchor="middle" font-family="${FONT}" font-size="10" fill="#8b949e">in the last year</text>`;
  fs.writeFileSync(path.join(OUT, 'stats.svg'), chrome(W, H, 'GitHub Stats', inner));
}

// ---------- langs.svg ----------
{
  const W = 420, H = 215;
  // Share of repositories by primary language (byte counts would over-weight generated code like Liquid themes).
  const bytes = new Map(), colors = new Map();
  for (const r of repos) {
    const p = r.primaryLanguage; if (!p) continue;
    bytes.set(p.name, (bytes.get(p.name) || 0) + 1); colors.set(p.name, p.color || '#8b949e');
  }
  const total = [...bytes.values()].reduce((a, b) => a + b, 0);
  const top = [...bytes.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  let inner = '';
  top.forEach(([name, b], i) => {
    const y = 66 + i * 22, pct = (b / total) * 100;
    inner += `<text x="22" y="${y + 9}" font-family="${FONT}" font-size="12.5" fill="#b6bfd8">${esc(name)}</text>` +
      `<rect x="130" y="${y}" width="190" height="10" rx="5" fill="#1e2542"/>` +
      `<rect x="130" y="${y}" width="0" height="10" rx="5" fill="${colors.get(name)}"><animate attributeName="width" from="0" to="${(pct / ((top[0][1] / total) * 100) * 190).toFixed(1)}" dur="1.2s" begin="${(i * 0.12).toFixed(2)}s" fill="freeze"/></rect>` +
      `<text x="${W - 22}" y="${y + 9}" text-anchor="end" font-family="${MONO}" font-size="11.5" fill="#ffffff">${pct.toFixed(1)}%</text>`;
  });
  inner += `<text x="22" y="${H - 12}" font-family="${MONO}" font-size="10" fill="#566083">share of repositories by primary language</text>`;
  fs.writeFileSync(path.join(OUT, 'langs.svg'), chrome(W, H, 'Top Languages', inner));
}

// ---------- activity.svg ----------
{
  const W = 860, H = 240, L = 46, Rr = 24, T = 62, B = 36, N = 26; // last 26 weeks
  const allWeeks = cc.contributionCalendar.weeks;
  const wk = allWeeks.slice(-N);
  const weeks = wk.map(w => w.contributionDays.reduce((a, d) => a + d.contributionCount, 0));
  const firstDays = wk.map(w => w.contributionDays[0].date);
  const max = Math.max(5, ...weeks);
  const pw = W - L - Rr, ph = H - T - B, slot = pw / N, bw = slot * 0.62;
  let inner = '';
  for (let i = 0; i <= 4; i++) {
    const y = T + (ph * i) / 4, v = Math.round(max * (1 - i / 4));
    inner += `<line x1="${L}" y1="${y}" x2="${W - Rr}" y2="${y}" stroke="#1e2542"/>` +
      `<text x="${L - 8}" y="${y + 4}" text-anchor="end" font-family="${MONO}" font-size="10" fill="#566083">${v}</text>`;
  }
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  let lastM = -1;
  weeks.forEach((v, i) => {
    const x = L + i * slot + (slot - bw) / 2;
    const h = Math.max(v > 0 ? 3 : 1.5, (v / max) * ph), y = T + ph - h;
    const col = v > 0 ? 'url(#g)' : '#1e2542';
    inner += `<rect x="${x.toFixed(1)}" y="${(T + ph).toFixed(1)}" width="${bw.toFixed(1)}" height="0" rx="3" fill="${col}">` +
      `<animate attributeName="height" from="0" to="${h.toFixed(1)}" begin="${(i * 0.05).toFixed(2)}s" dur="0.6s" fill="freeze"/>` +
      `<animate attributeName="y" from="${(T + ph).toFixed(1)}" to="${y.toFixed(1)}" begin="${(i * 0.05).toFixed(2)}s" dur="0.6s" fill="freeze"/></rect>`;
    const m = new Date(firstDays[i]).getUTCMonth();
    if (m !== lastM) { lastM = m; inner += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 14}" text-anchor="middle" font-family="${MONO}" font-size="10" fill="#566083">${months[m]}</text>`; }
  });
  const total = weeks.reduce((a, b) => a + b, 0);
  inner += `<text x="${W - Rr}" y="38" text-anchor="end" font-family="${MONO}" font-size="11" fill="#7b8cff">${fmt(total)} contributions · last 6 months</text>`;
  fs.writeFileSync(path.join(OUT, 'activity.svg'), chrome(W, H, 'Contribution Graph', inner));
}

console.log('generated stats.svg, langs.svg, activity.svg for', LOGIN, '| stars', stars, '| contributions', cc.contributionCalendar.totalContributions);
