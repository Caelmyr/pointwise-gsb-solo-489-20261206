export const wires=Object.freeze(['A','B','C','D']);
export const mouths=Object.freeze(['1','2','3','4']);
export const weights=Object.freeze([1,2,4,1]);
export const width=6,limits=Object.freeze({bias:9,pairs:3}),contactLimit=1;
const board=(name,serial,masks)=>Object.freeze({name,serial,masks:Object.freeze(masks)});
export const boards=Object.freeze({standard:board('Standard tray','ST-463',[1,8,6,7]),split:board('Split tray','SP-498',[1,1,6,14])});
const frame=(name,serial,marks)=>Object.freeze({name,serial,marks:Object.freeze(marks)});
export const frames=Object.freeze({flat:frame('Flat comb','FC-3',[0,6]),shift:frame('Shifted comb','SC-3',[3,9]),covered:frame('Covered comb','CC-3',[3,null])});
export function tray(key){if(!Object.hasOwn(boards,key))throw new RangeError('Mount an original tray.');return boards[key];}
export function comb(key){if(!Object.hasOwn(frames,key))throw new RangeError('Fit an original comb.');return frames[key];}
export function holes(key){
 return tray(key).masks.flatMap((mask,i)=>mouths.map((_,j)=>({wire:i,mouth:j,opens:Boolean(mask&(1<<j))})));
}
export function tallies(key){
 const cells=holes(key);
 return [wires.map((_,i)=>cells.filter(r=>r.wire===i&&r.opens).length),mouths.map((_,i)=>cells.filter(r=>r.mouth===i&&r.opens).length)];
}
