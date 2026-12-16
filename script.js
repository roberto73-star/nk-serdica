async function loadContent(){
  const readJson = async (path, fallback) => {
    try {
      const response = await fetch(path, { cache: 'no-store' });
      if (!response.ok) throw new Error(`Napaka pri nalaganju ${path}: ${response.status}`);
      return await response.json();
    } catch (error) {
      console.warn(error);
      return fallback;
    }
  };

  const [s,n,r,m,matches,h] = await Promise.all([
    readJson('data/settings.json', {}),
    readJson('data/news.json', []),
    readJson('data/roster.json', []),
    readJson('data/management.json', {}),
    readJson('data/matches.json', []),
    readJson('data/history.json', {})
  ]);

  const set=(id,value)=>{const el=document.getElementById(id);if(el&&value)el.textContent=value};
  set('competition',s.competition);set('competition-large',s.competition);
  set('next-match',s.next_match);set('last-result',s.last_result);

  const email=s.email||'nkserdica1@gmail.com';
  for(const id of ['top-email','contact-email']){
    const el=document.getElementById(id);
    if(el){el.textContent=email;el.href='mailto:'+email}
  }

  const grid=document.getElementById('news-grid');
  if(grid&&Array.isArray(n)&&n.length){
    grid.innerHTML=n.slice(0,4).map(item=>`<article class="news-card">${item.image?`<img src="${escapeHtml(item.image)}" alt="">`:'<div class="news-placeholder">NK</div>'}<div class="news-body"><span>${escapeHtml(item.category||'NOVICA')} · ${escapeHtml(item.date||'')}</span><h3>${escapeHtml(item.title||'')}</h3><p>${escapeHtml(item.summary||'')}</p></div></article>`).join('');
  }

  const matchesList=document.getElementById('matches-list');
  if(matchesList&&Array.isArray(matches)){
    matchesList.innerHTML=matches.slice().reverse().map(match=>{
      const scoreText = match.score || (Number.isFinite(Number(match.home_goals)) && Number.isFinite(Number(match.away_goals)) && match.home_goals !== undefined && match.away_goals !== undefined ? `${match.home_goals}:${match.away_goals}` : '');
      if(!scoreText) return `<div class="match-row"><span class="match-date">${escapeHtml(match.date||'')}</span><span class="match-teams">${escapeHtml(match.home||'')}<br>${escapeHtml(match.away||'')}</span><strong class="match-score">–</strong></div>`;
      const score=String(scoreText).split(':').map(Number);
      const isHome=String(match.home||'').toLowerCase().includes('serdica');
      const gf=isHome?score[0]:score[1], ga=isHome?score[1]:score[0];
      const outcome=gf>ga?'win':gf===ga?'draw':'loss';
      return `<div class="match-row ${outcome}"><span class="match-date">${escapeHtml(match.date||'')}</span><span class="match-teams">${escapeHtml(match.home||'')}<br>${escapeHtml(match.away||'')}</span><strong class="match-score">${escapeHtml(scoreText)}</strong></div>`;
    }).join('');
  }

  const standingsBody=document.getElementById('standings-body');
  if(standingsBody&&Array.isArray(matches)){
    const table=new Map();
    const getTeam=name=>{
      const key=String(name||'').trim();
      if(!table.has(key)) table.set(key,{team:key,played:0,won:0,drawn:0,lost:0,gf:0,ga:0,points:0});
      return table.get(key);
    };
    matches.forEach(match=>{
      let homeGoals, awayGoals;
      if(match.score){
        const parsed=String(match.score).trim().match(/^(\d+)\s*[:：-]\s*(\d+)$/);
        if(!parsed) return;
        homeGoals=Number(parsed[1]); awayGoals=Number(parsed[2]);
      } else {
        if(match.home_goals===undefined||match.away_goals===undefined) return;
        homeGoals=Number(match.home_goals); awayGoals=Number(match.away_goals);
        if(!Number.isFinite(homeGoals)||!Number.isFinite(awayGoals)) return;
      }
      if(!match.home||!match.away) return;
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

  // Klubska lestvica strelcev se izračuna iz statistike posameznih igralcev.
  const scorerSelect=document.getElementById('scorer-season');
  const scorersBody=document.getElementById('scorers-body');
  const scorersNote=document.getElementById('scorers-note');
  if(scorerSelect&&scorersBody){
    const players=Array.isArray(r)?r:[];
    const seasons=[...new Set(players.flatMap(player=>
      (Array.isArray(player.statistics)?player.statistics:[])
        .map(stat=>String(stat.season||'').trim())
        .filter(Boolean)
    ))].sort((a,b)=>b.localeCompare(a,'sl'));
    scorerSelect.innerHTML='<option value="all">Vse sezone</option>'+seasons.map(season=>
      `<option value="${escapeHtml(season)}">${escapeHtml(season)}</option>`
    ).join('');

    const renderScorers=()=>{
      const selectedSeason=scorerSelect.value;
      const ranking=players.map(player=>{
        const playerStats=Array.isArray(player.statistics)?player.statistics:[];
        const goals=playerStats.reduce((sum,stat)=>{
          if(selectedSeason!=='all'&&String(stat.season||'').trim()!==selectedSeason) return sum;
          const value=Number(stat.goals??0);
          return sum+(Number.isFinite(value)&&value>0?value:0);
        },0);
        return {
          name:((player.first_name||'')+' '+(player.last_name||'')).trim(),
          number:player.number||'',
          goals
        };
      }).filter(player=>player.name&&player.goals>0)
        .sort((a,b)=>b.goals-a.goals || Number(a.number||0)-Number(b.number||0) || a.name.localeCompare(b.name,'sl'));

      if(!ranking.length){
        scorersBody.innerHTML='<tr><td colspan="4">Za izbrano obdobje še ni vnesenih zadetkov.</td></tr>';
        if(scorersNote) scorersNote.textContent=selectedSeason==='all'
          ? 'Vnesi zadetke pri igralcih v rubriki Ekipa → Statistika po sezonah. Lestvica se bo nato izračunala samodejno.'
          : `Za sezono ${escapeHtml(selectedSeason)} še ni vnesenih zadetkov.`;
        return;
      }

      scorersBody.innerHTML=ranking.map((player,index)=>
        `<tr class="${index===0?'top-scorer-row':''}">
          <td>${index+1}</td>
          <td>${escapeHtml(player.name)}</td>
          <td>${escapeHtml(player.number)}</td>
          <td class="scorer-goals">${player.goals}</td>
        </tr>`
      ).join('');
      if(scorersNote) scorersNote.textContent=selectedSeason==='all'
        ? `Razvrstitev po skupnem številu vnesenih zadetkov iz vseh sezon. Prikazanih igralcev: ${ranking.length}.`
        : `Razvrstitev po zadetkih v sezoni ${escapeHtml(selectedSeason)}. Prikazanih igralcev: ${ranking.length}.`;
    };

    scorerSelect.addEventListener('change',renderScorers);
    renderScorers();
  }

  // Zgodovina kluba se ureja v Pages CMS prek data/history.json.
  const historyHeading=document.getElementById('history-heading');
  if(historyHeading&&h.section_heading) historyHeading.textContent=h.section_heading;
  const historySubtitle=document.getElementById('history-subtitle');
  if(historySubtitle&&h.section_subtitle) historySubtitle.textContent=h.section_subtitle;
  const historyYear=document.getElementById('history-year');
  if(historyYear&&h.foundation_year) historyYear.textContent=h.foundation_year;
  const historyTitle=document.getElementById('history-title');
  if(historyTitle&&h.intro_title) historyTitle.textContent=h.intro_title;
  const historyText=document.getElementById('history-text');
  if(historyText&&h.intro_text) historyText.textContent=h.intro_text;
  const historyAchievements=document.getElementById('history-achievements');
  if(historyAchievements&&Array.isArray(h.achievements)){
    historyAchievements.innerHTML=h.achievements.map(item=>
      `<article class="achievement">
        <span class="achievement-mark">🏆</span>
        <strong>${escapeHtml(item.year??'')}</strong>
        <span>${escapeHtml(item.title||'')}</span>
        ${item.description?`<p class="achievement-detail">${escapeHtml(item.description)}</p>`:''}
      </article>`
    ).join('');
  }

  const management=document.getElementById('management-content');
  if(management&&m){
    const groups=[['Vodstvo kluba',m.leadership||[]],['Izvršni odbor',m.executive_committee||[]],['Strokovni štab',m.coaching||[]]];
    management.innerHTML=groups.map(([title,people])=>`<article class="management-group"><h3>${escapeHtml(title)}</h3>${people.map(person=>`<div class="management-person"><small>${escapeHtml(person.role||'')}</small><strong>${escapeHtml(person.name||'')}</strong></div>`).join('')}</article>`).join('');
  }

  const squad=document.getElementById('squad-grid');
  if(squad){
    const players=Array.isArray(r)?r:[];
    squad.innerHTML=players.length?players.map(player=>{
      const name=(player.first_name||'')+' '+(player.last_name||'');
      const photo=player.photo? `<img src="${escapeHtml(player.photo)}" alt="${escapeHtml(name.trim())}" loading="lazy" onerror="this.remove()">` : '';
      const statistics=Array.isArray(player.statistics)?player.statistics:[];
      const statisticRows=statistics
        .slice()
        .sort((a,b)=>String(b.season||'').localeCompare(String(a.season||''),'sl'))
        .map(stat=>`<tr>
          <td>${escapeHtml(stat.season||'')}</td>
          <td>${escapeHtml(stat.appearances??0)}</td>
          <td>${escapeHtml(stat.goals??0)}</td>
          <td>${escapeHtml(stat.yellow_cards??0)}</td>
          <td>${escapeHtml(stat.red_cards??0)}</td>
          <td>${escapeHtml(stat.own_goals??0)}</td>
        </tr>`).join('');
      const statisticsHtml=`<details class="player-stats">
        <summary>Statistika po sezonah</summary>
        <div class="player-stats-table-wrap">${statistics.length?`<table>
          <thead><tr>
            <th>Sezona</th>
            <th><abbr title="Odigrane tekme">Tekme</abbr></th>
            <th>Zadetki</th>
            <th><abbr title="Rumeni kartoni">Rumeni</abbr></th>
            <th><abbr title="Rdeči kartoni">Rdeči</abbr></th>
            <th>Avtogoli</th>
          </tr></thead>
          <tbody>${statisticRows}</tbody>
        </table>`:'<p class="stats-empty">Statistika še ni vnesena.</p>'}</div>
      </details>`;
      return `<article class="player-card"><div class="player-photo">${photo}<span class="player-number">${escapeHtml(player.number||'')}</span></div><div class="player-info"><small>${escapeHtml(player.position||'ČLAN')}</small><h3>${escapeHtml(name.trim())}</h3></div>${statisticsHtml}</article>`;
    }).join(''):'<div class="squad-empty">Seznam igralcev trenutno ni na voljo.</div>';
  }
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
document.getElementById('year').textContent=new Date().getFullYear();
const toggle=document.querySelector('.menu-toggle'),nav=document.getElementById('main-nav');
toggle.addEventListener('click',()=>{const open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>nav.classList.remove('open')));
loadContent();
