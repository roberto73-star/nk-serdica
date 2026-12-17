(() => {
  const container=document.getElementById('article-container');
  const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[char]));
  const slugify=value=>String(value||'').normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'').toLowerCase()
    .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
  const safeUrl=value=>{
    const url=String(value||'').trim();
    return /^(https?:\/\/|\/|\.\/|#)/i.test(url)?url:'';
  };
  const inlineMarkdown=value=>{
    let text=escapeHtml(value);
    text=text.replace(/!\[([^\]]*)\]\(([^)]+)\)/g,(whole,alt,url)=>{
      const safe=safeUrl(url);
      return safe?'<img class="article-inline-image" src="'+safe+'" alt="'+alt+'">':alt;
    });
    text=text.replace(/\[([^\]]+)\]\(([^)]+)\)/g,(whole,label,url)=>{
      const safe=safeUrl(url);
      return safe?'<a href="'+safe+'" target="_blank" rel="noopener">'+label+'</a>':label;
    });
    text=text.replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>');
    text=text.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g,'$1<em>$2</em>');
    text=text.replace(/`([^`]+)`/g,'<code>$1</code>');
    return text;
  };
  const renderMarkdown=value=>{
    const lines=String(value||'').replace(/\r/g,'').split('\n');
    const output=[];
    let paragraph=[];
    let listType='';
    let listItems=[];
    const flushParagraph=()=>{
      if(paragraph.length){
        output.push('<p>'+paragraph.map(inlineMarkdown).join('<br>')+'</p>');
        paragraph=[];
      }
    };
    const flushList=()=>{
      if(listType){
        const tag=listType==='ordered'?'ol':'ul';
        output.push('<'+tag+'>'+listItems.map(item=>'<li>'+inlineMarkdown(item)+'</li>').join('')+'</'+tag+'>');
        listType='';
        listItems=[];
      }
    };
    for(const rawLine of lines){
      const line=rawLine.trim();
      if(!line){flushParagraph();flushList();continue;}
      const heading=line.match(/^(#{1,3})\s+(.+)$/);
      if(heading){
        flushParagraph();flushList();
        const level=heading[1].length;
        output.push('<h'+level+'>'+inlineMarkdown(heading[2])+'</h'+level+'>');
        continue;
      }
      if(/^---+$/.test(line)){
        flushParagraph();flushList();output.push('<hr>');continue;
      }
      const unordered=line.match(/^[-*]\s+(.+)$/);
      const ordered=line.match(/^\d+\.\s+(.+)$/);
      if(unordered||ordered){
        flushParagraph();
        const nextType=unordered?'unordered':'ordered';
        if(listType&&listType!==nextType) flushList();
        listType=nextType;
        listItems.push((unordered||ordered)[1]);
        continue;
      }
      if(line.startsWith('>')){
        flushParagraph();flushList();
        output.push('<blockquote>'+inlineMarkdown(line.replace(/^>\s?/,''))+'</blockquote>');
        continue;
      }
      flushList();
      paragraph.push(line);
    }
    flushParagraph();flushList();
    return output.join('\n');
  };
  const formatDate=value=>{
    const match=String(value||'').match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    return match?match[3].padStart(2,'0')+'. '+match[2].padStart(2,'0')+'. '+match[1]:String(value||'');
  };
  const params=new URLSearchParams(window.location.search);
  const requestedSlug=params.get('slug')||'';
  const year=document.getElementById('article-year');
  if(year) year.textContent=new Date().getFullYear();

  fetch('data/news.json',{cache:'no-store'})
    .then(response=>{
      if(!response.ok) throw new Error('Novic trenutno ni mogoče naložiti.');
      return response.json();
    })
    .then(items=>{
      const list=Array.isArray(items)?items:[];
      const item=list.find(entry=>(entry.slug||slugify(entry.title))===requestedSlug);
      if(!item){
        document.title='Novica ni najdena | NK Serdica';
        container.innerHTML='<section class="article-not-found"><p class="eyebrow red-text">NK SERDICA · 1974</p><h1>Novica ni najdena.</h1><p>Članek ne obstaja ali pa je bila povezava spremenjena.</p><a class="btn" href="index.html#novice">NAZAJ NA NOVICE <span>→</span></a></section>';
        return;
      }
      document.title=(item.title||'Novica')+' | NK Serdica';
      const image=item.image
        ? '<img class="article-cover" src="'+escapeHtml(item.image)+'" alt="'+escapeHtml(item.title||'Naslovna fotografija novice')+'">'
        : '';
      const content=item.content||item.body||'';
      const showLead=Boolean(item.summary&&String(item.summary).trim()!==String(content).trim());
      const bodyContent=String(content).trim()?renderMarkdown(content):'<p>'+escapeHtml(item.summary||'Celoten članek še ni dodan.')+'</p>';
      const date=formatDate(item.date);
      container.innerHTML='<article class="full-article">'+
        '<a class="article-back-inline" href="index.html#novice">← VSE NOVICE</a>'+
        '<header class="article-header">'+
          '<p class="article-kicker">'+escapeHtml(item.category||'NOVICE')+(date?' · '+escapeHtml(date):'')+'</p>'+
          '<h1>'+escapeHtml(item.title||'')+'</h1>'+
          (showLead?'<p class="article-lead">'+escapeHtml(item.summary)+'</p>':'')+
        '</header>'+
        (image?'<figure class="article-cover-wrap">'+image+'</figure>':'')+
        '<div class="article-content">'+bodyContent+'</div>'+
        (item.link&&safeUrl(item.link)?'<p class="article-source-link"><a href="'+escapeHtml(safeUrl(item.link))+'" target="_blank" rel="noopener">Dodatna povezava →</a></p>':'')+
        '<div class="article-bottom"><a class="btn" href="index.html#novice">← VSE NOVICE</a><a class="article-top-link" href="#vrh-strani">NA VRH ↑</a></div>'+
      '</article>';
    })
    .catch(error=>{
      console.error(error);
      container.innerHTML='<section class="article-not-found"><h1>Novice trenutno niso dosegljive.</h1><p>Poskusi znova ali se vrni na domačo stran.</p><a class="btn" href="index.html#novice">NAZAJ NA NOVICE <span>→</span></a></section>';
    });
})();
