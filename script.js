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

  // Statistika zadetkov in kartonov se izračuna iz dogodkov na tekmah.
  const rawPlayers=Array.isArray(r)?r:[];
  const normalizePlayerName=value=>String(value||'').trim().toLocaleLowerCase('sl')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
  const getMatchSeason=match=>{
    if(match.season) return String(match.season).trim();
    const date=String(match.date||'');
    let year=0,month=0;
    const sl=date.match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
    const iso=date.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
    if(sl){month=Number(sl[2]);year=Number(sl[3]);}
    else if(iso){year=Number(iso[1]);month=Number(iso[2]);}
    if(!year||month<1||month>12) return '';
    const startYear=month>=7?year:year-1;
    return `${startYear}/${String(startYear+1).slice(-2)}`;
  };
  const eventStatsByPlayer=new Map();
  const getEventStat=(playerName,season)=>{
    const playerKey=normalizePlayerName(playerName);
    if(!playerKey||!season) return null;
    if(!eventStatsByPlayer.has(playerKey)) eventStatsByPlayer.set(playerKey,new Map());
    const seasons=eventStatsByPlayer.get(playerKey);
    if(!seasons.has(season)) seasons.set(season,{season,goals:0,yellow_cards:0,red_cards:0});
    return seasons.get(season);
  };
  (Array.isArray(matches)?matches:[]).forEach(match=>{
    const season=getMatchSeason(match);
    (Array.isArray(match.scorers)?match.scorers:[]).forEach(item=>{
      const stat=getEventStat(item.player,season);
      if(stat) stat.goals+=1;
    });
    (Array.isArray(match.cards)?match.cards:[]).forEach(item=>{
      const stat=getEventStat(item.player,season);
      if(!stat) return;
      if(String(item.card_type||'').toLocaleLowerCase('sl').includes('rde')) stat.red_cards+=1;
      else if(String(item.card_type||'').toLocaleLowerCase('sl').includes('rum')) stat.yellow_cards+=1;
    });
  });
  const calculatedPlayers=rawPlayers.map(player=>{
    const playerKey=normalizePlayerName(`${player.first_name||''} ${player.last_name||''}`);
    const bySeason=new Map();
    (Array.isArray(player.statistics)?player.statistics:[]).forEach(stat=>{
      const season=String(stat.season||'').trim();
      if(!season) return;
      bySeason.set(season,{
        ...stat,
        season,
        goals:0,
        yellow_cards:0,
        red_cards:0
      });
    });
    const eventSeasons=eventStatsByPlayer.get(playerKey);
    if(eventSeasons){
      eventSeasons.forEach(eventStat=>{
        const current=bySeason.get(eventStat.season)||{
          season:eventStat.season,appearances:0,own_goals:0,
          goals:0,yellow_cards:0,red_cards:0
        };
        current.goals=eventStat.goals;
        current.yellow_cards=eventStat.yellow_cards;
        current.red_cards=eventStat.red_cards;
        bySeason.set(eventStat.season,current);
      });
    }
    return {
      ...player,
      statistics:[...bySeason.values()].sort((a,b)=>String(b.season).localeCompare(String(a.season),'sl'))
    };
  });


  // Skupni profil igralca: enako okno se uporablja na vseh mestih spletne strani.
  const playerDialog=document.getElementById('player-dialog');
  const playerDialogContent=document.getElementById('player-dialog-content');
  const closePlayerDialog=document.getElementById('player-dialog-close');

  const makePlayerStats=(statistics)=>{
    const sorted=(Array.isArray(statistics)?statistics:[])
      .slice()
      .sort((a,b)=>String(b.season||'').localeCompare(String(a.season||''),'sl'));
    if(!sorted.length) return '<p class="stats-empty">Statistika igralca še ni vnesena.</p>';
    return `<div class="player-dialog-table-wrap"><table class="player-dialog-table">
      <thead><tr>
        <th>Sezona</th><th>Tekme</th><th>Zadetki</th><th>Rumeni</th><th>Rdeči</th><th>Avtogoli</th>
      </tr></thead>
      <tbody>${sorted.map(stat=>`<tr>
        <td>${escapeHtml(stat.season||'')}</td>
        <td>${escapeHtml(stat.appearances??0)}</td>
        <td>${escapeHtml(stat.goals??0)}</td>
        <td>${escapeHtml(stat.yellow_cards??0)}</td>
        <td>${escapeHtml(stat.red_cards??0)}</td>
        <td>${escapeHtml(stat.own_goals??0)}</td>
      </tr>`).join('')}</tbody>
    </table></div>`;
  };

  const openPlayerDialog=(player)=>{
    if(!playerDialog||!playerDialogContent||!player) return;
    const name=((player.first_name||'')+' '+(player.last_name||'')).trim();
    const photo=player.photo
      ? `<img src="${escapeHtml(player.photo)}" alt="${escapeHtml(name)}">`
      : '<div class="player-dialog-no-photo">Fotografija ni dodana.</div>';
    playerDialogContent.innerHTML=`
      <div class="player-dialog-layout">
        <div class="player-dialog-photo">${photo}</div>
        <div class="player-dialog-info">
          <p class="player-dialog-kicker">${escapeHtml(player.position||'ČLAN')} · DRES ŠT. ${escapeHtml(player.number||'–')}</p>
          <h2 id="player-dialog-title">${escapeHtml(name)}</h2>
          <h3>Statistika po sezonah</h3>
          ${makePlayerStats(player.statistics)}
        </div>
      </div>`;
    if(!playerDialog.open) playerDialog.showModal();
  };

  const playerProfileLink=(name)=>{
    const playerIndex=calculatedPlayers.findIndex(player=>
      normalizePlayerName(`${player.first_name||''} ${player.last_name||''}`)===normalizePlayerName(name)
    );
    if(playerIndex<0) return escapeHtml(name||'');
    return `<button type="button" class="player-name-button player-inline-link" data-player-index="${playerIndex}" aria-haspopup="dialog">${escapeHtml(name)}</button>`;
  };

  document.addEventListener('click',event=>{
    const button=event.target?.closest?.('.player-name-button');
    if(!button) return;
    const player=calculatedPlayers[Number(button.dataset.playerIndex)];
    if(player) openPlayerDialog(player);
  });
  closePlayerDialog?.addEventListener('click',()=>playerDialog.close());
  playerDialog?.addEventListener('click',event=>{
    if(event.target===playerDialog) playerDialog.close();
  });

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

        let outcome='';
        if(scoreText){
          const score=String(scoreText).split(':').map(Number);
          if(score.length===2&&score.every(Number.isFinite)){
            const isHome=String(match.home||'').toLowerCase().includes('serdica');
            const gf=isHome?score[0]:score[1], ga=isHome?score[1]:score[0];
            outcome=gf>ga?'win':gf===ga?'draw':'loss';
          }
        }

        const eventItems=[];
        (Array.isArray(match.scorers)?match.scorers:[]).forEach(item=>{
          eventItems.push({
            minute:item.minute,
            category:'goal',
            icon:'⚽',
            title:'Zadetek',
            player:item.player,
            team_side:item.team_side,
            note:item.note
          });
        });
        (Array.isArray(match.cards)?match.cards:[]).forEach(item=>{
          const isRed=String(item.card_type||'').toLowerCase().includes('rde');
          eventItems.push({
            minute:item.minute,
            category:isRed?'red-card':'yellow-card',
            icon:isRed?'🟥':'🟨',
            title:item.card_type||'Karton',
            player:item.player,
            team_side:item.team_side
          });
        });
        (Array.isArray(match.events)?match.events:[]).forEach(item=>{
          const eventType=item.event_type||'Dogodek';
          const iconMap={
            'Avtogol':'🥅',
            'Menjava':'🔄',
            'Enajstmetrovka':'⚽',
            'Poškodba':'🩹',
            'Drugo':'📌'
          };
          eventItems.push({
            minute:item.minute,
            category:'other',
            icon:iconMap[eventType]||'📌',
            title:eventType,
            player:item.player,
            team_side:item.team_side,
            note:item.note
          });
        });

        eventItems.sort((a,b)=>{
          const minuteA=a.minute===undefined||a.minute===null||a.minute===''?999:Number(a.minute);
          const minuteB=b.minute===undefined||b.minute===null||b.minute===''?999:Number(b.minute);
          return minuteA-minuteB;
        });

        const eventHtml=eventItems.length
          ? `<ol class="match-event-list">${eventItems.map(item=>{
              const teamName=item.category==='other'?(item.team_side==='home'?match.home:item.team_side==='away'?match.away:''):'';
              const detail=[item.player?playerProfileLink(item.player):'',teamName?escapeHtml(teamName):'',item.note?escapeHtml(item.note):''].filter(Boolean).join(' · ');
              const minute=item.minute!==undefined&&item.minute!==null&&item.minute!==''?`${escapeHtml(item.minute)}'`:'–';
              return `<li class="match-event ${escapeHtml(item.category)}">
                <span class="event-minute">${minute}</span>
                <span class="event-icon" aria-hidden="true">${item.icon}</span>
                <span class="event-description"><strong>${escapeHtml(item.title)}</strong>${detail?`<small>${detail}</small>`:''}</span>
              </li>`;
            }).join('')}</ol>`
          : '<p class="match-events-empty">Dogodki za to tekmo še niso vneseni.</p>';

        return `<details class="match-details">
          <summary class="match-row ${outcome}">
            <span class="match-date">${escapeHtml(match.date||'')}</span>
            <span class="match-teams">${escapeHtml(match.home||'')}<br>${escapeHtml(match.away||'')}</span>
            <strong class="match-score">${escapeHtml(scoreText||'–')}</strong>
            <span class="match-expand" aria-hidden="true">＋</span>
          </summary>
          <div class="match-event-panel">
            <h4>Dogodki na tekmi</h4>
            ${eventHtml}
          </div>
        </details>`;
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
    const players=calculatedPlayers;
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
          ? 'Zadetki se samodejno seštevajo iz strelcev, vnesenih pri posameznih tekmah.'
          : `Za sezono ${escapeHtml(selectedSeason)} še ni vnesenih zadetkov.`;
        return;
      }

      scorersBody.innerHTML=ranking.map((player,index)=>
        `<tr class="${index===0?'top-scorer-row':''}">
          <td>${index+1}</td>
          <td>${playerProfileLink(player.name)}</td>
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
    management.innerHTML=groups.map(([title,people])=>`<article class="management-group"><h3>${escapeHtml(title)}</h3>${people.map(person=>`<div class="management-person"><small>${escapeHtml(person.role||'')}</small><strong>${playerProfileLink(person.name||'')}</strong></div>`).join('')}</article>`).join('');
  }

  const squad=document.getElementById('squad-grid');
  if(squad){
    const players=calculatedPlayers;
    squad.innerHTML=players.length?players.map((player,index)=>{
      const name=((player.first_name||'')+' '+(player.last_name||'')).trim();
      const photo=player.photo
        ? `<img src="${escapeHtml(player.photo)}" alt="${escapeHtml(name)}" loading="lazy" onerror="this.remove()">`
        : '';
      return `<article class="player-card">
        <div class="player-photo">${photo}<span class="player-number">${escapeHtml(player.number||'')}</span></div>
        <div class="player-info">
          <small>${escapeHtml(player.position||'ČLAN')}</small>
          <h3><button type="button" class="player-name-button" data-player-index="${index}" aria-haspopup="dialog">${escapeHtml(name)}</button></h3>
        </div>
      </article>`;
    }).join(''):'<div class="squad-empty">Seznam igralcev trenutno ni na voljo.</div>';

  }
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
document.getElementById('year').textContent=new Date().getFullYear();
const toggle=document.querySelector('.menu-toggle'),nav=document.getElementById('main-nav');
toggle.addEventListener('click',()=>{const open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>nav.classList.remove('open')));

