// Run from the repo root with node --import tsx scripts/nebelkind/preview.ts
import { mkdir, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import { draft } from './draft';
import { plan } from './simulation';

async function main() {
  const bundle = await build({
    entryPoints: ['scripts/nebelkind/simulation.ts'], bundle: true, write: false,
    format: 'iife', globalName: 'pilot', platform: 'browser',
    define: { 'process.env.CREATOR_MIN_PAYOUT_CENTS': 'undefined' },
  });
  const c = draft.content;
  const html = `<!doctype html>
<html lang="de"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; form-action 'none'; base-uri 'none'">
<title>Nebelkind | UGC VZ Budgettest</title>
<style>
*{box-sizing:border-box}body{background:#f6f5f9;color:#201935;font:16px/1.5 system-ui,sans-serif;margin:0}
main{width:min(100% - 28px,840px);margin:4vh auto}header,.pair,.entry{display:flex;align-items:center;justify-content:space-between;gap:12px}
header{color:#6531a8;font-weight:700;font-size:14px}h1{font-size:clamp(30px,5vw,46px);letter-spacing:-.05em;line-height:1.1;margin:24px 0 12px}
section,details{margin:18px 0;padding:clamp(16px,3vw,30px);border:1px solid #e6e3ec;border-radius:20px;background:#fff}
p{margin:8px 0;color:#514961;white-space:pre-line}summary{cursor:pointer;font-weight:650}
input,select{width:100%;font:inherit;border:1px solid #c9c4d6;background:#fff;color:inherit;border-radius:10px;padding:9px}
label{font-size:15px;display:grid;gap:6px;flex:1;min-width:0}input[type=checkbox]{accent-color:#7531ae;width:21px;height:21px}
.entry{display:grid;grid-template-columns:1fr 1.15fr auto .7fr;gap:20px;padding:14px 0;border-bottom:1px solid #ece9f1}
.entry label:nth-child(3){justify-items:center}.entry strong{align-self:end;text-align:right;padding-bottom:10px}
#balance{font-size:24px;letter-spacing:-.03em;color:#3a7047}#balance[data-blocked=true]{color:#a12727}
output{display:block;margin-top:18px;font-variant-numeric:tabular-nums}small{color:#61596e}
@media(max-width:600px){.pair{display:grid;grid-template-columns:1fr}.entry{grid-template-columns:1fr 1.35fr;gap:9px}
.entry label:nth-child(3){display:flex;align-items:center}.entry strong{align-self:center;padding:0}input,select{font-size:16px;min-width:0}}
</style></head>
<body><main>
<header><span>UGC VZ / Nebelkind</span><span>Privater Test</span></header>
<h1>Reichen die 1.500 €?</h1>
<p>2 € je volle 1.000 echte Klicks bis einschließlich 20.01.2027, höchstens 500 € pro Creator. Alle Angaben sind Testwerte. Es wird nichts gebucht oder verschickt.</p>
<details><summary>Creator-Briefing ansehen</summary><article></article></details>
<section>
<div class="pair">
<label>Gebühr im Gesamtbudget<select id="fee"><option value="1500">15 % regulär</option><option value="0">0 % als Testannahme</option></select></label>
<label>Caps und Versand aus dem Budget (€)<input type="number" step="0.01" min="0" max="1500" value="0" id="cost" required></label>
</div>
<p><small>Bei separater Übernahme durch Nebelkind bleiben die Produktkosten hier bei 0 €.</small></p>
${['A','B','C'].map(name => `<div class="entry" data-creator="${name}">
<label>${name} · Klicks<input type="number" min="0" max="999999999" step="1" value="250000" required></label>
<label>${name} · Klickdatum<input type="date" value="${plan.through}" required></label>
<label><input type="checkbox" checked aria-label="Nachweis ${name} geprüft">Geprüft</label>
<strong></strong></div>`).join('')}
<output aria-live="polite"><b id="balance"></b><p id="split"></p></output>
<small>„Geprüft“ simuliert die Prüfung der Echtheit. Ein fehlender Nachweis oder ein späteres Klickdatum ergibt 0 €. Bei einer Überschreitung bleibt die Verteilung offen.</small>
</section>
</main><script>
${bundle.outputFiles[0].text}
const brief = ${JSON.stringify([c.title, c.summary, c.task, c.terms, c.requirements, c.benefit]).replaceAll('<', '\\u003c')};
brief.forEach((text, i) => {
  const item = document.createElement(i ? 'p' : 'h2');
  item.textContent = text;
  document.querySelector('article').append(item);
});
const rows = [...document.querySelectorAll('.entry')];
const eur = cents => (cents/100).toLocaleString('de-DE',{maximumFractionDigits:2})+' €';
function update(){
  const balance = document.querySelector('#balance');
  const split = document.querySelector('#split');
  if (document.querySelector(':invalid')){
    rows.forEach(row => row.querySelector('strong').textContent = '…');
    balance.textContent='Bitte Eingaben prüfen.';
    balance.dataset.blocked=true;
    split.textContent='';
    return;
  }
  const entries = rows.map(row=>{
    const [clicks,day,verified]=row.querySelectorAll('input');
    return {creator:row.dataset.creator,clicks:clicks.valueAsNumber,day:day.value,verified:verified.checked};
  });
  const cost = Math.round(document.querySelector('#cost').valueAsNumber*100);
  const result = pilot.simulate(entries,Number(document.querySelector('#fee').value),cost);
  rows.forEach(row => {
    const amount = result.amounts.find(a=>a.creator===row.dataset.creator);
    row.querySelector('strong').textContent=eur(amount?.cents ?? 0);
  });
  const left=result.available-result.needed;
  balance.dataset.blocked=result.blocked;
  balance.textContent=result.blocked?'Stopp, es fehlen '+eur(-left):eur(left)+' übrig';
  split.textContent=eur(result.needed)+' Vergütung + '+eur(result.platformFeeCapCents)+' Gebühr + '+eur(cost)+' für Caps und Versand';
}
document.addEventListener('input',update);
update();
</script></body></html>`;
  await mkdir('tmp', { recursive: true });
  await writeFile('tmp/ugc-nebelkind.html', html, { mode: 0o600 });
}
main().catch(error => { console.error(error); process.exitCode = 1; });
