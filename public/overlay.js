(() => {
const API="https://e1ectr0-console-api.layero.app";
const params=new URLSearchParams(location.search), token=params.get("token");
const root=document.getElementById("root"), card=document.getElementById("alert");
const els={kicker:document.getElementById("kicker"),name:document.getElementById("name"),amount:document.getElementById("amount"),message:document.getElementById("message"),bar:document.getElementById("bar")};
let config={template:"neon",position:"bottom-right",scale:100,duration:6,accent:"#a78bfa",donations:true,chat:true};
let seenDonations=new Set(),seenChat=new Set(),first=true,hideTimer=null;
function safe(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function show(type,item){
 if(type==="donation"&&!config.donations||type==="chat"&&!config.chat)return;
 els.kicker.textContent=type==="donation"?"НОВЫЙ ДОНАТ":"TWITCH CHAT";
 els.name.textContent=item.name||"Зритель";
 els.name.classList.toggle("hidden",type==="chat"&&config.showChatName===false);
 els.amount.textContent=type==="donation"?((item.amount??"")+" "+(item.currency||"RUB")).trim():"";
 els.message.textContent=item.message||"";
 els.message.classList.toggle("hidden",config.showMessage===false);
 els.amount.classList.toggle("hidden",type!=="donation"||config.showAmount===false);
 card.className="alert "+(config.template||"neon");
 card.style.setProperty("--accent",config.accent||"#a78bfa");
 card.style.setProperty("--duration",(config.duration||6)+"s");
 card.style.transform="scale("+((Number(config.scale)||100)/100)+")";
 root.className=config.position||"bottom-right";
 els.bar.style.animation="none";void els.bar.offsetWidth;els.bar.style.animation="countdown "+(config.duration||6)+"s linear forwards";
 card.classList.remove("hidden");
 clearTimeout(hideTimer);hideTimer=setTimeout(()=>card.classList.add("hidden"),(config.duration||6)*1000);
}
async function poll(){
 if(!token){document.title="E1ectr0 Overlay — token missing";return;}
 try{
  const response=await fetch(API+"/api/overlay/public/"+encodeURIComponent(token),{cache:"no-store"});
  if(!response.ok)throw new Error("HTTP "+response.status);
  const data=await response.json();config=data.config||config;
  if(first){seenDonations=new Set((data.donations||[]).map(x=>String(x.id)));seenChat=new Set((data.chat||[]).map(x=>String(x.id||x.time)+":"+String(x.message)));first=false;}
  else{
   const donations=data.donations||[], chats=data.chat||[];
   const newDonation=donations.find(x=>!seenDonations.has(String(x.id)));
   const newChat=chats.find(x=>!seenChat.has(String(x.id||x.time)+":"+String(x.message)));
   donations.forEach(x=>seenDonations.add(String(x.id)));
   chats.forEach(x=>seenChat.add(String(x.id||x.time)+":"+String(x.message)));
   if(newDonation)show("donation",newDonation);else if(newChat)show("chat",newChat);
  }
  if(seenDonations.size>100)seenDonations=new Set([...seenDonations].slice(-50));
  if(seenChat.size>100)seenChat=new Set([...seenChat].slice(-50));
 }catch(e){console.warn("Overlay connection:",e.message);}
}
poll();setInterval(poll,1800);
})();