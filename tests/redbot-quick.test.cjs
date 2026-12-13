const {test}=require('node:test');
const assert=require('node:assert/strict');
const C=require('../website/redbot/app/core.js');
const Q=require('../website/redbot/app/quick.js');

function library(){
  const insight={version:'redbot-understanding-3',sourceHash:'f'.repeat(64),contentVersion:1,content:'## 配方\n\n**牛奶** 100 ml，冰块适量。'};
  return {
    items:[
      {id:'a',title:'咖啡',type:'note',description:'保存的文字。'},
      {id:'b',title:'Morning',author:'Jess',type:'video',contentReadVersion:1,contentReadStatus:'ready',insight},
      {id:'c',title:'Run',type:'video',contentReadVersion:1,contentReadStatus:'failed',insight},
      {id:'d',title:'Archived'},
      {id:'e',title:'Removed'},
      {id:'f',title:'Link',author:'JESS'},
    ].map(C.normalize),
    annotations:{a:{note:'周末去试试'},b:{favorite:true},d:{archived:true},e:{trashed:true,favorite:true}},
    recent:{ids:['missing','e','c','d','b']},
  };
}
const ids=(state,query='',filter='all')=>Q.browse(state,query,filter).map(x=>x.id);

test('quick view pins available recent IDs and includes older saves without reordering the source',()=>{
  const state=library(),before=structuredClone(state);
  assert.deepEqual(ids(state),['c','b','a','f']);
  assert.deepEqual(state,before);
  delete state.recent;
  assert.deepEqual(ids(state),['a','b','c','f']);
});
test('filters and local search compose across the entire active library',()=>{
  const state=library();
  assert.deepEqual(ids(state,'','favorite'),['b']);
  assert.deepEqual(ids(state,'','note'),['a','f']);
  assert.deepEqual(ids(state,'','video'),['c','b']);
  assert.deepEqual(ids(state,'','ready'),['b']);
  assert.deepEqual(ids(state,'jess'),['b','f']);
  assert.deepEqual(ids(state,'jess','video'),['b']);
  assert.deepEqual(ids(state,'周末去试试'),['a']);
  assert.deepEqual(ids(state,'牛奶','ready'),['b']);
  assert.deepEqual(ids(state,'咖啡','video'),[]);
});
test('only complete reads are copyable, even with a previous insight attached',()=>{
  const [,ready,failed]=library().items;
  assert.equal(Q.completeContent(ready),ready.insight.content);
  assert.equal(Q.completeContent(failed),'');
  assert.equal(Q.completeContent({...ready,contentReadVersion:0}),'');
  assert.equal(Q.completeContent({...ready,insight:{...ready.insight,contentVersion:0}}),'');
  assert.equal(Q.completeContent({...ready,insight:null}),'');
});
test('repeated searches see new notes and newly downloaded text on the same save',()=>{
  const state=library();
  assert.deepEqual(ids(state,'周末'),['a']);
  state.annotations.a.note='工作日';
  assert.deepEqual(ids(state,'周末'),[]);
  assert.deepEqual(ids(state,'工作日'),['a']);
  state.items[0].description='正文新增的检索词';
  assert.deepEqual(ids(state,'检索词'),['a']);
  state.items[0].description='a'.repeat(5000)+'长文末尾';
  assert.deepEqual(ids(state,'长文末尾'),['a']);
});
test('cached previews use saved text and relevant matches without changing the source',()=>{
  const state=library(), [a,b]=state.items;
  assert.equal(Q.preview(a),'保存的文字。');
  assert.match(Q.preview(a,state.annotations.a,'周末'),/周末/);
  assert.equal(Q.preview(b),'配方 牛奶 100 ml，冰块适量。');
  assert.equal(Q.completeContent(b),'## 配方\n\n**牛奶** 100 ml，冰块适量。');
  assert.equal(Q.preview(C.normalize({title:'No text'})),'');
  assert.equal(Q.savedText({research:{decision:'Saved conclusion'}}),'Saved conclusion');
  assert.equal(Q.savedText({videoAnalysis:{transcript:[{text:'Hello'},{text:'there'}]}}),'Hello there');
  const result=Q.preview({...a,description:'x'.repeat(139)+'☕🚀'.repeat(10)});
  assert.equal(result.endsWith('…'),true);
  assert.equal(result.isWellFormed(),true);
});

test('the initial page is readable even when scripts cannot start',()=>{
  const html=require('node:fs').readFileSync(require.resolve('../website/redbot/app/index.html'),'utf8');
  const main=html.match(/<main id="main">([\s\S]*?)<\/main>/)[1];
  assert.match(main,/示例收藏/);
  assert.match(main,/<details><summary>[^<]+<\/summary><p>[^<]+<\/p><\/details>/);
  assert.match(main,/重新打开网页/);
  assert.doesNotMatch(main,/正在打开 RedBot/);
});
