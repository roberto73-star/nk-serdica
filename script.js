async function loadContent(){
  try{
    const [s,n,r,m,matches] = await Promise.all([fetch('data/settings.json').then(r=>r.json()),fetch('data/news.json').then(r=>r.json()),fetch('data/roster.json').then(r=>r.json()),fetch('data/management.json').then(r=>r.json()),fetch('data/matches.json').then(r=>r.json())]);
    const set=(id,value)=>{const el=document.getElementById(id);if(el&&value)el.textContent=value};
    set('competition',s.competition);set('competition-large',s.competition);
    set('next-match',s.next_match);set('last-result',s.last_result);
    const email=s.email||'nkserdica1@gmail.com';
    for(const id of ['top-email','contact-email']){const el=document.getElementById(id);if(el){el.textContent=email;el.href='mailto:'+email}}
    const grid=document.getElementById('news-grid');
    if(grid&&Array.isArray(n)&&n.length){
      grid.innerHTML=n.slice(0,4).map(item=>`<article class="news-card">${item.image?`<img src="${item.image}" alt="">`:'<div class="news-placeholder">NK</div>'}<div class="news-body"><span>${escapeHtml(item.category||'NOVICA')} · ${escapeHtml(item.date||'')}</span><h3>${escapeHtml(item.title||'')}</h3><p>${escapeHtml(item.summary||'')}</p></div></article>`).join('');
    }
    const matchesList=document.getElementById('matches-list');
    if(matchesList&&Array.isArray(matches)){
      matchesList.innerHTML=matches.slice().reverse().map(match=>{
        const score=match.score.split(':').map(Number);
        const isHome=match.home.toLowerCase().includes('serdica');
        const gf=isHome?score[0]:score[1], ga=isHome?score[1]:score[0];
        const outcome=gf>ga?'win':gf===ga?'draw':'loss';
        return `<div class="match-row ${outcome}"><span class="match-date">${escapeHtml(match.date)}</span><span class="match-teams">${escapeHtml(match.home)}<br>${escapeHtml(match.away)}</span><strong class="match-score">${escapeHtml(match.score)}</strong></div>`;
      }).join('');
    }
    // Lestvica se izračuna neposredno iz vseh vnesenih končnih rezultatov.
    // Tekme brez rezultata se preskočijo; za popolno ligaško lestvico je treba
    // v CMS vnesti rezultate vseh tekem tekmovanja, ne samo tekem Serdice.
    const standingsBody=document.getElementById('standings-body');
    if(standingsBody&&Array.isArray(matches)){
      const table=new Map();
      const getTeam=name=>{
        const key=String(name||'').trim();
        if(!table.has(key)) table.set(key,{team:key,played:0,won:0,drawn:0,lost:0,gf:0,ga:0,points:0});
        return table.get(key);
      };
      matches.forEach(match=>{
        const parsed=String(match.score||'').trim().match(/^(\d+)\s*[:：-]\s*(\d+)$/);
        if(!parsed||!match.home||!match.away) return;
        const homeGoals=Number(parsed[1]), awayGoals=Number(parsed[2]);
        const home=getTeam(match.home), away=getTeam(match.away);
        home.played++; away.played++; home.gf+=homeGoals; home.ga+=awayGoals; away.gf+=awayGoals; away.ga+=homeGoals;
        if(homeGoals>awayGoals){home.won++;home.points+=3;away.lost++;}
        else if(homeGoals<awayGoals){away.won++;away.points+=3;home.lost++;}
        else{home.drawn++;away.drawn++;home.points++;away.points++;}
      });
      const ranking=[...table.values()].sort((a,b)=>b.points-a.points || (b.gf-b.ga)-(a.gf-a.ga) || b.gf-a.gf || a.team.localeCompare(b.team,'sl'));
      standingsBody.innerHTML=ranking.map((team,index)=>`<tr class="${team.team.toLowerCase().includes('serdica')?'serdica-row':''}"><td>${index+1}</td><td>${escapeHtml(team.team)}</td><td>${team.played}</td><td>${team.won}</td><td>${team.drawn}</td><td>${team.lost}</td><td>${team.gf}:${team.ga}</td><td>${team.points}</td></tr>`).join('');
      const note=document.getElementById('standings-note');
      if(note) note.textContent=`Samodejni izračun iz ${ranking.reduce((sum,t)=>sum+t.played,0)/2} vnesenih tekem. Za uradno popolno lestvico morajo biti vneseni rezultati vseh tekem lige.`;
    }
    const management=document.getElementById('management-content');
    if(management&&m){
      const groups=[['Vodstvo kluba',m.leadership||[]],['Izvršni odbor',m.executive_committee||[]],['Strokovni štab',m.coaching||[]]];
      management.innerHTML=groups.map(([title,people])=>`<article class="management-group"><h3>${escapeHtml(title)}</h3>${people.map(person=>`<div class="management-person"><small>${escapeHtml(person.role||'')}</small><strong>${escapeHtml(person.name||'')}</strong></div>`).join('')}</article>`).join('');
    }
    const squad=document.getElementById('squad-grid');
    if(squad&&Array.isArray(r)&&r.length){
      squad.innerHTML=r.map(player=>`<article class="player-card"><div class="player-photo">${player.photo?`<img src="${player.photo}" alt="${escapeHtml((player.first_name||'')+' '+(player.last_name||''))}">`:''}<span class="player-number">${escapeHtml(player.number||'')}</span></div><div class="player-info"><small>${escapeHtml(player.position||'ČLAN')}</small><h3>${escapeHtml((player.first_name||'')+' '+(player.last_name||''))}</h3></div></article>`).join('');
    }
  }catch(e){console.info('Prikaz privzetih vsebin.')}
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
document.getElementById('year').textContent=new Date().getFullYear();
const toggle=document.querySelector('.menu-toggle'),nav=document.getElementById('main-nav');
toggle.addEventListener('click',()=>{const open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>nav.classList.remove('open')));
loadContent();
