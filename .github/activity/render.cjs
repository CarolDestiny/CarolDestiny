const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');

const repo = path.resolve(__dirname, '../..');
const owner = process.env.GITHUB_REPOSITORY_OWNER || 'CarolDestiny';
const dayMs = 86400000;
const windowDays = 26 * 7;
const today = Math.floor(Date.now() / dayMs) * dayMs;
const start = today - windowDays * dayMs;
const end = today - 1;
const iso = ms => new Date(ms).toISOString();
const format = (ms, options) => new Date(ms).toLocaleDateString('en-GB', {
    timeZone: 'UTC', ...options
});

function loadCalendar() {
    // Query the profile owner explicitly: the Actions viewer is a bot.
    const query = `query($login:String!, $from:DateTime!, $to:DateTime!) {
        user(login:$login) {
            contributionsCollection(from:$from, to:$to) {
                contributionCalendar {
                    totalContributions
                    weeks { contributionDays { date contributionCount } }
                }
            }
        }
    }`;
    const body = execFileSync('gh', [
        'api', 'graphql', '-f', `query=${query}`, '-f', `login=${owner}`,
        '-f', `from=${iso(start)}`, '-f', `to=${iso(end)}`
    ], { encoding: 'utf8', timeout: 45000 });
    const { data, errors } = JSON.parse(body);
    assert(!errors, 'GitHub returned an incomplete response');
    const calendar = data.user.contributionsCollection.contributionCalendar;
    const days = calendar.weeks.flatMap(week => week.contributionDays);
    assert.equal(days.length, windowDays, 'Incomplete contribution calendar');
    const counts = days.map(({ date, contributionCount }, i) => {
        assert.equal(date, iso(start + i * dayMs).slice(0, 10));
        assert(Number.isSafeInteger(contributionCount) && contributionCount >= 0);
        return contributionCount;
    });
    const total = counts.reduce((sum, n) => sum + n, 0);
    assert.equal(total, calendar.totalContributions);
    let streak = 0;
    while (counts.at(-1 - streak) > 0) streak++;
    const active = counts.filter(n => n > 0).length;
    return { counts, total, active, streak };
}

const themes = [
    {
        background:'day.png', output:'assets/activity.png', width:2048, height:816,
        ink:'#224b67', muted:'#224b67', title:'#568ab1', edge:'#f3fbff',
        palette:['#e2f4fd','#91c7e9','#579fd1','#317eb7','#185484'],
        x:227, y:332, row:36, step:40, margin:105
    },
    {
        background:'dusk.png', output:'assets/night/activity.png', width:1984, height:800,
        ink:'#f8e4e3', muted:'#e9cdd6', title:'#e2abb2', edge:'#e6b3bb',
        palette:['#55394e','#924359','#c95769','#ec7479','#ffad93'],
        x:215, y:304, row:34, step:39, margin:96
    }
];

