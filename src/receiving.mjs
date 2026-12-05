import {comb,contactLimit,width} from './stock.mjs';

export function install(seal,key){
 if(!seal)throw new RangeError('Use a sealed harness.');
 return {parent:seal.id,key,serial:comb(key).serial,ticks:[],sweeps:[],slip:null};
}
export function read(s){
 if(s.ticks.length>=2)throw new RangeError('Both physical comb marks have been checked.');
 return {...s,ticks:[...s.ticks,comb(s.key).marks[s.ticks.length]]};
}
export function spans(s){
 const [home,far]=s.ticks, length=2*width;
 if(home==null||far==null||far<=home)return [];
 const pitch=far-home,cuts=[0];
 for(let at=home%pitch;at<length;at+=pitch)if(at>0)cuts.push(at);
 cuts.push(length);
 return cuts.slice(1).map((high,i)=>[cuts[i],high]);
}
export function status(s,seal){
 const windows=spans(s);
 if(s.parent!==seal.id||!windows.length)return 'pending';
 if(s.sweeps.some(w=>w.pairs.length>contactLimit))return 'reject';
 return s.sweeps.length===windows.length?'accept':'ready';
}
export function sweep(s,seal){
 if(status(s,seal)!=='ready')throw new RangeError('No next window can be swept.');
 const [low,high]=spans(s)[s.sweeps.length];
 const pairs=seal.crossings.filter(r=>2*r.x.n>=low*r.x.d&&2*r.x.n<high*r.x.d);
 return {...s,sweeps:[...s.sweeps,{low,high,pairs}]};
}
export function issue(s,seal){
 const verdict=status(s,seal);
 if(s.slip||!['accept','reject'].includes(verdict))throw new RangeError('A completed accept or stop is required.');
 return {...s,slip:{parent:s.parent,comb:s.serial,ticks:[...s.ticks],verdict,windows:s.sweeps.map(w=>({...w}))}};
}
