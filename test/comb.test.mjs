import test from 'node:test';
import assert from 'node:assert/strict';
import {boot,apply,pack,unpack} from '../src/archive.mjs';
import {comb,holes,tallies,tray,weights} from '../src/stock.mjs';
import {canFit,observed,ready} from '../src/harness.mjs';
import {hits,marks,measure} from '../src/geometry.mjs';
import {spans,status} from '../src/receiving.mjs';
import {raw,receipt,route,tallyImage} from '../src/paper.mjs';

const act=(state,events)=>events.reduce(apply,state);
const all=(key='standard')=>act(boot(key,'test-1'),Array.from({length:16},()=>['read']));
const pair=(s,i,j)=>apply(s,['fit',i,j]);
const common=()=>act(all(),[['fit',0,0],['fit',1,3]]);
const okay=()=>act(common(),[['fit',2,1],['fit',3,2],['seal']]);
const second=()=>act(common(),[['fit',2,2],['fit',3,1],['seal']]);
const combed=(s,key)=>act(s,[['comb',key],['mark'],['mark']]);

test('stock | two real compatibility patterns hide under equal tallies',()=>{assert.deepEqual(tallies('standard'),tallies('split'));assert.notDeepEqual(holes('standard'),holes('split'));});
test('stock | split originals really fight for the only first socket',()=>{assert.deepEqual(holes('split').filter(r=>r.wire<2&&r.opens).map(r=>[r.wire,r.mouth]),[[0,0],[1,0]]);});
test('stock | all four wires keep their individual stiffness marks',()=>{assert.deepEqual(weights,[1,2,4,1]);});
test('stock | both receiving frames have equal actual pitch',()=>{assert.deepEqual([comb('flat').marks,comb('shift').marks],[[0,6],[3,9]]);});
test('stock | unsupported keys are not found through object properties',()=>{assert.throws(()=>tray('constructor'),/original/);});

test('harness | neither an occupied socket nor a locked wire can move',()=>{const s=pair(all(),0,0);assert.equal(canFit(s.harness,3,0),false);assert.throws(()=>pair(s,0,1),/distinct/);});
test('harness | physical hole read is needed before fitting',()=>{const s=boot('standard','test-2');assert.throws(()=>pair(s,0,0),/tested/);assert.equal(canFit(apply(s,['read']).harness,0,0),true);});
test('harness | split rack cannot place both first named wires',()=>{const s=pair(all('split'),0,0);for(let j=0;j<4;j++)assert.equal(canFit(s.harness,1,j),false);});
test('harness | original prefix leaves two actual assignments',()=>{const a=okay(),b=second();assert.deepEqual(a.harness.ends.slice(0,2),b.harness.ends.slice(0,2));assert.notDeepEqual(a.harness.ends,b.harness.ends);assert.notEqual(a.harness.seal.id,b.harness.seal.id);});
test('harness | a partly locked harness cannot be sealed',()=>{const s=common();assert.equal(ready(s.harness),false);assert.throws(()=>apply(s,['seal']),/every wire/);});

test('geometry | each named wire contributes its true weighted lateral load',()=>{assert.deepEqual([okay().harness.seal.bias,second().harness.seal.bias],[9,6]);});
test('geometry | a triple event holds three actual pair contacts',()=>{assert.deepEqual(hits([0,3,2,1]).map(r=>[r.left,r.right,marks(r.x)]),[[1,2,'3'],[1,3,'3'],[2,3,'3']]);});
test('geometry | fractional contact station is retained',()=>{assert.deepEqual(hits([0,3,1,null]).map(row=>row.x),[{n:2,d:1}]);assert.deepEqual(hits([2,null,1,0]).map(row=>marks(row.x)),['3','18/5','4']);});
test('geometry | equal ordering and unread ends add no contacts',()=>{assert.deepEqual(hits([0,1,null,3]),[]);assert.equal(measure([null,null,null,null]).bias,0);});
test('geometry | divided crossing positions remain actual positive rationals',()=>{assert.deepEqual(hits([0,3,1,2]).map(row=>[row.left,row.right,marks(row.x)]),[[1,2,'2'],[1,3,'4']]);});

