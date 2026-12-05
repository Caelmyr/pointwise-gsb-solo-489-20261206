import {weights,width} from './stock.mjs';

function simplify(n,d){
 const gcd=(a,b)=>b===0?a:gcd(b,a%b),factor=gcd(n,d);
 return {n:n/factor,d:d/factor};
}
export function hits(ends){
 const rows=[];
 for(const [left,tip] of ends.entries())for(let right=left+1;right<ends.length;right++){
  if(tip===null||ends[right]===null||tip<=ends[right])continue;
  const difference=tip-left-(ends[right]-right);
  rows.push({left,right,x:simplify(width*(right-left),difference)});
 }
 return rows.sort((a,b)=>a.x.n*b.x.d-b.x.n*a.x.d);
}
export function measure(ends){
 const crossings=hits(ends);
 const bias=ends.reduce((n,tip,i)=>tip===null?n:n+weights[i]*Math.abs(tip-i),0);
 return {bias,pairs:crossings.length,crossings};
}
export const marks=({n,d})=>d===1?String(n):`${n}/${d}`;
