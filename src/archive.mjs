import * as original from './harness.mjs';
import * as comb from './receiving.mjs';

export function boot(key,id){
 if(typeof id!=='string'||!/^[-\w]{3,80}$/.test(id))throw new RangeError('Choose an intact bench ID.');
 return {id,key,harness:original.mount(key,id),reader:null,events:[]};
}
export function apply(state,event){
 if(!Array.isArray(event))throw new RangeError('Invalid step on saved bench.');
 let {harness,reader}=state;const [op,a,b]=event;
 switch(op){
 case 'read':harness=original.read(harness);break;
 case 'fit':harness=original.fit(harness,a,b);break;
 case 'seal':harness=original.seal(harness);break;
 case 'comb':reader=comb.install(harness.seal,a);break;
 case 'mark':case 'sweep':case 'issue':
  if(!reader)throw new RangeError('Fit an actual comb before reading.');
  reader=(op==='mark'?comb.read:op==='sweep'?comb.sweep:comb.issue)(reader,harness.seal);break;
 default:throw new RangeError('Invalid step on saved bench.');
 }
 return {...state,harness,reader,events:[...state.events,[...event]]};
}
export function pack(s){return JSON.stringify({version:1,id:s.id,key:s.key,events:s.events},null,2);}
export function unpack(text){
 const {version,id,key,events}=JSON.parse(text);
 if(version!==1||!Array.isArray(events)||events.length>120)throw new RangeError('Open a complete comb bench file.');
 return events.reduce(apply,boot(key,id));
}
