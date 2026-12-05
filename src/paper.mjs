import {mouths,tallies,tray,weights,wires} from './stock.mjs';
import {marks} from './geometry.mjs';
import {observed} from './harness.mjs';

const csv=rows=>rows.map(row=>row.join(',')).join('\n')+'\n';
const bg=[240,233,205,255],fg=[33,57,74,255];
export function tallyImage(key){
 const bins=tallies(key).flat(),width=bins.length,height=4;
 return {width,height,data:Uint8ClampedArray.from(Array.from({length:height},(_,y)=>bins.flatMap(n=>n>=4-y?fg:bg)).flat())};
}
export function raw(s){
 return csv([['serial','wire','socket','compatible'],...observed(s).map(x=>[tray(s.key).serial,wires[x.wire],mouths[x.mouth],Number(x.opens)])]);
}
export function route(seal){
 return csv([['source','wire','socket','left_y','right_y','stiffness','total_bias','total_pairs'],...seal.ends.map((r,i)=>[seal.id,wires[i],mouths[r],i,r,weights[i],seal.bias,seal.pairs])]);
}
export function receipt(slip){
 return csv([['seal','comb','half_ticks','verdict','start_half','end_half','pair_count','pairs','positions'],...slip.windows.map(w=>[slip.parent,slip.comb,slip.ticks.join('|'),slip.verdict,w.low,w.high,w.pairs.length,w.pairs.map(p=>wires[p.left]+wires[p.right]).join('|'),w.pairs.map(p=>marks(p.x)).join('|')])]);
}
