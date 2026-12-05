import {boards,frames,limits,mouths,tray,weights,wires} from './stock.mjs';
import {marks,measure} from './geometry.mjs';
import {canFit,observed,ready} from './harness.mjs';
import {spans,status} from './receiving.mjs';
import {apply,boot,pack,unpack} from './archive.mjs';
import {raw,receipt,route,tallyImage} from './paper.mjs';

const at=id=>document.getElementById(id),write=(id,msg)=>{at(id).textContent=msg;};
const chip=(tag,txt,className='')=>Object.assign(document.createElement(tag),{textContent:txt,className});
const makeId=()=>globalThis.crypto?.randomUUID?.()??`desk-${Date.now()}-${Math.random().toString(36).slice(2)}`;
let desk=boot('standard',makeId());
for(const [id,cards] of [['tray',boards],['comb',frames]])for(const [key,row] of Object.entries(cards))at(id).add(new Option(row.name,key));
for(const [id,entries] of [['wire',wires],['socket',mouths]])entries.forEach((x,i)=>at(id).add(new Option(x,String(i))));
const pairText=p=>wires[p.left]+wires[p.right];
function draw(s,crossings){
 const board=at('diagram'), g=board.getContext('2d'),points=['#ffa47c','#79dacc','#e7c271','#a4b2f5'];
 const left=53,right=447,Y=v=>36+v*58,X=x=>left+(right-left)*x/6;
 g.clearRect(0,0,board.width,board.height);g.strokeStyle='#456478';g.lineWidth=1;
 for(let i=0;i<=6;i++){g.beginPath();g.moveTo(X(i),15);g.lineTo(X(i),227);g.stroke();}
 for(const [i,j] of s.ends.entries()){
  g.font='bold 17px Arial';g.fillStyle='#e1eaf0';g.fillText(wires[i],17,Y(i)+5);g.fillText(mouths[i],463,Y(i)+5);
  if(j===null)continue;
  g.strokeStyle=points[i];g.lineWidth=4;g.beginPath();g.moveTo(left,Y(i));g.lineTo(right,Y(j));g.stroke();
 }
 for(const {left:i,x} of crossings){
  const z=x.n/x.d;
  g.fillStyle='#fdf2ca';g.beginPath();g.arc(X(z),Y(i+(s.ends[i]-i)*z/6),6,0,Math.PI*2);g.fill();
 }
}
function socketButtons(){
 const {harness:h}=desk;
 at('lock').disabled=!canFit(h,Number(at('wire').value),Number(at('socket').value));
}
function render(){
 const {harness:h,reader}=desk,key=tray(h.key);
 const reads=observed(h),measured=measure(h.ends);
 write('serial',key.serial);write('counter',`${h.seen} / 16 socket reads`);
 at('matrix').replaceChildren(...wires.map((name,i)=>{
  const tr=chip('tr','');tr.append(chip('th',`${name} · ${weights[i]}`));
  for(let j=0;j<4;j++){
   const known=reads[i*4+j],locked=h.ends[i]===j;
   tr.append(chip('td',locked?'Locked':!known?'Unread':known.opens?'Open':'Closed',locked?'locked':!known?'unknown':known.opens?'open':'stop'));
  }
  return tr;
 }));
 at('scan').disabled=h.seen===16;at('raw').disabled=h.seen===0;
 socketButtons();at('seal').disabled=!!h.seal||!ready(h);at('route').disabled=!h.seal;
 write('sealed',h.seal?.id??`${h.ends.filter(x=>x!==null).length} / 4 wired`);
 write('bias',`${measured.bias} / ${limits.bias}`);write('pairs',`${measured.pairs} / ${limits.pairs}`);
 draw(h,measured.crossings);
 const verdict=reader?status(reader,h.seal):null;
 write('receiver',reader?`${reader.serial} · ${reader.ticks.map(x=>x==null?'covered':x/2).join(', ')||'unread'} · ${reader.sweeps.length}/${spans(reader).length} swept · ${verdict}`:'Fit a comb to the sealed harness.');
 at('install').disabled=!h.seal;at('mark').disabled=!reader||reader.ticks.length===2;at('sweep').disabled=verdict!=='ready';
 at('issue').disabled=!reader||!!reader.slip||!['accept','reject'].includes(verdict);at('slip').disabled=!reader?.slip;
 at('windows').replaceChildren(...(reader?.sweeps??[]).map(row=>{
  const tr=chip('tr','');tr.append(...[`${row.low/2} to ${row.high/2}`,row.pairs.map(pairText).join(', ')||'—',row.pairs.map(p=>marks(p.x)).join(', ')||'—',String(row.pairs.length)].map(x=>chip('td',x)));return tr;
 }));
}
function act(event){try{desk=apply(desk,event);render();write('message','');}catch(error){write('message',error.message);}}
function restore(text){try{desk=unpack(text);at('tray').value=desk.key;at('comb').value=desk.reader?.key??'flat';render();write('message','Bench reopened.');}catch(error){write('message',error.message);}}
function download(name,body,type){
 const blob=body instanceof Blob?body:new Blob([body],{type});const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1300);
}
at('mount').onclick=()=>{desk=boot(at('tray').value,makeId());at('comb').value='flat';render();write('message','Tray mounted.');};
for(const [id,event] of [['scan','read'],['seal','seal'],['mark','mark'],['sweep','sweep'],['issue','issue']])at(id).onclick=()=>act([event]);
at('wire').onchange=at('socket').onchange=socketButtons;
at('lock').onclick=()=>act(['fit',Number(at('wire').value),Number(at('socket').value)]);
at('install').onclick=()=>act(['comb',at('comb').value]);
at('save').onclick=()=>{localStorage.setItem('comb-works-v1',pack(desk));write('message','Bench saved.');};
at('reopen').onclick=()=>{const saved=localStorage.getItem('comb-works-v1');if(saved)restore(saved);else write('message','No bench saved.');};
at('export').onclick=()=>download('comb-bench.json',pack(desk),'application/json');
at('open').onchange=async event=>{const file=event.target.files[0];event.target.value='';if(file?.size>28000)write('message','Choose a bench file under 28 KB.');else if(file)restore(await file.text());};
at('raw').onclick=()=>download('socket-reads.csv',raw(desk.harness),'text/csv');
at('route').onclick=()=>download('sealed-harness.csv',route(desk.harness.seal),'text/csv');
at('slip').onclick=()=>download('comb-slip.csv',receipt(desk.reader.slip),'text/csv');
at('photo').onclick=()=>{
 const {width,height,data}=tallyImage(desk.key),image=document.createElement('canvas');image.width=width;image.height=height;
 image.getContext('2d').putImageData(new ImageData(data,width,height),0,0);image.toBlob(blob=>download('socket-tally.png',blob),'image/png');
};
render();
