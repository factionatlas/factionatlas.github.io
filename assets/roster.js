// Roster filter: vanilla JS, no framework. Rows are server-rendered; JS only hides/shows and pages.
(function(){
 var t=document.getElementById('roster');if(!t)return;
 var tb=t.tBodies[0],q=document.getElementById('rf-q'),k=document.getElementById('rf-kind'),s=document.getElementById('rf-status'),
     c=document.getElementById('rf-count'),more=document.getElementById('rf-more'),PAGE=100,limit=PAGE;
 function apply(){var qq=q.value.trim().toLowerCase(),kk=k?k.value:'',ss=s?s.value:'',rows=tb.rows,m=0,shown=0;
  for(var i=0;i<rows.length;i++){var r=rows[i],ok=(!qq||r.dataset.name.indexOf(qq)>-1)&&(!kk||r.dataset.kind===kk)&&(!ss||r.dataset.status===ss);
   if(ok){m++;if(shown<limit){r.hidden=false;shown++;}else r.hidden=true;}else r.hidden=true;}
  c.textContent='Showing '+shown.toLocaleString()+' of '+m.toLocaleString()+(m!==rows.length?' matching ('+rows.length.toLocaleString()+' total)':'');
  more.hidden=shown>=m;}
 [q,k,s].forEach(function(el){if(el)el.addEventListener('input',function(){limit=PAGE;apply();});});
 more.addEventListener('click',function(){limit+=PAGE;apply();});
 apply();
 // 2026-12-16: links to a roster row (faction/<bin>/#<person_id>) for rows past the first 100.
 // Reveal the target row (expand far enough to include it), scroll to it and highlight it briefly.
 function revealHash(){var h=location.hash;if(!h||h.length<2)return;var id=h.slice(1);try{id=decodeURIComponent(id);}catch(e){}
  var rows=tb.rows,row=null;for(var i=0;i<rows.length;i++){if(rows[i].id===id){row=rows[i];break;}}
  if(!row)return;
  if(row.hidden){
   if(q.value||(k&&k.value)||(s&&s.value)){q.value='';if(k)k.value='';if(s)s.value='';limit=PAGE;}
   var qq=q.value.trim().toLowerCase(),kk=k?k.value:'',ss=s?s.value:'',pos=0;
   for(var j=0;j<rows.length;j++){var r=rows[j],ok=(!qq||r.dataset.name.indexOf(qq)>-1)&&(!kk||r.dataset.kind===kk)&&(!ss||r.dataset.status===ss);
    if(ok){pos++;if(r===row)break;}}
   if(pos>limit)limit=Math.ceil(pos/PAGE)*PAGE;
   apply();}
  row.scrollIntoView({block:'center'});
  var old=tb.querySelector('tr.roster-target');if(old&&old!==row){old.classList.remove('roster-target');old.style.outline='';old.style.background='';}
  row.classList.add('roster-target');row.style.outline='3px solid var(--accent)';row.style.outlineOffset='-3px';
  row.style.background='color-mix(in srgb, var(--accent) 18%, transparent)';
  clearTimeout(row._hl);row._hl=setTimeout(function(){row.classList.remove('roster-target');row.style.outline='';row.style.background='';},3000);}
 window.addEventListener('hashchange',revealHash);
 revealHash();
})();

