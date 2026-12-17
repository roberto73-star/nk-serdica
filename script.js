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

  // Tekme so shranjene v ločenih datotekah po sezonah.
  // Manifest vsebuje poti do vseh sezonskih datotek.
  const readSeasonMatches = async () => {
    const seasonFiles = await readJson('data/match-seasons.json', []);
    if (!Array.isArray(seasonFiles) || !seasonFiles.length) {
      // Združljivost s staro lokacijo za primer nepopolne selitve.
      return await readJson('data/matches.json', []);
    }

    const seasonDocuments = await Promise.all(
      seasonFiles.map(path => readJson(path, null))
    );

    return seasonDocuments.flatMap(document => {
      if (!document || !Array.isArray(document.matches)) return [];
      const season = String(document.season || '').trim();
      return document.matches.map(match => ({
        ...match,
        season: match.season || season
      }));
    });
  };

  const [s,n,r,m,matches,h,officialStandings,gallery,sponsors,archive] = await Promise.all([
    readJson('data/settings.json', {}),
    readJson('data/news.json', []),
    readJson('data/roster.json', []),
    readJson('data/management.json', {}),
    readSeasonMatches(),
    readJson('data/history.json', {}),
    readJson('data/standings.json', []),
    readJson('data/gallery.json', []),
    readJson('data/sponsors.json', []),
    readJson('data/seasons.json', [])
  ]);

  // Naslovno fotografijo prebere iz Nastavitev spletne strani (Pages CMS).
  const heroPhoto = document.querySelector('.hero-photo');
  if (heroPhoto && typeof s.hero_image === 'string' && s.hero_image.trim()) {
    heroPhoto.src = s.hero_image.trim();
  }

  // Statistika zadetkov in kartonov se izračuna iz dogodkov na tekmah.
  const rawPlayers=Array.isArray(r)?r:[];
  const isActivePlayer=player=>player?.active!==false;
  const normalizePlayerName=value=>String(value||'').trim().toLocaleLowerCase('sl')
    .normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
  const getMatchSeason=match=>{
    if(match.season){
      const explicit=String(match.season).trim();
      const fullYear=explicit.match(/^(\d{4})\/(\d{4})$/);
      return fullYear?`${fullYear[1]}/${fullYear[2].slice(-2)}`:explicit;
    }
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
  const getMatchDate=match=>{
    const value=String(match?.date||'').trim();
    const sl=value.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/);
    const iso=value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if(sl) return new Date(Number(sl[3]),Number(sl[2])-1,Number(sl[1]),12);
    if(iso) return new Date(Number(iso[1]),Number(iso[2])-1,Number(iso[3]),12);
    return null;
  };
  const getMatchScore=match=>{
    const home=match?.home_goals,away=match?.away_goals;
    if(home!==undefined&&away!==undefined&&String(home).trim()!==''&&String(away).trim()!==''){
      const homeNumber=Number(home),awayNumber=Number(away);
      return Number.isFinite(homeNumber)&&Number.isFinite(awayNumber)?[homeNumber,awayNumber]:null;
    }
    const score=String(match?.score||'').match(/^(\d+)\s*:\s*(\d+)$/);
    return score?[Number(score[1]),Number(score[2])]:null;
  };
  const matchHasSerdica=match=>String(match?.home||'').toLocaleLowerCase('sl').includes('serdica')
    ||String(match?.away||'').toLocaleLowerCase('sl').includes('serdica');
  const getMatchKey=match=>encodeURIComponent([
    match?.round??'',match?.date??'',match?.home??'',match?.away??''
  ].join('|'));

  const eventStatsByPlayer=new Map();
  const appearanceTrackedSeasons=new Set();
  const isStartingAppearance=appearance=>String(appearance?.status||'').includes('Prva postava');
  const isSubstituteAppearance=appearance=>String(appearance?.status||'').includes('Vstopil s klopi');
  const getMatchAppearances=match=>{
    if(Array.isArray(match.appearances)) return match.appearances;
    const legacy=[
      ...(Array.isArray(match.starting_lineup)?match.starting_lineup.map(entry=>({
        player:typeof entry==='string'?entry:entry?.player,
        status:'🔴 Prva postava'
      })) : []),
      ...(Array.isArray(match.substitutions)?match.substitutions.map(entry=>({
        player:entry?.player_in,
        status:'🟢 Vstopil s klopi',
        replaced_player:entry?.player_out,
        minute:entry?.minute
      })) : [])
    ];
    return legacy;
  };
  const getEventStat=(playerName,season)=>{
    const playerKey=normalizePlayerName(playerName);
    if(!playerKey||!season) return null;
    if(!eventStatsByPlayer.has(playerKey)) eventStatsByPlayer.set(playerKey,new Map());
    const seasons=eventStatsByPlayer.get(playerKey);
    if(!seasons.has(season)) seasons.set(season,{season,appearances:0,goals:0,yellow_cards:0,red_cards:0});
    return seasons.get(season);
  };
  (Array.isArray(matches)?matches:[]).forEach(match=>{
    const season=getMatchSeason(match);
    const appearanceRows=getMatchAppearances(match);
    const hasRecordedAppearanceStatus=appearanceRows.some(entry=>
      isStartingAppearance(entry)||isSubstituteAppearance(entry)||String(entry?.status||'').includes('Ni nastopil')
    );
    if(hasRecordedAppearanceStatus&&season) appearanceTrackedSeasons.add(season);
    const appearedPlayers=new Set();
    appearanceRows.forEach(entry=>{
      if(isStartingAppearance(entry)||isSubstituteAppearance(entry)){
        if(entry?.player) appearedPlayers.add(entry.player);
      }
    });
    appearedPlayers.forEach(name=>{
      const stat=getEventStat(name,season);
      if(stat) stat.appearances+=1;
    });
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
    appearanceTrackedSeasons.forEach(season=>{
      const current=bySeason.get(season)||{
        season,appearances:0,own_goals:0,goals:0,yellow_cards:0,red_cards:0
      };
      current.appearances=eventSeasons?.get(season)?.appearances||0;
      bySeason.set(season,current);
    });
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
          <p class="player-dialog-kicker">${escapeHtml(player.position||'ČLAN')} · DRES ŠT. ${escapeHtml(player.number||'–')} · ${isActivePlayer(player)?'AKTIVEN':'NEAKTIVEN'}</p>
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

  const allMatches=Array.isArray(matches)?matches:[];
  const today=new Date();today.setHours(0,0,0,0);
  const upcomingMatches=allMatches.map(match=>({match,date:getMatchDate(match)}))
    .filter(item=>item.date&&item.date>=today)
    .sort((a,b)=>a.date-b.date);
  const completedMatches=allMatches.map(match=>({match,date:getMatchDate(match),score:getMatchScore(match)}))
    .filter(item=>item.date&&item.date<today&&item.score)
    .sort((a,b)=>b.date-a.date);
  const next=upcomingMatches[0]?.match;
  const last=completedMatches[0]?.match;
  if(next){
    const nextText=`${next.home||'Domači'} – ${next.away||'Gostujoči'} · ${next.date||''}${next.time?' ob '+next.time:''}`;
    set('next-match',nextText);
  } else set('next-match',s.next_match||'Podatki o naslednji tekmi bodo objavljeni.');
  const lastResultLink=document.getElementById('last-result');
  if(last){
    const lastScore=getMatchScore(last);
    set('last-result',`${last.home||''} ${lastScore[0]} : ${lastScore[1]} ${last.away||''}`);
    if(lastResultLink){
      lastResultLink.href='#rezultati';
      lastResultLink.dataset.matchKey=getMatchKey(last);
      lastResultLink.setAttribute('aria-label',`Odpri podrobnosti tekme ${last.home||''} ${lastScore[0]} : ${lastScore[1]} ${last.away||''}`);
    }
  } else {
    set('last-result',s.last_result||'Rezultat zadnje tekme bo objavljen.');
    if(lastResultLink){
      lastResultLink.removeAttribute('href');
      delete lastResultLink.dataset.matchKey;
    }
  }

  const upcomingContainer=document.getElementById('upcoming-matches');
  if(upcomingContainer){
    upcomingContainer.innerHTML=upcomingMatches.length
      ? upcomingMatches.map(({match})=>`<article class="fixture-card">
          <div class="fixture-top"><span>${escapeHtml(match.round?match.round+'. TEKMOVALNI KROG':'PRIHAJAJOČA TEKMA')}</span><strong>${escapeHtml(match.date||'')}</strong></div>
          <div class="fixture-teams"><b>${escapeHtml(match.home||'')}</b><span>VS</span><b>${escapeHtml(match.away||'')}</b></div>
          <div class="fixture-meta">${match.time?`<span>◷ ${escapeHtml(match.time)}</span>`:''}${match.venue?`<span>⌖ ${escapeHtml(match.venue)}</span>`:''}</div>
        </article>`).join('')
      : '<p class="section-empty">Prihodnje tekme še niso vnesene. Ko v Pages CMS dodaš datum, uro in prizorišče, se bodo prikazale tukaj.</p>';
  }

  const email=s.email||'nkserdica1@gmail.com';
  for(const id of ['top-email','contact-email']){
    const el=document.getElementById(id);
    if(el){el.textContent=email;el.href='mailto:'+email}
  }

  // Enaka Facebook povezava v glavi, pri kontaktu in v nogi strani.
  const facebookUrl=String(s.facebook_url||'').trim();
  let validFacebookUrl='';
  try{
    const parsedFacebookUrl=new URL(facebookUrl);
    if(['http:','https:'].includes(parsedFacebookUrl.protocol)) validFacebookUrl=parsedFacebookUrl.href;
  }catch{}
  ['top-facebook','contact-facebook'].forEach(id=>{
    const link=document.getElementById(id);
    if(!link) return;
    if(validFacebookUrl){
      link.href=validFacebookUrl;
      link.hidden=false;
    }else{
      link.hidden=true;
    }
  });

  // Družbena omrežja so nastavljiva v Pages CMS; prazne povezave ostanejo skrite.
  const socialNav=document.getElementById('social-links');
  const socialProfiles=[
    {
      key:'facebook_url',
      label:'Facebook',
      icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 21v-8h2.7l.4-3h-3.1V8.1c0-.9.3-1.5 1.6-1.5h1.7V3.9c-.6-.1-1.4-.2-2.4-.2-2.6 0-4.3 1.6-4.3 4.5V10H7.2v3h2.9v8h3.4z"/></svg>'
    },
    {
      key:'instagram_url',
      label:'Instagram',
      icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.2" y="3.2" width="17.6" height="17.6" rx="5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.1" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="17.8" cy="6.5" r="1.25" fill="currentColor"/></svg>'
    },
    {
      key:'youtube_url',
      label:'YouTube',
      icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M23.2 7.1a3 3 0 0 0-2.1-2.1C19.2 4.5 12 4.5 12 4.5s-7.2 0-9.1.5A3 3 0 0 0 .8 7.1 31 31 0 0 0 .3 12a31 31 0 0 0 .5 4.9 3 3 0 0 0 2.1 2.1c1.9.5 9.1.5 9.1.5s7.2 0 9.1-.5a3 3 0 0 0 2.1-2.1 31 31 0 0 0 .5-4.9 31 31 0 0 0-.5-4.9ZM9.7 15.4V8.6l5.9 3.4-5.9 3.4Z"/></svg>'
    },
    {
      key:'tiktok_url',
      label:'TikTok',
      icon:'<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M16.6 3c.3 2.1 1.5 3.4 3.4 3.5v3.2a8.6 8.6 0 0 1-3.4-.9v6.6a6.4 6.4 0 1 1-6.4-6.4c.4 0 .8 0 1.2.1v3.3a3.1 3.1 0 1 0 2 3V3h3.2Z"/></svg>'
    }
  ];
  if(socialNav){
    socialNav.replaceChildren();
    socialProfiles.forEach(profile=>{
      const raw=String(s[profile.key]||'').trim();
      if(!raw) return;
      let url;
      try{url=new URL(raw)}catch{return}
      if(!['http:','https:'].includes(url.protocol)) return;
      const link=document.createElement('a');
      link.className='social-link';
      link.href=url.href;
      link.target='_blank';
      link.rel='noopener noreferrer';
      link.setAttribute('aria-label',profile.label);
      link.title=profile.label;
      link.innerHTML=profile.icon;
      socialNav.appendChild(link);
    });
    socialNav.hidden=socialNav.children.length===0;
  }

  const grid=document.getElementById('news-grid');
  const newsCarousel=document.getElementById('news-carousel');
  const newsDots=document.getElementById('news-dots');
  const newsPrev=document.getElementById('news-prev');
  const newsNext=document.getElementById('news-next');
  if(grid&&newsCarousel){
    const newsItems=(Array.isArray(n)?n:[])
      .filter(item=>item&&item.title)
      .slice()
      .sort((a,b)=>{
        const dateA=Date.parse(a.date||'')||0;
        const dateB=Date.parse(b.date||'')||0;
        return dateB-dateA;
      })
      .slice(0,5);
    let newsIndex=0;
    let newsTimer=null;

    const formatNewsDate=value=>{
      const match=String(value||'').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      return match? `${match[3].padStart(2,'0')}. ${match[2].padStart(2,'0')}. ${match[1]}` : String(value||'');
    };
    const stopNewsTimer=()=>{
      if(newsTimer){clearInterval(newsTimer);newsTimer=null;}
    };
    const startNewsTimer=()=>{
      stopNewsTimer();
      if(newsItems.length>1&&!newsCarousel.matches(':hover')&&!newsCarousel.contains(document.activeElement)&&!document.hidden){
        newsTimer=setInterval(()=>showNews(newsIndex+1),6500);
      }
    };
    const showNews=index=>{
      if(!newsItems.length) return;
      newsIndex=(index+newsItems.length)%newsItems.length;
      const item=newsItems[newsIndex];
      const image=item.image
        ? `<img class="news-cover-image" src="${escapeHtml(item.image)}" alt="${escapeHtml(item.title||'Naslovna fotografija novice')}" loading="${newsIndex===0?'eager':'lazy'}">`
        : '<div class="news-placeholder">NK SERDICA</div>';
      const slug=String(item.slug||'').trim()||String(item.title||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
      const articleUrl=`novica.html?slug=${encodeURIComponent(slug)}`;
      grid.innerHTML=`<article class="news-card">
        <a class="news-image news-image-link" href="${escapeHtml(articleUrl)}" aria-label="Odpri članek: ${escapeHtml(item.title||'')}">${image}<span class="news-image-mark">NK SERDICA · 1974</span></a>
        <div class="news-body">
          <span class="news-meta">${escapeHtml(item.category||'NOVICE')}${item.date?` · ${escapeHtml(formatNewsDate(item.date))}`:''}</span>
          <h3><a class="news-title-link" href="${escapeHtml(articleUrl)}">${escapeHtml(item.title||'')}</a></h3>
          ${item.summary?`<p>${escapeHtml(item.summary)}</p>`:''}
          <a class="news-read-more" href="${escapeHtml(articleUrl)}">PREBERI VEČ <span>→</span></a>
        </div>
      </article>`;
      if(newsDots){
        [...newsDots.children].forEach((dot,dotIndex)=>{
          dot.classList.toggle('active',dotIndex===newsIndex);
          dot.setAttribute('aria-current',dotIndex===newsIndex?'true':'false');
        });
      }
      startNewsTimer();
    };

    if(newsItems.length){
      if(newsDots){
        newsDots.innerHTML=newsItems.map((item,index)=>
          `<button type="button" class="news-dot${index===0?' active':''}" data-news-index="${index}" aria-label="Prikaži novico: ${escapeHtml(item.title)}" aria-current="${index===0?'true':'false'}"></button>`
        ).join('');
        newsDots.addEventListener('click',event=>{
          const dot=event.target.closest('.news-dot');
          if(dot){showNews(Number(dot.dataset.newsIndex));}
        });
      }
      newsPrev?.addEventListener('click',()=>showNews(newsIndex-1));
      newsNext?.addEventListener('click',()=>showNews(newsIndex+1));
      newsCarousel.addEventListener('mouseenter',stopNewsTimer);
      newsCarousel.addEventListener('mouseleave',startNewsTimer);
      newsCarousel.addEventListener('focusin',stopNewsTimer);
      newsCarousel.addEventListener('focusout',()=>{
        if(!newsCarousel.contains(document.activeElement)) startNewsTimer();
      });
      document.addEventListener('visibilitychange',()=>{
        if(document.hidden) stopNewsTimer();
        else startNewsTimer();
      });
      showNews(0);
    }else{
      grid.innerHTML='<article class="news-card"><div class="news-placeholder">NK SERDICA</div><div class="news-body"><span>IZ KLUBA</span><h3>Novice pripravljamo.</h3><p>Nove novice bodo kmalu objavljene.</p></div></article>';
      if(newsDots) newsDots.innerHTML='';
      if(newsPrev) newsPrev.hidden=true;
      if(newsNext) newsNext.hidden=true;
    }
    if(newsItems.length<=1){
      if(newsPrev) newsPrev.hidden=true;
      if(newsNext) newsNext.hidden=true;
    }
  }

  // Galerija fotografij in povezave do albumov Google Photos.
  const galleryGrid=document.getElementById('gallery-grid');
  const galleryDialog=document.getElementById('gallery-dialog');
  const galleryDialogImage=document.getElementById('gallery-dialog-image');
  const galleryDialogCaption=document.getElementById('gallery-dialog-caption');
  const galleryClose=document.getElementById('gallery-dialog-close');
  const galleryItems=Array.isArray(gallery)?gallery.filter(item=>item&&(item.image||item.google_photos_url)):[];

  const getSafeAlbumUrl=value=>{
    const raw=String(value||'').trim();
    if(!raw) return '';
    try{
      const url=new URL(raw);
      return ['https:','http:'].includes(url.protocol)?url.href:'';
    }catch{
      return '';
    }
  };

  if(galleryGrid){
    galleryGrid.innerHTML=galleryItems.length?galleryItems.map((item,index)=>{
      const albumUrl=getSafeAlbumUrl(item.google_photos_url);
      const title=escapeHtml(item.title||'NK Serdica');
      const imageMarkup=item.image
        ? `<span class="gallery-image-wrap"><img src="${escapeHtml(item.image)}" alt="${title}" loading="lazy"></span>`
        : '<span class="gallery-image-wrap gallery-image-empty" aria-hidden="true"><span>NK</span></span>';
      const caption=`<span class="gallery-caption"><strong>${title}</strong><small>${escapeHtml([item.category,item.date].filter(Boolean).join(' · '))}</small>${item.description&&albumUrl?`<span class="gallery-album-description">${escapeHtml(item.description)}</span>`:''}</span>`;

      if(albumUrl){
        return `<a class="gallery-card gallery-album-card" href="${escapeHtml(albumUrl)}" target="_blank" rel="noopener noreferrer" aria-label="Odpri album ${title} v Google Photos">
          ${imageMarkup}
          ${caption}
          <span class="gallery-album-open">ODPRI ALBUM <span aria-hidden="true">↗</span></span>
        </a>`;
      }

      return `<button type="button" class="gallery-card gallery-photo-card" data-gallery-index="${index}">
        ${imageMarkup}
        ${caption}
      </button>`;
    }).join(''):'<p class="section-empty">Fotografije in povezave do albumov dodajaj v Pages CMS v rubriki Fotogalerija in albumi.</p>';

    galleryGrid.addEventListener('click',event=>{
      const button=event.target.closest('.gallery-photo-card');
      if(!button||!galleryDialog||!galleryDialogImage) return;
      const item=galleryItems[Number(button.dataset.galleryIndex)];
      if(!item||!item.image) return;
      galleryDialogImage.src=item.image;
      galleryDialogImage.alt=item.title||'Fotografija NK Serdica';
      if(galleryDialogCaption) galleryDialogCaption.textContent=[item.title,item.description].filter(Boolean).join(' — ');
      galleryDialog.showModal();
    });
  }
  galleryClose?.addEventListener('click',()=>galleryDialog.close());
  galleryDialog?.addEventListener('click',event=>{
    if(event.target===galleryDialog) galleryDialog.close();
  });

  // Pokrovitelji in partnerji.
  const sponsorsGrid=document.getElementById('sponsors-grid');
  if(sponsorsGrid){
    const sponsorItems=(Array.isArray(sponsors)?sponsors:[])
      .filter(item=>item&&item.name)
      .sort((a,b)=>Number(a.order||999)-Number(b.order||999));
    sponsorsGrid.innerHTML=sponsorItems.length?sponsorItems.map(item=>{
      const website=String(item.website||'').trim();
      const safeWebsite=/^https?:\/\//i.test(website)?website:'';
      const logo=item.logo?`<img src="${escapeHtml(item.logo)}" alt="${escapeHtml(item.name)}" loading="lazy">`:`<span class="sponsor-initial">${escapeHtml(item.name.slice(0,2).toUpperCase())}</span>`;
      const card=`<article class="sponsor-card">${safeWebsite?`<a class="sponsor-logo" href="${escapeHtml(safeWebsite)}" target="_blank" rel="noopener">${logo}</a>`:`<div class="sponsor-logo">${logo}</div>`}<h3>${escapeHtml(item.name)}</h3>${item.category?`<small>${escapeHtml(item.category)}</small>`:''}${item.description?`<p>${escapeHtml(item.description)}</p>`:''}</article>`;
      return card;
    }).join(''):'<p class="section-empty">Pokrovitelji še niso vneseni. Logotipe in povezave dodaj v Pages CMS v rubriki Pokrovitelji in partnerji.</p>';
  }

  // Arhiv preteklih sezon.
  const archiveGrid=document.getElementById('season-archive');
  if(archiveGrid){
    const seasons=Array.isArray(archive)?archive.slice().sort((a,b)=>Number(b.year||0)-Number(a.year||0)):[];
    archiveGrid.innerHTML=seasons.length?seasons.map(season=>{
      const archivedMatches=Array.isArray(season.matches)?season.matches:[];
      const scorers=Array.isArray(season.top_scorers)?season.top_scorers:[];
      const matchesHtml=archivedMatches.length?`<div class="archive-table-wrap"><table class="archive-table"><thead><tr><th>Datum</th><th>Tekma</th><th>Rezultat</th></tr></thead><tbody>${archivedMatches.map(match=>`<tr><td>${escapeHtml(match.date||'')}</td><td>${escapeHtml(match.home||'')} – ${escapeHtml(match.away||'')}</td><td>${escapeHtml(match.score||'')}</td></tr>`).join('')}</tbody></table></div>`:'<p class="archive-empty">Podrobni rezultati te sezone še niso vneseni.</p>';
      const scorersHtml=scorers.length?`<ul class="archive-scorers">${scorers.slice().sort((a,b)=>Number(b.goals||0)-Number(a.goals||0)).map(item=>`<li><span>${escapeHtml(item.player||'')}</span><strong>${escapeHtml(item.goals??0)}</strong></li>`).join('')}</ul>`:'';
      return `<article class="archive-card">
        <div class="archive-year">${escapeHtml(season.year||'')}</div>
        <p class="archive-competition">${escapeHtml(season.competition||'')}</p>
        <h3>${escapeHtml(season.achievement||'Arhiv sezone')}</h3>
        ${season.description?`<p class="archive-description">${escapeHtml(season.description)}</p>`:''}
        <details class="archive-details"><summary>Podrobnosti sezone</summary>${matchesHtml}${scorersHtml?`<h4>Najboljši strelci</h4>${scorersHtml}`:''}</details>
      </article>`;
    }).join(''):'<p class="section-empty">Arhiv sezon še ni vnesen.</p>';
  }

  const matchesList=document.getElementById('matches-list');
  if(matchesList&&Array.isArray(matches)){
    const groupedSeasons=new Map();
    matches.forEach(match=>{
      const season=getMatchSeason(match)||'Brez sezone';
      if(!groupedSeasons.has(season)) groupedSeasons.set(season,new Map());
      const rounds=groupedSeasons.get(season);
      const roundNumber=Number(match.round);
      const roundKey=Number.isFinite(roundNumber)&&roundNumber>0?roundNumber:'other';
      if(!rounds.has(roundKey)) rounds.set(roundKey,[]);
      rounds.get(roundKey).push(match);
    });

    const orderedSeasons=[...groupedSeasons.entries()].sort((a,b)=>{
      const yearA=Number(String(a[0]).match(/\d{4}/)?.[0]||0);
      const yearB=Number(String(b[0]).match(/\d{4}/)?.[0]||0);
      return yearB-yearA||String(b[0]).localeCompare(String(a[0]),'sl');
    });

    matchesList.innerHTML=orderedSeasons.map(([season,rounds],seasonIndex)=>{
      const orderedRounds=[...rounds.entries()].sort((a,b)=>{
        if(a[0]==='other') return 1;
        if(b[0]==='other') return -1;
        return Number(b[0])-Number(a[0]);
      });
      const roundHtml=orderedRounds.map(([round,roundMatches])=>{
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
        const appearanceRows=getMatchAppearances(match);
        const startingPlayers=appearanceRows
          .filter(isStartingAppearance)
          .filter(item=>item.player)
          .slice()
          .sort((a,b)=>Number(b.goalkeeper===true)-Number(a.goalkeeper===true));
        if(startingPlayers.length){
          eventItems.push({
            sortOrder:-1,
            displayMinute:'ZAČETEK',
            category:'starting-lineup',
            icon:'🔴',
            title:`Začetna enajsterica (${startingPlayers.length})`,
            players:startingPlayers.map(item=>({
              name:item.player,
              goalkeeper:item.goalkeeper===true,
              captain:item.captain===true
            }))
          });
        }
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
        getMatchAppearances(match).filter(isSubstituteAppearance).forEach(item=>{
          eventItems.push({
            minute:item.minute,
            category:'substitution',
            icon:'🟢',
            title:'Menjava',
            player:item.player,
            note:item.replaced_player?`Vstopil namesto ${item.replaced_player}`:'Vstopil v igro'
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
          const minuteA=a.sortOrder!==undefined?a.sortOrder:(a.minute===undefined||a.minute===null||a.minute===''?999:Number(a.minute));
          const minuteB=b.sortOrder!==undefined?b.sortOrder:(b.minute===undefined||b.minute===null||b.minute===''?999:Number(b.minute));
          return minuteA-minuteB;
        });

        const eventHtml=eventItems.length
          ? `<ol class="match-event-list">${eventItems.map(item=>{
              const teamName=item.category==='other'?(item.team_side==='home'?match.home:item.team_side==='away'?match.away:''):'';
              const playerDetails=Array.isArray(item.players)
                ? item.players.map(entry=>{
                    const player=typeof entry==='string'?{name:entry}:entry;
                    const name=player?.name||'';
                    if(!name) return '';
                    const badges=[
                      player.goalkeeper?'<span class="lineup-player-badge goalkeeper-badge" title="Vratar">VR</span>':'',
                      player.captain?'<span class="lineup-player-badge captain-badge" title="Kapetan">K</span>':''
                    ].filter(Boolean).join('');
                    return playerProfileLink(name)+(badges?' <span class="lineup-player-badges">'+badges+'</span>':'');
                  }).filter(Boolean).join(' · ')
                : (item.player?playerProfileLink(item.player):'');
              const detail=[playerDetails,teamName?escapeHtml(teamName):'',item.note?escapeHtml(item.note):''].filter(Boolean).join(' · ');
              const minute=item.displayMinute||(
                item.minute!==undefined&&item.minute!==null&&item.minute!==''?`${escapeHtml(item.minute)}'`:'–'
              );
              return `<li class="match-event ${escapeHtml(item.category)}">
                <span class="event-minute">${minute}</span>
                <span class="event-icon" aria-hidden="true">${item.icon}</span>
                <span class="event-description"><strong>${escapeHtml(item.title)}</strong>${detail?`<small>${detail}</small>`:''}</span>
              </li>`;
            }).join('')}</ol>`
          : '<p class="match-events-empty">Dogodki za to tekmo še niso vneseni.</p>';

        return `<details class="match-details" data-match-key="${getMatchKey(match)}">
          <summary class="match-row ${outcome}">
            <span class="match-date">${escapeHtml(match.date||'')}</span>
            <span class="match-teams">${escapeHtml(match.home||'')}<br>${escapeHtml(match.away||'')}</span>
            <strong class="match-score">${escapeHtml(scoreText||'–')}</strong>
            <span class="match-expand" aria-hidden="true">＋</span>
          </summary>
          <div class="match-event-panel">
            <h4>Dogodki tekme in nastopi igralcev</h4>
            ${eventHtml}
          </div>
        </details>`;
      }).join('');

      return `<section class="match-round-group">
        <h3 class="match-round-heading">${escapeHtml(title)}</h3>
        <div class="match-round-games">${rows}</div>
      </section>`;
      }).join('');
      return `<details class="match-season-group"${seasonIndex===0?' open':''}>
        <summary class="match-season-heading">SEZONA ${escapeHtml(season)}</summary>
        <div class="match-season-content">${roundHtml}</div>
      </details>`;
    }).join('');
  }

  // Klik na zadnji rezultat odpre prav tisto tekmo in njene dogodke.
  if(lastResultLink){
    lastResultLink.addEventListener('click',event=>{
      const matchKey=lastResultLink.dataset.matchKey;
      if(!matchKey) return;
      const matchDetails=[...document.querySelectorAll('#matches-list .match-details')]
        .find(details=>details.dataset.matchKey===matchKey);
      if(!matchDetails) return;
      event.preventDefault();
      const resultsSection=document.getElementById('rezultati');
      const resultsAccordion=resultsSection?.querySelector('.page-accordion');
      if(resultsAccordion) resultsAccordion.open=true;
      matchDetails.open=true;
      window.location.hash='rezultati';
      window.setTimeout(()=>{
        matchDetails.scrollIntoView({behavior:'smooth',block:'center'});
      },120);
    });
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

  // Klubska statistika po sezonah, izračunana iz vnesenih tekem in dogodkov.
  const teamStatsSeason=document.getElementById('team-stats-season');
  const clubStatsGrid=document.getElementById('club-stats-grid');
  if(teamStatsSeason&&clubStatsGrid){
    const seasons=[...new Set(allMatches.map(getMatchSeason).filter(Boolean))]
      .sort((a,b)=>b.localeCompare(a,'sl'));
    teamStatsSeason.innerHTML='<option value="all">Vse sezone</option>'+seasons.map(season=>
      `<option value="${escapeHtml(season)}">${escapeHtml(season)}</option>`
    ).join('');
    teamStatsSeason.value=seasons[0]||'all';
    const renderTeamStats=()=>{
      const selected=teamStatsSeason.value;
      const filtered=allMatches.filter(match=>selected==='all'||getMatchSeason(match)===selected);
      const played=filtered.map(match=>({match,score:getMatchScore(match)})).filter(item=>item.score&&matchHasSerdica(item.match));
      let wins=0,draws=0,losses=0,goalsFor=0,goalsAgainst=0;
      played.forEach(({match,score})=>{
        const isHome=String(match.home||'').toLocaleLowerCase('sl').includes('serdica');
        const gf=isHome?score[0]:score[1],ga=isHome?score[1]:score[0];
        goalsFor+=gf;goalsAgainst+=ga;
        if(gf>ga) wins++; else if(gf===ga) draws++; else losses++;
      });
      const yellow=filtered.reduce((sum,match)=>sum+(match.cards||[]).filter(card=>String(card.card_type||'').toLocaleLowerCase('sl').includes('rum')).length,0);
      const red=filtered.reduce((sum,match)=>sum+(match.cards||[]).filter(card=>String(card.card_type||'').toLocaleLowerCase('sl').includes('rde')).length,0);
      const points=wins*3+draws;
      const metrics=[
        ['Odigrane tekme',played.length],
        ['Zmage',wins],
        ['Neodločeno',draws],
        ['Porazi',losses],
        ['Točke',points],
        ['Doseženi goli',goalsFor],
        ['Prejeti goli',goalsAgainst],
        ['Vneseni rumeni',yellow],
        ['Vneseni rdeči',red]
      ];
      clubStatsGrid.innerHTML=metrics.map(([label,value])=>`<article class="club-stat-card"><small>${escapeHtml(label)}</small><strong>${escapeHtml(value)}</strong></article>`).join('');
    };
    teamStatsSeason.addEventListener('change',renderTeamStats);
    renderTeamStats();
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
  // Na javni strani so predstavljeni samo aktivni igralci.
  // Neaktivni ostanejo v interni bazi in v zgodovinskih dogodkih/statistiki.
  const activeRoster=calculatedPlayers.filter(isActivePlayer);
  const renderActivePlayerCards=players=>players.map(player=>{
    const index=calculatedPlayers.indexOf(player);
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
  }).join('');
  if(squad){
    squad.innerHTML=activeRoster.length?renderActivePlayerCards(activeRoster)
      :'<div class="squad-empty">Trenutno ni aktivnih igralcev.</div>';
  }
}
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
document.getElementById('year').textContent=new Date().getFullYear();
const toggle=document.querySelector('.menu-toggle'),nav=document.getElementById('main-nav');
toggle.addEventListener('click',()=>{const open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));});
nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>nav.classList.remove('open')));

// Spustne rubrike na glavni strani.
function setupSectionAccordions(){
  const sectionIds=['novice','klub','ekipa','koledar','vodstvo','rezultati','lestvica','strelci','statistika','galerija','arhiv','tekmovanje'];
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

    const topLink=document.createElement('a');
    topLink.className='section-top-link';
    topLink.href='#vrh-strani';
    topLink.textContent='↑';
    topLink.setAttribute('aria-label','Na vrh strani');
    topLink.title='Na vrh strani';
    const headingRow=document.createElement('div');
    headingRow.className='section-heading-row';
    parent.insertBefore(headingRow,details);
    headingRow.append(details,topLink);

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
      contactInner.classList.add('section-heading-row');
      const details=document.createElement('details');
      details.className='page-accordion contact-accordion';
      const summary=document.createElement('summary');
      while(heading.firstChild) summary.appendChild(heading.firstChild);
      details.append(summary,info);
      const topLink=document.createElement('a');
      topLink.className='section-top-link';
      topLink.href='#vrh-strani';
      topLink.textContent='↑';
      topLink.setAttribute('aria-label','Na vrh strani');
      topLink.title='Na vrh strani';
      contactInner.replaceChildren(details,topLink);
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


function setupHolidayEffects(){
  const toggle=document.getElementById('holiday-toggle');
  const snow=document.getElementById('holiday-snow');
  if(!toggle||!snow) return;

  const flakes=document.createDocumentFragment();
  for(let i=0;i<32;i++){
    const flake=document.createElement('span');
    flake.className='holiday-snowflake';
    flake.textContent=i%4===0?'❄':'•';
    flake.style.left=((i*37)%100)+'%';
    flake.style.animationDuration=(9+(i%9)*1.25)+'s';
    flake.style.animationDelay=(-(i%13)*1.35)+'s';
    flake.style.fontSize=(8+(i%5)*3)+'px';
    flake.style.opacity=String(.38+(i%5)*.12);
    flakes.appendChild(flake);
  }
  snow.replaceChildren(flakes);

  let enabled=true;
  try{
    const saved=window.localStorage.getItem('nk-serdica-holiday-mode');
    if(saved==='off') enabled=false;
    if(saved==='on') enabled=true;
  }catch(error){ /* Nastavitve ostanejo uporabne tudi brez localStorage. */ }

  const applyHolidayMode=()=>{
    document.body.classList.toggle('holiday-mode',enabled);
    toggle.setAttribute('aria-pressed',String(enabled));
    toggle.setAttribute('aria-label',enabled?'Izklopi praznično vzdušje':'Vklopi praznično vzdušje');
    const state=toggle.querySelector('.holiday-toggle-state');
    if(state) state.textContent=enabled?'VKLOPLJENO':'IZKLOPLJENO';
    try{
      window.localStorage.setItem('nk-serdica-holiday-mode',enabled?'on':'off');
    }catch(error){ /* Stran deluje tudi, če brskalnik ne dovoli shranjevanja. */ }
  };

  toggle.addEventListener('click',()=>{
    enabled=!enabled;
    applyHolidayMode();
  });
  applyHolidayMode();
}

setupSectionAccordions();
setupHolidayEffects();
loadContent();
