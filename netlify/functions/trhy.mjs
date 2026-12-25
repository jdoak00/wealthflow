// Wealthflow – denní uzávěrky titulů a kurzů pro hodnotu investic.
// Aplikace volá /api/trhy?trhy=sp500,eurczk&od=2024-01-15 a dostane uzávěrky od daného dne.
// Data bere z Yahoo Finance (bez klíče). Úplnou odpověď drží Netlify hodinu v mezipaměti.
// Nový titul se doplní sem a do seznamu MARKETS v index.html (cur: USD, nebo EUR pro všechny ostatní měny).
const MARKETS={
  sp500:"VUAA.DE",   // Vanguard S&P 500 (Xetra, EUR)
  ai:"XAIX.DE",      // Xtrackers Artificial Intelligence & Big Data (Xetra, EUR)
  india:"NDIA.L",    // iShares MSCI India (Londýn, USD)
  vna:"VNA.DE",      // Vonovia (Xetra, EUR)
  sofi:"SOFI",       // SoFi Technologies (USD)
  nu:"NU",           // Nu Holdings (USD)
  att:"T",           // AT&T (USD)
  csg:"CSG.AS",      // CSG N.V. (Amsterdam, EUR)
  btc:"BTC-EUR",     // Bitcoin (EUR)
  eurczk:"EURCZK=X", // kurz EUR → CZK
  usdczk:"USDCZK=X", // kurz USD → CZK
};
// Burzy, které uvádějí cenu v setinách měny (Londýn v pencích).
const CENTS={GBp:"GBP",ZAc:"ZAR",ILA:"ILS"};
const FX={eurczk:1,usdczk:1};
const HEADERS={headers:{"User-Agent":"Mozilla/5.0"}};

async function closes(symbol,from){
  const p1=Math.floor(from.getTime()/1000),p2=Math.floor(Date.now()/1000);
  const url="https://query1.finance.yahoo.com/v8/finance/chart/"+encodeURIComponent(symbol)+"?interval=1d&period1="+p1+"&period2="+p2;
  const res=await fetch(url,HEADERS);
  if(!res.ok)throw new Error(symbol+" "+res.status);
  const r=(await res.json()).chart.result[0];
  const ts=r.timestamp||[],cl=r.indicators.quote[0].close||[],off=(r.meta&&r.meta.gmtoffset)||0;
  const d=[],c=[];
  // Den obchodu v místním čase burzy (jinak by se v létě kurz posunul o den).
  ts.forEach((t,i)=>{if(cl[i]!=null){d.push(new Date((t+off)*1000).toISOString().slice(0,10));c.push(Math.round(cl[i]*1e6)/1e6);}});
  return {d,c,cur:r.meta&&r.meta.currency};
}

function closeAt(m,date){let i=m.d.length-1;while(i>0&&m.d[i]>date)i--;return m.c[i];}

// Aplikace počítá jen s EUR a USD, ostatní měny se převedou na EUR kurzem daného dne.
async function titleCloses(symbol,from){
  const m=await closes(symbol,from);
  if(!m.c.length)throw new Error(symbol+" bez dat");
  if(CENTS[m.cur]){m.c=m.c.map(x=>x/100);m.cur=CENTS[m.cur];}
  if(m.cur==="EUR"||m.cur==="USD")return m;
  const fx=await closes(m.cur+"EUR=X",from);
  if(!fx.c.length)throw new Error(m.cur+" bez kurzu");
  return {d:m.d,c:m.c.map((x,i)=>Math.round(x*closeAt(fx,m.d[i])*1e6)/1e6),cur:"EUR"};
}

function reply(body,status,cache){
  return new Response(JSON.stringify(body),{status,headers:{
    "Content-Type":"application/json; charset=utf-8",
    ...(cache?{"Netlify-CDN-Cache-Control":"public, max-age=3600, durable"}:{}),
    "Cache-Control":"no-cache",
  }});
}

export default async req=>{
  const q=new URL(req.url).searchParams;
  const ids=(q.get("trhy")||"").split(",").filter(id=>MARKETS[id]);
  // Od zadaného dne (o týden dřív kvůli víkendům a svátkům), nejvýš 15 let zpět.
  let from=new Date((q.get("od")||"")+"T00:00:00Z");
  const min=new Date(Date.now()-15*365*864e5);
  if(isNaN(from)||from<min)from=min;
  from=new Date(from.getTime()-7*864e5);
  const out={};
  await Promise.all(ids.map(async id=>{
    try{out[id]=await (id in FX?closes:titleCloses)(MARKETS[id],from);}catch{}
  }));
  return reply({markets:out},200,ids.every(id=>out[id]));
};

export const config={path:"/api/trhy"};