function chart(theme, { counts, total, active, streak }) {
    const { x, y, row, margin, step, palette } = theme;
    const lastX = x + 25 * step;
    // Keep weekdays aligned when the rolling range starts partway through a week.
    const offset = new Date(start).getUTCDay();
    const columns = Math.ceil((offset + counts.length) / 7);
    const dx = (lastX - x) / (columns - 1);
    const items = [];
    function label(text, left, top, size, style = '') {
        items.push(`<span style="left:${left}px;top:${top}px;font-size:${size}px;${style}">${text}</span>`);
    }

    const short = { day:'numeric', month:'short' };
    const withYear = { ...short, year:'numeric' };
    const sameYear = iso(start).slice(0,4) === iso(end).slice(0,4);
    const range = `${format(start, sameYear ? short : withYear)} – ${format(end, withYear)}`;
    const muted = `color:${theme.muted};`;
    label('GitHub Activity', margin-6, 82, 94,
        `font-family:Pinyon;color:${theme.title};-webkit-text-stroke:1.4px ${theme.edge};paint-order:stroke fill`);
    label(range, lastX+12, 96, 37, muted + 'transform:translate(-100%,-50%)');
    const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
    const headings = [plural(total, 'contribution'), plural(active, 'active day'), `${streak}-day streak`];
    items.push(`<div style="top:${y-117}px;left:${margin}px;width:${lastX+12-margin}px">${headings.map(h => `<b>${h}</b>`).join('')}</div>`);
    for (const [i, name] of ['Mon','Wed','Fri'].entries()) {
        label(name, margin, y + (1 + i*2)*row, 33, muted);
    }

    const months = [];
    for (const [i, count] of counts.entries()) {
        const time = start + i * dayMs;
        const column = Math.floor((offset+i) / 7);
        const cx = Math.round(x + column * dx);
        const cy = y + ((offset+i) % 7) * row;
        const date = new Date(time);
        if (i === 0 || date.getUTCDate() === 1) {
            const name = date.toLocaleDateString('en-US', {month:'short', timeZone:'UTC'});
            months.push({name, left:Math.min(cx-13, lastX-48)});
        }
        const level = [0,1,3,6,10].findLastIndex(n => count >= n);
        const side = [22,25,26,27,28][level];
        items.push(`<i style="left:${cx}px;top:${cy}px;width:${side}px;height:${side}px;background:${palette[level]}"></i>`);
    }
    // A short partial month at the left edge must not displace the next full month.
    if (months[1].left - months[0].left < 72) months.shift();
    for (const {name, left} of months) label(name, left, y-49, 35, muted);

    function file(name) {
        const type = name.endsWith('.ttf') ? 'font/ttf' : 'image/png';
        return `data:${type};base64,${fs.readFileSync(path.join(__dirname, name), 'base64')}`;
    }
    return `<!doctype html><meta charset="utf-8"><style>
        @font-face{font-family:Pinyon;src:url("${file('Pinyon-Script.ttf')}")}
        @font-face{font-family:DM;src:url("${file('DM-Sans.ttf')}");font-weight:100 900}
        body{margin:0;color:${theme.ink};font:460 44px/1 DM,sans-serif}
        img{display:block;width:100%;height:100vh}
        span,div,i{position:absolute;white-space:nowrap;transform:translateY(-50%)}
        div{display:flex;align-items:center;justify-content:space-between;gap:32px}
        b{font-weight:460}b:first-child{font-weight:550}
        i{box-sizing:border-box;transform:translate(-50%,-50%);border-radius:6px;border:1.5px solid ${theme.muted}33}
    </style><img src="${file(theme.background)}">${items.join('')}`;
}

async function render(page, theme, stats) {
    await page.setViewportSize({width:theme.width, height:theme.height});
    await page.setContent(chart(theme, stats));
    await page.evaluate(async () => {
        await document.images[0].decode();
        await document.fonts.ready;
        if ([...document.fonts].some(f => f.status !== 'loaded')) throw Error('Missing font');
        const summary = document.querySelector('div');
        while (summary.scrollWidth > summary.clientWidth) {
            const size = parseFloat(getComputedStyle(summary).fontSize);
            if (size <= 28) throw Error('Summary exceeds available space');
            summary.style.fontSize = (size - 1) + 'px';
        }
    });
    return page.screenshot();
}

async function main() {
    const stats = loadCalendar();
    const full = { day:'numeric', month:'long', year:'numeric' };
    const alt = `GitHub activity, ${format(start, full)} through ${format(end, full)}. ${stats.total} contributions on ${stats.active} active days. ${stats.streak}-day streak.`;
    const readme = path.join(repo, 'README.md');
    const source = fs.readFileSync(readme, 'utf8');
    const altPattern = /(<img src="assets\/activity\.png" alt=")[^"]*/g;
    assert.equal(source.match(altPattern)?.length, 1, 'Expected one activity image');
    const browser = await chromium.launch({channel:'chrome'});
    try {
        const page = await browser.newPage({deviceScaleFactor:1});
        const images = [];
        for (const theme of themes) images.push(await render(page, theme, stats));
        for (const [i, theme] of themes.entries()) fs.writeFileSync(path.join(repo, theme.output), images[i]);
        fs.writeFileSync(readme, source.replace(altPattern, `$1${alt}`));
        console.log(alt);
    } finally {
        await browser.close();
    }
}
main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
