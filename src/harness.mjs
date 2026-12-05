import {holes,limits,mouths,tray,wires} from './stock.mjs';
import {measure} from './geometry.mjs';

export function mount(key,id){tray(key);return {key,id,seen:0,ends:wires.map(()=>null),seal:null};}
export function read(s){
 if(s.seen===wires.length*mouths.length)throw new RangeError('All sockets have been tested.');
 return {...s,seen:s.seen+1};
}
export function observed(s){return holes(s.key).slice(0,s.seen);}
export function canFit(s,left,right){
 if(s.seal||!Number.isInteger(left)||!Number.isInteger(right)||s.ends[left]!==null||s.ends.includes(right))return false;
 return observed(s).some(h=>h.wire===left&&h.mouth===right&&h.opens);
}
export function fit(s,left,right){
 if(!canFit(s,left,right))throw new RangeError('Use a distinct open socket that has been tested.');
 const ends=[...s.ends];ends[left]=right;return {...s,ends};
}
export function ready(s){
 const {bias,pairs}=measure(s.ends);
 return s.ends.every(e=>e!==null)&&bias<=limits.bias&&pairs<=limits.pairs;
}
export function seal(s){
 if(s.seal||!ready(s))throw new RangeError('Fit every wire within the load limits first.');
 return {...s,seal:{source:tray(s.key).serial,id:`${s.id}-${s.ends.map(x=>x+1).join('.')}`,ends:[...s.ends],...measure(s.ends)}};
}
