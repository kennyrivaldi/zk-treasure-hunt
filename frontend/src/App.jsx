import { useState, useEffect } from "react";
import useProver from "./hooks/useProver";

const INITIAL_POT = 10;
const SVG_W = 900;
const SVG_H = 700;
const CX = 370;
const CY = 260;

const ISLAND_OUTER = [
  [135,15],[213,-11],[304,-18],[395,-8],[473,9],[538,41],[564,93],
  [577,158],[571,223],[558,288],[538,340],[506,386],[460,415],
  [408,428],[356,434],[304,431],[252,425],[200,408],[155,379],
  [116,337],[93,285],[83,223],[86,155],[99,90],[135,15]
];
const ISLAND_INNER = [
  [174,54],[239,31],[317,25],[408,36],[473,67],[509,116],
  [519,171],[512,233],[496,288],[470,330],[431,358],[385,371],
  [337,375],[288,371],[242,356],[204,327],[181,285],[168,233],
  [164,174],[171,116],[174,54]
];

const DIG_SPOTS = [
  {id:"A",x:239,y:106},{id:"B",x:304,y:87},{id:"C",x:369,y:100},
  {id:"D",x:434,y:119},{id:"E",x:220,y:165},{id:"F",x:285,y:152},
  {id:"G",x:350,y:142},{id:"H",x:415,y:148},{id:"I",x:473,y:158},
  {id:"J",x:203,y:220},{id:"K",x:262,y:207},{id:"L",x:324,y:197},
  {id:"M",x:385,y:204},{id:"N",x:444,y:213},{id:"O",x:493,y:230},
  {id:"P",x:220,y:275},{id:"Q",x:281,y:265},{id:"R",x:340,y:256},
  {id:"S",x:400,y:262},{id:"T",x:457,y:272},{id:"U",x:242,y:327},
  {id:"V",x:301,y:317},{id:"W2",x:361,y:311},{id:"X2",x:416,y:321},
  {id:"Y",x:265,y:376},{id:"Z",x:324,y:366},{id:"Z2",x:379,y:373},
];

// No extra emoji decorations; island art itself has details
const DECOR = [];

function randomSecret(){return DIG_SPOTS[Math.floor(Math.random()*DIG_SPOTS.length)];}
function getDist(a,b){return Math.abs(DIG_SPOTS.findIndex(d=>d.id===a.id)-DIG_SPOTS.findIndex(d=>d.id===b.id));}
function getHint(d){
  if(d===0)  return {label:"TREASURE!",emoji:"💰",color:"#FFD700"};
  if(d<=3)  return {label:"SCORCHING HOT!",emoji:"🗑️",color:"#ff4400"};
  if(d<=7)  return {label:"WARM!",emoji:"🗑️",color:"#ffaa00"};
  if(d<=12) return {label:"COLD!",emoji:"🗑️",color:"#00aaff"};
  return {label:"FREEZING!",emoji:"🗑️",color:"#aaddff"};
}

function catmullRom(pts,tension=0.5){
  const p=[...pts.slice(-2),...pts,...pts.slice(0,3)];
  let d="";
  for(let i=2;i<p.length-2;i++){
    const p0=p[i-1],p1=p[i],p2=p[i+1],p3=p[i+2]||p[i+1];
    if(i===2) d+=`M${p1[0]},${p1[1]} `;
    d+=`C${p1[0]+(p2[0]-p0[0])*tension/3},${p1[1]+(p2[1]-p0[1])*tension/3} ${p2[0]-(p3[0]-p1[0])*tension/3},${p2[1]-(p3[1]-p1[1])*tension/3} ${p2[0]},${p2[1]} `;
  }
  return d+"Z";
}

const FOAM_SPOTS = Array.from({length:28},(_,i)=>{
  const a=(i/28)*Math.PI*2;
  return {a, rx:235+Math.sin(i*5)*18, ry:218+Math.cos(i*3)*18, phase:i*1.7};
});

