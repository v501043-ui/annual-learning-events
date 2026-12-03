'use strict';
const API_URL='https://script.google.com/macros/s/AKfycbyvfYXxQqDQaAcWm3iYBR08TGS3YYunH1DdFwEtkRJWmH8oma1XTV7mFNErO_cf-9gU/exec';
let globalRawData=[],currentActiveFilter='all',hasLoaded=false,busy=false,selectedYear='',yearMode=false;
const $=id=>document.getElementById(id);
// Adapt API fields to the existing cards, search and filters.
function normalizeJSON(payload){
 const rows=Array.isArray(payload)?payload:payload?.data;
 if(!Array.isArray(rows))throw Error('資料格式不正確');
 const fields=['月份','日期','時間','名稱','地點','類型','參與人員','備註事項'];
 return rows.map(row=>{
  if(!row||typeof row!=='object'||Array.isArray(row))throw Error('資料格式不正確');
  row=Object.fromEntries(Object.entries(row).map(([key,value])=>[key.replace(/[\s\u200B-\u200D\uFEFF]/g,''),value]));
  if(!Object.hasOwn(row,'名稱'))throw Error('缺少名稱欄位');
  if(!String(row['參與人員']??'').trim()&&String(row['相關人員']??'').trim())row['參與人員']=row['相關人員'];
  const record=Object.fromEntries(fields.map(key=>[key,String(row[key]??'').trim()]));
  record['項目名稱']=record['名稱'];
  return record;
 }).filter(row=>row['項目名稱']);
}
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function updateYears(years,year){
 const select=$('yearSelect');
 select.replaceChildren();
 years.forEach(value=>{const option=el('option','',value+'年');option.value=value;select.append(option);});
 select.value=year;
}
async function fetchSheetData(){
 if(busy)return;
 busy=true;$('refresh').disabled=true;$('yearSelect').disabled=true;
 $('syncStatus').textContent='資料載入中';$('contentContainer').setAttribute('aria-busy','true');$('notice').hidden=true;
 const controller=new AbortController();const timer=setTimeout(()=>controller.abort(),20000);
 try{
  const url=new URL(API_URL);if(selectedYear)url.searchParams.set('year',selectedYear);
  const response=await fetch(url.toString(),{signal:controller.signal,cache:'no-store',credentials:'omit'});
  if(!response.ok)throw Error('HTTP '+response.status);
  const payload=await response.json();
  if(payload?.error)throw Error(payload.error);
  const data=normalizeJSON(payload);
  if(Array.isArray(payload)){
   if(selectedYear)throw Error('年份資料尚未啟用');
   yearMode=false;
   const option=el('option','','目前資料');option.value='';$('yearSelect').replaceChildren(option);
   $('notice').textContent='目前顯示原有資料，年份選擇尚未啟用。';$('notice').hidden=false;
  }else{
   if(!Array.isArray(payload.years)||!payload.years.length||!payload.years.every(y=>/^\d{4}$/.test(y))||!payload.years.includes(payload.year)||(selectedYear&&payload.year!==selectedYear))throw Error('年份資料格式不正確');
   yearMode=true;selectedYear=payload.year;updateYears(payload.years,selectedYear);
  }
  globalRawData=data;hasLoaded=true;handleSearchAndFilter();
  $('syncStatus').textContent='已同步';$('updatedAt').textContent='最後更新 '+new Date().toLocaleString('zh-TW',{hour12:false});
 }catch(error){
  $('syncStatus').textContent='同步未完成';
  if(hasLoaded){$('notice').textContent='資料讀取失敗，請稍後重新整理。目前保留上次載入的內容。';$('notice').hidden=false;}else{showLoadError();}
 }finally{
  clearTimeout(timer);busy=false;$('refresh').disabled=false;$('yearSelect').disabled=!yearMode;$('contentContainer').setAttribute('aria-busy','false');
 }
}
function showLoadError(){const box=el('div','empty');box.setAttribute('role','alert');box.append(el('h2','','資料讀取失敗，請稍後重新整理'));$('contentContainer').replaceChildren(box);$('monthNav').replaceChildren();$('resultCount').textContent='資料尚未載入';}
function monthKey(s){const m=s.match(/(?:(\d{3,4})\s*[年/.-]\s*)?(\d{1,2})\s*月?/);if(!m||+m[2]<1||+m[2]>12)return Infinity;return (m[1]?+m[1]:0)*12+ +m[2];}
function handleSearchAndFilter(){if(!hasLoaded)return;const q=$('searchInput').value.trim().toLocaleLowerCase();const data=globalRawData.filter(r=>(currentActiveFilter==='all'||r['類型']===currentActiveFilter)&&(!q||['項目名稱','參與人員','備註事項','月份','日期','地點'].some(k=>(r[k]||'').toLocaleLowerCase().includes(q))));renderPage(data);}
// Compare calendar days in Taiwan, independent of the visitor's timezone.
function taipeiToday(){return new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Taipei',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()).replaceAll('-','');}
function eventDates(r){
 const year=Number(selectedYear)||Number(new Intl.DateTimeFormat('en',{timeZone:'Asia/Taipei',year:'numeric'}).format(new Date()));
 const monthMatch=r['月份'].match(/^(?:(\d{4})年)?\s*(\d{1,2})月?$/);
 const month=monthMatch?+monthMatch[2]:null;
 const raw=r['日期'].trim().replace(/[（(][一二三四五六日天週星期\s]+[）)]/g,'').replace(/\s/g,'');
 const range=raw.match(/^(.+?)-(\d{1,2}\/\d{1,2}|\d{1,2}月\d{1,2}日?|\d{4}-\d{1,2}-\d{1,2})$/);
 const parts=range?[range[1],range[2]]:raw.split(/(?:至|到|[~～〜–—])/);
 if(parts.length>2||!parts[0])return null;
 function parse(text,baseYear,baseMonth){
  const m=text.match(/^(?:(\d{4})[年/.-])?(?:(\d{1,2})[月/.-])?(\d{1,2})日?$/);
  if(!m)return null;
  const y=m[1]?+m[1]:baseYear,mo=m[2]?+m[2]:baseMonth,d=+m[3];
  if(!mo)return null;
  const date=new Date(Date.UTC(y,mo-1,d));
  if(date.getUTCFullYear()!==y||date.getUTCMonth()!==mo-1||date.getUTCDate()!==d)return null;
  return {y,mo,d,key:String(y)+String(mo).padStart(2,'0')+String(d).padStart(2,'0')};
 }
 const first=parse(parts[0],year,month);if(!first)return null;
 let last=parts.length===2?parse(parts[1],first.y,first.mo):first;if(!last)return null;
 // An explicit month rollover (12/31～1/2) ends in the following year.
 if(last.key<first.key&&first.mo===12&&last.mo===1&&!/^\d{4}[年/.-]/.test(parts[1]))last=parse(parts[1],first.y+1,first.mo);
 if(last.key<first.key)return null;
 return {start:first.key,end:last.key};
}
function renderMonths(data,target,prefix,nav,descending=false){
 const groups=new Map();
 data.forEach(r=>{const m=r['月份']||'其他';if(!groups.has(m))groups.set(m,[]);groups.get(m).push(r);});
 [...groups.keys()].sort((a,b)=>{const x=monthKey(a),y=monthKey(b);if(x===y)return 0;if(!Number.isFinite(x))return 1;if(!Number.isFinite(y))return -1;return descending?y-x:x-y;}).forEach((month,index)=>{
  const id=prefix+'-'+index;
  if(nav){const a=el('a','',month);a.href='#'+id;nav.append(a);}
  const section=el('section','month-section');section.id=id;
  const heading=el('div','month-heading');heading.append(el('h2','',month),el('span','',groups.get(month).length+' 個項目'));
  const cards=el('div','cards');groups.get(month).forEach(r=>{const card=el('article','card'),top=el('div','card-top');const type=r['類型']||'未分類';top.append(el('span','badge '+({'課程':'course','志工':'volunteer','活動':'activity'}[type]||''),type));if(r['日期'])top.append(el('span','date',r['日期']));if(!eventDates(r))top.append(el('span','date pending-date','日期待確認'));card.append(top,el('h3','',r['項目名稱']));for(const [key,label] of [['時間','時間'],['地點','地點'],['參與人員','參與人員']])if(r[key]||key==='參與人員'){const p=el('p','detail');p.append(el('b','',label),document.createTextNode(r[key]||'資料來源尚未提供'));card.append(p);}if(r['備註事項']){const btn=el('button','note-button','查看備註 ＋');btn.addEventListener('click',()=>{$('modalTitle').textContent=r['項目名稱'];$('modalContent').textContent=r['備註事項'];$('noteModal').showModal();});card.append(btn);}cards.append(card);});
  section.append(heading,cards);target.append(section);
 });
}
function renderPage(data){
 const container=$('contentContainer'),nav=$('monthNav');
 const wasOpen=Boolean(document.getElementById('pastEvents')?.open);
 container.replaceChildren();nav.replaceChildren();
 const today=taipeiToday(),upcoming=[],past=[];
 data.forEach(r=>{const dates=eventDates(r);(dates&&dates.end<today?past:upcoming).push(r);});
 const sortByDate=(direction)=>(a,b)=>{const x=eventDates(a),y=eventDates(b);if(!x&&!y)return 0;if(!x)return 1;if(!y)return -1;return direction*x.start.localeCompare(y.start);};
 upcoming.sort(sortByDate(1));past.sort(sortByDate(-1));
 $('resultCount').textContent='未結束 '+upcoming.length+' 個・已結束 '+past.length+' 個';
 if(!data.length){container.append(el('div','empty',globalRawData.length?'找不到相符的項目，試試其他關鍵字或分類。':'試算表目前沒有活動資料。'));return;}
 if(upcoming.length)renderMonths(upcoming,container,'month',nav);
 else container.append(el('div','empty','目前沒有符合條件的未結束項目。'));
 if(past.length){
  const details=el('details','past-events');details.id='pastEvents';details.open=wasOpen;
  details.append(el('summary','','已結束的課程、志工與活動（'+past.length+'）'));
  const history=el('div','past-content');renderMonths(past,history,'past-month',null,true);details.append(history);container.append(details);
 }
}
$('yearSelect').addEventListener('change',()=>{
 selectedYear=$('yearSelect').value;globalRawData=[];hasLoaded=false;
 $('monthNav').replaceChildren();$('contentContainer').replaceChildren(el('div','empty','資料載入中'));$('resultCount').textContent='資料載入中';
 fetchSheetData();
});
document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>{currentActiveFilter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));handleSearchAndFilter();}));$('searchInput').addEventListener('input',handleSearchAndFilter);$('refresh').addEventListener('click',fetchSheetData);for(const id of ['closeIcon','closeModal'])$(id).addEventListener('click',()=>$('noteModal').close());$('noteModal').addEventListener('click',e=>{if(e.target===$('noteModal')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});fetchSheetData();setInterval(()=>{if(document.visibilityState==='visible')fetchSheetData();},300000);