test('paper | old native image does not identify a different wiring graph',()=>{assert.deepEqual(tallyImage('standard'),tallyImage('split'));});
test('paper | tally picture has eight independent observed columns',()=>{const image=tallyImage('split');assert.deepEqual([image.width,image.height,image.data.length],[8,4,128]);});
test('paper | raw available rows label both ends and remain partial',()=>{const s=act(boot('split','test-1'),[['read'],['read']]);assert.equal(observed(s.harness).length,2);assert.match(raw(s.harness),/SP-498,A,1,1\nSP-498,A,2,0\n$/);});
test('paper | export retains actual contact and stiffness metadata',()=>{assert.match(route(okay().harness.seal),/test-1-1\.4\.2\.3,C,2,2,1,4,9,2/);});
test('paper | reject slip includes actual shifted overload pairs',()=>{const s=act(combed(okay(),'shift'),[['sweep'],['sweep'],['issue']]);assert.match(receipt(s.reader.slip),/test-1-1\.4\.2\.3,SC-3,3\|9,reject,3,9,2,BC\|BD,2\|4/);});

test('archive | same two real anchors reopen on both copies',()=>{const text=pack(common());const a=unpack(text),b=unpack(text);assert.deepEqual(a.harness.ends,[0,3,null,null]);assert.deepEqual(a,b);});
test('archive | one physically read comb mark survives',()=>{const s=act(okay(),[['comb','shift'],['mark']]);const r=unpack(pack(s));assert.deepEqual(r.reader.ticks,[3]);assert.equal(r.reader.parent,s.harness.seal.id);});
test('archive | save after one sweep retains the same original harness',()=>{const s=apply(combed(okay(),'shift'),['sweep']);const r=unpack(pack(s));assert.deepEqual(r.reader.sweeps,s.reader.sweeps);assert.deepEqual(r.harness.seal,s.harness.seal);});
test('archive | clients cannot insert a lock without source evidence',()=>{const s=JSON.parse(pack(boot('standard','test-1')));s.events=[['fit',0,0]];assert.throws(()=>unpack(JSON.stringify(s)),/tested/);});
test('archive | a covered mark is restored as an actual missing fact',()=>{const s=combed(okay(),'covered');assert.deepEqual(unpack(pack(s)).reader.ticks,[3,null]);});

test('receiving | equal pitch with a shifted phase can stop the same seal',()=>{const a=act(combed(okay(),'flat'),[['sweep'],['sweep']]),b=act(combed(okay(),'shift'),[['sweep'],['sweep']]);assert.equal(status(a.reader,a.harness.seal),'accept');assert.equal(status(b.reader,b.harness.seal),'reject');});
test('receiving | whole travel includes physical partial frames at both edges',()=>{const s=combed(okay(),'shift');assert.deepEqual(spans(s.reader),[[0,3],[3,9],[9,12]]);});
test('receiving | a boundary crossover is placed in the right window',()=>{const s=apply(combed(second(),'flat'),['sweep']);assert.equal(s.reader.sweeps[0].pairs.length,0);assert.equal(apply(s,['sweep']).reader.sweeps[1].pairs.length,3);});
test('receiving | a covered field does not issue a made-up slip',()=>{const s=combed(okay(),'covered');assert.equal(status(s.reader,s.harness.seal),'pending');assert.throws(()=>apply(s,['issue']),/completed/);});
test('receiving | rejecting a comb preserves the entire physical seal',()=>{const s=okay(),r=act(combed(s,'shift'),[['sweep'],['sweep'],['issue']]);assert.deepEqual(r.harness.seal,s.harness.seal);assert.equal(r.reader.slip.parent,s.harness.seal.id);});
