/* ABD_PIECE - builds one self-contained piece (one image, one locked look) as
   - a standalone .html that opens anywhere offline, and
   - an Art Blocks script (.js) that expects the generator's <canvas> and tokenData.
   Pure string assembly, no DOM, so it runs in the studio and in Node tests. */
var ABD_PIECE = (function () {
  "use strict";
  function slug(s, fb) { return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || fb || "piece"; }
  function pieceSeed(h) { return parseInt(String(h || "0").replace(/^0x/, "").slice(0, 8).padEnd(8, "0"), 16) % 10000; }
  function clean(P) { const o = {}; for (const k in P) if (k[0] !== "_") o[k] = P[k]; return o; }
  /* o: { name, engine, subject, src, P, N, fps, vary, previewFrame, hash, masks? (base64 run-length string) } */
  function run(o) {
    const P = clean(o.P), SRC = {}; SRC[o.subject] = o.src; P.subject = o.subject;
    return [
      "window.$useRenderPreview=true;",
      "(function(){",
      "var SRC=" + JSON.stringify(SRC) + ";",
      "var P=" + JSON.stringify(P) + ";",
      "var NAME=" + JSON.stringify(o.name) + ",N=" + (o.N | 0) + ",FPS=" + (+o.fps) + ",VARY=" + (o.vary ? "true" : "false") + ",PREV=" + (o.previewFrame | 0) + ";",
      "var hx=(typeof tokenData!==\"undefined\"&&tokenData&&tokenData.hash)||\"0x\"+\"0\".repeat(64);",
      "var hs=parseInt(hx.slice(2,10),16)%10000;",
      "if(VARY)P.seed=hs;",
      "var E=ABD.create(SRC),G=P.grid|0,D=E.dims(P),H=D[1];",
      ].concat(o.masks ? [
      // hand-painted ink + rain mask, run-length coded: value byte (bit0 ink, bits1-2 rain mask: 1 add, 2 cut), then a varint run
      "var MK=(function(){var b=atob(" + JSON.stringify(o.masks) + "),a=new Uint8Array(G*H),i=0,p=0,v,r,s,c;while(i<b.length&&p<a.length){v=b.charCodeAt(i++);r=0;s=0;do{c=b.charCodeAt(i++);r|=(c&127)<<s;s+=7}while(c&128);while(r--&&p<a.length)a[p++]=v}return a})(),HA=0,HI=0;",
      "for(var q=0;q<MK.length;q++){if(MK[q]&1)HI=1;if((MK[q]>>1&3)===1)HA=1}",
      "var EX={ink:HI?function(x,y){return MK[y*G+x]&1}:null,mark:function(x,y){return MK[y*G+x]>>1&3},hasAdd:HA,maskVer:1};",
      ] : ["var EX={};"]).concat([

      "window.$features={Piece:NAME,Cells:G,Palette:P.palette,Method:P.algo,Rain:P.rainDens,Direction:P.rainDir};",
      "var cv=document.querySelector(\"canvas\"),cx=cv.getContext(\"2d\"),im=null,last=-1;",
      "cv.width=G;cv.height=H;cv.style.imageRendering=\"pixelated\";",
      "function fit(){var s=Math.min(innerWidth/G,innerHeight/H);cv.style.width=G*s+\"px\";cv.style.height=H*s+\"px\";}",
      "addEventListener(\"resize\",fit);fit();",
      "function draw(f){var fr=E.frame(P,f,N,EX);if(!im)im=cx.createImageData(G,H);im.data.set(fr.data);cx.putImageData(im,0,0);}",
      "draw(PREV%N);",
      "if(window.$renderPreview)window.$renderPreview();",
      "var t0=performance.now();",
      "(function tick(t){requestAnimationFrame(tick);var f=Math.floor((t-t0)/1000*FPS)%N;if(f!==last){last=f;draw(f);}})(t0);",
      "})();"
    ]).join("\n");
  }

  /* RESPONSIVE (opt-in, o.alt = { P:{only the settings that differ from the base}, masks?: base64, ui:true }): the same stored picture is drawn on two grids. A small grid is a second, separately
     dithered look (bigger cells, rain scaled to match), chosen from the real device pixels so every cell lands on a whole number of screen pixels.
     AUTO uses the big grid only when each cell gets >= 2 device pixels at a whole-number zoom; otherwise the small grid. The canvas is always sized to
     G*k device pixels (k integer) and drawn pixelated, so no cell is ever stretched unevenly. ?grid=256|512|auto overrides; key G cycles. */
  function runResp(o) {
    const P = clean(o.P), SRC = {}; SRC[o.subject] = o.src; P.subject = o.subject;
    return [
      "window.$useRenderPreview=true;",
      "(function(){",
      "var SRC=" + JSON.stringify(SRC) + ";",
      "var PB=" + JSON.stringify(P) + ",ALT=" + JSON.stringify(o.alt.P) + ";",
      "var NAME=" + JSON.stringify(o.name) + ",N=" + (o.N | 0) + ",FPS=" + (+o.fps) + ",VARY=" + (o.vary ? "true" : "false") + ",PREV=" + (o.previewFrame | 0) + ",UI=" + (o.alt.ui ? "true" : "false") + ";",
      "var hx=(typeof tokenData!==\"undefined\"&&tokenData&&tokenData.hash)||\"0x\"+\"0\".repeat(64);",
      "var hs=parseInt(hx.slice(2,10),16)%10000;",
      "if(VARY)PB.seed=hs;",
      "var PA=Object.assign({},PB,ALT);if(VARY)PA.seed=hs;",
      "var E=ABD.create(SRC),cv=document.querySelector(\"canvas\"),cx=cv.getContext(\"2d\"),im=null,last=-1,cur=PB,G=0,H=0,mode=(new URLSearchParams(location.search).get(\"grid\")||\"auto\"),info=\"\",ui=null;",
      // hand layers of each look (run-length coded like the single-look piece): built once per look
      "function MKX(b,G,H){if(!b)return {};var a=new Uint8Array(G*H),i=0,p=0,v,r,s,c,q,HI=0,HA=0;b=atob(b);while(i<b.length&&p<a.length){v=b.charCodeAt(i++);r=0;s=0;do{c=b.charCodeAt(i++);r|=(c&127)<<s;s+=7}while(c&128);while(r--&&p<a.length)a[p++]=v}for(q=0;q<a.length;q++){if(a[q]&1)HI=1;if((a[q]>>1&3)===1)HA=1}return {ink:HI?function(x,y){return a[y*G+x]&1}:null,mark:function(x,y){return a[y*G+x]>>1&3},hasAdd:HA,maskVer:1}}",
      "var MB=" + JSON.stringify(o.masks || "") + ",MA=" + JSON.stringify((o.alt && o.alt.masks) || "") + ",EXB=null,EXA=null;",
      "cv.style.imageRendering=\"pixelated\";",
      "var db0=E.dims(PB),ds0=E.dims(PA);",
      "function layout(){",
      "var dpr=window.devicePixelRatio||1,aw=innerWidth*dpr,ah=innerHeight*dpr,db=E.dims(PB),ds=E.dims(PA);",
      "function zoom(d){return Math.min(aw/d[0],ah/d[1]);}",
      "var kb=Math.floor(zoom(db)),want=mode===\"512\"||(mode!==\"256\"&&kb>=2)?PB:PA,d=want===PB?db:ds,z=zoom(d),k=Math.floor(z)>=1?Math.floor(z):z;if(/[?&]tile=1/.test(location.search)&&k/z<.8)k=z;",
      "if(want!==cur||!G){cur=want;last=-1;im=null;}",
      "G=d[0];H=d[1];cv.width=G;cv.height=H;cv.style.width=G*k/dpr+\"px\";cv.style.height=H*k/dpr+\"px\";",
      "info=(want===PB?PB.grid:PA.grid)+\" cells x\"+(k%1?k.toFixed(2):k)+(mode===\"auto\"?\" auto\":\" fixed\");if(ui)paintUI();",
      "}",
      "function draw(f){var fr=E.frame(cur,f,N,cur===PB?(EXB||(EXB=MKX(MB,db0[0],db0[1]))):(EXA||(EXA=MKX(MA,ds0[0],ds0[1]))));if(!im)im=cx.createImageData(G,H);im.data.set(fr.data);cx.putImageData(im,0,0);}",
      "function paintUI(){var b=ui.children;for(var i=0;i<3;i++)b[i].style.color=(b[i].dataset.m===mode)?\"#fff\":\"rgba(255,255,255,.4)\";ui.lastChild.textContent=info;}",
      "function setMode(m){mode=m;layout();}",
      "if(UI){ui=document.createElement(\"div\");ui.style.cssText=\"position:fixed;right:10px;bottom:8px;font:12px 'Roboto Mono',ui-monospace,Consolas,monospace;font-weight:300;color:rgba(255,255,255,.4);display:flex;gap:10px;align-items:center;transition:opacity .4s;opacity:0;z-index:9;user-select:none\";",
      "[\"auto\",\"256\",\"512\"].forEach(function(m){var a=document.createElement(\"span\");a.textContent=m;a.dataset.m=m;a.style.cursor=\"pointer\";a.onclick=function(){setMode(m)};ui.appendChild(a)});var t=document.createElement(\"span\");t.style.marginLeft=\"6px\";ui.appendChild(t);document.body.appendChild(ui);",
      "var hide=0;function show(){ui.style.opacity=1;clearTimeout(hide);hide=setTimeout(function(){ui.style.opacity=0},2600)}",
      "addEventListener(\"pointermove\",show);addEventListener(\"pointerdown\",show);addEventListener(\"keydown\",function(e){if(e.key===\"g\"||e.key===\"G\"){setMode(mode===\"auto\"?\"256\":mode===\"256\"?\"512\":\"auto\");show()}});}",
      "addEventListener(\"resize\",layout);layout();",
      "window.$features={Piece:NAME,Cells:PB.grid+\"/\"+PA.grid,Palette:PB.palette,Method:PB.algo,Rain:PB.rainDens,Direction:PB.rainDir};",
      "draw(PREV%N);",
      "if(window.$renderPreview)window.$renderPreview();",
      "var t0=performance.now();",
      "(function tick(t){requestAnimationFrame(tick);var f=Math.floor((t-t0)/1000*FPS)%N;if(f!==last){last=f;draw(f);}})(t0);",
      "window.$grid={set:setMode,get:function(){return{mode:mode,grid:cur.grid,cells:[G,H],css:[cv.style.width,cv.style.height]}}};",
      "})();"
    ].join("\n");
  }
  function js(o) { return "/* " + o.name + " - ABD piece. One image, one locked look, " + (o.N | 0) + "-frame seamless loop. Hash seeds the rain. */\n" + o.engine + "\n" + (o.alt ? runResp(o) : run(o)) + "\n"; }
  function html(o) {
    const hash = o.hash || "0x" + "0".repeat(63) + "1";
    return "<!doctype html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>" + String(o.name).replace(/[<&]/g, "") + "</title>" +
      "<style>html,body{margin:0;height:100%;background:#000;overflow:hidden}canvas{position:absolute;inset:0;margin:auto;display:block}</style></head><body><canvas></canvas>" +
      "<script>var tokenData=window.tokenData||{hash:new URLSearchParams(location.search).get(\"hash\")||" + JSON.stringify(hash) + ",tokenId:\"0\"};<\/script>" +
      "<script>" + o.engine + "<\/script><script>" + (o.alt ? runResp(o) : run(o)) + "<\/script></body></html>\n";
  }
  return { html: html, js: js, run: run, slug: slug, pieceSeed: pieceSeed };
})();
if (typeof module !== "undefined") module.exports = ABD_PIECE;
