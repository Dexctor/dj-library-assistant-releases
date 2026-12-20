import {chromium} from '@playwright/test';
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
const browser=await chromium.connectOverCDP('http://127.0.0.1:9223');
try {
 const page=browser.contexts()[0].pages()[0];
 const invoke=(command,args={})=>page.evaluate(({command,args})=>window.__TAURI_INTERNALS__.invoke(command,args),{command,args});
 const initial=await invoke('snapshot');assert.equal(initial.tracks.length,5);assert.equal(initial.playlists.length,1);
 const entries=await invoke('playlist_entries',{id:initial.playlists[0].id});assert.ok(entries.some(e=>e.manual&&e.track_id));
 const started=performance.now();await invoke('start_scan',{roots:[path.resolve('.verification/fixtures/stress-5000')]});
 let progress;for(let n=0;n<600;n++){progress=await invoke('scan_progress');if(!progress.running)break;await new Promise(r=>setTimeout(r,100));}
 assert.equal(progress.running,false);assert.equal(progress.processed,5000);assert.equal(progress.errors,0);const elapsedMs=performance.now()-started;
 await page.getByRole('button',{name:'Paramètres',exact:true}).click();await page.getByRole('button',{name:'Actualiser les données'}).click();
 await page.locator('nav').getByRole('button',{name:/^Ma bibliothèque/}).click();await page.getByRole('table',{name:'Fichiers musicaux'}).waitFor();
 await page.waitForFunction(()=>document.querySelector('.data-table')?.getAttribute('aria-rowcount')==='5006');
 const visibleRows=await page.locator('.virtual-row').count();assert.ok(visibleRows<100);
 await page.locator('.table-scroll').evaluate(el=>el.scrollTop=el.scrollHeight);await page.getByText('Piste synthétique 05000',{exact:true}).waitFor();
 await page.getByRole('textbox',{name:'Rechercher dans la bibliothèque'}).fill('Piste synthétique 05000');await page.waitForFunction(()=>document.querySelector('.data-table')?.getAttribute('aria-rowcount')==='2');assert.equal(await page.locator('.virtual-row').count(),1);
 await page.screenshot({path:'.verification/native-stress-5000.png'});
 const report={releaseReopened:true,persistenceVerified:true,syntheticAudioFiles:5000,scanErrors:0,scanElapsedMs:Math.round(elapsedMs),renderedRowsBeforeSearch:visibleRows,searchRows:1};await writeFile('.verification/stress-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 const nativeReport=JSON.parse(await readFile('.verification/native-report.json','utf8'));nativeReport.releasePersistence=report;await writeFile('.verification/native-report.json',JSON.stringify(nativeReport,null,2));
} finally {await browser.close();}
