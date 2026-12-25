// Makes test bundles from the public API into .test/ (ignored by git): «krig» in fiction over three
// periods (kind «parts», with a small weighted word list), «fred» 1900–1990 (kind «whole»), and one
// invalid file. G, ratio and tf-idf are left out (Neo-DHLAB computes them against the collection).
// Run from the repo root: node tools/make_test_bundles.mjs
const out = new URL('../.test', import.meta.url).pathname;
(await import('fs')).mkdirSync(out, { recursive: true });
const API='https://api.nb.no/dhlab/imag/ft_bok';
const post=async(p,b)=>{const r=await fetch(API+p,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(b)});if(!r.ok)throw new Error(p+' '+r.status+' '+await r.text());return r.json();};
const corp=async(a,b)=>post('/corpus',{query:{and:[{k:'literaryform',v:'Skjønnlitteratur'},{k:'year',from:a,to:b}]}});
const parts=[[1900,1920],[1935,1950],[1970,1990]];
const blocks=[];
for(const [a,b] of parts){
  const c=await corp(a,b);
  const r=await post('/collocations_dist',{terms:['krig'],corpusToken:c.corpusToken,before:5,after:5,fold:true,sampleSize:5000,perBook:10,minCount:2,local:true,limit:2000});
  for(const row of r.rows){ if(row.localG!=null&&row.phi) row.localScore=row.localG/row.phi; }
  blocks.push({id:`p${a}`,label:`Skjønnlitteratur · ${a}–${b}`,side:'both',corpus:{label:`Skjønnlitteratur ${a}–${b}`,corpusToken:c.corpusToken,size:c.size,doctype:['digibok']},stats:{hits:r.hits,books:r.books,mu0:r.mu0,var0:r.var0,before:r.before,after:r.after,minCount:r.minCount,distanceMinCount:r.distanceMinCount,localDocs:r.localDocs},rows:r.rows});
  console.error(a,b,c.size,r.hits,r.rows.length);
}
const base={format:'neo-dhlab.collocations',version:1,created:new Date().toISOString(),app:{name:'neo-dhlab',build:'test'},query:{raw:'krig',terms:['krig'],matchMode:'near',window:5,symmetric:true},settings:{before:5,after:5,fold:true,sampleSize:5000,perBook:10,local:true,expected:false},reference:null};
const fs=await import('fs');
fs.writeFileSync(out+'/parts.colloc.json',JSON.stringify({...base,kind:'parts',family:{label:'Skjønnlitteratur · perioder'},blocks,wordLists:[{id:'w1',name:'testliste',entries:[{label:'fred',weight:10},{label:'verden',weight:8},{label:'mot',weight:5},{label:'gå',forms:['gikk','gå','går'],weight:3},{label:'stor krig',weight:2},{label:'sverige',weight:1}],createdAt:0,updatedAt:0}]}));
const one={...base,query:{...base.query,raw:'fred',terms:['fred']},kind:'whole'};
const c=await corp(1900,1990);
const r=await post('/collocations_dist',{terms:['fred'],corpusToken:c.corpusToken,before:5,after:5,fold:true,sampleSize:5000,perBook:10,minCount:2,local:true,limit:2000});
for(const row of r.rows){ if(row.localG!=null&&row.phi) row.localScore=row.localG/row.phi; }
fs.writeFileSync(out+'/fred.colloc.json',JSON.stringify({...one,blocks:[{id:'whole',label:'Skjønnlitteratur 1900–1990',side:'both',corpus:{label:'Skjønnlitteratur 1900–1990',corpusToken:c.corpusToken,size:c.size},stats:{hits:r.hits,books:r.books,mu0:r.mu0,before:5,after:5,minCount:2,distanceMinCount:5},rows:r.rows}]}));
fs.writeFileSync(out+'/bad.colloc.json','{"format":"other"}');