export default function App(){
  const [secret]=useState(randomSecret);
  const [digs,setDigs]=useState({});
  const [pot,setPot]=useState(INITIAL_POT);
  const [log,setLog]=useState([]);
  const [proving,setProving]=useState(false);
  const [provingId,setProvingId]=useState(null);
  const [won,setWon]=useState(false);
  const [proofPct,setProofPct]=useState(0);
  const [hoverId,setHoverId]=useState(null);
  const [tick,setTick]=useState(0);

  useEffect(()=>{
    const iv=setInterval(()=>setTick(t=>t+1),60);
    return ()=>clearInterval(iv);
  },[]);

  useEffect(()=>{
    if(!proving){setProofPct(0);return;}
    const start=Date.now();
    const iv=setInterval(()=>{
      const p=Math.min(100,((Date.now()-start)/2000)*100);
      setProofPct(p);
      if(p>=100) clearInterval(iv);
    },30);
    return ()=>clearInterval(iv);
  },[proving]);

  const secretIndex = DIG_SPOTS.findIndex((d) => d.id === secret.id);
  const { ready: proverReady, loading: proverLoading, error: proverError, proveDistance } = useProver(secretIndex);

  async function handleDig(spot){
    if(digs[spot.id]||proving||won) return;
    setProving(true);
    setProvingId(spot.id);
    try{
      const guessIndex = DIG_SPOTS.findIndex((d) => d.id === spot.id);
      const { distance } = await proveDistance(guessIndex);
      const hint=getHint(distance);
      setDigs(prev=>({...prev,[spot.id]:{distance,hint}}));
      setPot(p=>p+1);
      setLog(l=>[`${hint.emoji} ${hint.label} (${distance} away)`,...l].slice(0,6));
      if(distance===0) setTimeout(()=>setWon(true),800);
    }catch(err){
      const msg = err instanceof Error ? err.message : String(err);
      setLog(l=>[`❌ ZK PROOF ERROR: ${msg}`,...l].slice(0,6));
    }finally{
      setProving(false);
      setProvingId(null);
    }
  }

  const outerPath=catmullRom(ISLAND_OUTER,0.4);
  const innerPath=catmullRom(ISLAND_INNER,0.4);
  const t=tick*0.06;

  return (
    <div style={{minHeight:"100vh",height:"100vh",background:"#1870AA",fontFamily:"'Press Start 2P',monospace",overflow:"hidden",position:"relative"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Press+Start+2P&display=swap');
        *{box-sizing:border-box;margin:0;padding:0;}
        @keyframes wave1{from{transform:translateX(0)}to{transform:translateX(-48px)}}
        @keyframes wave2{from{transform:translateX(0)}to{transform:translateX(36px)}}
        @keyframes wave3{from{transform:translateX(0)}to{transform:translateX(-28px)}}
        @keyframes wave4{from{transform:translateX(0)}to{transform:translateX(20px)}}
        @keyframes wave5{from{transform:translateX(0)}to{transform:translateX(-16px)}}
        @keyframes cloudDrift{from{transform:translateX(-250px)}to{transform:translateX(calc(100vw + 250px))}}
        @keyframes bobSun{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
        @keyframes shipRock{0%,100%{transform:rotate(-3deg) translateY(0)}50%{transform:rotate(3deg) translateY(-6px)}}
        @keyframes spinGear{from{transform:rotate(0deg)}to{transform:rotate(360deg)}}
        @keyframes winFloat{0%,100%{transform:translateY(0) scale(1)}50%{transform:translateY(-14px) scale(1.06)}}
        .dig-spot{cursor:crosshair;transition:all .12s;}
        .dig-spot:hover{filter:brightness(1.4) drop-shadow(0 0 8px rgba(255,220,100,.8));}
        .dig-spot.dug{cursor:default;}
        .dig-spot.dug:hover{filter:none;}
      `}</style>

      {/* ═══ SKY ELEMENTS ═══ */}
      <div style={{position:"fixed",top:16,left:40,fontSize:52,animation:"bobSun 4s ease-in-out infinite",filter:"drop-shadow(0 0 24px #ffe066)",pointerEvents:"none",zIndex:2}}>☀️</div>
      {[{y:20,d:"22s",del:"0s",s:48,o:.92},{y:50,d:"30s",del:"-10s",s:38,o:.8},{y:10,d:"35s",del:"-18s",s:44,o:.85},{y:65,d:"28s",del:"-6s",s:32,o:.7},{y:35,d:"40s",del:"-25s",s:28,o:.6}].map((c,i)=>
        <div key={i} style={{position:"fixed",top:c.y,fontSize:c.s,opacity:c.o,animation:`cloudDrift ${c.d} linear infinite`,animationDelay:c.del,pointerEvents:"none",zIndex:2,filter:"drop-shadow(2px 4px 6px rgba(0,0,0,.12))"}}>☁️</div>
      )}
      <div style={{position:"fixed",bottom:30,right:20,fontSize:56,animation:"shipRock 5s ease-in-out infinite",pointerEvents:"none",zIndex:2,filter:"drop-shadow(2px 4px 8px rgba(0,0,0,.4))"}}>⛵</div>
      <div style={{position:"fixed",top:14,right:16,background:"rgba(255,255,255,.88)",border:"3px solid #1a3a6a",borderRadius:4,padding:"8px 10px",fontSize:9,color:"#1a3a6a",lineHeight:2,textAlign:"center",zIndex:10,imageRendering:"pixelated"}}>N<br/>W✦E<br/>S</div>

      {/* ═══ HEADER ═══ */}
      <div style={{textAlign:"center",padding:"14px 20px 6px",position:"absolute",top:0,left:0,right:0,zIndex:8}}>
        <h1 style={{fontSize:18,color:"#102040",textShadow:"2px 2px 0 rgba(255,255,255,.7),0 0 12px rgba(200,168,75,.4)",marginBottom:10,letterSpacing:2}}>☠️ ZK TREASURE HUNT</h1>
        <div style={{display:"flex",justifyContent:"center",gap:8,flexWrap:"wrap",fontSize:8}}>
          <div style={{background:"rgba(10,30,60,.9)",color:"#FFD700",border:"2px solid #FFD700",borderRadius:3,padding:"6px 14px"}}>💰 {pot} XLM</div>
          <div style={{background:"rgba(10,30,60,.9)",color:"#fff",border:"2px solid #4a8c3f",borderRadius:3,padding:"6px 14px"}}>⛏️ {Object.keys(digs).length} DIGS</div>
          <div style={{background:"#FFD700",color:"#1a3a6a",border:"2px solid #c8a84b",borderRadius:3,padding:"6px 14px"}}>🎮 DEMO</div>
        </div>
      </div>

      {/* ═══ OCEAN + ISLAND SVG ═══ */}
      <div style={{position:"absolute",inset:0,zIndex:3,display:"flex",alignItems:"center",justifyContent:"center",pointerEvents:"none"}}>
        <svg
          style={{width:"100%",height:"100%",display:"block",pointerEvents:"auto",imageRendering:"pixelated",shapeRendering:"crispEdges"}}
          viewBox="-280 -180 1200 800"
          preserveAspectRatio="xMidYMid slice"
        >
          <defs>
            {/* Ocean base */}
            <radialGradient id="ocean" cx="45%" cy="40%" r="65%">
              <stop offset="0%" stopColor="#2090CC"/>
              <stop offset="50%" stopColor="#1870AA"/>
              <stop offset="100%" stopColor="#0E4C78"/>
            </radialGradient>

            {/* Wave patterns — each a repeating tile of small pixel arcs */}
            <pattern id="pw1" width="48" height="14" patternUnits="userSpaceOnUse">
              <path d="M0 9 Q6 3 12 9 Q18 15 24 9 Q30 3 36 9 Q42 15 48 9" stroke="#2EA0D8" strokeWidth="2.5" fill="none" opacity=".55"/>
            </pattern>
            <pattern id="pw2" width="36" height="10" patternUnits="userSpaceOnUse">
              <path d="M0 5 Q9 0 18 5 Q27 10 36 5" stroke="#3BB8E8" strokeWidth="2" fill="none" opacity=".4"/>
            </pattern>
            <pattern id="pw3" width="28" height="8" patternUnits="userSpaceOnUse">
              <path d="M0 4 Q7 0 14 4 Q21 8 28 4" stroke="rgba(255,255,255,.3)" strokeWidth="1.5" fill="none"/>
            </pattern>
            <pattern id="pw4" width="56" height="16" patternUnits="userSpaceOnUse">
              <path d="M0 11 Q14 4 28 11 Q42 18 56 11" stroke="rgba(0,30,80,.18)" strokeWidth="2" fill="none"/>
            </pattern>
            <pattern id="pw5" width="16" height="16" patternUnits="userSpaceOnUse">
              <rect width="16" height="16" fill="none"/>
              <rect x="0" y="0" width="8" height="8" fill="none" stroke="rgba(0,50,100,.06)" strokeWidth=".5"/>
              <rect x="8" y="8" width="8" height="8" fill="none" stroke="rgba(0,50,100,.06)" strokeWidth=".5"/>
            </pattern>

            {/* Make only black/near-black pixels transparent; island colors unchanged */}
            <filter id="removeBlack" x="-10%" y="-10%" width="120%" height="120%">
              <feColorMatrix in="SourceGraphic" type="matrix"
                values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0.00131 0.00131 0.00131 0 0"/>
              <feComponentTransfer>
                <feFuncA type="discrete" tableValues="0 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1 1"/>
              </feComponentTransfer>
            </filter>
            {/* Glow filters */}
            <filter id="glow-gold"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
            <filter id="glow-red"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
            <filter id="islandShadow"><feDropShadow dx="3" dy="5" stdDeviation="6" floodColor="rgba(0,20,50,.35)"/></filter>
          </defs>

          {/* ── OCEAN FILL ── */}
          <rect x={-600} y={-400} width={SVG_W+1200} height={SVG_H+800} fill="url(#ocean)"/>

          {/* ── ANIMATED WAVE LAYERS (CSS-driven, GPU-accelerated) ── */}
          <g style={{animation:"wave1 3s linear infinite"}}>
            <rect x={-600} y={-400} width={SVG_W+1200} height={SVG_H+800} fill="url(#pw1)"/>
          </g>
          <g style={{animation:"wave2 4.5s linear infinite"}}>
            <rect x={-600} y={-400} width={SVG_W+1200} height={SVG_H+800} fill="url(#pw2)"/>
          </g>
          <g style={{animation:"wave3 2.5s linear infinite"}}>
            <rect x={-600} y={-400} width={SVG_W+1200} height={SVG_H+800} fill="url(#pw3)"/>
          </g>
          <g style={{animation:"wave4 6s linear infinite"}}>
            <rect x={-600} y={-400} width={SVG_W+1200} height={SVG_H+800} fill="url(#pw4)"/>
          </g>
          {/* Pixel grid tile overlay */}
          <rect x={-600} y={-400} width={SVG_W+1200} height={SVG_H+800} fill="url(#pw5)"/>

          {/* ── ISLAND (NEW ART) ── */}
          {/* Draw island image directly above the animated sea */} 
          <image
            href="/island.png"
            x={80}
            y={-40}
            width={520}
            height={520}
            style={{imageRendering:"pixelated"}}
          />

          {/* ── SURF / FOAM ── */}
          {FOAM_SPOTS.map((f,i)=>{
            const cx=CX+Math.cos(f.a+t*.25)*f.rx;
            const cy=CY+Math.sin(f.a+t*.25)*f.ry;
            const r=2.5+Math.sin(t*2.5+f.phase)*2;
            const o=.2+Math.sin(t*1.8+f.phase)*.2;
            return <circle key={`f${i}`} cx={cx} cy={cy} r={r} fill="white" opacity={o}/>;
          })}
          {/* Secondary foam ring */}
          {FOAM_SPOTS.filter((_,i)=>i%2===0).map((f,i)=>{
            const cx=CX+Math.cos(f.a+t*.15)*(f.rx+20);
            const cy=CY+Math.sin(f.a+t*.15)*(f.ry+20);
            const r=1.5+Math.sin(t*2+f.phase+1)*1.5;
            return <circle key={`f2${i}`} cx={cx} cy={cy} r={r} fill="white" opacity={.12+Math.sin(t*1.5+f.phase)*.08}/>;
          })}

          {/* ── DECORATIONS ── */}
          {DECOR.map((d,i)=>
            <text key={`dec${i}`} x={d.x} y={d.y} fontSize={d.s} textAnchor="middle" dominantBaseline="middle"
              style={{userSelect:"none",filter:"drop-shadow(1px 2px 3px rgba(0,0,0,.5))"}}>
              {d.e}
            </text>
          )}

          {/* ── DIG SPOTS ── */}
          {DIG_SPOTS.map(spot=>{
            const dug=digs[spot.id];
            const isProving=provingId===spot.id;
            const isHov=hoverId===spot.id;
            let fill="rgba(160,120,60,.45)",stroke="#c8a84b",sw=1.8,r=11,gf="",emoji=null;
            if(dug){
              fill=dug.hint.color+"55";
              stroke=dug.hint.color;
              sw=2.6;
              r=13;
              emoji=dug.hint.emoji;
              if(dug.distance===0) gf="url(#glow-gold)";
              else if(dug.distance<=3) gf="url(#glow-red)";
            }
            if(isProving){
              fill="rgba(255,200,0,.4)";
              stroke="#FFD700";
              sw=2.4;
              emoji="⛏️";
            }
            if(isHov&&!dug&&!isProving){fill="rgba(255,220,100,.5)";stroke="#FFD700";sw=2;r=13;}
            return(
              <g
                key={spot.id}
                className={`dig-spot${dug?" dug":""}`}
                onClick={()=>handleDig(spot)}
                onMouseEnter={()=>setHoverId(spot.id)}
                onMouseLeave={()=>setHoverId(null)}
                filter={gf}
              >
                <circle cx={spot.x} cy={spot.y} r={r+4} fill="none" stroke={stroke} strokeWidth=".8" opacity=".35"/>
                <circle cx={spot.x} cy={spot.y} r={r} fill={fill} stroke={stroke} strokeWidth={sw}/>
                {/* Undug \"X\" marker - brighter yellow, more visible */}
                {!dug&&!isProving&&(
                  <g opacity=".9" stroke="#FFD700" strokeWidth="2">
                    <line x1={spot.x-5} y1={spot.y-5} x2={spot.x+5} y2={spot.y+5}/>
                    <line x1={spot.x+5} y1={spot.y-5} x2={spot.x-5} y2={spot.y+5}/>
                  </g>
                )}
                {/* Center emoji feedback for dug/proving */}
                {emoji&&(
                  <text
                    x={spot.x}
                    y={spot.y+1}
                    fontSize={13}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    style={{userSelect:"none"}}
                  >
                    {emoji}
                  </text>
                )}
                {dug&&dug.distance===0&&<circle cx={spot.x} cy={spot.y} r={r+8+Math.sin(t*3)*4} fill="none" stroke="#FFD700" strokeWidth="2" opacity={.4+Math.sin(t*2)*.3}/>}
              </g>
            );
          })}
        </svg>
      </div>

      {/* ═══ LOG PANEL ═══ */}
      <div style={{maxWidth:540,position:"absolute",bottom:16,left:"50%",transform:"translateX(-50%)",padding:"0 16px",zIndex:8,width:"100%"}}>
        <div style={{background:"rgba(12,6,0,.92)",border:"3px solid #c8a84b",borderRadius:6,padding:"12px 16px",backdropFilter:"blur(4px)"}}>
          <div style={{fontSize:8,marginBottom:10,color:"#c8a84b"}}>📜 CAPTAIN'S LOG</div>
          {log.length===0
            ?<div style={{fontSize:7,color:"#554",textAlign:"center",padding:"8px 0"}}>CLICK AN X ON THE ISLAND TO DIG...</div>
            :log.map((e,i)=><div key={i} style={{fontSize:7,color:i===0?"#FFD700":"#887755",marginBottom:6,lineHeight:2}}>{e}</div>)
          }
        </div>
        <div style={{marginTop:8,background:"rgba(12,6,0,.75)",border:"2px solid #FFD700",borderRadius:4,padding:"7px 14px",fontSize:7,color:"#FFD700",textAlign:"center"}}>
          🎮 DEMO — ZK PROOFS RUN IN BROWSER · NO WALLET NEEDED
        </div>
      </div>

      {/* ═══ PROOF OVERLAY ═══ */}
      {proving&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,5,20,.92)",zIndex:200,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:16,backdropFilter:"blur(8px)"}}>
          <div style={{fontSize:48,animation:"spinGear 1s linear infinite"}}>⚙️</div>
          <div style={{fontSize:10,color:"#FFD700",textAlign:"center",lineHeight:2.5}}>GENERATING<br/>ZK PROOF...</div>
          <div style={{width:260,height:14,background:"rgba(255,255,255,.08)",border:"2px solid #c8a84b",borderRadius:4,overflow:"hidden"}}>
            <div style={{height:"100%",width:proofPct+"%",background:"linear-gradient(90deg,#c8a84b,#FFD700)",transition:"width .05s linear",borderRadius:4}}/>
          </div>
          <div style={{fontSize:7,color:"#667788",textAlign:"center",lineHeight:2}}>DISTANCE PROVED · LOCATION STAYS SECRET<br/><span style={{color:"#445"}}>Noir + UltraHonk on Stellar</span></div>
        </div>
      )}

      {/* ═══ WIN MODAL ═══ */}
      {won&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.93)",zIndex:300,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",gap:18,backdropFilter:"blur(10px)"}}>
          <div style={{fontSize:88,animation:"winFloat 2s ease-in-out infinite"}}>💰</div>
          <div style={{fontSize:14,color:"#FFD700",textShadow:"3px 3px 0 #8B4513,0 0 30px #FFD700",textAlign:"center",lineHeight:2.2}}>X MARKS THE SPOT!</div>
          <div style={{fontSize:9,color:"#f5c842",textAlign:"center",lineHeight:2.5}}>
            YOU WON {pot} XLM!<br/>
            <span style={{fontSize:7,color:"#888"}}>{Object.keys(digs).length} DIGS TO FIND THE TREASURE</span>
          </div>
          <button onClick={()=>window.location.reload()} style={{background:"#FFD700",color:"#1a3a6a",border:"4px solid #8B4513",borderRadius:4,padding:"14px 32px",fontSize:10,fontFamily:"'Press Start 2P',monospace",cursor:"pointer",boxShadow:"0 4px 0 #8B4513"}}>
            ▶ SAIL AGAIN
          </button>
        </div>
      )}
    </div>
  );
}
