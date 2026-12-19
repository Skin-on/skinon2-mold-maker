const assert=require('assert'),fs=require('fs'),C=require('../core.js');
const near=(a,b,t,m)=>assert(Math.abs(a-b)<=t,`${m}: ${a} vs ${b}`);
// --- T3 reference numbers (SolidCraft model, Mold_T3A)
const m=C.build({});
near(m.size[0],70,.01,'outer');near(m.size[1],70,.01,'outer');near(m.Tc,6,0,'Tc');assert.equal(m.screw,16);
const b=C.bbox(m.pmma);near(b.w,53.6,.005,'pmma');near(b.h,53.6,.005,'pmma');near(C.area(m.pmma),53.6**2-(4-Math.PI)*2.25,.2,'pmma r');
// plain T3 frame with 12 holes = 7215.25 mm3 with sharp corners; minus four R4 corners
near((C.area(m.frame)*5)-12*Math.PI*1.7**2*5,7215.25-5*4*(1-Math.PI/4)*16,2,'plain frame volume');
assert.equal(m.E.taxels.length,25);{const f=m.E.bottom,c=C.diff(f.out,f.relief);assert.equal(f.relief.length,4,'4 slits');assert.equal(C.outerOnly(c).length,1,'film stays one piece');near(C.area(C.inter(f.relief,C.off(f.cond,.79))),0,1e-6,'cuts clear the ink');const o=C.build({slit:'open'}).E.bottom;assert.equal(C.outerOnly(C.diff(o.out,o.relief)).length,1);assert.equal(C.diff(o.out,o.relief).length,1,'open slits reach the edge')}near(m.mouth.w,54,.05,'mouth');
console.log('screws',m.bolts.length,m.bolts.map(q=>q.map(v=>+v.toFixed(1)).join(',')).join(' '));
const V=C.volume(C.carrier(m,true))+C.volume(C.carrier(m,false))+C.volume(C.frameSolid(m))+2*C.area(m.pmma)*3+2*C.area(m.groove)*.2;
const V12=V-(12-m.bolts.length)*Math.PI*(1.7**2*11+4*6);console.log('assembly volume at 12 screws',V12.toFixed(0),'T3A 57582');near(V12,57582,200,'assembly');
console.log('warn',m.warn.map(w=>w.t));console.log('squares',m.E.bottom.squares.map(s=>s.toFixed(1)),'enc g',m.encG.toFixed(1),'core g',m.coreG.toFixed(1));
// --- shapes
const L=[[0,0],[100,0],[100,40],[45,40],[45,100],[0,100]],blob=Array.from({length:200},(_,i)=>{const a=i/200*2*Math.PI,r=40+8*Math.sin(3*a)+3*Math.cos(5*a);return[r*Math.cos(a),r*Math.sin(a)]});
const cases={t3:[{}],plain:[{gasket:true,wall:9,slit:'open',holes:false}],twin:[{tail2:'both',gasket:true,wall:9}],twinL:[{shape:'file',nx:11,ny:11,tail2:'both'},L],circle:[{shape:'ellipse',w:80,h:80,nx:9,ny:9}],rr:[{w:120,h:60,r:12,nx:13,ny:6,core:8}],hex:[{shape:'hex',w:90,h:80,angle:20,nx:8,ny:8}],L:[{shape:'file',nx:11,ny:11},L],blob:[{shape:'file',nx:10,ny:10,angle:33,ink:'out'},blob]};
fs.rmSync('out',{recursive:true,force:true});
for(const[k,a]of Object.entries(cases)){const t=Date.now(),m=C.build(...a),f=C.files(m);const t1=Date.now();for(const x of f){const n=`out/${k}/${x.name}`;fs.mkdirSync(n.replace(/\/[^/]*$/,''),{recursive:true});fs.writeFileSync(n,x.data())}
 console.log(k,'build',t1-t,'ms files',Date.now()-t1,'ms taxels',m.E.taxels.length,'screws',m.bolts.length,'|',m.warn.map(w=>w.t).join(' ; '))}
const big=Array.from({length:6000},(_,i)=>[45*Math.cos(i/6000*2*Math.PI),30*Math.sin(i/6000*2*Math.PI)]);const o=C.outline({...C.DEFAULTS,shape:'file'},big);near(C.area(o),Math.PI*45*30,3,'smooth import');assert(o[0].length>80);
// --- flat frame, cuts in the carriers, second tail
{const a=C.build({gasket:true,wall:9}),f=C.frameSolid(a);assert(!a.warn.some(w=>/narrow/.test(w.t)));assert(C.build({gasket:true}).warn.some(w=>/narrow/.test(w.t)));
 const ar=f.slice(3,-3).map(s=>C.area(s.r));assert(Math.max(...ar)-Math.min(...ar)<1e-6,'frame is one flat prism between the chamfers');near(C.area(C.inter(a.groove,C.off(a.cav,.49))),0,1e-6,'land');
 const ins=a.bolts.map(q=>Array.from({length:24},(_,i)=>({X:Math.round((q[0]+2.5*Math.cos(i*Math.PI/12))*1000),Y:Math.round((q[1]+2.5*Math.sin(i*Math.PI/12))*1000)})));near(C.area(C.inter(a.groove,ins)),0,1e-6,'groove clears inserts');
 const t=C.build({tail2:'both'}),o=C.bbox(t.E.bottom.cond),q=C.bbox(t.E.top.cond);near(o.y0,-o.y1,.01,'bottom tails mirror');near(q.x0,-q.x1,.01,'top tails mirror');assert.equal(C.outerOnly(t.E.bottom.cond).length,5,'no shorts');assert.equal(C.outerOnly(t.E.top.cond).length,5);assert(t.E.bottom.squares[0]>C.build({}).E.bottom.squares[0]*1.4);
 const s=C.build({tail2:'bottom'});assert(s.E.bottom.twin&&!s.E.top.twin);console.log('twin screws',t.bolts.length,t.warn.map(w=>w.t))}
// --- DXF round trip
const r=C.readDxf(fs.readFileSync('out/L/cut/PMMA_insert_x2.dxf','utf8'));assert.equal(r.loops.length,2);near(C.bbox([C.pick(r.loops).pts.map(p=>({X:p[0]*1000,Y:p[1]*1000}))]).w,99.6,.01,'roundtrip');
assert.throws(()=>C.pick(C.chain([[[0,0],[10,0]],[[10,0],[10,10]]])),/closed/);
console.log('OK');