// Spustne rubrike na glavni strani.
function setupSectionAccordions(){
  const sectionIds=['klub','ekipa','zgodovina','vodstvo','rezultati','lestvica','strelci','novice','tekmovanje'];
  sectionIds.forEach(id=>{
    const section=document.getElementById(id);
    const heading=section?.querySelector('.section-head');
    if(!section||!heading) return;

    const parent=heading.parentNode;
    const details=document.createElement('details');
    details.className='page-accordion';
    const summary=document.createElement('summary');
    summary.className=heading.className;
    while(heading.firstChild) summary.appendChild(heading.firstChild);
    details.appendChild(summary);
    parent.insertBefore(details,heading);
    parent.removeChild(heading);
    while(details.nextSibling) details.appendChild(details.nextSibling);

    section.classList.add('accordion-collapsed');
    details.addEventListener('toggle',()=>{
      section.classList.toggle('accordion-collapsed',!details.open);
    });
  });

  // Tudi Kontakt ima zložljiv naslov in vsebino.
  const contact=document.getElementById('kontakt');
  const contactInner=contact?.querySelector('.contact-inner');
  if(contact&&contactInner){
    const heading=contactInner.firstElementChild;
    const info=contactInner.querySelector('.contact-info');
    if(heading&&info){
      const details=document.createElement('details');
      details.className='page-accordion contact-accordion';
      const summary=document.createElement('summary');
      while(heading.firstChild) summary.appendChild(heading.firstChild);
      details.append(summary,info);
      contactInner.replaceChildren(details);
      contact.classList.add('accordion-collapsed');
      details.addEventListener('toggle',()=>{
        contact.classList.toggle('accordion-collapsed',!details.open);
      });
    }
  }

  // Navigacija in notranje povezave samodejno odprejo ciljno rubriko.
  document.querySelectorAll('a[href^="#"]').forEach(link=>{
    link.addEventListener('click',()=>{
      const id=link.getAttribute('href').slice(1);
      const target=document.getElementById(id);
      const accordion=target?.querySelector('.page-accordion');
      if(accordion) accordion.open=true;
    });
  });
}

setupSectionAccordions();
loadContent();
