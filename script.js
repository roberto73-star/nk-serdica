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

  const [s,n,r,m,matches,h,officialStandings] = await Promise.all([
    readJson('data/settings.json', {}),
    readJson('data/news.json', []),
    readJson('data/roster.json', []),
    readJson('data/management.json', {}),
    readJson('data/matches.json', []),
    readJson('data/history.json', {}),
    readJson('data/standings.json', [])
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
    const rounds=new Map();
    matches.forEach(match=>{
      const roundNumber=Number(match.round);
      const roundKey=Number.isFinite(roundNumber)&&roundNumber>0?roundNumber:'other';
      if(!rounds.has(roundKey)) rounds.set(roundKey,[]);
      rounds.get(roundKey).push(match);
    });

    const orderedRounds=[...rounds.entries()].sort((a,b)=>{
      if(a[0]==='other') return 1;
      if(b[0]==='other') return -1;
      return Number(b[0])-Number(a[0]);
    });

    matchesList.innerHTML=orderedRounds.map(([round,roundMatches])=>{
      const title=round==='other'?'DODATNE TEKME':`${round}. TEKMOVALNI KROG`;
      const rows=roundMatches.map(match=>{
        const scoreText=match.score || (
          match.home_goals!==undefined && match.away_goals!==undefined
            ? `${match.home_goals}:${match.away_goals}`
            : ''
        );

        if(!scoreText){
          return `<div class="match-row">
            <span class="match-date">${escapeHtml(match.date||'')}</span>
            <span class="match-teams">${escapeHtml(match.home||'')}<br>${escapeHtml(match.away||'')}</span>
            <strong class="match-score">–</strong>
          </div>`;
        }

        const score=String(scoreText).split(':').map(Number);
        const isHome=String(match.home||'').toLowerCase().includes('serdica');
        const gf=isHome?score[0]:score[1], ga=isHome?score[1]:score[0];
        const outcome=gf>ga?'win':gf===ga?'draw':'loss';

        return `<div class="match-row ${outcome}">
          <span class="match-date">${escapeHtml(match.date||'')}</span>
          <span class="match-teams">${escapeHtml(match.home||'')}<br>${escapeHtml(match.away||'')}</span>
          <strong class="match-score">${escapeHtml(scoreText)}</strong>
        </div>`;
      }).join('');

      return `<section class="match-round-group">
        <h3 class="match-round-heading">${escapeHtml(title)}</h3>
        <div class="match-round-games">${rows}</div>
      </section>`;
    }).join('');
  }

  // Uradna ligaška lestvica se bere iz data/standings.json,
  // da se prikažejo vsi klubi in ne le nasprotniki iz tekem Serdice.
  const standingsBody=document.getElementById('standings-body');
  if(standingsBody){
    const teams=Array.isArray(officialStandings)?officialStandings:[];
    standingsBody.innerHTML=teams.length?teams
      .slice()
      .sort((a,b)=>Number(a.pos||999)-Number(b.pos||999))
      .map((team,index)=>{
        const isSerdica=String(team.team||'').toLowerCase().includes('serdica');
        return `<tr class="${isSerdica?'serdica-row':''}">
          <td>${escapeHtml(team.pos||index+1)}</td>
          <td>${escapeHtml(team.team||'')}</td>
          <td>${escapeHtml(team.played??0)}</td>
          <td>${escapeHtml(team.won??0)}</td>
          <td>${escapeHtml(team.drawn??0)}</td>
          <td>${escapeHtml(team.lost??0)}</td>
          <td>${escapeHtml(team.goals||'')}</td>
          <td>${escapeHtml(team.points??0)}</td>
        </tr>`;
      }).join('')
      : '<tr><td colspan="8">Uradna lestvica trenutno ni na voljo.</td></tr>';
    const note=document.getElementById('standings-note');
    if(note) note.innerHTML='Lestvica povzeta po uradnih podatkih MNZ Murska Sobota za jesenski del sezone 2026/27 (26. 11. 2026). <a href="https://www.mnzveza-ms.si/storage/app/media/2026/statistika_1mnl_26_jesen.pdf" target="_blank" rel="noopener">Uradni pregled MNZ (PDF)</a>.';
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
